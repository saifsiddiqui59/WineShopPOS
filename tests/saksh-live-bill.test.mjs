import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyLiveBill,reviseLiveBill,resolveLiveBill,chooseLiveBillProduct,keepPreviousLiveBill,matchingLiveProducts,isLiveBillInstruction,renewLiveVoiceDeadline,pendingVoiceCorrection,previewLiveBill,counterBillInstruction,isLiveBillUndo,recordLiveBillEdit,undoLiveBill,removeLiveBillRow,liveBillSummary,reviewLiveBillSpeech,isCounterSmallTalk} from '../src/lib/sakshLiveBill.mjs';
import * as liveBillModule from '../src/lib/sakshLiveBill.mjs';
const localBillPriceReply=(...args)=>liveBillModule.localBillPriceReply?.(...args);
import {billingAliasKey,readBillingAliases,setBillingAlias,prepareBillCatalogue,matchBillProducts,suggestBillProducts} from '../src/lib/sakshBillDraft.mjs';
test('explicit aliases cannot shadow exact catalogue products or barcodes and are scoped to user and shop',()=>{
 const p={id:'1',active:true,name:'Tuborg Classic CAN',barcode:'123',sizeMl:500},q={id:'2',active:true,name:'Tuborg Strong CAN',barcode:'456',sizeMl:500};
 assert.deepEqual(setBillingAlias([], 'Tuborg',p,[p,q]),[{name:'tuborg',productId:'1'}]);
 for(const name of ['Tuborg Strong CAN','456','can','checkout'])assert.equal(setBillingAlias([],name,p,[p,q]),null);
 assert.notEqual(billingAliasKey('u','s1'),billingAliasKey('u','s2'));
 const m=new Map([[billingAliasKey('u','s1'),JSON.stringify([{name:'tuborg',productId:'1'}])]]);const store={getItem:key=>m.get(key)};
 assert.equal(readBillingAliases(store,billingAliasKey('u','s1')).length,1);assert.deepEqual(readBillingAliases(store,billingAliasKey('u','s2')),[]);
});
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
 assert.deepEqual(resolveLiveBill(c,products,c.revision),{ok:true,rows:[{query:products[3].barcode,quantity:2}]});
 const selected=chooseLiveBillProduct(c,0,products[4].barcode,products,c.revision);
 assert.deepEqual(resolveLiveBill(selected,products,selected.revision),{ok:true,rows:[{query:products[4].barcode,quantity:2}]});
});

test('short names are explicit account-local aliases, with unique brand fallback and correction context',()=>{
 const products=[
 {id:'classic',active:true,name:'Tuborg Classic Premium Scotch beer CAN',barcode:'8906018945192',sizeMl:500,price:200},
 {id:'strong',active:true,name:'Tuborg Strong Premium Can',barcode:'8906018940104',sizeMl:500,price:175},
 {id:'corona',active:true,name:'Corona Extra Premium Beer',barcode:'9999',sizeMl:330,price:215}
 ];
 const a=reviseLiveBill(emptyLiveBill(),'bill for two Tuborg');
 assert.equal(resolveLiveBill(a,products,a.revision).ok,false);
 const aliases=[{name:'tuborg',productId:'classic'}];
 assert.deepEqual(resolveLiveBill(a,products,a.revision,aliases),{ok:true,rows:[{query:products[0].name,quantity:2}]});
 const corrected=reviseLiveBill(a,'no three cans',products,aliases);
 assert.deepEqual(resolveLiveBill(corrected,products,corrected.revision,aliases),{ok:true,rows:[{query:products[0].name,quantity:3}]});
 const specific=reviseLiveBill(emptyLiveBill(),'bill for 2 Tuborg Strong can');
 assert.equal(resolveLiveBill(specific,products,specific.revision,aliases).rows[0].query,products[1].name);
 assert.equal(resolveLiveBill(a,products.map(p=>p.id==='classic'?{...p,active:false}:p),a.revision,aliases).ok,false);
 const unique=reviseLiveBill(emptyLiveBill(),'bill for 2 Corona');
 assert.equal(resolveLiveBill(unique,products,unique.revision).rows[0].query,products[2].name);
});

test('partial speech previews are immutable, never resolve a transaction, and revise only the latest quantity',()=>{
 const p={id:'p',active:true,name:'Tuborg Classic Premium Scotch beer CAN',barcode:'123',sizeMl:500},q={id:'q',active:true,name:'Tuborg Strong Premium CAN',barcode:'456',sizeMl:500};
 const products=[p,q],aliases=[{name:'tuborg',productId:'p'}];
 const original=reviseLiveBill(emptyLiveBill(),'bill for 2 Tuborg');
 const before=JSON.stringify(original);
 assert.equal(previewLiveBill(original,'no three',products,aliases).rows[0].quantity,3);
 assert.equal(previewLiveBill(original,'no four cans',products,aliases).rows[0].quantity,4);
 assert.equal(JSON.stringify(original),before);
 assert.equal(previewLiveBill(original,'confirm payment',products,aliases),null);
 assert.equal(previewLiveBill(original,'no',products,aliases),null);
 assert.equal(previewLiveBill(original,'bill for 2 Tuborg cans',products,aliases).rows[0].ambiguous,true);
});

test('catalogue index is reused for the same snapshot and rebuilt for updated prices or active state',()=>{
 const p={id:'a',active:true,name:'Tuborg Classic CAN',barcode:'123',sizeMl:500,price:200};
 const list=[p];assert.equal(prepareBillCatalogue(list),prepareBillCatalogue(list));
 assert.equal(matchBillProducts('Tuborg',list)[0],p);
 const updated=[{...p,price:210}];assert.notEqual(prepareBillCatalogue(list),prepareBillCatalogue(updated));
 assert.equal(matchBillProducts('Tuborg',updated)[0].price,210);
 assert.equal(matchBillProducts('Tuborg',[{...p,active:false}]).length,0);
});

test('counter short phrases add locally only in billing mode and correction sets quantity',()=>{
 const p={id:'a',active:true,name:'Tuborg Classic CAN',barcode:'123',sizeMl:500},q={id:'b',active:true,name:'Budweiser Magnum CAN',barcode:'456',sizeMl:500},products=[p,q],aliases=[{name:'tuborg',productId:'a'}];
 let s=emptyLiveBill();
 assert.equal(counterBillInstruction('two Tuborg',s,products,aliases,false),'two Tuborg');
 const take=raw=>{s=reviseLiveBill(s,counterBillInstruction(raw,s,products,aliases,true),products,aliases);};
 take('two Tuborg');take('no three cans');take('two Magnum');
 assert.deepEqual(s.rows,[{quantity:3,query:'Tuborg'},{quantity:2,query:'Magnum'}]);
 take('one Tuborg and two Magnum');
 assert.deepEqual(s.rows,[{quantity:4,query:'Tuborg'},{quantity:4,query:'Magnum'}]);
 assert.equal(counterBillInstruction('two customers',s,products,aliases,true),'two customers');
 assert.equal(counterBillInstruction('confirm payment',s,products,aliases,true),'confirm payment');
});
test('pronunciation candidates require selection and never silently substitute sizes or variants',()=>{
 const p={id:'a',active:true,name:'Tuborg Classic CAN',barcode:'123',sizeMl:500},q={id:'b',active:true,name:'Tuborg Strong CAN',barcode:'456',sizeMl:500},products=[p,q];
 assert.deepEqual(suggestBillProducts('Tubrog classic can',products),[p]);
 assert.deepEqual(suggestBillProducts('Tuborg clasxic 330 ml',products),[]);
 assert.deepEqual(suggestBillProducts('Tuborg strong bottle',products),[]);
 assert.deepEqual(suggestBillProducts('Tuborg strong 550 ml',products),[]);
 const s=reviseLiveBill(emptyLiveBill(),'bill for two Tubrog Classic can');
 assert.equal(resolveLiveBill(s,products,s.revision).ok,false);
 const selected=chooseLiveBillProduct(s,0,p.name,products,s.revision);
 assert.equal(resolveLiveBill(selected,products,selected.revision).ok,true);
});
test('synthetic indexed catalogue performance sample: 1000 mixed lookups against 5000 items',t=>{
 const products=Array.from({length:5000},(_,i)=>({id:String(i),active:true,name:'Fixture brand'+i+' Classic CAN',barcode:String(8000000000000+i),sizeMl:500,price:100+i%50}));
 const cold=performance.now();prepareBillCatalogue(products);const buildMs=performance.now()-cold;
 const durations=[];
 for(let i=0;i<1000;i++){const n=i*37%5000,begin=performance.now();const found=matchBillProducts(i%2?'brand'+n:products[n].barcode,products);durations.push(performance.now()-begin);assert.equal(found[0]?.id,String(n));}
 durations.sort((a,b)=>a-b);
 t.diagnostic('synthetic catalog 5000 items; build '+buildMs.toFixed(2)+' ms; lookup median '+durations[500].toFixed(3)+' ms; p95 '+durations[950].toFixed(3)+' ms');
});

