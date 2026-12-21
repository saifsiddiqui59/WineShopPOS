import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyLiveBill,reviseLiveBill,resolveLiveBill} from '../src/lib/sakshLiveBill.mjs';
const bill=()=>reviseLiveBill(emptyLiveBill(),'bill for 2 Tuborg cans');
const catalog=[{active:true,name:'Tuborg Can'},{active:true,name:'Budweiser'},{active:true,name:'Kingfisher'}];
test('correction overwrites quantity, not adds; same utterance also works',()=>{
 const a=bill();
 assert.equal(reviseLiveBill(a,'no, make it 3').rows[0].quantity,3);
 const c=reviseLiveBill(a,'no 3 cans');
 assert.equal(c.rows[0].quantity,3);assert.equal(c.revision,a.revision+1);
 assert.equal(reviseLiveBill(emptyLiveBill(),'bill for two Tuborg cans no three cans').rows[0].quantity,3);
});
test('add, remove, replace and cancel affect only the draft',()=>{
 let a=reviseLiveBill(bill(),'add one more');assert.equal(a.rows[0].quantity,3);
 a=reviseLiveBill(a,'remove one');assert.equal(a.rows[0].quantity,2);
 a=reviseLiveBill(a,'actually Kingfisher');assert.equal(a.rows[0].query,'Kingfisher');
 a=reviseLiveBill(a,'add 2 Budweiser');assert.equal(a.rows.length,2);
 assert.equal(reviseLiveBill(a,'cancel that').rows.length,0);
});
test('ambiguous corrections and unrecognized speech block review',()=>{
 const a=reviseLiveBill(bill(),'add 2 Budweiser');
 const b=reviseLiveBill(a,'no three');
 assert.equal(b.status,'clarify');assert.deepEqual(b.rows,a.rows);
 assert.equal(resolveLiveBill(b,catalog,b.revision).ok,false);
 assert.equal(reviseLiveBill(a,'confirm payment').status,'clarify');
 assert.equal(reviseLiveBill(a,'no 999 Tuborg cans').status,'clarify');
});
test('stale snapshots cannot be reviewed and catalog matching is unique',()=>{
 const a=bill(),b=reviseLiveBill(a,'no 3 cans');
 assert.equal(resolveLiveBill(b,catalog,a.revision).ok,false);
 assert.deepEqual(resolveLiveBill(b,catalog,b.revision),{ok:true,rows:[{query:'Tuborg Can',quantity:3}]});
 assert.equal(resolveLiveBill(b,[...catalog,{active:true,name:'Tuborg Cans'}],b.revision).ok,false);
 assert.equal(resolveLiveBill(b,[],b.revision).ok,false);
});

test('unit mismatch cannot silently change a different pack type',()=>{
 const a=bill();const b=reviseLiveBill(a,'no 3 bottles');assert.equal(b.status,'clarify');assert.equal(b.rows[0].quantity,2);
});
