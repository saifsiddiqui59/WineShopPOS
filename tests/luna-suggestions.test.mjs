import {test} from 'node:test';import assert from 'node:assert/strict';import {suggestedPrompts,normalActivity,readNormalActivity,rememberNormalActivity} from '../src/lib/lunaSuggestions.mjs';
test('verified low stock and recent stock work change ranking',()=>{assert.deepEqual(suggestedPrompts({activity:'stock',catalogueKnown:true,productCount:3,lowCount:2}).slice(0,3).map(x=>x.id),['low','stock','count']);assert.ok(!suggestedPrompts({catalogueKnown:false,lowCount:2}).some(x=>x.id==='low'));});
test('existing recoverable drafts take priority',()=>{const p=suggestedPrompts({threads:[{id:'a'},{id:'b'}],activeId:'a',liveBills:{b:{status:'ready',rows:[{}]}},recovery:{sheets:[{threadId:'a',review:true},{threadId:'missing'}]},catalogueKnown:true,productCount:2});assert.deepEqual(p.slice(0,2).map(x=>[x.threadId,x.view]),[['b','billing'],['a','purchaseReview']]);assert.equal(p.length,4);assert.ok(!p[0].prompt);});
test('onboarding, sales, purchase, normal module activity',()=>{assert.equal(suggestedPrompts({catalogueKnown:true,productCount:0})[0].label,'Add my first product');assert.equal(suggestedPrompts({recentSale:true})[0].id,'billing');assert.equal(suggestedPrompts({recentPurchase:true})[0].id,'purchase');assert.equal(normalActivity('/purchasing/receive'),'purchase');assert.equal(normalActivity('/owner'),null);assert.equal(normalActivity('/saksh'),null);});

test('normal activity survives a layout remount without leaking across users or shops',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
 assert.equal(rememberNormalActivity(storage,'u','s','/inventory'), 'stock');
 assert.equal(readNormalActivity(storage,'u','s'),'stock');
 assert.equal(rememberNormalActivity(storage,'u','s','/saksh'),null);
 assert.equal(readNormalActivity(storage,'u','s'),'stock');
 assert.equal(readNormalActivity(storage,'other','s'),null);
 assert.equal(readNormalActivity(storage,'u','other'),null);
 assert.equal(readNormalActivity(storage,null,'s'),null);
 assert.equal(rememberNormalActivity(storage,null,'s','/pos'),null);
 assert.equal(suggestedPrompts({activity:readNormalActivity(storage,'u','s'),catalogueKnown:true,productCount:1}).some(p=>p.id==='count'),true);
 assert.equal(map.size,1);assert.deepEqual([...map.values()],['stock']);
});