test('compound counter speech applies corrections and additions in one revision',()=>{
 const products=[
 {id:'a',active:true,name:'Tuborg Classic CAN',barcode:'123',sizeMl:500},
 {id:'b',active:true,name:'Budweiser Magnum CAN',barcode:'456',sizeMl:500},
 {id:'c',active:true,name:'Kingfisher Ultra CAN',barcode:'789',sizeMl:500}
 ],aliases=[{name:'tuborg',productId:'a'}];
 const empty=emptyLiveBill();
 const take=(state,raw)=>reviseLiveBill(state,counterBillInstruction(raw,state,products,aliases,true),products,aliases);
 const s=take(empty,'Two Tuborg, no three, and add two Magnum');
 assert.equal(s.status,'ready');assert.equal(s.revision,1);
 assert.deepEqual(s.rows,[{quantity:3,query:'Tuborg'},{quantity:2,query:'Magnum'}]);
 const corrected=take(s,'Remove one Magnum and add two KF');
 assert.equal(corrected.status,'ready');assert.equal(corrected.revision,2);
 assert.deepEqual(corrected.rows.map(r=>r.quantity),[3,1,2]);
 const extra=take(corrected,'One more Tuborg');
 assert.equal(extra.rows[0].quantity,4);
 const hindi=take(extra,'Tuborg तीन कर दो');
 assert.equal(hindi.rows[0].quantity,3);
 const marathi=take(hindi,'आणखी दोन Tuborg');
 assert.equal(marathi.rows[0].quantity,5);
 const mixed=take(marathi,'नहीं चार Tuborg कर दो और add one Magnum');
 assert.equal(mixed.status,'ready');assert.deepEqual(mixed.rows.map(r=>r.quantity),[4,2,2]);
 assert.deepEqual(previewLiveBill(empty,counterBillInstruction('Two Tuborg, no three, and add two Magnum',empty,products,aliases,true),products,aliases).rows.map(r=>r.quantity),[3,2]);
 assert.deepEqual(empty.rows,[]);
 assert.equal(isLiveBillInstruction(counterBillInstruction('Two Tuborg, no three',empty,products,aliases,false)),false);
});
test('compound draft corrections are atomic if a clause is ambiguous, invalid, or unrelated',()=>{
 const products=[{id:'a',active:true,name:'Tuborg CAN'},{id:'b',active:true,name:'Magnum CAN'}];
 const original=reviseLiveBill(emptyLiveBill(),'bill for 2 Tuborg and 2 Magnum',products);
 for(const text of ['remove one Tuborg and add 999 Magnum','remove one Tuborg and no three cans','remove one Tuborg and add two UnknownBrand','remove one Tuborg and cancel draft']){
   const next=reviseLiveBill(original,text,products);
   assert.equal(next.status,'clarify',text);assert.deepEqual(next.rows,original.rows,text);
   assert.equal(resolveLiveBill(next,products,next.revision).ok,false);
 }
 const preserved=reviseLiveBill(original,'no three Tuborg, make it four Tuborg',products);
 assert.equal(preserved.rows[0].quantity,4);
 assert.equal(preserved.revision,original.revision+1);
});

test('ordinary conjunctions remain part of catalogue names in compound voice billing',()=>{
 const products=[{id:'a',name:'Fixture Black and White',active:true},{id:'b',name:'Fixture Magnum',active:true},{id:'c',name:'Fixture Red और Blue',active:true},{id:'d',name:'Fixture Green आणि Gold',active:true}];
 const take=(state,raw)=>reviseLiveBill(state,counterBillInstruction(raw,state,products,[],true),products);
 let draft=take(emptyLiveBill(),'two Fixture Black and White');
 assert.equal(draft.status,'ready');assert.deepEqual(draft.rows,[{quantity:2,query:'Fixture Black and White'}]);
 draft=take(draft,'add one Fixture Red और Blue and two Fixture Magnum');
 assert.equal(draft.status,'ready');assert.deepEqual(draft.rows.map(r=>r.quantity),[2,1,2]);
 draft=take(draft,'one Fixture Green आणि Gold');
 assert.equal(draft.status,'ready');assert.equal(draft.rows.at(-1).query,'Fixture Green आणि Gold');
 assert.equal(resolveLiveBill(draft,products,draft.revision).ok,true);
 const explicit=reviseLiveBill(emptyLiveBill(),'bill for 2 Fixture Black and White and 3 Fixture Magnum',products);
 assert.deepEqual(explicit.rows,[{quantity:2,query:'Fixture Black and White'},{quantity:3,query:'Fixture Magnum'}]);
 const invalid=take(draft,'remove one Fixture Magnum and add 999 Fixture Black and White');
 assert.equal(invalid.status,'clarify');assert.deepEqual(invalid.rows,draft.rows);
});

test('short brand corrections use the draft context but new additions require independent resolution',()=>{
 const classic={id:'classic',active:true,name:'Tuborg Classic CAN',barcode:'123',sizeMl:500};
 const strong={id:'strong',active:true,name:'Tuborg Strong CAN',barcode:'456',sizeMl:500};
 const magnum={id:'magnum',active:true,name:'Budweiser Magnum CAN',barcode:'789',sizeMl:500};
 const products=[classic,strong,magnum];
 const start=reviseLiveBill(emptyLiveBill(),'bill for two Tuborg Classic and one Magnum',products);
 const corrected=reviseLiveBill(start,'no three Tuborg',products);
 assert.equal(corrected.status,'ready');
 assert.deepEqual(corrected.rows.map(x=>x.quantity),[3,1]);
 const removed=reviseLiveBill(corrected,'remove one Tuborg',products);
 assert.deepEqual(removed.rows.map(x=>x.quantity),[2,1]);
 const addition=reviseLiveBill(corrected,'add one Tuborg',products);
 assert.equal(addition.rows.length,3);
 assert.equal(resolveLiveBill(addition,products,addition.revision).ok,false);
 const both=reviseLiveBill(start,'add one Tuborg Strong',products);
 const ambiguous=reviseLiveBill(both,'no three Tuborg',products);
 assert.equal(ambiguous.status,'clarify');assert.deepEqual(ambiguous.rows,both.rows);
 const unresolved=reviseLiveBill(emptyLiveBill(),'bill for two Tuborg cans',products);
 const unsafe=reviseLiveBill(unresolved,'no three Tuborg Classic',products);
 assert.equal(unsafe.status,'clarify');assert.deepEqual(unsafe.rows,unresolved.rows);
});
test('catalogue fixtures without IDs cannot conflate unrelated products',()=>{
 const products=[{active:true,name:'Tuborg Classic CAN'},{active:true,name:'Budweiser Magnum CAN'}];
 const start=reviseLiveBill(emptyLiveBill(),'bill for two Tuborg',products);
 const next=reviseLiveBill(start,'add one Magnum',products);
 assert.equal(next.rows.length,2);
 assert.equal(reviseLiveBill(start,'no three Magnum',products).status,'clarify');
});

