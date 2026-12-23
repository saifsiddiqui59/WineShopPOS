import test from 'node:test';import assert from 'node:assert/strict';
import {makeThread} from '../src/lib/sakshThreads.mjs';
import {newProductWorkspace,applyProductText} from '../src/lib/sakshProductWorkspace.mjs';
import {newWorkspace,applyPurchaseText,patchRow} from '../src/lib/sakshWorkspace.mjs';
import {emptyLiveBill,reviseLiveBill} from '../src/lib/sakshLiveBill.mjs';
import {submitWorkspaceInput,currentWorkspaceInput,lastWorkspaceReceipt,workspaceSnapshot} from '../src/lib/sakshWorkspaceInput.mjs';
import {saveHistory,loadHistory} from '../src/lib/sakshHistory.mjs';
let seq=0;const id=()=>String(++seq);
const p={id:'p',name:'Synthetic A',active:true,sizeMl:650,unitsPerCase:12,mrp:150};
const catalogue={products:[p],categories:[]};
function send(threads,kind,draft,threadId='a'){return submitWorkspaceInput(threads,{threadId,kind,draftId:draft.id||'billing',revision:draft.revision,userTurnId:id(),replyTurnId:id(),catalogue,liveDraft:kind==='billing'?draft:null});}
test('edited product sheet is user input with immutable snapshot, duplicate send guard and local validation',()=>{
 let d=newProductWorkspace(id(),id());d=applyProductText(d,'add product: Synthetic New; size: 650; purchase price: 100; MRP: 150; selling price: 145',[],id);
 let threads=[{...makeThread('a'),view:'productSheet',productSheet:d},makeThread('b')];
 threads=send(threads,'productMaster',d);
 assert.equal(threads[0].turns[0].role,'You');assert.equal(threads[0].turns[0].workspace.rows[0].values.sellingPrice,'145');
 assert.match(threads[0].turns[1].message,/Current draft checks passed/);assert.equal(threads[1].turns.length,0);assert.deepEqual(threads[0].context,[]);
 assert.equal(send(threads,'productMaster',d),threads);
 const old=d;d=applyProductText(d,'selling price: 146',[],id);threads=[{...threads[0],productSheet:d},threads[1]];
 assert.equal(send(threads,'productMaster',old),threads);
 assert.match(currentWorkspaceInput(threads[0],'productMaster',d),/Edited since/);
 threads=send(threads,'productMaster',d);assert.equal(threads[0].turns[0].workspace.rows[0].values.sellingPrice,'145');assert.equal(threads[0].turns[2].workspace.rows[0].values.sellingPrice,'146');
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};saveHistory(storage,'history',threads,'a',1000);
 const archived=loadHistory(storage,'history',1001);assert.equal(archived.threads[0].turns[0].workspace,undefined);assert.ok(!JSON.stringify(archived).includes('Synthetic New'));
});
test('purchase snapshot captures current edited quantities and incomplete data, not execution',()=>{
 let d=newWorkspace('receiveStock',id());d=applyPurchaseText(d,'supplier: Test Supplier',[p],id);d=applyPurchaseText(d,'add 2 cases of Synthetic A, at 1200 per case',[p],id);d=patchRow(d,d.rows[0].id,{cases:'3'});
 const threads=send([{...makeThread('a'),view:'purchaseSheet',purchaseSheet:d}],'receiveStock',d);
 assert.equal(threads[0].turns[0].workspace.rows[0].values.cases,'3');assert.match(lastWorkspaceReceipt(threads[0]),/36 units/);assert.match(lastWorkspaceReceipt(threads[0]),/Invoice number/);assert.match(lastWorkspaceReceipt(threads[0]),/No transaction was executed/);
 assert.equal(threads[0].purchaseSheet,d);
});
test('billing send is a reviewed local snapshot only',()=>{
 const d=reviseLiveBill(emptyLiveBill(),'bill for 2 Synthetic A');
 const threads=send([{...makeThread('a'),view:'billing'}],'billing',d);
 assert.equal(threads[0].turns[0].workspace.rows[0].values.quantity,'2');assert.match(threads[0].turns[1].message,/2 units/);assert.ok(!threads[0].turns[0].actions);
});

