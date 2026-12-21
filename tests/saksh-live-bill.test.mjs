import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyLiveBill,reviseLiveBill,resolveLiveBill,chooseLiveBillProduct,isLiveBillInstruction,renewLiveVoiceDeadline,pendingVoiceCorrection} from '../src/lib/sakshLiveBill.mjs';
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

test('Hindi and Marathi billing prefixes, numeric scripts, units and corrections',()=>{
 let a=reviseLiveBill(emptyLiveBill(),'बिल बनाओ दो Tuborg कैन');
 assert.equal(a.status,'ready');assert.equal(a.rows[0].quantity,2);
 a=reviseLiveBill(a,'नहीं तीन कैन कर दो');
 assert.equal(a.rows[0].quantity,3);
 a=reviseLiveBill(a,'और एक जोड़ो');
 assert.equal(a.rows[0].quantity,4);
 a=reviseLiveBill(a,'एक कम करो');
 assert.equal(a.rows[0].quantity,3);
 assert.deepEqual(resolveLiveBill(a,catalog,a.revision),{ok:true,rows:[{query:'Tuborg Can',quantity:3}]});
 let b=reviseLiveBill(emptyLiveBill(),'दोन Tuborg कॅनचे बिल बनवा');
 assert.equal(b.status,'ready');assert.equal(b.rows[0].quantity,2);
 b=reviseLiveBill(b,'नको ३ कॅन करा');
 assert.equal(b.rows[0].quantity,3);
 b=reviseLiveBill(b,'आणखी एक');
 assert.equal(b.rows[0].quantity,4);
 b=reviseLiveBill(b,'एक कमी करा');
 assert.equal(b.rows[0].quantity,3);
 assert.equal(reviseLiveBill(b,'बिल रद्द करा').rows.length,0);
});
test('mixed language corrections, ambiguous units and catalogue selection fail safely',()=>{
 const a=reviseLiveBill(emptyLiveBill(),'bill for 2 Tuborg cans नहीं तीन कैन');
 assert.equal(a.status,'ready');assert.equal(a.rows[0].quantity,3);
 const b=reviseLiveBill(a,'नाही तीन बाटल्या');
 assert.equal(b.status,'clarify');assert.equal(b.rows[0].quantity,3);
 const transliterated=reviseLiveBill(emptyLiveBill(),'बिल बनाओ दो टुबॉर्ग कैन');
 assert.equal(resolveLiveBill(transliterated,catalog,transliterated.revision).ok,false);
 assert.equal(chooseLiveBillProduct(transliterated,0,'Tuborg Can',catalog,0),null);
 const chosen=chooseLiveBillProduct(transliterated,0,'Tuborg Can',catalog,transliterated.revision);
 assert.deepEqual(resolveLiveBill(chosen,catalog,chosen.revision),{ok:true,rows:[{query:'Tuborg Can',quantity:2}]});
 assert.equal(chooseLiveBillProduct(b,0,'Tuborg Can',catalog,b.revision),null);
});

test('default voice routing distinguishes explicit billing from general requests',()=>{
 for(const q of ['bill for 2 Tuborg cans','बिल बनाओ दो Tuborg कैन','दोन Tuborg कॅनचे बिल बनवा'])assert.equal(isLiveBillInstruction(q),true);
 for(const q of ['show dashboard','show inventory','confirm payment','add 2 Budweiser','cancel that'])assert.equal(isLiveBillInstruction(q),false);
 for(const q of ['no three cans','add 2 Budweiser','नहीं तीन कैन कर दो','बिल रद्द करा'])assert.equal(isLiveBillInstruction(q,true),true);
 assert.equal(isLiveBillInstruction('show inventory',true),false);
});
test('listening deadline renews after commands but never exceeds the hard limit',()=>{
 const s={hardUntil:1800000};
 assert.equal(renewLiveVoiceDeadline(s,0),300000);
 assert.equal(renewLiveVoiceDeadline(s,250000),550000);
 assert.equal(renewLiveVoiceDeadline(s,1750000),1800000);
});

test('explicit spoken corrections supersede pending work without guessing or automatic inference',()=>{
 assert.deepEqual(pendingVoiceCorrection('no, show inventory'),{kind:'review',text:'show inventory'});
 assert.deepEqual(pendingVoiceCorrection('cancel that'),{kind:'cancel'});
 assert.deepEqual(pendingVoiceCorrection('नहीं show dashboard'),{kind:'review',text:'show dashboard'});
 for(const q of ['show inventory','hello','three cans','cash','complete sale'])assert.equal(pendingVoiceCorrection(q),null);
 const bill=pendingVoiceCorrection('no 3 cans','2 Tuborg cans');
 assert.equal(bill.kind,'bill');assert.equal(bill.state.rows[0].quantity,3);
 const unknown=pendingVoiceCorrection('no 3 cans','two of the usual product');
 assert.equal(unknown.kind,'review');
 assert.equal(unknown.text,'AI bill: two of the usual product; correction: no 3 cans');
 assert.deepEqual(pendingVoiceCorrection('no 3 cans','x'.repeat(500)),{kind:'clarify'});
});

test('real catalogue shorthand resolves only a unique variant; duplicate names use explicit identifier',()=>{
 const products=[
 {id:'classic',active:true,name:'Tuborg Classic Premium Scotch beer CAN',barcode:'8906018945192',sizeMl:500,price:200},
 {id:'strong',active:true,name:'TUBORG STRONG PREMIUM CAN',barcode:'8906018940104',sizeMl:500,price:175},
 {id:'bottle',active:true,name:'Tuborg Classic Premium Scotch Beer',barcode:'8906018945093',sizeMl:650,price:255},
 {id:'k1',active:true,name:'KF ULTRA MAX STRONG BEER',barcode:'8905002030005',sizeMl:650,price:275},
 {id:'k2',active:true,name:'KF ULTRA MAX STRONG BEER',barcode:'8905002030012',sizeMl:330,price:195}
 ];
 let a=reviseLiveBill(emptyLiveBill(),'bill for two Tuborg Classic cans');
 a=reviseLiveBill(a,'no three cans');
 assert.deepEqual(resolveLiveBill(a,products,a.revision),{ok:true,rows:[{query:products[0].name,quantity:3}]});
 let b=reviseLiveBill(emptyLiveBill(),'bill for 2 Tuborg cans');
 assert.equal(resolveLiveBill(b,products,b.revision).ok,false);
 assert.equal(resolveLiveBill(reviseLiveBill(emptyLiveBill(),'bill for 2 Tuborg Classic 330 ml can'),products,1).ok,false);
 let c=reviseLiveBill(emptyLiveBill(),'bill for 2 Kingfisher Ultra Max Strong Beer');
 assert.equal(resolveLiveBill(c,products,c.revision).ok,false);
 const selected=chooseLiveBillProduct(c,0,products[4].barcode,products,c.revision);
 assert.deepEqual(resolveLiveBill(selected,products,selected.revision),{ok:true,rows:[{query:products[4].barcode,quantity:2}]});
});