test('Hindi and Marathi product transcripts suggest only catalogue-matching variants',()=>{
 const classic={id:'a',active:true,name:'Tuborg Classic CAN',barcode:'123',sizeMl:500};
 const strong={id:'b',active:true,name:'Tuborg Strong CAN',barcode:'456',sizeMl:500};
 const bottle={id:'c',active:true,name:'Tuborg Classic',barcode:'789',sizeMl:650};
 const magnum={id:'d',active:true,name:'Budweiser Magnum CAN',barcode:'987',sizeMl:500};
 const products=[classic,strong,bottle,magnum];
 assert.deepEqual(suggestBillProducts('टुबॉर्ग',products).map(p=>p.id),['a','b','c']);
 assert.deepEqual(suggestBillProducts('ट्यूबोर्ग क्लासिक कॅन',products),[classic]);
 assert.deepEqual(suggestBillProducts('टुबॉर्ग क्लॅसिक बाटली',products),[bottle]);
 assert.deepEqual(suggestBillProducts('बडवाइज़र मैग्नम 500 ml',products),[magnum]);
 assert.deepEqual(suggestBillProducts('बडवाइज़र मैग्नम ५०० एमएल',products),[magnum]);
 assert.deepEqual(suggestBillProducts('बडवाइज़र मैग्नम 500एमएल',products),[magnum]);
 assert.deepEqual(suggestBillProducts('टुबॉर्ग क्लॅसिक ६५०मिलीलिटर',products),[bottle]);
 assert.deepEqual(suggestBillProducts('टुबॉर्ग क्लासिक ५००मिलीलीटर कॅन',products),[classic]);
 assert.deepEqual(suggestBillProducts('टुबॉर्ग क्लासिक ६५०एमएल कॅन',products),[]);
 assert.deepEqual(matchBillProducts('टुबॉर्ग क्लासिक ५००एमएल कॅन',products),[]);
 assert.deepEqual(suggestBillProducts('टुबॉर्ग strong 650 ml',products),[]);
 assert.deepEqual(suggestBillProducts('टुबॉर्ग unknown',products),[]);
 assert.deepEqual(suggestBillProducts('क्लासिक कॅन',products),[]);
 assert.deepEqual(matchBillProducts('टुबॉर्ग क्लासिक कॅन',products),[]);
 const start=emptyLiveBill();
 const command=counterBillInstruction('दोन टुबॉर्ग क्लासिक कॅन',start,products,[],true);
 assert.equal(isLiveBillInstruction(command),true);
 const draft=reviseLiveBill(start,command,products);
 assert.equal(draft.rows[0].quantity,2);
 assert.equal(resolveLiveBill(draft,products,draft.revision).ok,false);
 const alias=setBillingAlias([],'टुबॉर्ग क्लासिक कॅन',classic,products);
 assert.deepEqual(matchBillProducts('टुबॉर्ग क्लासिक कॅन',products,alias),[classic]);
 assert.deepEqual(suggestBillProducts('टुबॉर्ग क्लासिक कॅन',products,alias),[]);
 assert.deepEqual(suggestBillProducts('टुबॉर्ग क्लासिक कॅन',[{...classic,active:false},strong,bottle]),[]);
});

test('explicitly keeping an unclear bill preserves rows and all existing confirmation guards',()=>{
 const products=[{id:'a',name:'Tuborg Classic CAN',active:true},{id:'b',name:'Tuborg Strong CAN',active:true}];
 const draft=reviseLiveBill(emptyLiveBill(),'bill for 2 Tuborg Classic and 1 Tuborg Strong',products);
 const unclear=reviseLiveBill(draft,'no three Tuborg',products);
 assert.equal(unclear.status,'clarify');
 assert.equal(keepPreviousLiveBill(unclear,draft.revision),null);
 const kept=keepPreviousLiveBill({...unclear,recovered:true},unclear.revision);
 assert.deepEqual(kept.rows,draft.rows);
 assert.equal(kept.status,'ready');assert.equal(kept.recovered,true);
 assert.equal(keepPreviousLiveBill(kept,kept.revision),null);
 const ambiguous=reviseLiveBill(emptyLiveBill(),'bill for 2 Tuborg',products);
 const blocked={...ambiguous,status:'clarify'};
 const keptAmbiguous=keepPreviousLiveBill(blocked,blocked.revision);
 assert.equal(resolveLiveBill(keptAmbiguous,products,keptAmbiguous.revision).ok,false);
 assert.equal(keepPreviousLiveBill({...emptyLiveBill(),status:'clarify'},0),null);
});

test('live billing preserves exact SKU identifiers before spoken normalization',()=>{
 const a={id:'a',active:true,name:'Fixture Product',sku:'CANS-500',sizeMl:500};
 const b={id:'b',active:true,name:'Fixture Product',sku:'CAN-500',sizeMl:650};
 const products=[a,b];
 assert.deepEqual(matchingLiveProducts('CANS-500',products),[a]);
 assert.deepEqual(matchingLiveProducts('cans-500',products),[a]);
 assert.deepEqual(matchingLiveProducts('CAN-500',products),[b]);
 const draft=reviseLiveBill(emptyLiveBill(),'bill for 2 Fixture Product',products);
 assert.equal(resolveLiveBill(draft,products,draft.revision).ok,false);
 const selected=chooseLiveBillProduct(draft,0,a.sku,products,draft.revision);
 assert.ok(selected);
 assert.deepEqual(resolveLiveBill(selected,products,selected.revision),{ok:true,rows:[{query:a.sku,quantity:2}]});
 const duplicates=[...products,{id:'c',name:'Other fixture',sku:a.sku,active:true}];
 assert.equal(matchingLiveProducts(a.sku,duplicates).length,2);
 assert.equal(resolveLiveBill(selected,duplicates,selected.revision).ok,false);
});

test('remembered Hindi and Marathi pack names resolve consistently without conflicting aliases',()=>{
 const classic={id:'classic',active:true,name:'Tuborg Classic CAN',barcode:'123',sizeMl:500};
 const strong={id:'strong',active:true,name:'Tuborg Strong CAN',barcode:'456',sizeMl:500};
 const products=[classic,strong];
 const raw='टुबॉर्ग क्लासिक कॅन';
 const aliases=setBillingAlias([],raw,classic,products);
 assert.equal(aliases.length,1);
 assert.deepEqual(matchingLiveProducts(raw,products,aliases),[classic]);
 assert.deepEqual(matchingLiveProducts('टुबॉर्ग क्लासिक कैन',products,aliases),[classic]);
 assert.deepEqual(matchingLiveProducts('टुबॉर्ग क्लासिक can',products,aliases),[classic]);
 const state=reviseLiveBill(emptyLiveBill(),'बिल बनाओ दोन '+raw,products,aliases);
 assert.equal(resolveLiveBill(state,products,state.revision,aliases).ok,true);
 assert.deepEqual(setBillingAlias(aliases,'टुबॉर्ग क्लासिक कैन',classic,products),aliases);
 assert.equal(setBillingAlias(aliases,'टुबॉर्ग क्लासिक कैन',strong,products),null);
 assert.equal(setBillingAlias([],'कॅन',classic,products),null);
 assert.equal(setBillingAlias([],'Tuborg Classic कॅन',strong,products),null);
 const conflicting=[...aliases,{name:'टुबॉर्ग क्लासिक can',productId:strong.id}];
 assert.deepEqual(matchingLiveProducts(raw,products,conflicting),[]);
 assert.deepEqual(matchingLiveProducts(raw,[{...classic,active:false},strong],aliases),[]);
 assert.deepEqual(matchBillProducts('Tuborg Classic कॅन',products,[{name:'tuborg classic कॅन',productId:strong.id}]),[classic]);
});