import {editLiveBillQuantity} from '../src/lib/sakshLiveBill.mjs';
test('manual billing edits keep revision safety and valid bounded quantities',()=>{
 const original=reviseLiveBill(emptyLiveBill(),'bill for 2 Synthetic A');
 const edited=editLiveBillQuantity(original,0,'5',original.revision);
 assert.equal(edited.rows[0].quantity,5);assert.equal(original.rows[0].quantity,2);
 assert.equal(editLiveBillQuantity(edited,0,'6',original.revision),null);
 assert.equal(editLiveBillQuantity(edited,0,'0',edited.revision),null);
 assert.equal(editLiveBillQuantity(edited,0,'101',edited.revision),null);
 assert.equal(reviseLiveBill(edited,'no, make it three').rows[0].quantity,3);
});

import {expenseDraftIssues,isExpenseStart} from '../src/lib/sakshWorkspaceInput.mjs';
test('expense form is locally validated and sent as private input without changing the draft',()=>{
 const category={id:'rent',name:'Rent',active:true};
 const row={id:'r',categoryId:'rent',date:'2026-12-21',amount:'1250.50',description:'Synthetic rent',method:'CASH',reference:'private-ref'};
 const draft={kind:'expense',id:'expense-id',revision:3,status:'editing',rows:[row]};
 const args={threadId:'a',kind:'expense',draftId:draft.id,revision:3,userTurnId:id(),replyTurnId:id(),catalogue:{expenseCategories:[category],today:'2026-12-22'},expenseDraft:draft};
 const threads=[{...makeThread('a'),view:'expenses'},makeThread('b')];
 const sent=submitWorkspaceInput(threads,args);
 assert.equal(sent[0].turns[0].workspace.rows[0].values.category,'Rent');
 assert.equal(sent[0].turns[0].workspace.rows[0].values.amount,'1250.50');
 assert.match(sent[0].turns[1].message,/recording the expense/);assert.deepEqual(sent[0].context,[]);assert.equal(sent[1].turns.length,0);
 assert.equal(submitWorkspaceInput(sent,args),sent);
 assert.equal(submitWorkspaceInput([{...threads[0],view:'home'}],args)[0].turns.length,0);
 assert.ok(expenseDraftIssues({...row,amount:'0',date:'2026-02-30'},[category],'2026-12-22').length>=2);
 assert.equal(isExpenseStart("let's add an expense"),true);assert.equal(isExpenseStart('show expenses today'),false);
});

import {newCountWorkspace,applyCountText,chooseCountProduct,countIssues,isCountStart} from '../src/lib/sakshCountWorkspace.mjs';
test('physical count input distinguishes unseen from explicit zero and does not mutate stock',()=>{
 let d=newCountWorkspace(id());
 d=chooseCountProduct(d,p.id,[p],id());
 assert.equal(d.rows[0].quantity,'');assert.ok(countIssues(d,[p]).length);
 d=applyCountText(d,'count: 0 x Synthetic A',[p],id());assert.equal(d.rows[0].quantity,'0');assert.deepEqual(countIssues(d,[p]),[]);
 const old=d;d=applyCountText(d,'count: 7 x Synthetic A',[p],id());assert.equal(old.rows[0].quantity,'0');assert.equal(d.rows[0].quantity,'7');
 const threads=send([{...makeThread('a'),view:'countSheet',countSheet:d}],'physicalCount',d);
 assert.match(threads[0].turns[1].message,/7 units/);assert.match(threads[0].turns[1].message,/No transaction was executed/);
 assert.equal(threads[0].countSheet,d);assert.deepEqual(threads[0].context,[]);
 assert.equal(isCountStart("let's do stock count"),true);assert.equal(isCountStart("approve stock count"),false);
});

