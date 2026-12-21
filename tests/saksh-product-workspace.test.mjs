import test from 'node:test';import assert from 'node:assert/strict';
import {newProductWorkspace,isProductStart,applyProductText,productDraftIssues,pasteProductRows,acknowledgeProductInstruction} from '../src/lib/sakshProductWorkspace.mjs';
let i=0;const id=()=>String(++i);const categories=[{id:'beer',name:'Beer',active:true}];
test('add products opens sheet, voice fields and corrections are draft-only',()=>{
 for(const s of ["lets add products","let's add a product","I want to add new products","bulk product import","add product","create multiple products"])assert.equal(isProductStart(s),true);
 for(const s of ["add 2 bottles","add stock","delete products","show products"])assert.equal(isProductStart(s),false);
 let d=newProductWorkspace(id(),id());
 d=applyProductText(d,'add product: Synthetic Example; size: 650; category: Beer; purchase price: 100; MRP: 150; selling price: 140',categories,id);
 assert.equal(d.rows.length,1);assert.equal(d.rows[0].productName,'Synthetic Example');assert.equal(d.rows[0].categoryId,'beer');assert.deepEqual(productDraftIssues(d,[],categories),[]);
 d=applyProductText(d,'no, selling price is 145',categories,id);assert.equal(d.rows[0].sellingPrice,'145');
 d=applyProductText(d,'row 1, price is 146',categories,id);assert.equal(d.rows[0].sellingPrice,'146');
 const rows=d.rows;d=applyProductText(d,'size: 500; opening stock: 30',categories,id);assert.deepEqual(d.rows,rows);assert.equal(d.unresolved,true);
 d=acknowledgeProductInstruction(d);assert.ok(productDraftIssues(d,[{name:'Synthetic Example',sizeMl:650}],categories).some(x=>x.includes('existing')));
});
test('50 tab separated rows validated and no invented prices',()=>{
 const rows=pasteProductRows(Array.from({length:50},(_,i)=>['Synthetic '+i,'650','12','100','150','145'].join('\t')).join('\n'),categories,id);
 assert.equal(rows.length,50);assert.equal(rows[0].sellingPrice,'145');
 assert.equal(pasteProductRows('Synthetic\t650\t12\t100\t150\t',categories,id),null);
 assert.ok(productDraftIssues(newProductWorkspace(id(),id()),[],categories).length);
});