test('mixed English and local-script brand descriptors preserve variant and volume requirements',()=>{
 const classic={id:'a',active:true,name:'Tuborg Classic CAN',sizeMl:500};
 const strong={id:'b',active:true,name:'Tuborg Strong CAN',sizeMl:500};
 const bottle={id:'c',active:true,name:'Tuborg Classic',sizeMl:650};
 const kf={id:'d',active:true,name:'Kingfisher Ultra Max Strong Beer',sizeMl:650};
 const magnum={id:'e',active:true,name:'Budweiser Magnum CAN',sizeMl:500};
 const products=[classic,strong,bottle,kf,magnum];
 assert.deepEqual(suggestBillProducts('Tuborg क्लासिक कॅन',products),[classic]);
 assert.deepEqual(suggestBillProducts('Tuborg क्लॅसिक ६५०एमएल',products),[bottle]);
 assert.deepEqual(suggestBillProducts('Kingfisher अल्ट्रा मॅक्स 650मिलीलिटर',products),[kf]);
 assert.deepEqual(suggestBillProducts('Budweiser Magnum ५०० ml',products),[magnum]);
 assert.deepEqual(suggestBillProducts('Tuborg स्ट्रॉंग 650एमएल',products),[]);
 assert.deepEqual(suggestBillProducts('Classic कॅन',products),[]);
 assert.deepEqual(suggestBillProducts('Strong ५०० एमएल',products),[]);
 assert.deepEqual(suggestBillProducts('Unknown क्लासिक कॅन',products),[]);
 assert.deepEqual(suggestBillProducts('Tuborg Classic',products),[]);
 assert.deepEqual(matchingLiveProducts('Tuborg क्लासिक कॅन',products),[]);
 const empty=emptyLiveBill();
 const command=counterBillInstruction('दोन Tuborg क्लासिक कॅन',empty,products,[],true);
 assert.equal(isLiveBillInstruction(command),true);
 const draft=reviseLiveBill(empty,command,products);
 assert.equal(draft.rows[0].quantity,2);
 assert.equal(resolveLiveBill(draft,products,draft.revision).ok,false);
});

test('fixed Magnum bottle size cutoff uses current catalogue volumes and preserves variant ambiguity',()=>{
 const small={id:'s',active:true,name:'Budweiser Magnum Bottle',sizeMl:330,barcode:'33001',price:100};
 const large={id:'l',active:true,name:'Budweiser Magnum Bottle',sizeMl:650,barcode:'65001',price:180};
 const products=[large,small];
 for(const phrase of ['choti Magnum','small Magnum','chhoti magnum bottle','Magnum छोटी','लहान Magnum'])assert.deepEqual(matchingLiveProducts(phrase,products),[small],phrase);
 for(const phrase of ['badi Magnum','big Magnum','large Magnum bottle','Magnum मोठी'])assert.deepEqual(matchingLiveProducts(phrase,products),[large],phrase);
 assert.deepEqual(matchingLiveProducts('Magnum 330 ml',products),[small]);
 assert.deepEqual(matchingLiveProducts('Magnum 650ml',products),[large]);
 assert.deepEqual(matchingLiveProducts('Magnum',products),[large]);
 assert.deepEqual(matchingLiveProducts('Magnum',products,[{name:'magnum',productId:small.id}]),[large]);
 assert.deepEqual(matchingLiveProducts('Magnum 330',products),[small]);
 assert.deepEqual(matchingLiveProducts('Magnum 650',products),[large]);
 assert.deepEqual(matchingLiveProducts('Magnum 500',products),[]);
 assert.equal(matchBillProducts('Magnum',products).length,2);
 assert.deepEqual(matchingLiveProducts('Magnum',products,[{name:'magnum',productId:large.id}]),[large]);
 assert.deepEqual(matchingLiveProducts('choti Magnum',products,[{name:'magnum',productId:large.id}]),[small]);
 assert.deepEqual(matchingLiveProducts('small mganum',products),[]);
 assert.deepEqual(suggestBillProducts('small mganum',products),[small]);
 assert.deepEqual(suggestBillProducts('छोटी मॅग्नम',products),[small]);
 assert.deepEqual(matchingLiveProducts('small large Magnum',products),[]);
 assert.deepEqual(matchingLiveProducts('small Magnum',[large]),[]);
 const boundary={...small,id:'m',sizeMl:500,barcode:'50001'};
 assert.deepEqual(matchingLiveProducts('small Magnum',[...products,boundary]),[small]);
 assert.deepEqual(matchingLiveProducts('large Magnum',[...products,boundary]),[large,boundary]);
 assert.deepEqual(matchingLiveProducts('large Magnum',[small,boundary]),[boundary]);
 assert.deepEqual(matchingLiveProducts('Magnum',[small,boundary]),[boundary]);
 assert.deepEqual(matchingLiveProducts('Magnum 500',[small,boundary]),[boundary]);
 assert.deepEqual(matchingLiveProducts('Magnum',[...products,boundary]),[large,boundary]);
 assert.deepEqual(matchingLiveProducts('small Magnum',[boundary,large]),[]);
 assert.deepEqual(matchingLiveProducts('large Magnum',[boundary,large]),[boundary,large]);
 const mini={...small,id:'mini',sizeMl:180,barcode:'18001'};
 assert.deepEqual(matchingLiveProducts('small Magnum',[mini,small]),[mini,small]);
 assert.deepEqual(matchingLiveProducts('large Magnum',[mini,small]),[]);
 assert.deepEqual(matchingLiveProducts('Magnum',[mini,small]),[mini,small]);
 assert.deepEqual(matchingLiveProducts('Magnum',[small]),[small]);
 assert.equal(matchingLiveProducts('Magnum',[small,{...large,name:'Budweiser Magnum CAN'}]).length,2);
 assert.deepEqual(matchingLiveProducts('small Magnum',[{...small,name:'Budweiser Magnum CAN'},{...large,name:'Budweiser Magnum CAN'}]),[]);
 const ambiguous=reviseLiveBill(emptyLiveBill(),'bill for two small Magnum',[mini,small]);
 assert.equal(resolveLiveBill(ambiguous,[mini,small],ambiguous.revision).ok,false);
 const atBoundary=reviseLiveBill(emptyLiveBill(),'bill for two badi Magnum',[small,boundary]);
 assert.deepEqual(resolveLiveBill(atBoundary,[small,boundary],atBoundary.revision),{ok:true,rows:[{query:boundary.barcode,quantity:2}]});
 assert.deepEqual(matchingLiveProducts('small Magnum',[small,{...large,name:'Budweiser Magnum CAN'}]),[]);
 assert.deepEqual(matchingLiveProducts('Magnum 500 ml',products),[]);
 const command=counterBillInstruction('two choti Magnum and one badi Magnum',emptyLiveBill(),products,[],true);
 const bill=reviseLiveBill(emptyLiveBill(),command,products);
 assert.equal(bill.status,'ready');
 assert.deepEqual(resolveLiveBill(bill,products,bill.revision),{ok:true,rows:[{query:small.barcode,quantity:2},{query:large.barcode,quantity:1}]});
 const correction=reviseLiveBill(bill,'no three choti Magnum',products);
 assert.deepEqual(correction.rows.map(r=>r.quantity),[3,1]);
 const typo=reviseLiveBill(emptyLiveBill(),counterBillInstruction('two small mganum',emptyLiveBill(),products,[],true),products);
 assert.equal(typo.rows[0].quantity,2);
 assert.equal(resolveLiveBill(typo,products,typo.revision).ok,false);
 const selected=chooseLiveBillProduct(typo,0,small.barcode,products,typo.revision);
 assert.equal(resolveLiveBill(selected,products,selected.revision).ok,true);
});

