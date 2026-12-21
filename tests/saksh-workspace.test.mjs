import test from 'node:test';import assert from 'node:assert/strict';
import {newWorkspace,applyPurchaseText,patchHeader,patchRow,missingFields,receivingPayload,pastePurchaseRows,addRows,rowAmount,undoWorkspace,isPurchaseStart} from '../src/lib/sakshWorkspace.mjs';
const p={id:'p1',name:'Synthetic Bottle A',active:true,unitsPerCase:12,mrp:150,barcode:'123',sizeMl:650};let serial=0;const id=()=>String(++serial);
test('purchase intents and incremental voice corrections',()=>{
 for(const s of ['I have purchased some stock','I want to upload a new purchase','new purchase','receive stock','let\'s do purchase'])assert.equal(isPurchaseStart(s),true);
 let d=newWorkspace('receiveStock',id());
 d=applyPurchaseText(d,'supplier: Test supplier',[p],id);d=applyPurchaseText(d,'invoice number: INV-1',[p],id);d=applyPurchaseText(d,'invoice date: 2026-12-21',[p],id);
 d=applyPurchaseText(d,'add five cases of Synthetic Bottle A, 12 bottles per case, at 1200 per case',[p],id);
 assert.equal(d.rows.length,1);assert.equal(d.rows[0].cases,'5');assert.equal(d.rows[0].price,'1200');
 d=applyPurchaseText(d,'no, make it seven cases',[p],id);assert.equal(d.rows[0].cases,'7');assert.equal(rowAmount(d.rows[0]),8400);
 assert.equal(undoWorkspace(d).rows[0].cases,'5');assert.deepEqual(missingFields(d,[p]),[]);
 const payload=receivingPayload(d,[p],[]);assert.equal(payload.items[0].quantity,84);assert.equal(payload.items[0].packResolution.state,'NEEDS_REVIEW');
 const before=d.rows;d=applyPurchaseText(d,'add 2 cases of Synthetic Bottle A with unknown terms',[p],id);assert.deepEqual(d.rows,before);
});
test('50 products via pasted rows, no guessed costs, no handoff for incomplete rows',()=>{
 let d=newWorkspace('receiveStock',id());
 const rows=pastePurchaseRows(Array.from({length:50},()=>['Synthetic Bottle A','2','12','1200'].join('\t')).join('\n'),[p],id);assert.equal(rows.length,50);
 d=addRows(d,rows);assert.equal(d.rows.length,50);assert.equal(receivingPayload(d,[p],[]),null);
 d=patchRow(d,d.rows[0].id,{price:''});assert.ok(missingFields(d,[p]).some(x=>x.includes('actual price')));
 assert.equal(pastePurchaseRows('broken data',[p],id),null);
});

import {acknowledgePurchaseInstruction,flagPurchaseInstruction} from '../src/lib/sakshWorkspace.mjs';
test('unclear speech blocks receiving, Hindi/Marathi limited corrections and explicit acknowledgement',()=>{
 let d=newWorkspace('receiveStock',id());
 for(const s of ['supplier: Test supplier','invoice number: INV-1','invoice date: 2026-12-21','add 5 cases of Synthetic Bottle A, at 1200 per case'])d=applyPurchaseText(d,s,[p],id);
 d=applyPurchaseText(d,'नहीं सात केस कर दो',[p],id);assert.equal(d.rows[0].cases,'7');
 d=applyPurchaseText(d,'नको ४ पेट्या करा',[p],id);assert.equal(d.rows[0].cases,'4');
 d=applyPurchaseText(d,'quantity 5 bottles',[p],id);assert.equal(d.rows[0].cases,'4');assert.equal(d.unresolved,true);assert.equal(receivingPayload(d,[p],[]),null);
 d=acknowledgePurchaseInstruction(d);assert.equal(d.unresolved,false);assert.ok(receivingPayload(d,[p],[]));
 d=flagPurchaseInstruction(d,'Incomplete speech');assert.equal(receivingPayload(d,[p],[]),null);
});
