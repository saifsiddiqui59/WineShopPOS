import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SNACK_PRICES, isQuickSnack, resolveSnackProduct, snackProductName } from "../src/lib/posQuickSnacks.js";
const product=(price,overrides={})=>({id:"test-"+price,sku:"WSP-SNACK-"+price,name:snackProductName(price),active:true,price,...overrides});
test("only 10 and 15 are system-managed fixed-price snacks",()=>{
  assert.deepEqual(SNACK_PRICES,[10,15]);
  assert.equal(resolveSnackProduct([product(5)],5).status,"INVALID");
  for(const price of SNACK_PRICES)assert.deepEqual(resolveSnackProduct([product(price)],price),{status:"READY",product:product(price)});
  assert.equal(resolveSnackProduct([product(10,{sku:"NORMAL"})],10).status,"MISSING");
  assert.equal(resolveSnackProduct([product(10,{price:15})],10).status,"INVALID");
  assert.equal(isQuickSnack({sku:"NORMAL",name:"Snacks ₹10",price:10}),false);
});
test("POS shortcuts use normal sale lines but skip stock checks only for system snack IDs",()=>{
  const source=readFileSync(new URL("../src/pages/POS.jsx",import.meta.url),"utf8");
  const context=readFileSync(new URL("../src/context/ShopContext.jsx",import.meta.url),"utf8");
  assert.ok(source.includes("add(match.product)"));
  assert.ok(source.includes("!isQuickSnack(p)&&qty(p.id)>=stock"));
  assert.ok(source.includes("!isQuickSnack(item.product)&&next>getStock(id)"));
  assert.ok(!source.includes("Configure snack products"));
  assert.ok(source.indexOf('aria-label="Quick snacks"')<source.indexOf('<div className="pos-v5h-payment">'));
  assert.ok(context.includes("products:regularProducts,quickSnackProducts"));
  assert.ok(context.includes("if(!isQuickSnack(item.product))next[item.product.id]"));
});