import {scanCountDraft,countImportPayload,planCountImport} from '../src/lib/sakshCountWorkspace.mjs';
test('scan draft increments locally and import refuses conflicting or missing count entries',()=>{
 const product={...p,barcode:'1234'};
 let d=newCountWorkspace(id());d=scanCountDraft(d,'1234',[product],id());d=scanCountDraft(d,'1234',[product],id());
 assert.equal(d.rows[0].quantity,'2');
 const payload=countImportPayload(d,[product]);assert.equal(payload.rows[0].quantity,2);
 assert.deepEqual(planCountImport(payload,[{product_id:p.id,counted_quantity:null}],[product]),{ok:true,pending:payload.rows,unchanged:0});
 assert.deepEqual(planCountImport(payload,[{product_id:p.id,counted_quantity:2}],[product]),{ok:true,pending:[],unchanged:1});
 assert.equal(planCountImport(payload,[{product_id:p.id,counted_quantity:0}],[product]).ok,false);
 assert.equal(planCountImport(payload,[],[product]).ok,false);
 assert.equal(countImportPayload(newCountWorkspace(id()),[product]),null);
});

import {newExtraSheet,extraText,extraIssues,payrollData} from '../src/lib/sakshExtraSheets.mjs';
test('payroll and purchase order sheets support corrections and separate review',()=>{
 let d=newExtraSheet('payroll',id(),id(),'2026-12-22');
 d=extraText(d,'employee: Synthetic Employee',[],[]);d=extraText(d,'amount: 500',[],[]);
 assert.equal(payrollData(d.rows[0],'2026-12-22').amount,500);
 assert.deepEqual(extraIssues(d,{today:'2026-12-22'}),[]);
 const sent=submitWorkspaceInput([{...makeThread('a'),view:'payrollSheet',payrollSheet:d}],{threadId:'a',kind:'payroll',draftId:d.id,revision:d.revision,userTurnId:id(),replyTurnId:id(),catalogue:{today:'2026-12-22'}});
 assert.match(sent[0].turns[1].message,/No transaction was executed/);
 let o=newExtraSheet('purchaseOrder',id(),id(),'2026-12-22');const suppliers=[{id:'s',supplier_name:'Test Supplier',active:true}];
 o=extraText(o,'supplier: Test Supplier',[p],suppliers);o=extraText(o,'product: Synthetic A',[p],suppliers);o=extraText(o,'quantity: 12',[p],suppliers);o=extraText(o,'price: 75',[p],suppliers);
 assert.deepEqual(extraIssues(o,{products:[p],suppliers}),[]);
});

import {applyExpenseText,isExpenseFieldText} from '../src/lib/sakshExpenseText.mjs';
test('expense field corrections are atomic, local and validate exact category and amount',()=>{
 const form={categoryId:'',amount:'',method:'CASH',date:'2026-12-22',description:'',reference:''},cats=[{id:'rent',name:'Rent',active:true}];
 const r=applyExpenseText(form,'category Rent; amount 500; payment method UPI; description shop rent',cats,'2026-12-22');
 assert.equal(r.ok,true);assert.equal(r.form.categoryId,'rent');assert.equal(r.form.amount,'500');assert.equal(r.form.method,'UPI');assert.equal(form.amount,'');
 assert.equal(applyExpenseText(r.form,'no, make the amount 600',cats,'2026-12-22').form.amount,'600');
 assert.equal(applyExpenseText(r.form,'रक्कम ७००',cats,'2026-12-22').form.amount,'700');
 const bad=applyExpenseText(r.form,'amount 800; category unknown',cats,'2026-12-22');assert.equal(bad.ok,false);assert.equal(bad.form,r.form);
 assert.equal(applyExpenseText(r.form,'amount -4',cats,'2026-12-22').ok,false);
 assert.equal(applyExpenseText(r.form,'date 2026-02-30',cats,'2026-12-22').ok,false);
 assert.equal(isExpenseFieldText('no, make the amount 600'),true);assert.equal(isExpenseFieldText('show dashboard'),false);
});

import {workspaceNavigation,voiceWorkspaceView} from '../src/lib/sakshWorkspaceNavigation.mjs';
test('explicit workspace navigation does not imply execution',()=>{
 for(const [command,view] of [['resume purchase draft','purchaseSheet'],['switch to payroll','payrollSheet'],['open product draft','productSheet'],['return to billing','billing']])assert.equal(workspaceNavigation(command),view);
 for(const command of ['approve purchase order','amount 600','create purchase order'])assert.equal(workspaceNavigation(command),null);
 assert.equal(voiceWorkspaceView({id:'t',targetView:'billing'},{id:'t',view:'purchaseSheet'}),'billing');
 assert.equal(voiceWorkspaceView({id:'other',targetView:'billing'},{id:'t',view:'purchaseSheet'}),'purchaseSheet');
});

