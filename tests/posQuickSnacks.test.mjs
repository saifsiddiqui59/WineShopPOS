import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { QUICK_BUTTONS, SNACK_PRICES, isQuickSnack, quickButtonView, resolveQuickButton, resolveSnackProduct, snackProductName } from "../src/lib/posQuickSnacks.js";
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
  assert.ok(source.indexOf("<QuickAddButtons")<source.indexOf('<div className="pos-v5h-payment">'));
  assert.ok(context.includes("products:regularProducts,quickSnackProducts"));
  assert.ok(context.includes("if(!isQuickSnack(item.product))next[item.product.id]"));
});

// ---- Quick Add buttons 10 / 15 / 20 / 30 (real stocked products) ----
const real=(id,name,price,overrides={})=>({id,sku:"SKU-"+id,name,price,active:true,minimumStock:5,...overrides});
const button=(price)=>QUICK_BUTTONS.find((b)=>b.price===price);
const legacy=[product(10),product(15)];

test("the four buttons are 10, 15, 20 and 30",()=>{
  assert.deepEqual(QUICK_BUTTONS.map((b)=>b.price),[10,15,20,30]);
  assert.deepEqual(QUICK_BUTTONS.map((b)=>b.keyword),["snack","snack","cigarette","cigarette"]);
});

test("a real product matches by name word and exact selling price, and is billed as a stocked product",()=>{
  const stock=[real("a","Snacks",10),real("b","Snacks Mix",15),real("c","Cigarette Small",20),real("d","cigarette small",30)];
  for(const price of [10,15,20,30]){
    const r=resolveQuickButton(stock,legacy,button(price));
    assert.equal(r.status,"READY");
    assert.equal(r.source,"STOCK");
    assert.equal(Number(r.product.price),price);
  }
  assert.equal(resolveQuickButton(stock,legacy,button(20)).product.id,"c");
  assert.equal(resolveQuickButton(stock,legacy,button(30)).product.id,"d");
});

test("same words at another price, other words, or inactive products never match",()=>{
  const stock=[real("a","Snacks",12),real("b","Chips",10),real("c","Cigarette Small",20,{active:false})];
  assert.equal(resolveQuickButton(stock,[],button(10)).status,"MISSING");
  assert.equal(resolveQuickButton(stock,[],button(20)).status,"MISSING");
  assert.equal(resolveQuickButton([real("x","Cigarette Small",10)],[],button(10)).status,"MISSING","a cigarette at 10 is not a snack");
});

test("two active matches are ambiguous: the button refuses to guess",()=>{
  const r=resolveQuickButton([real("a","Snacks",10),real("b","Salty Snacks",10)],legacy,button(10));
  assert.equal(r.status,"AMBIGUOUS");
  assert.equal(r.product,null);
  assert.equal(r.matches,2);
});

test("until a real product exists, 10 and 15 keep using the old snack rows and 20/30 stay unavailable",()=>{
  assert.deepEqual(resolveQuickButton([],legacy,button(10)),{status:"READY",source:"LEGACY",product:product(10),matches:0});
  assert.equal(resolveQuickButton([],legacy,button(15)).source,"LEGACY");
  assert.equal(resolveQuickButton([],legacy,button(20)).status,"MISSING");
  assert.equal(resolveQuickButton([],legacy,button(30)).status,"MISSING");
  assert.equal(resolveQuickButton(null,null,button(10)).status,"MISSING");
});

test("a real product always wins over the old snack row, and the old rows are never matched as real products",()=>{
  assert.equal(resolveQuickButton([real("a","Snacks",10)],legacy,button(10)).source,"STOCK");
  assert.equal(resolveQuickButton([product(10)],[],button(10)).status,"MISSING");
});

test("a sold-out real product stays resolved so the normal stock check explains it",()=>{
  const r=resolveQuickButton([real("a","Snacks",10)],legacy,button(10));
  assert.equal(r.status,"READY");
  const pos=readFileSync(new URL("../src/pages/POS.jsx",import.meta.url),"utf8");
  assert.ok(pos.includes("if(add(match.product))setSnackMessage(\"\")"));
  assert.ok(pos.includes("!isQuickSnack(p)&&qty(p.id)>=stock"),"real products keep the stock check in add()");
});

test("POS wires the buttons from normal products plus the old rows and shows live stock",()=>{
  const pos=readFileSync(new URL("../src/pages/POS.jsx",import.meta.url),"utf8");
  assert.ok(pos.includes("resolveQuickButton(regularProducts,quickSnackProducts,button)"));
  assert.ok(pos.includes("QUICK_BUTTONS.map"));
  assert.equal(pos.includes("addQuickSnack("),false);
  assert.ok(pos.includes("onPress={addQuickButton}"));
  assert.ok(pos.includes("function addQuickButton(button){"));
  assert.equal(pos.includes("addQuickSnack"),false);
  assert.ok(pos.includes("quickButtonView(regularProducts,quickSnackProducts,button,getStock)"));
});

test("the buttons component never sells or touches the database itself",()=>{
  const comp=readFileSync(new URL("../src/components/QuickAddButtons.jsx",import.meta.url),"utf8");
  for(const forbidden of ["supabase","completeSale",".rpc(","fetch(","setCart"])assert.equal(comp.includes(forbidden),false,forbidden);
  assert.ok(comp.includes("onPress(item)"));
  assert.ok(comp.includes("left"));
});

test("button view never reads a missing product (two matches used to be a crash risk)",()=>{
  const stocks={a:1,z:1};
  const get=(id)=>stocks[id];
  const ambiguous=quickButtonView([real("a","Snacks",10),real("z","Salty Snacks",10)],legacy,button(10),get);
  assert.equal(ambiguous.status,"AMBIGUOUS");
  assert.equal(ambiguous.product,null);
  assert.equal(ambiguous.source,null);
  assert.equal(ambiguous.stock,null);
  assert.equal(ambiguous.low,false);
  const missing=quickButtonView([],[],button(30),get);
  assert.deepEqual([missing.status,missing.stock,missing.low],["MISSING",null,false]);
  const old=quickButtonView([],legacy,button(15),get);
  assert.deepEqual([old.status,old.source,old.stock,old.low],["READY","LEGACY",null,false]);
});

test("button view reports live stock and flags low stock at or under the minimum",()=>{
  const items=[real("a","Snacks",10,5),real("c","Cigarette Small",20,5)];
  const stocks={a:480,c:5};
  const get=(id)=>stocks[id];
  const ok=quickButtonView(items,legacy,button(10),get);
  assert.deepEqual([ok.stock,ok.low],[480,false]);
  const low=quickButtonView(items,legacy,button(20),get);
  assert.deepEqual([low.stock,low.low],[5,true]);
  stocks.c=0;
  const out=quickButtonView(items,legacy,button(20),get);
  assert.deepEqual([out.status,out.stock,out.low],["READY",0,true]);
  assert.equal(quickButtonView(items,legacy,button(20),undefined).stock,null);
});