test('spoken default large and bare volume distinguish quantity from size in compound commands',()=>{
 const small={id:'s',name:'Fixture Magnum Bottle',barcode:'33001',active:true,sizeMl:330};
 const large={id:'l',name:'Fixture Magnum Bottle',barcode:'65001',active:true,sizeMl:650};
 const products=[small,large];
 const draft=reviseLiveBill(emptyLiveBill(),counterBillInstruction('two Magnum and one Magnum 330',emptyLiveBill(),products,[],true),products);
 assert.deepEqual(resolveLiveBill(draft,products,draft.revision),{ok:true,rows:[{query:large.barcode,quantity:2},{query:small.barcode,quantity:1}]});
 const corrected=reviseLiveBill(draft,'no three Magnum',products);
 assert.deepEqual(corrected.rows.map(r=>r.quantity),[3,1]);
 const explicit=reviseLiveBill(corrected,'no four Magnum 330',products);
 assert.deepEqual(explicit.rows.map(r=>r.quantity),[3,4]);
});

test('undo restores the previous uncommitted edit, including a compound edit and row removal',()=>{
 const products=[{id:'a',name:'Fixture Alpha',active:true},{id:'b',name:'Fixture Beta',active:true}];
 const empty=emptyLiveBill(),initial=recordLiveBillEdit(empty,reviseLiveBill(empty,'bill for 2 Fixture Alpha and 1 Fixture Beta',products));
 const changed=recordLiveBillEdit(initial,reviseLiveBill(initial,'no three Fixture Alpha and add two Fixture Beta',products));
 assert.deepEqual(changed.rows.map(r=>r.quantity),[3,3]);
 const removed=recordLiveBillEdit(changed,removeLiveBillRow(changed,1,changed.revision));
 assert.equal(removed.rows.length,1);assert.equal(removeLiveBillRow(removed,0,changed.revision),null);
 const back=undoLiveBill(removed,removed.revision);
 assert.deepEqual(back.rows,changed.rows);assert.equal(back.revision,removed.revision+1);
 assert.deepEqual(undoLiveBill(back,back.revision).rows,initial.rows);
 assert.equal(undoLiveBill(back,removed.revision),null);
 assert.equal(undoLiveBill(empty,0),null);assert.equal(isLiveBillUndo('undo that'),true);
 assert.equal(isLiveBillUndo('undo that and checkout'),false);
 assert.equal(isLiveBillInstruction('undo that',false),false);
 assert.equal(isLiveBillInstruction('undo that',true),true);
 const one=recordLiveBillEdit(empty,reviseLiveBill(empty,'bill for 1 Fixture Alpha',products));
 const zero=recordLiveBillEdit(one,removeLiveBillRow(one,0,one.revision));
 assert.equal(zero.rows.length,0);assert.deepEqual(undoLiveBill(zero,zero.revision).rows,one.rows);
 const restored=recordLiveBillEdit({...one,recovered:true},removeLiveBillRow(one,0,one.revision));
 assert.equal(undoLiveBill(restored,restored.revision).recovered,true);
 let many=one;for(let i=0;i<15;i++)many=recordLiveBillEdit(many,reviseLiveBill(many,'add one Fixture Alpha',products));
 assert.equal(many.undoHistory.length,10);
});
test('live total is calculated in paise and aggregates stock across duplicate rows',()=>{
 const a={id:'a',name:'Fixture Alpha',active:true,price:12.35},b={id:'b',name:'Fixture Beta',active:true,price:7.1};
 const products=[a,b],state={rows:[{query:'Fixture Alpha',quantity:2},{query:'Fixture Alpha',quantity:1},{query:'Fixture Beta',quantity:2}]};
 const summary=liveBillSummary(state,products,[],id=>id==='a'?2:10);
 assert.equal(summary.totalPaise,5125);assert.equal(summary.units,5);assert.equal(summary.shortStock,1);
 const pending=liveBillSummary({rows:[...state.rows,{query:'Unknown',quantity:1}]},products,[],()=>null);
 assert.equal(pending.totalPaise,null);assert.equal(pending.subtotalPaise,5125);assert.equal(pending.unresolved,1);assert.equal(pending.unknownStock,2);
 assert.equal(liveBillSummary(state,[a,{...b,price:0}]).totalPaise,null);
});
test('speech confidence and competing transcripts require explicit review, not an automatic alternative',()=>{
 const products=[{id:'a',name:'Fixture Alpha',active:true},{id:'b',name:'Fixture Beta',active:true}];
 const state=reviseLiveBill(emptyLiveBill(),'bill for 2 Fixture Alpha',products);
 const options=(a,b)=>[{transcript:a,confidence:.8},{transcript:b,confidence:.75}];
 assert.equal(reviewLiveBillSpeech(state,options('no three Fixture Alpha','no four Fixture Alpha'),products,[],true).choices.length,2);
 assert.equal(reviewLiveBillSpeech(state,options('no three Fixture Alpha','no 3 Fixture Alpha'),products,[],true),null);
 assert.equal(reviewLiveBillSpeech(state,[{transcript:'no three Fixture Alpha',confidence:.3}],products,[],true).choices.length,1);
 assert.equal(reviewLiveBillSpeech(state,[{transcript:'no three Fixture Alpha',confidence:0}],products,[],true),null);
 assert.equal(reviewLiveBillSpeech(state,options('unrecognized phrase','add one Fixture Beta'),products,[],true).choices.length,1);
 assert.equal(reviewLiveBillSpeech(state,options('unrecognized phrase','add one Fixture Beta'),products,[],false),null);
 assert.deepEqual(state.rows,[{query:'Fixture Alpha',quantity:2}]);
});
test('suggestion cache stays scoped to immutable catalogue and alias snapshots',()=>{
 const a={id:'a',name:'Fixture Magnum',active:true},products=[a],aliases=[];
 const first=suggestBillProducts('Mganum',products,aliases);assert.deepEqual(first,[a]);
 first.length=0;assert.deepEqual(suggestBillProducts('Mganum',products,aliases),[a]);
 assert.deepEqual(suggestBillProducts('Mganum',[{...a,active:false}],aliases),[]);
 assert.deepEqual(suggestBillProducts('Mganum',products,[{name:'mganum',productId:a.id}]),[]);
});

