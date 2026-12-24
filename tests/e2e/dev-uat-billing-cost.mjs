import { chromium } from "@playwright/test";
import fs from "node:fs";
import assert from "node:assert/strict";

const WEB="https://wspv5qa3a5e8018.z29.web.core.windows.net";
const DB="https://juhcypzoacauzmtzqnwd.supabase.co";
const KEY="sb_publishable_DhG0QdJY7ffQHa8xJNia-g_0SxrFWgI";
const SHOP="7f418260-fa26-4f90-8462-1a4672fdcd7d";
const email=process.env.DEV_UAT_EMAIL;
const password=process.env.DEV_UAT_PASSWORD;
const count=Number(process.env.UAT_BILL_COUNT||10000);
const run=process.env.GITHUB_RUN_ID||Date.now().toString();
assert(Number.isInteger(count)&&count>=1&&count<=10000,"Invalid bill target");
const manual=process.env.UAT_MANUAL_LOGIN==="1";
assert(manual||(email&&password),"Missing dedicated DEV UAT login");
fs.mkdirSync("billing-evidence",{recursive:true});
const report={run,shop:SHOP,target:count,confirmed:0,received:0,sales:[],status:"RUNNING"};
const save=()=>fs.writeFileSync("billing-evidence/report.json",JSON.stringify(report,null,2));
save();
const browser=await chromium.launch({headless:!manual&&process.env.UAT_HEADED!=="1"});
const page=await browser.newPage({viewport:{width:1440,height:900},serviceWorkers:"block"});
page.setDefaultTimeout(30000);
// Deny all production and third-party traffic; never replace an API response.
await page.route("**/*",r=>{
  const u=new URL(r.request().url()),m=r.request().method();
  if(u.origin===WEB&&["GET","HEAD"].includes(m))return r.continue();
  if(u.origin===DB&&!u.pathname.startsWith("/functions/v1/"))return r.continue();
  return r.abort();
});
async function read(resource,body){
  // Ordinary signed-in user's read access, no service role and no token logging.
  return page.evaluate(async({resource,body,db,key})=>{
    const a=JSON.parse(localStorage.getItem("sb-juhcypzoacauzmtzqnwd-auth-token")||"null");
    if(!a?.access_token)throw Error("No authenticated DEV session");
    const response=await fetch(db+"/rest/v1/"+resource,{
      method:body===undefined?"GET":"POST",
      headers:{apikey:key,Authorization:"Bearer "+a.access_token,"Content-Type":"application/json"},
      ...(body===undefined?{}:{body:JSON.stringify(body)})
    });
    if(!response.ok)throw Error("Read verification failed: "+response.status);
    return response.json();
  },{resource,body,db:DB,key:KEY});
}
const stock=async p=>Number((await read("inventory?select=quantity&shop_id=eq."+SHOP+"&product_id=eq."+p.id))[0]?.quantity||0);
const shot=async name=>page.screenshot({path:"billing-evidence/"+name+".png"});
const until=async(fn,label)=>{for(let i=0;i<30;i++){const x=await fn();if(x)return x;await page.waitForTimeout(500)}throw Error(label)};
async function goPOS(){
  await page.goto(WEB+"/#/pos");
  await page.getByRole("heading",{name:"Fast POS Billing",exact:true}).waitFor();
}
async function receive(p,n){
  const before=await stock(p);
  const number="UAT-"+run+"-"+n;
  await page.goto(WEB+"/#/purchasing/receive");
  await page.getByRole("heading",{name:"Purchase Receiving Workspace"}).waitFor();
  const table=page.locator("table.purchase-receiving-table");
  assert.equal(await table.locator("tbody tr").count(),0,"Existing purchase draft; do not overwrite");
  await page.getByLabel("Supplier",{exact:true}).fill("UAT Cost Test Supplier");
  await page.getByLabel("Invoice Number",{exact:true}).fill(number);
  await page.getByLabel("Invoice Date DD/MM/YYYY").fill(new Date().toLocaleDateString("en-GB",{timeZone:"Asia/Kolkata"}));
  await page.getByRole("button",{name:"+ Manual Line",exact:true}).click();
  const row=table.locator("tbody tr").last();
  await row.locator("select").selectOption(p.id);
  const pack=Math.max(1,Number(p.units_per_case)||1), cases=Math.ceil(1200/pack), added=cases*pack;
  await row.locator("td").nth(6).locator("input").fill(String(cases));
  await row.locator("td").nth(7).locator("input").fill(String(pack));
  await row.locator("td").nth(8).locator("input").fill("0");
  await row.locator("td").nth(10).locator("input").fill(String(Number(p.purchase_price)*pack));
  await row.locator("td").nth(13).locator("input").fill((Number(p.purchase_price)*added).toFixed(2));
  page.once("dialog",d=>d.type()==="prompt"?d.accept("Verified synthetic UAT purchase pack"):d.dismiss());
  await row.getByRole("button",{name:"Confirm Pack",exact:true}).click();
  await page.getByText("Ready to Receive",{exact:true}).waitFor();
  await shot("purchase-"+n);
  await page.getByRole("button",{name:"Approve & Receive Stock",exact:true}).click();
  await until(async()=>{
    const receipts=await read("purchases?select=id&shop_id=eq."+SHOP+"&invoice_number=eq."+encodeURIComponent(number));
    return receipts.length===1&&(await stock(p))===before+added;
  },"Purchase receipt or stock increment not confirmed; stop without retry");
  report.received+=added;save();
  await goPOS();
}
try{
  await page.goto(WEB+"/#/login");
  if(manual){
    console.log("Sign into the isolated DEV UAT shop in the visible browser. Password is not recorded.");
    await page.getByRole("navigation",{name:"Main navigation"}).waitFor({timeout:600000});
  }else{
    await page.getByLabel("Email",{exact:true}).fill(email);
    await page.getByLabel("Password",{exact:true}).fill(password);
    await page.getByRole("button",{name:"Login",exact:true}).click();
    await page.getByRole("navigation",{name:"Main navigation"}).waitFor();
  }
  assert.equal(await read("rpc/current_shop_id",{}),SHOP,"Wrong shop; no business writes permitted");
  const profile=await read("rpc/my_profile",{}), user=Array.isArray(profile)?profile[0]:profile;
  assert(user?.id||user?.user_id,"Missing UAT profile");
  const cashier=user.id||user.user_id;
  const open=await read("cashier_shifts?select=id&shop_id=eq."+SHOP+"&cashier_id=eq."+cashier+"&status=eq.OPEN");
  assert.equal(open.length,0,"Existing open shift; do not adopt it");
  const products=await read("products?select=id,product_name,barcode,sku,units_per_case,purchase_price,selling_price&shop_id=eq."+SHOP+"&active=eq.true&purchase_price=gt.0&selling_price=gt.0&order=id&limit=30");
  const chosen=products.filter(p=>p.barcode).slice(0,10);
  assert(chosen.length>=5,"Need at least five uniquely barcoded products");
  report.initialStock=Object.fromEntries(await Promise.all(chosen.map(async p=>[p.id,await stock(p)])));save();
  await goPOS();
  await page.getByLabel("Opening Cash").fill("0");
  await page.getByRole("button",{name:"Start Shift",exact:true}).click();
  await page.getByRole("dialog",{name:"Start your shift before making any bill"}).waitFor({state:"hidden"});
  const print=page.getByRole("button",{name:"Auto Print: ON",exact:true});
  if(await print.isVisible())await print.click();
  await shot("pos-start");
  const seen=new Set();
  for(let i=1;i<=count;i++){
    if(i>1)await page.getByRole("button",{name:"New Sale",exact:true}).click();
    const p=chosen[(i-1)%chosen.length];
    if(await stock(p)<2)await receive(p,i);
    const before=await stock(p);
    const search=page.getByLabel("Scan barcode or search products");
    await search.fill(p.barcode);
    const tile=page.locator(".pos-v5h-product-tile").filter({has:page.locator(".pos-v5h-product-name").getByText(p.product_name,{exact:true})});
    assert.equal(await tile.count(),1,"Barcode did not resolve a unique product");
    await tile.click();
    const method=["CASH","UPI","CARD"][(i-1)%3];
    await page.getByRole("button",{name:method,exact:true}).click();
    if(method!=="CASH")await page.getByLabel("Payment Reference").fill("UAT-"+run+"-"+i);
    const reply=page.waitForResponse(r=>new URL(r.url()).origin===DB&&new URL(r.url()).pathname==="/rest/v1/rpc/complete_sale_safe_v2"&&r.request().method()==="POST");
    await page.getByRole("button",{name:/^Complete Sale/}).click();
    const response=await reply, result=await response.json();
    assert(response.ok()&&result.ok&&result.status==="CONFIRMED"&&result.sale_id,"Checkout not confirmed; no retry");
    assert(!seen.has(result.sale_id),"Duplicate server sale ID");
    seen.add(result.sale_id);
    report.sales.push({id:result.sale_id,product:p.id,method,verified:false});
    report.confirmed=seen.size;save();
    await page.getByRole("heading",{name:/SALE COMPLETED/}).waitFor();
    await page.getByRole("button",{name:"Print Receipt",exact:true}).waitFor();
    const [items,payments,after]=await Promise.all([
      read("sale_items?select=product_id,quantity&sale_id=eq."+result.sale_id),
      read("payments?select=payment_method&sale_id=eq."+result.sale_id),
      stock(p)
    ]);
    assert(items.some(x=>x.product_id===p.id&&Number(x.quantity)===1),"Wrong sale item");
    assert(payments.some(x=>x.payment_method===method),"Wrong payment");
    assert.equal(after,before-1,"Stock deduction mismatch");
    report.sales.at(-1).verified=true;save();
    if(i===1||i%100===0||i===count){console.log("REAL_BILLS_VERIFIED "+i);await shot("receipt-"+String(i).padStart(5,"0"))}
  }
  report.status="PASS";
}catch(e){
  report.status="FAILED";
  report.error=String(e.message).split("\n")[0].slice(0,200);
  // Avoid login screenshots or traces containing credential input.
  if(report.confirmed>0)await shot("failure").catch(()=>{});
  throw Error(report.error);
}finally{save();await browser.close();console.log("CONFIRMED_BILLS "+report.confirmed)}