import {retargetVoice,continuousVoiceViews} from '../src/lib/sakshWorkspaceNavigation.mjs';
test('continuous voice retargeting clears old sheet flags and refuses approval views',()=>{
 const session={targetView:'purchaseSheet',purchaseTarget:true,productTarget:false};
 assert.equal(retargetVoice(session,'countSheet'),true);assert.equal(session.purchaseTarget,false);
 assert.equal(retargetVoice(session,'productSheet'),true);assert.equal(session.productTarget,true);
 assert.equal(retargetVoice(session,'billing'),true);assert.equal(session.productTarget,false);
 assert.equal(retargetVoice(session,'purchaseReview'),false);assert.equal(session.targetView,'billing');
 assert.equal(continuousVoiceViews.has('checkout'),false);
});

test('payroll and order speech corrections apply atomically and block uncertain drafts',()=>{
 let d=newExtraSheet('payroll',id(),id(),'2026-12-22');
 d=extraText(d,'employee Synthetic Worker; amount 500; payment method UPI',[],[]);
 assert.equal(d.rows[0].amount,'500');assert.equal(d.rows[0].method,'UPI');
 d=extraText(d,'no, make the amount 600',[],[]);assert.equal(d.rows[0].amount,'600');
 d=extraText(d,'रक्कम ७००',[],[]);assert.equal(d.rows[0].amount,'700');
 const bad=extraText(d,'amount 800; method unknown',[],[]);
 assert.equal(bad.rows,d.rows);assert.equal(bad.unresolved,true);assert.ok(extraIssues(bad,{today:'2026-12-22'}).length);
 let o=newExtraSheet('purchaseOrder',id(),id(),'2026-12-22');
 o=extraText(o,'supplier Test Supplier; product Synthetic A; quantity twelve; unit price 75',[p],[{id:'s',supplier_name:'Test Supplier',active:true}]);
 assert.equal(o.rows[0].quantity,'12');assert.equal(o.rows[0].price,'75');
 const invalid=extraText(o,'expected date 2026-02-30',[p],[]);assert.equal(invalid.unresolved,true);assert.equal(invalid.header.expected,'');
});
test('count field corrections support explicit row and number words; ambiguity blocks transfer',()=>{
 let d=newCountWorkspace(id());d=applyCountText(d,'count five of Synthetic A',[p],id());
 assert.equal(d.rows[0].quantity,'5');
 d=applyCountText(d,'no, row 1 count to seven',[p],id());assert.equal(d.rows[0].quantity,'7');
 d=applyCountText(d,'row 1 मात्रा ०',[p],id());assert.equal(d.rows[0].quantity,'0');
 const bad=applyCountText(d,'no, make it nine',[p],id());assert.equal(bad.rows,d.rows);assert.equal(bad.unresolved,true);assert.equal(countImportPayload(bad,[p]),null);
});

test('localized workspace navigation is exact and safe across the seven editable sheets',()=>{
 for(const [command,view] of [
 ['बिलिंग पर वापस जाओ','billing'],['बिलिंगवर परत जा','billing'],
 ['खरीद का ड्राफ्ट खोलो','purchaseSheet'],['खरेदीचा ड्राफ्ट उघडा','purchaseSheet'],
 ['प्रोडक्ट एंट्री खोलो','productSheet'],['product entry ughada','productSheet'],
 ['खर्च का फॉर्म खोलो','expenses'],['खर्चाचा फॉर्म उघडा','expenses'],
 ['स्टॉक काउंट का ड्राफ्ट खोलो','countSheet'],['stock count draft ughada','countSheet'],
 ['पेरोल ड्राफ्ट खोलो','payrollSheet'],['पगाराचा ड्राफ्ट उघडा','payrollSheet'],
 ['पर्चेज ऑर्डर ड्राफ्ट खोलो','orderSheet'],['purchase order draft ughada','orderSheet'],
 ['हे साक्ष, कृपया डॅशबोर्ड उघडा।','dashboard'],['inventory kholo','inventory'],['चॅटवर परत जा','home']
 ])assert.equal(workspaceNavigation(command),view,command);
 for(const command of ['बिल बनाओ और पेमेंट करो','खर्च रिकॉर्ड करो','खरेदी मंजूर करा','पेरोल ड्राफ्ट खोलो और पेमेंट करो','product entry kholo and create products','स्टॉक काउंट ड्राफ्ट खोलो और स्टॉक घटाओ','amount 500','quantity 5','पाच जोखमीचे प्रोडक्ट दाखवा'])assert.equal(workspaceNavigation(command),null,command);
});

