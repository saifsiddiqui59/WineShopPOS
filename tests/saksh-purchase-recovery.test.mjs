import test from 'node:test';import assert from 'node:assert/strict';
import {newWorkspace,patchHeader,addRows,newPurchaseRow,receivingPayload} from '../src/lib/sakshWorkspace.mjs';
import {purchaseRecoveryKey,tabRecoveryId,recoverySnapshot,restoreRecovery} from '../src/lib/sakshPurchaseRecovery.mjs';
const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('recovery scopes and non-executable restore',()=>{
 const key=purchaseRecoveryKey(id(1),id(2),id(3));assert.ok(key);assert.notEqual(key,purchaseRecoveryKey(id(1),id(4),id(3)));assert.notEqual(key,purchaseRecoveryKey(id(5),id(2),id(3)));
 let d=newWorkspace('receiveStock',id(4));d=patchHeader(d,'supplier','Test supplier');d=addRows(d,[newPurchaseRow(id(5),'Test item')]);
 const snapshot=recoverySnapshot([{id:id(6),title:'Draft',purchaseSheet:d,turns:[{message:'private chat'}],receivingPayload:{actions:['unsafe']}}],id(6),1000);
 assert.equal(snapshot.sheets.length,1);assert.equal(snapshot.sheets[0].sheet.undo.length,0);assert.ok(!JSON.stringify(snapshot).includes('private chat'));assert.ok(!JSON.stringify(snapshot).includes('unsafe'));
 const restored=restoreRecovery({sakshRecovery:snapshot},1001);assert.equal(restored.sheets[0].sheet.header.supplier,'Test supplier');assert.equal(restored.sheets[0].sheet.unresolved,true);assert.equal(receivingPayload(restored.sheets[0].sheet,[],[]),null);
 assert.equal(restoreRecovery({sakshRecovery:snapshot},1000+8*86400000),null);
 assert.equal(recoverySnapshot([{id:id(6),purchaseSheet:{...d,status:'review'}}],id(6),1000).sheets.length,0);
 assert.equal(recoverySnapshot([{id:id(6),purchaseSheet:{...d,status:'complete'}}],id(6),1000).sheets.length,0);
});
test('tab identity survives refresh',()=>{const map=new Map(),s={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};assert.equal(tabRecoveryId(s,()=>id(1)),id(1));assert.equal(tabRecoveryId(s,()=>id(2)),id(1));});

import {reviewRecoveryKey,validReviewBackup} from '../src/lib/sakshPurchaseRecovery.mjs';
test('final review manifest references scoped encrypted backup without storing an action',()=>{
 let d=newWorkspace('receiveStock',id(4));d=patchHeader(d,'supplier','Test supplier');d=addRows(d,[newPurchaseRow(id(5),'Test item')]);
 const payload={version:2,receiveKey:'saksh-'+d.id,supplierName:'Test supplier',invoiceNumber:'INV-1',items:[{lineKey:id(5)}]};
 const scope=purchaseRecoveryKey(id(1),id(2),id(3));
 assert.ok(reviewRecoveryKey(scope,d.id).startsWith('saksh-review:'));
 assert.notEqual(reviewRecoveryKey(scope,d.id),reviewRecoveryKey(purchaseRecoveryKey(id(1),id(9),id(3)),d.id));
 assert.ok(validReviewBackup(payload,d.id));assert.equal(validReviewBackup({...payload,ingestionId:'unexpected'},d.id),false);
 const snap=recoverySnapshot([{id:id(6),purchaseSheet:{...d,status:'review'},receivingPayload:payload}],id(6),1000);
 assert.equal(snap.sheets[0].review,true);assert.equal(snap.sheets[0].sheet.unresolved,true);assert.equal(snap.sheets[0].receivingPayload,undefined);
 assert.equal(restoreRecovery({sakshRecovery:snap},1001).sheets[0].review,true);
});
import {localRecoveryEntries,restoreLocalEntries} from '../src/lib/sakshPurchaseRecovery.mjs';
import {newProductWorkspace,applyProductText} from '../src/lib/sakshProductWorkspace.mjs';
import {newCountWorkspace,applyCountText} from '../src/lib/sakshCountWorkspace.mjs';
import {newExtraSheet,extraText} from '../src/lib/sakshExtraSheets.mjs';
test('local sheets recover as non-executable verified drafts and transferred sheets are excluded',()=>{
 const p={id:id(70),name:'Synthetic item',active:true};
 let product=newProductWorkspace(id(71),id(72));product=applyProductText(product,'product name: Synthetic product',[],()=>id(73));
 let count=newCountWorkspace(id(74));count=applyCountText(count,'count: 4 x Synthetic item',[p],id(75));
 let pay=newExtraSheet('payroll',id(76),id(77),'2026-12-22');pay=extraText(pay,'employee: Synthetic employee',[],[]);
 const thread={id:id(78),title:'Counter',productSheet:product,countSheet:count,payrollSheet:pay};
 const entries=localRecoveryEntries([thread]);assert.equal(entries.length,3);
 const restored=restoreLocalEntries(entries);assert.ok(restored.every(e=>e.sheet.unresolved&&e.sheet.undo.length===0));
 assert.equal(restored.find(e=>e.view==='countSheet').sheet.rows[0].quantity,'4');
 assert.equal(localRecoveryEntries([{...thread,countImport:{},financeImport:{}}]).length,1);
 assert.equal(localRecoveryEntries([{...thread,productSheet:{...product,status:'submitted'}}]).some(e=>e.view==='productSheet'),false);
});

