import test from "node:test";
import assert from "node:assert/strict";
import { inspectBulkRows, isEnteredRow, readColumns, OPTIONAL_COLUMNS } from "../src/lib/bulkProductEntry.js";
const row = (overrides={}) => ({barcode:"", productName:"", brand:"", categoryId:"", subcategory:"", sizeMl:"", alcoholPercentage:"", purchasePrice:0,mrp:0,sellingPrice:0,minimumStock:5,unitsPerCase:12,source:"MANUAL",...overrides});
const products = [{id:"a",product_name:"Royal Beer",size_ml:650,barcode:"00123",active:false},{id:"b",name:"Royal Beer",sizeMl:330,barcode:"00999"}];
test("existing barcodes, names with exact size and inactive matches require review",()=>{
  assert.equal(inspectBulkRows([row({barcode:"00123",productName:"Other",sizeMl:90})],products)[0].kind,"EXISTING");
  assert.equal(inspectBulkRows([row({productName:" royal  BEER ",sizeMl:650})],products)[0].kind,"EXISTING");
  assert.equal(inspectBulkRows([row({productName:"Royal Beer",sizeMl:180})],products)[0].kind,"NEW");
  assert.equal(inspectBulkRows([row({barcode:"00123",productName:"Royal Beer",sizeMl:330})],products)[0].kind,"CONFLICT");
});
test("repeated rows blocked and blank placeholders ignored",()=>{
  const r=row({barcode:"00001",productName:"New",sizeMl:180});
  assert.deepEqual(inspectBulkRows([r,row(),r],[]).map(x=>[x.index,x.kind]),[[0,"NEW"],[2,"REPEATED"]]);
  assert.equal(isEnteredRow(row({minimumStock:0})),true);
  assert.equal(isEnteredRow(row({alcoholPercentage:"0"})),true);
});
test("column settings validate stored optional keys and recover on bad storage",()=>{
  assert.deepEqual(readColumns({getItem:()=>JSON.stringify(["brand","bogus"])}),["brand"]);
  assert.deepEqual(readColumns({getItem:()=> "bad"}),OPTIONAL_COLUMNS.map(([key])=>key));
});