import {enqueueExpenseCommand,applyExpenseCommands} from '../src/lib/sakshExpenseText.mjs';
test('queued expense commands preserve order and overflow requires verification',()=>{
 const cats=[{id:'rent',name:'Rent',active:true}];
 const initial={status:'editing',revision:0,unclear:false,form:{categoryId:'',date:'2026-12-22',amount:'',description:'',method:'CASH',reference:''}};
 let queue=[];for(const [i,raw] of ['category Rent; amount 500; description Test rent','no, make the amount 600','payment method UPI'].entries())queue=enqueueExpenseCommand(queue,String(i),raw);
 const result=applyExpenseCommands(initial,queue,cats,'2026-12-22');
 assert.equal(result.form.amount,'600');assert.equal(result.form.categoryId,'rent');assert.equal(result.form.method,'UPI');assert.equal(result.revision,3);assert.equal(result.unclear,false);assert.equal(initial.form.amount,'');
 for(let i=3;i<25;i++)queue=enqueueExpenseCommand(queue,String(i),'amount 700');
 assert.equal(queue.length,17);
 assert.equal(applyExpenseCommands(initial,queue,cats,'2026-12-22').unclear,true);
 const attempted={...initial,status:'attempted'};
 assert.equal(applyExpenseCommands(attempted,queue,cats,'2026-12-22').form,initial.form);
});

test('localized expense fields preserve exact descriptions and reject ambiguous financial instructions',()=>{
 const form={categoryId:'',amount:'',method:'CASH',date:'2026-12-22',description:'',reference:''};
 const cats=[{id:'rent',name:'Rent',active:true}];
 const command='श्रेणी Rent; रक्कम ५०० रुपये; पेमेंट पद्धत यूपीआय; दिनांक आज; तपशील दुकान क्रमांक ५; संदर्भ ००१';
 assert.equal(isExpenseFieldText(command),true);
 const r=applyExpenseText(form,command,cats,'2026-12-22');
 assert.equal(r.ok,true);assert.equal(r.form.categoryId,'rent');assert.equal(r.form.amount,'500');assert.equal(r.form.method,'UPI');assert.equal(r.form.date,'2026-12-22');assert.equal(r.form.description,'दुकान क्रमांक ५');assert.equal(r.form.reference,'००१');
 assert.equal(applyExpenseText(r.form,'नाही, रक्कम ६००',cats,'2026-12-22').form.amount,'600');
 assert.equal(applyExpenseText(r.form,'भुगतान का तरीका नकद',cats,'2026-12-22').form.method,'CASH');
 for(const raw of ['रक्कम ७००; श्रेणी Unknown','दिनांक २०२६-०२-३०','रक्कम ५००; amount 600','रक्कम ५०० और पेमेंट करो']){
  const bad=applyExpenseText(r.form,raw,cats,'2026-12-22');assert.equal(bad.ok,false,raw);assert.equal(bad.form,r.form);
 }
 assert.equal(isExpenseFieldText('खर्च मंजूर करा'),false);assert.equal(isExpenseFieldText('रक्कम'),true);
});

test('Luna wake prefixes support typed and multilingual workspace navigation',()=>{
 for(const [command,view] of [
 ['Hey Luna, resume purchase draft','purchaseSheet'],
 ['Hey Loona, switch to payroll','payrollSheet'],
 ['हे लूना, खर्चाचा फॉर्म उघडा','expenses'],
 ['हे लुना बिलिंगवर परत जा','billing'],
 ['Hey Saksh, resume purchase draft','purchaseSheet']
 ])assert.equal(workspaceNavigation(command),view,command);
 for(const command of ['Hey Lunatic, resume purchase draft','Hey Luna, approve purchase order','हे लूना खर्च मंजूर करा','Hey Luna, return to billing and checkout'])assert.equal(workspaceNavigation(command),null,command);
});
