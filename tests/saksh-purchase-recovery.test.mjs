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