test('same-name bottle default is not blocked by a matching can in the actual catalogue shape',()=>{
 const small={id:'s',active:true,name:'Budweiser Magnum Strong Beer',sizeMl:330,barcode:'33001'};
 const large={...small,id:'l',sizeMl:650,barcode:'65001'};
 const can={...small,id:'c',name:'Budweiser Magnum Strong Beer Can',sizeMl:500,barcode:'50001'};
 const products=[small,can,large];
 for(const phrase of ['Magnum','Budweiser Magnum','Magnum bottle','badi Magnum'])assert.deepEqual(matchingLiveProducts(phrase,products),[large],phrase);
 for(const phrase of ['lahan Magnum','choti Magnum','small Magnum','Magnum 330','Magnum 330 ml'])assert.deepEqual(matchingLiveProducts(phrase,products),[small],phrase);
 for(const phrase of ['Magnum 500','Magnum 500ml','Magnum can'])assert.deepEqual(matchingLiveProducts(phrase,products),[can],phrase);
 for(const phrase of ['Magnum 650','Magnum 650ml'])assert.deepEqual(matchingLiveProducts(phrase,products),[large],phrase);
 assert.deepEqual(suggestBillProducts('small mganum',products),[small]);
 assert.deepEqual(suggestBillProducts('छोटी मॅग्नम',products),[small]);
 assert.equal(matchBillProducts('Magnum',products).length,3);
 const unrelated={...can,id:'other',name:'Budweiser Magnum Classic Can'};
 assert.equal(matchingLiveProducts('Magnum',[...products,unrelated]).length,4);
 assert.deepEqual(matchingLiveProducts('lahan Magnum',[...products,unrelated]),[]);
 const sameVolume={...can,id:'c2',sizeMl:650,barcode:'65002'};
 assert.equal(matchingLiveProducts('Magnum 650',[...products,sameVolume]).length,2);
 assert.deepEqual(matchingLiveProducts('Magnum',products,[{name:'magnum',productId:can.id}]),[large]);
 const draft=reviseLiveBill(emptyLiveBill(),counterBillInstruction('two Magnum and one Magnum 500 and two lahan Magnum',emptyLiveBill(),products,[],true),products);
 assert.deepEqual(resolveLiveBill(draft,products,draft.revision),{ok:true,rows:[{query:large.barcode,quantity:2},{query:can.name,quantity:1},{query:small.barcode,quantity:2}]});
 const corrected=reviseLiveBill(draft,'no three Magnum',products);
 assert.deepEqual(corrected.rows.map(r=>r.quantity),[3,1,2]);
});


test('explicit named corrections support multi-product command billing without changing the cart',()=>{
 const products=[
  {id:'a',active:true,name:'Fixture Alpha Can',barcode:'111',sizeMl:500},
  {id:'b',active:true,name:'Fixture Beta Bottle',barcode:'222',sizeMl:650},
  {id:'c',active:true,name:'Fixture Gamma Can',barcode:'333',sizeMl:500}
 ];
 const base=reviseLiveBill(emptyLiveBill(),'bill for 2 Fixture Alpha and 3 Fixture Beta',products);
 assert.equal(base.status,'ready');
 assert.deepEqual(base.rows.map(r=>r.quantity),[2,3]);
 for(const phrase of ['set Fixture Alpha to four','change Fixture Beta to 1','remove all Fixture Alpha','replace Fixture Alpha with Fixture Gamma']){
  assert.equal(isLiveBillInstruction(phrase,true),true,phrase);
  assert.equal(isLiveBillInstruction(phrase,false),false,phrase);
 }
 const set=reviseLiveBill(base,'set Fixture Alpha to four',products);
 assert.deepEqual(set.rows.map(r=>r.quantity),[4,3]);
 const remove=reviseLiveBill(set,'remove all Fixture Beta',products);
 assert.deepEqual(remove.rows.map(r=>r.quantity),[4]);
 const swapped=reviseLiveBill(base,'replace Fixture Alpha with Fixture Gamma',products);
 assert.deepEqual(resolveLiveBill(swapped,products,swapped.revision),{ok:true,rows:[{query:products[1].name,quantity:3},{query:products[2].name,quantity:2}]});
 const merged=reviseLiveBill(base,'replace Fixture Alpha with Fixture Beta',products);
 assert.deepEqual(resolveLiveBill(merged,products,merged.revision),{ok:true,rows:[{query:products[1].name,quantity:5}]});
 assert.deepEqual(base.rows.map(r=>r.quantity),[2,3]);
 const compound=reviseLiveBill(base,'set Fixture Alpha to four and remove all Fixture Beta',products);
 assert.equal(compound.revision,base.revision+1);
 assert.deepEqual(compound.rows.map(r=>r.quantity),[4]);
 const invalid=reviseLiveBill(base,'set Fixture Alpha to four and replace Fixture Beta with Unknown',products);
 assert.equal(invalid.status,'clarify');
 assert.deepEqual(invalid.rows,base.rows);
 for(const phrase of ['set Fixture to 3','set Fixture Alpha to 101','remove all Fixture','replace Fixture with Fixture Gamma','replace Fixture Alpha with Fixture','replace Fixture Alpha with Unknown','replace Fixture Alpha with confirm payment']){
  const next=reviseLiveBill(base,phrase,products);
  assert.equal(next.status,'clarify',phrase);
  assert.deepEqual(next.rows,base.rows,phrase);
  assert.equal(resolveLiveBill(next,products,next.revision).ok,false,phrase);
 }
 assert.deepEqual(reviseLiveBill(base,'change Fixture Alpha to zero',products).rows,[base.rows[1]]);
 assert.equal(reviseLiveBill(base,'set it to three',products).status,'clarify');
});

test('counter chatter is exact and never swallows an order or stock problem',()=>{
 for(const phrase of ['okay','Yes!','thank you','what is the price of this?','how much is it','कितना हुआ?','हो','ठीक आहे','kiti jhale'])assert.equal(isCounterSmallTalk(phrase),true,phrase);
 for(const phrase of ['okay add two Tuborg','yes two Tuborg','no stock','no three cans','okay, cancel draft','what is the price of two Tuborg','actually Kingfisher','हो दोन Tuborg','what is the price of this and add two','checkout','no',''])assert.equal(isCounterSmallTalk(phrase),false,phrase);
});

test('repeated standalone counter order requires clarification rather than doubling the existing line',()=>{
 const products=[{id:'a',active:true,name:'Fixture Tuborg Can',barcode:'123',sizeMl:500},{id:'b',active:true,name:'Fixture Magnum Bottle',barcode:'456',sizeMl:650}];
 const aliases=[{name:'tuborg',productId:'a'}];
 const take=(state,raw)=>reviseLiveBill(state,counterBillInstruction(raw,state,products,aliases,true),products,aliases);
 const initial=take(emptyLiveBill(),'two Tuborg');
 const repeated=take(initial,'two Fixture Tuborg Can');
 assert.equal(repeated.status,'clarify');
 assert.deepEqual(repeated.rows,[{quantity:2,query:'Tuborg'}]);
 assert.equal(resolveLiveBill(repeated,products,repeated.revision,aliases).ok,false);
 const kept=keepPreviousLiveBill(repeated,repeated.revision);
 assert.equal(kept.status,'ready');
 assert.deepEqual(kept.rows,[{quantity:2,query:'Tuborg'}]);
 const more=take(repeated,'add two Tuborg');
 assert.equal(more.status,'ready');
 assert.deepEqual(more.rows,[{quantity:4,query:'Tuborg'}]);
 const other=take(initial,'two Fixture Magnum Bottle');
 assert.equal(other.status,'ready');
 assert.deepEqual(other.rows.map(row=>row.quantity),[2,2]);
 const different=take(initial,'one Tuborg');
 assert.equal(different.status,'ready');
 assert.deepEqual(different.rows,[{quantity:3,query:'Tuborg'}]);
});

