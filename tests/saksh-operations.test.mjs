import test from 'node:test';
import assert from 'node:assert/strict';
import {operationIntent,findStockProduct,validateLoss} from '../src/lib/sakshOperations.mjs';
const products=[{id:'a',name:'Product A',active:true,barcode:'1234'},{id:'b',name:'Product B',active:true}];
test('stock and planning commands route deterministically',()=>{
 assert.equal(operationIntent('show inventory').type,'inventory');
 assert.equal(operationIntent('what should I order?').type,'purchasing');
 assert.equal(operationIntent('show telegram').type,'telegram');
 assert.deepEqual(operationIntent('broken: 2 x Product A'),{type:'loss',kind:'BROKEN',quantity:2,query:'Product A'});
 assert.equal(operationIntent('broken: 0 x Product A'),null);
});
test('exact unique stock match and loss validation',()=>{
 assert.equal(findStockProduct(products,'1234').id,'a');
 assert.equal(findStockProduct(products,'Product'),null);
 assert.equal(findStockProduct([...products,{...products[0],id:'c'}],'Product A'),null);
 assert.equal(validateLoss(operationIntent('broken: 2 x Product A'),products,()=>1).ok,false);
 assert.equal(validateLoss(operationIntent('broken: 2 x Product A'),products,()=>2).ok,true);
 assert.equal(validateLoss({kind:'STOCK_CORRECTION',quantity:2,query:'Product A'},products,()=>5).ok,false);
});
