import test from 'node:test';
import assert from 'node:assert/strict';
import {parseBillDraft,formatBillDraft,resolveBillDraft} from '../src/lib/sakshBillDraft.mjs';
const p={id:'p',name:'Product A',active:true,price:100};
test('multi-line draft round trips and rejects unsafe quantities',()=>{
  const rows=parseBillDraft('prepare bill: 2 x Product A; 1 x Product B');
  assert.deepEqual(rows,[{quantity:2,query:'Product A'},{quantity:1,query:'Product B'}]);
  assert.deepEqual(parseBillDraft(formatBillDraft(rows)),rows);
  for(const s of ['0 x Product A','101 x Product A','-1 x Product A','1.5 x Product A','Product A','2 x '])assert.equal(parseBillDraft(s),null);
});
test('duplicates combine and existing cart stock is checked atomically',()=>{
  const rows=parseBillDraft('2 x Product A; 3 x Product A');
  assert.equal(resolveBillDraft(rows,[p],[{product:p,quantity:1}],()=>5,()=>false).ok,false);
  const good=resolveBillDraft(rows,[p],[],()=>5,()=>false);
  assert.equal(good.ok,true);assert.equal(good.rows[0].quantity,5);
});
test('missing/ambiguous matches and bad prices fail closed',()=>{
  const rows=parseBillDraft('1 x Product A');
  assert.equal(resolveBillDraft(rows,[],[],()=>9,()=>false).ok,false);
  assert.equal(resolveBillDraft(rows,[p,{...p,id:'p2'}],[],()=>9,()=>false).ok,false);
  assert.equal(resolveBillDraft(rows,[{...p,price:0}],[],()=>9,()=>false).ok,false);
});