test('named unavailable-product conversation holds the draft and requests an explicit removal or replacement',()=>{
 const products=[{id:'a',active:true,name:'Fixture Alpha Can',barcode:'123',sizeMl:500},{id:'b',active:true,name:'Fixture Beta Bottle',barcode:'456',sizeMl:650},{id:'c',active:true,name:'Fixture Gamma Can',barcode:'789',sizeMl:500}];
 const base=reviseLiveBill(emptyLiveBill(),'bill for two Fixture Alpha and one Fixture Beta',products);
 for(const phrase of ['Fixture Alpha is out of stock','Fixture Alpha is not available','Fixture Alpha नहीं है','Fixture Alpha नाही','Fixture Alpha nahi hai']){
   const command=counterBillInstruction(phrase,base,products,[],true);
   assert.equal(isLiveBillInstruction(command,true),true,phrase);
   assert.equal(isLiveBillInstruction(command,false),false,phrase);
   const held=reviseLiveBill(base,command,products);
   assert.equal(held.status,'clarify',phrase);
   assert.deepEqual(held.rows,base.rows,phrase);
   assert.match(held.notice,/remove all Fixture Alpha/i,phrase);
   assert.match(held.notice,/replace Fixture Alpha with/i,phrase);
   assert.equal(resolveLiveBill(held,products,held.revision).ok,false,phrase);
   const replaced=reviseLiveBill(held,'replace Fixture Alpha with Fixture Gamma',products);
   assert.equal(replaced.status,'ready');
   assert.deepEqual(replaced.rows.map(row=>row.quantity),[1,2]);
 }
 const unknown=reviseLiveBill(base,'Fixture Unknown is out of stock',products);
 assert.equal(unknown.status,'clarify');
 assert.deepEqual(unknown.rows,base.rows);
 assert.doesNotMatch(unknown.notice,/remove all Fixture Unknown/i);
 assert.equal(isLiveBillInstruction('is Fixture Alpha available',true),false);
});

test('local price queries distinguish bill total, a unique item, and ambiguous product without editing the draft',()=>{
 const products=[{id:'a',active:true,name:'Fixture Alpha Can',barcode:'123',price:12.35,sizeMl:500},{id:'b',active:true,name:'Fixture Beta Bottle',barcode:'456',price:100,sizeMl:650}];
 const draft=reviseLiveBill(emptyLiveBill(),'bill for two Fixture Alpha and one Fixture Beta',products);
 const before=JSON.stringify(draft);
 for(const phrase of ['what is the total','कितना हुआ','किती झाले'])assert.equal(localBillPriceReply(phrase,draft,products),'Draft total: ₹124.70.',phrase);
 for(const phrase of ['what is the price of Fixture Alpha','Fixture Alpha कितने का है','Fixture Alpha किंमत किती'])assert.equal(localBillPriceReply(phrase,draft,products),'Fixture Alpha Can: ₹12.35 each.',phrase);
 assert.equal(localBillPriceReply('how much is it',draft,products),'Which product? Say its exact name, or ask for the bill total.');
 assert.equal(localBillPriceReply('how much is it',reviseLiveBill(emptyLiveBill(),'bill for two Fixture Alpha',products),products),'Fixture Alpha Can: ₹12.35 each.');
 assert.equal(localBillPriceReply('what is the price of Fixture Unknown',draft,products),'Price not verified. Say the exact product name and size.');
 assert.equal(localBillPriceReply('what is the total',draft,[products[0],{...products[1],price:null}]),'Total not verified. Check all draft products and prices.');
 assert.equal(localBillPriceReply('what is the total', {...draft,status:'clarify'},products),'Review the draft before requesting its total.');
 assert.equal(localBillPriceReply('what is the price of Fixture Alpha',draft,products,[],false),'Catalogue not ready. Check prices after it loads.');
 for(const phrase of ['what is the price of Fixture Alpha and add two Fixture Beta','how much is it and checkout','yes','add two Fixture Alpha','what is the price of Fixture Alpha; remove one'])assert.equal(localBillPriceReply(phrase,draft,products),null,phrase);
 assert.equal(JSON.stringify(draft),before);
});

test('local stock enquiries distinguish missing stock, zero, stale snapshot and exact products without editing a bill',()=>{
 const products=[{id:'a',active:true,name:'Fixture Alpha Can',barcode:'123',price:100,sizeMl:500},{id:'b',active:true,name:'Fixture Beta Bottle',barcode:'456',price:200,sizeMl:650},{id:'c',active:true,name:'Fixture Gamma Bottle',barcode:'789',price:150,sizeMl:650}];
 const draft=reviseLiveBill(emptyLiveBill(),'bill for two Fixture Alpha and one Fixture Beta',products);
 const before=JSON.stringify(draft),stock={a:12,b:0};
 const ask=(phrase,inventory=stock,sync='LIVE',ready=true,state=draft)=>liveBillModule.localBillStockReply?.(phrase,state,products,[],inventory,sync,ready);
 for(const phrase of ['is Fixture Alpha available','how many Fixture Alpha are in stock','stock of Fixture Alpha','Fixture Alpha स्टॉक में है','Fixture Alpha स्टॉकमध्ये आहे'])assert.equal(ask(phrase),'Fixture Alpha Can: 12 units in the current stock snapshot.',phrase);
 assert.equal(ask('is Fixture Beta available'),'Fixture Beta Bottle: 0 units in the current stock snapshot.');
 assert.equal(ask('is Fixture Gamma available'),'Fixture Gamma Bottle: stock not verified.');
 assert.equal(ask('is Fixture Alpha available',stock,'DEGRADED'),'Fixture Alpha Can: 12 units in the current stock snapshot. Live sync is not confirmed.');
 assert.equal(ask('is Fixture Alpha available',{a:null}),'Fixture Alpha Can: stock not verified.');
 assert.equal(ask('is Fixture Unknown available'),'Stock not verified. Say the exact product name and size.');
 assert.equal(ask('is it available'),'Which product? Say its exact name.');
 assert.equal(ask('is it available',stock,'LIVE',true,reviseLiveBill(emptyLiveBill(),'bill for two Fixture Alpha',products)),'Fixture Alpha Can: 12 units in the current stock snapshot.');
 assert.equal(ask('is Fixture Alpha available',stock,'LIVE',false),'Catalogue not ready. Check stock after it loads.');
 for(const phrase of ['Fixture Alpha is not available','is Fixture Alpha not available','is Fixture Alpha available and add two Fixture Beta','stock of Fixture Alpha; remove one','is it available and checkout','what is the price of Fixture Alpha','yes'])assert.equal(ask(phrase),null,phrase);
 assert.equal(JSON.stringify(draft),before);
});

const counterCatalogue=[['corona','Corona Extra Premium Beer','Corona',330],['tuborg','Tuborg Strong Premium Beer CAN','Tuborg',500],['carlsberg','Carlsberg Elephant Strong Beer','Carlsberg',650],['monk','Old Monk Rum','Old Monk',180],['challenge','Royal Challenge Whisky','Royal Challenge',750],['stag','Royal Stag Whisky','Royal Stag',750],['magic','Magic Moments Vodka','Magic Moments',180],['sula','Sula Red Wine','Sula',750],['heineken','Heineken Lager Beer','Heineken',330]]
 .map(([id,name,brand,sizeMl])=>({id,name,brand,sizeMl,active:true,price:100,sku:'S-'+id,barcode:'B-'+id}));
