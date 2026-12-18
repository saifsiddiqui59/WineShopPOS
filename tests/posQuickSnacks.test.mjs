import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SNACK_PRICES, resolveSnackProduct, snackProductName } from "../src/lib/posQuickSnacks.js";
const product = (price, overrides={}) => ({id:"snack-"+price, name:snackProductName(price), price, active:true,...overrides});
test("all three shortcuts select only the designated active item at the exact price",()=>{
  for(const price of SNACK_PRICES) assert.deepEqual(resolveSnackProduct([product(price)],price),{status:"READY",product:product(price)});
  assert.equal(resolveSnackProduct([product(5,{name:"Beer"})],5).status,"MISSING");
  assert.equal(resolveSnackProduct([product(5,{price:10})],5).status,"PRICE_MISMATCH");
  assert.equal(resolveSnackProduct([product(5,{active:false})],5).status,"INACTIVE");
  assert.equal(resolveSnackProduct([product(5),product(5,{id:"another"})],5).status,"AMBIGUOUS");
  assert.equal(resolveSnackProduct(null,5).status,"MISSING");
  assert.equal(resolveSnackProduct([],20).status,"INVALID");
});
test("shortcuts use normal cart addition and appear before payment controls",()=>{
  const source=readFileSync(new URL("../src/pages/POS.jsx",import.meta.url),"utf8");
  assert.ok(source.includes("add(match.product)"));
  assert.ok(source.includes('aria-label="Quick snacks"'));
  assert.ok(source.indexOf('aria-label="Quick snacks"') < source.indexOf('<div className="pos-v5h-payment">'));
  assert.ok(source.includes('checkoutPhase!=="EDITING"||busy||Boolean(postSale)'));
});
