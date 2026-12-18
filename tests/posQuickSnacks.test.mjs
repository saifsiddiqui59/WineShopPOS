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

// ---- Quick Add buttons 10 / 15 / 20 / 30 (real stocked products only) ----
const real=(id,name,price,overrides={})=>({id,sku:"SKU-"+id,name,price,active:true,minimumStock:5,...overrides});
const button=(price)=>QUICK_BUTTONS.find((b)=>b.price===price);
const oldSnackRows=[product(10),product(15)];

test("the four buttons are 10, 15, 20 and 30",()=>{
  assert.deepEqual(QUICK_BUTTONS.map((b)=>b.price),[10,15,20,30]);
  assert.deepEqual(QUICK_BUTTONS.map((b)=>b.keyword),["snack","snack","cigarette","cigarette"]);
});

test("a real product matches by name word and exact selling price",()=>{
  const stock=[real("a","Snacks",10),real("b","Snacks Mix",15),real("c","Cigarette Small",20),real("d","cigarette small",30)];
  for(const price of [10,15,20,30]){
    const r=resolveQuickButton(stock,button(price));
    assert.equal(r.status,"READY");
    assert.equal(Number(r.product.price),price);
  }
  assert.equal(resolveQuickButton(stock,button(20)).product.id,"c");
  assert.equal(resolveQuickButton(stock,button(30)).product.id,"d");
});

test("same words at another price, other words, or inactive products never match",()=>{
  const stock=[real("a","Snacks",12),real("b","Chips",10),real("c","Cigarette Small",20,{active:false})];
  assert.equal(resolveQuickButton(stock,button(10)).status,"MISSING");
  assert.equal(resolveQuickButton(stock,button(20)).status,"MISSING");
  assert.equal(resolveQuickButton([real("x","Cigarette Small",10)],button(10)).status,"MISSING","a cigarette at 10 is not a snack");
});

test("two active matches are ambiguous: the button refuses to guess",()=>{
  const r=resolveQuickButton([real("a","Snacks",10),real("b","Salty Snacks",10)],button(10));
  assert.equal(r.status,"AMBIGUOUS");
  assert.equal(r.product,null);
  assert.equal(r.matches,2);
});

test("with no real product NO button works, 10 and 15 included; the old snack rows are never billed by these buttons",()=>{
  for(const price of [10,15,20,30]){
    assert.equal(resolveQuickButton([],button(price)).status,"MISSING");
    assert.equal(resolveQuickButton(null,button(price)).status,"MISSING");
  }
  assert.equal(resolveQuickButton(oldSnackRows,button(10)).status,"MISSING","old rows passed as stock are ignored");
  assert.equal(resolveQuickButton(oldSnackRows,button(15)).status,"MISSING");
  assert.equal(resolveQuickButton([product(10,{sku:"NORMAL"})],button(10)).status,"READY","a normal product that is merely named Snacks at 10 is a real product");
});

test("a sold-out real product stays resolved so the normal stock check explains it",()=>{
  const r=resolveQuickButton([real("a","Snacks",10)],button(10));
  assert.equal(r.status,"READY");
  const pos=readFileSync(new URL("../src/pages/POS.jsx",import.meta.url),"utf8");
  assert.ok(pos.includes("if(add(match.product))setSnackMessage(\"\")"));
  assert.ok(pos.includes("!isQuickSnack(p)&&qty(p.id)>=stock"),"real products keep the stock check in add()");
});

test("POS wires the buttons from normal products only and shows live stock",()=>{
  const pos=readFileSync(new URL("../src/pages/POS.jsx",import.meta.url),"utf8");
  assert.ok(pos.includes("resolveQuickButton(regularProducts,button)"));
  assert.ok(pos.includes("quickButtonView(regularProducts,button,getStock)"));
  assert.ok(pos.includes("QUICK_BUTTONS.map"));
  assert.ok(pos.includes("onPress={addQuickButton}"));
  assert.ok(pos.includes("function addQuickButton(button){"));
  assert.equal(pos.includes("addQuickSnack"),false);
  assert.equal(/resolve(Quick|Snack)\w*\([^)]*quickSnackProducts/.test(pos),false,"old snack rows must not feed the buttons");
});

test("the buttons component never sells or touches the database itself",()=>{
  const comp=readFileSync(new URL("../src/components/QuickAddButtons.jsx",import.meta.url),"utf8");
  for(const forbidden of ["supabase","completeSale",".rpc(","fetch(","setCart","No stock tracking"])assert.equal(comp.includes(forbidden),false,forbidden);
  assert.ok(comp.includes("onPress(item)"));
  assert.ok(comp.includes("left"));
});

test("button view never reads a missing product (two matches used to be a crash risk)",()=>{
  const get=(id)=>({a:1,z:1}[id]);
  const ambiguous=quickButtonView([real("a","Snacks",10),real("z","Salty Snacks",10)],button(10),get);
  assert.equal(ambiguous.status,"AMBIGUOUS");
  assert.equal(ambiguous.product,null);
  assert.equal(ambiguous.stock,null);
  assert.equal(ambiguous.low,false);
  const missing=quickButtonView([],button(15),get);
  assert.deepEqual([missing.status,missing.stock,missing.low],["MISSING",null,false]);
});

test("button view reports live stock and flags low stock at or under the minimum",()=>{
  const items=[real("a","Snacks",10,{minimumStock:5}),real("c","Cigarette Small",20,{minimumStock:5})];
  const stocks={a:480,c:5};
  const get=(id)=>stocks[id];
  const ok=quickButtonView(items,button(10),get);
  assert.deepEqual([ok.stock,ok.low],[480,false]);
  const low=quickButtonView(items,button(20),get);
  assert.deepEqual([low.stock,low.low],[5,true]);
  stocks.c=0;
  const out=quickButtonView(items,button(20),get);
  assert.deepEqual([out.status,out.stock,out.low],["READY",0,true]);
  assert.equal(quickButtonView(items,button(20),undefined).stock,null);
});

test("Quick Add buttons sit in one row of four", () => {
  const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");
  assert.match(css, /\.pos-quick-add-grid\{grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
});