const speakOrder=(raw,state=emptyLiveBill())=>{
 const next=reviseLiveBill(state,counterBillInstruction(raw,state,counterCatalogue,[],true),counterCatalogue);
 return {next,lines:next.rows.map(r=>{
   const found=matchingLiveProducts(r.query,counterCatalogue);
   return r.quantity+' '+(found.length===1?found[0].id:'choose '+suggestBillProducts(r.query,counterCatalogue).map(p=>p.id).join('/'));
 })};
};
test('Speak accepts the polite words people use around a quantity and product',()=>{
 for(const [raw,want] of [
   ['two Corona please',['2 corona']],['Give me two Corona.',['2 corona']],['I want two Corona',['2 corona']],['can I get two Corona please',['2 corona']],['please give me one Royal Challenge',['1 challenge']],["I'll take three Tuborg",['3 tuborg']],['I would like two bottles of Corona',['2 corona']],['give me a Corona',['1 corona']],
   ['दो Corona देना',['2 corona']],['भैया मुझे दो Corona चाहिए',['2 corona']],['मला दोन Corona पाहिजे',['2 corona']],['दोन Corona द्या',['2 corona']],['do corona dena bhaiya',['2 corona']],['ek old monk de do',['1 monk']],['एक Corona दो',['1 corona']],
   ['give me two Corona and three Tuborg please',['2 corona','3 tuborg']],['दो Corona देना और एक Old Monk देना',['2 corona','1 monk']],['two Corona please and one Old Monk',['2 corona','1 monk']],
 ]){const {next,lines}=speakOrder(raw);assert.equal(next.status,'ready',raw+': '+next.notice);assert.deepEqual(lines,want,raw);}
});
test('Speak ignores talk that only looks like an order',()=>{
 for(const raw of ['yesterday I had two Corona at the party','कल हमने दो Corona पी थी','put six Tuborg in the fridge','फ्रिज में दस Tuborg रख दो','we need two Corona for the fridge','मुझे दो Corona नहीं चाहिए','दो Corona मत देना','I do not want two Corona please',"I don't want two Corona",'दो Corona चाहिए क्या','can I get two Corona tomorrow','दो करोना वायरस देना','please','देना','give me two','मुझे दो सौ रुपये देना','Corona please','two hundred rupees please','मला दोन Corona नको','mujhe do corona nahi chahiye','do corona mat dena','दो नहीं चाहिए','नहीं चाहिए','I want no Corona please','please do not give me two Corona']){
   const {next}=speakOrder(raw);assert.equal(next.rows.length,0,raw+' '+JSON.stringify(next.rows));
   for(const first of ['one Royal Stag','two Corona','one Corona and one Old Monk']){
     const start=speakOrder(first).next,kept=speakOrder(raw,start).next;
     assert.deepEqual(kept.rows,start.rows,first+' / '+raw);
   }
 }
});
test('polite words are only removed from billing instructions',()=>{
 for(const raw of ['give me the bill','give me checkout','I need to go','मुझे बिल देना'])assert.equal(counterBillInstruction(raw,emptyLiveBill(),counterCatalogue,[],true),raw);
 assert.equal(counterBillInstruction('two Corona please',emptyLiveBill(),counterCatalogue,[],false),'two Corona please');
});
test('polite words do not change what a correction means',()=>{
 const start=speakOrder('two Corona').next;
 for(const [raw,want] of [['add two more please',['4 corona']],['make it three please',['3 corona']],['no, three please',['3 corona']],['नहीं तीन देना',['3 corona']],['एक और देना',['3 corona']],['तीन कर दो',['3 corona']],['5 kar do',['5 corona']],['चार Corona कर दो',['4 corona']],['दो और Corona देना',['4 corona']],['remove one Corona please',['1 corona']],['give me one Old Monk',['2 corona','1 monk']],['एक Old Monk देना',['2 corona','1 monk']]])
   assert.deepEqual(speakOrder(raw,start).lines,want,raw);
 const repeat=speakOrder('two Corona please',start).next;
 assert.equal(repeat.status,'clarify');assert.deepEqual(repeat.rows,start.rows);
});
test('any brand spoken in Hindi script is offered by sound and never chosen automatically',()=>{
 for(const [raw,want] of [['दो कोरोना देना',['2 choose corona']],['मला दोन करोना पाहिजे',['2 choose corona']],['एक ओल्ड मंक देना',['1 choose monk']],['एक रॉयल चैलेंज',['1 choose challenge']],['एक रॉयल स्टैग देना',['1 choose stag']],['तीन टुबोर्ग कैन देना',['3 choose tuborg']],['दो मैजिक मोमेंट्स देना',['2 choose magic']],['एक सुला वाइन देना',['1 choose sula']],['दो हेनेकेन देना',['2 choose heineken']],['एक कार्ल्सबर्ग स्ट्रॉन्ग देना',['1 choose carlsberg']],['एक रॉयल देना',['1 choose challenge/stag']]])
   assert.deepEqual(speakOrder(raw).lines,want,raw);
 for(const raw of ['करोना वायरस','रोज़ का','पानी','सोडा','कोरोना मैजिक'])assert.deepEqual(suggestBillProducts(raw,counterCatalogue),[],raw);
 const draft=speakOrder('दो कोरोना देना').next,alias=setBillingAlias([],draft.rows[0].query,counterCatalogue[0],counterCatalogue);
 assert.deepEqual(matchingLiveProducts('कोरोना',counterCatalogue,alias).map(p=>p.id),['corona']);
});
// Spellings that two speech models really wrote for computer-spoken Hindi orders.
const heardCatalogue=[...counterCatalogue,...['Kingfisher Strong Beer','Budweiser Magnum Beer','Blenders Pride Whisky',"McDowell's No.1 Whisky",'Johnnie Walker Red Label','Smirnoff Vodka','Signature Rare Whisky','Bacardi White Rum','Chivas Regal 12','Tuborg Classic Beer'].map(name=>[name,name,'',750])].map(p=>Array.isArray(p)?{id:p[0],active:true,name:p[1],brand:p[2],sizeMl:p[3]}:p);
const heard=raw=>{const start=emptyLiveBill(),next=reviseLiveBill(start,counterBillInstruction(raw,start,heardCatalogue,[],true),heardCatalogue);return next.rows.map(r=>[r.quantity,matchingLiveProducts(r.query,heardCatalogue).length,...suggestBillProducts(r.query,heardCatalogue).map(p=>p.name.split(' ')[0])]);};
test('brands the microphone split or misspelled are offered, never chosen',()=>{
 for(const [raw,want] of [['दो को रोना देना',[2,0,'Corona']],['मुझे चार किंग फिशर चाहिए',[4,0,'Kingfisher']],['दो बरवाईजर दे दो',[2,0,'Budweiser']],['एक blender sprike देना',[1,0,'Blenders']],['भाईया दो रॉल्स टैक देना',[2,0,'Royal']],['दो मैकटॉवेज देना',[2,0,"McDowell's"]],['one johnny walker please',[1,0,'Johnnie']],['एक स्मिरनॉफ़ दीना',[1,0,'Smirnoff']],['दो सिगनेचर देदो',[2,0,'Signature']],['दो बका डी देना',[2,0,'Bacardi']],['एक शिवास रीगल देना',[1,0,'Chivas']],['छः काल्स बर्ग देना',[6,0,'Carlsberg']],['तीन तबोर कैन',[3,0,'Tuborg']]])
   assert.deepEqual(heard(raw),[want],raw);
});
test('counter talk that is not an order offers no product',()=>{
 for(const raw of ['दो मिनट रुको','एक मिनट','एक काम करो','दो सौ रुपये दे दो','चार बजे आना','एक ग्लास पानी देना','तीन लोग बाहर खड़े हैं','दो दिन बाद आऊंगा','एक बात बताओ','दो कुर्सी इधर लाओ','एक चाय देना','एक पेटी','दो बार फोन किया','two minutes please','two hundred rupees','three people are waiting','one glass of water','one bag please'])assert.deepEqual(heard(raw),[],raw);
});
test('a brand with a word that is not part of its name is not treated as an order',()=>{
 for(const raw of ['two Blenders Pride tomorrow','two Blenders Pride now','दो Blenders Pride नहीं','दो ब्लेंडर्स प्राइड नहीं','दो किंग फिशर नहीं चाहिए','two Johnnie Walker later','two Johnnie Walker not','दो जॉनी वॉकर मत देना','one Magic Moments return','six Kingfisher in the fridge'])assert.deepEqual(heard(raw),[],raw);
});
