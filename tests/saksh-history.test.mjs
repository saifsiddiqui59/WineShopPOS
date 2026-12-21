import test from 'node:test';import assert from 'node:assert/strict';
import {historyKey,loadHistory,saveHistory,clearHistory} from '../src/lib/sakshHistory.mjs';
function storage(){const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};}
test('scoped opt-in history restores only inert transcripts',()=>{
 const s=storage(),key=historyKey('u1','shop1');
 assert.equal(loadHistory(s,key),null);
 const threads=[{id:'a',title:'Counter',pending:true,edit:{text:'x'},purchaseImport:{id:'secret'},turns:[{id:'1',role:'Saksh',message:'2 x A',kind:'billDraft',rows:[{quantity:2}],draftStatus:'ready',token:'never-save'}]}];
 assert.equal(saveHistory(s,key,threads,'a',1000),true);
 const r=loadHistory(s,key,1001);assert.equal(r.activeId,'a');assert.equal(r.threads[0].pending,false);assert.equal(r.threads[0].turns[0].kind,'archived');assert.equal(r.threads[0].turns[0].rows,undefined);assert.equal(r.threads[0].purchaseImport,undefined);assert.equal(s.getItem(key).includes('never-save'),false);
 assert.equal(loadHistory(s,historyKey('u2','shop1'),1001),null);assert.equal(loadHistory(s,historyKey('u1','shop2'),1001),null);
 assert.equal(clearHistory(s,key),true);assert.equal(loadHistory(s,key,1001),null);
});
test('history expires after seven days',()=>{const s=storage(),k=historyKey('u','s');saveHistory(s,k,[{id:'a',turns:[]}],'a',1);assert.equal(loadHistory(s,k,8*86400000),null);});