import {retireDraft,retiredDraftIds} from '../src/lib/sakshPurchaseRecovery.mjs';
test('bill and expense recovery contain only editable data and retired IDs are scoped',()=>{
 const bill={kind:'billing',id:id(80),status:'editing',revision:4,rows:[{query:'Synthetic A',quantity:3,price:99}],actions:['unsafe']};
 const expense={kind:'expense',id:id(81),status:'editing',revision:5,rows:[{categoryId:id(82),date:'2026-12-22',amount:'125.50',description:'Test rent',method:'CASH',reference:''}]};
 const entries=localRecoveryEntries([{id:id(83),billingRecovery:bill,expenseSheet:expense}]);
 assert.equal(entries.length,2);assert.deepEqual(entries[0].sheet.rows,[{query:'Synthetic A',quantity:3}]);
 assert.equal(restoreLocalEntries(entries)[1].sheet.unresolved,true);
 assert.equal(localRecoveryEntries([{id:id(83),expenseSheet:{...expense,status:'attempted'}}]).length,0);
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
 assert.ok(retireDraft(storage,'scope-a',bill.id,1000));
 assert.ok(retiredDraftIds(storage,'scope-a',1001).has(bill.id));
 assert.equal(retiredDraftIds(storage,'scope-b',1001).size,0);
 assert.equal(retiredDraftIds(storage,'scope-a',1000+8*86400000).size,0);
 assert.equal(retireDraft({getItem:()=>{throw Error('blocked');}},'scope-a',bill.id),false);
});

import {preferredRecoveredView} from '../src/lib/sakshPurchaseRecovery.mjs';
test('restore the selected saved workspace, never an arbitrary action view',()=>{
 const thread={id:id(90),view:'expenses',billingRecovery:{kind:'billing',id:id(91),status:'editing',revision:1,rows:[{query:'Synthetic A',quantity:2}]},expenseSheet:{kind:'expense',id:id(92),status:'editing',revision:1,rows:[{amount:'12',description:'Test'}]}};
 const snapshot=recoverySnapshot([thread],thread.id,1000);
 assert.equal(snapshot.activeView,'expenses');
 assert.equal(restoreRecovery({sakshRecovery:snapshot},1001).activeView,'expenses');
 assert.equal(preferredRecoveredView({...thread,view:'billing'},'expenses'),'expenses');
 assert.equal(preferredRecoveredView({...thread,view:'billing'},'payrollSheet'),'billing');
 assert.equal(preferredRecoveredView(thread,'checkout'),'expenses');
 assert.equal(restoreRecovery({sakshRecovery:{...snapshot,activeView:'checkout'}},1001).activeView,null);
});

test('interrupted expense commands recover only a warning, never the raw transcript',()=>{
 const pending=[{id:id(94),raw:'amount 987654; description Private pending speech'}];
 const thread={id:id(93),view:'expenses',expenseCommands:pending};
 const snap=recoverySnapshot([thread],thread.id,1000);
 assert.equal(snap.localSheets.length,1);
 assert.equal(snap.localSheets[0].sheet.interruptedCommands,true);
 assert.ok(!JSON.stringify(snap).includes('Private pending speech'));
 assert.ok(!JSON.stringify(snap).includes('987654'));
 const restored=restoreRecovery({sakshRecovery:snap},1001);
 assert.equal(restored.localSheets[0].sheet.unresolved,true);
 assert.equal(restored.localSheets[0].sheet.interruptedCommands,true);
 assert.equal(restored.localSheets[0].sheet.rows[0].amount,'');
 const applied={kind:'expense',id:id(95),status:'editing',revision:2,rows:[{amount:'600',description:'Test rent'}]};
 const saved=recoverySnapshot([{...thread,expenseSheet:applied,expenseCommands:[]}],thread.id,1002);
 assert.equal(saved.localSheets[0].sheet.rows[0].amount,'600');
 assert.equal(saved.localSheets[0].sheet.interruptedCommands,undefined);
 assert.equal(localRecoveryEntries([{...thread,expenseSheet:{...applied,status:'attempted'}}]).length,0);
});

test('retired draft markers expire independently on continuously used counters',()=>{
 const day=86400000,base=1000,map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
 const scope='scope-retirement-expiry',a=id(96),b=id(97),c=id(98);
 assert.equal(retireDraft(storage,scope,a,base),true);
 assert.equal(retireDraft(storage,scope,b,base+6*day),true);
 assert.deepEqual(JSON.parse(map.get(scope+':retired')),[{id:a,at:base},{id:b,at:base+6*day}]);
 assert.equal(retireDraft(storage,scope,c,base+8*day),true);
 assert.deepEqual([...retiredDraftIds(storage,scope,base+8*day)],[b,c]);
 assert.equal(retireDraft(storage,scope,b,base+9*day),true);
 assert.deepEqual([...retiredDraftIds(storage,scope,base+15*day)],[b,c]);
 assert.equal(retiredDraftIds(storage,scope,base+15*day+1).has(c),false);
 assert.equal(retiredDraftIds(storage,scope,base+15*day+1).has(b),true);
 assert.equal(retireDraft(storage,scope,id(99),NaN),false);
});
