import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import fs from "node:fs";

const WEB="https://wspv5qa3a5e8018.z29.web.core.windows.net";
const DB="https://juhcypzoacauzmtzqnwd.supabase.co";
const SHOP="7f418260-fa26-4f90-8462-1a4672fdcd7d";
const browser=await chromium.launch({headless:process.env.UAT_HEADED!=="1"});
const page=await browser.newPage({viewport:{width:1440,height:900},serviceWorkers:"block"});
const report={target:1,confirmed:0,status:"RUNNING"};
fs.mkdirSync("billing-evidence",{recursive:true});
page.setDefaultTimeout(30000);
let profile=null;
page.on("response",async response=>{
  const url=new URL(response.url());
  if(url.origin===DB&&url.pathname==="/rest/v1/rpc/my_profile"&&response.ok()){
    try{const data=await response.json();profile=Array.isArray(data)?data[0]:data;}catch{}
  }
});
await page.route("**/*",route=>{
  const url=new URL(route.request().url());
  if(url.origin===WEB&&["GET","HEAD"].includes(route.request().method()))return route.continue();
  if(url.origin===DB&&!url.pathname.startsWith("/functions/v1/"))return route.continue();
  return route.abort();
});
try{
  await page.goto(WEB+"/#/login");
  if(process.env.UAT_MANUAL_LOGIN==="1"){
    await page.getByRole("navigation",{name:"Main navigation"}).waitFor({timeout:600000});
  }else{
    assert(process.env.DEV_UAT_EMAIL&&process.env.DEV_UAT_PASSWORD,"Missing dedicated UAT login");
    await page.getByLabel("Email",{exact:true}).fill(process.env.DEV_UAT_EMAIL);
    await page.getByLabel("Password",{exact:true}).fill(process.env.DEV_UAT_PASSWORD);
    await page.getByRole("button",{name:"Login",exact:true}).click();
    await page.getByRole("navigation",{name:"Main navigation"}).waitFor();
  }
  for(let i=0;!profile&&i<40;i++)await page.waitForTimeout(250);
  assert(profile?.shop_id===SHOP&&profile.active===true,"Wrong or inactive UAT shop; no business writes");
  await page.goto(WEB+"/#/pos");
  await page.getByRole("heading",{name:"Fast POS Billing",exact:true}).waitFor();
  const shift=page.getByRole("dialog",{name:"Start your shift before making any bill"});
  await shift.waitFor({state:"visible"});
  await page.getByLabel("Opening Cash").fill("0");
  await page.getByRole("button",{name:"Start Shift",exact:true}).click();
  await shift.waitFor({state:"hidden"});
  const print=page.getByRole("button",{name:"Auto Print: ON",exact:true});
  if(await print.isVisible())await print.click();
  const tile=page.locator(".pos-v5h-product-tile:not(.sold-out):enabled").first();
  await tile.waitFor({state:"visible"});
  await tile.click();
  await page.getByRole("button",{name:"CASH",exact:true}).click();
  await page.screenshot({path:"billing-evidence/cart.png"});
  const reply=page.waitForResponse(r=>new URL(r.url()).origin===DB&&new URL(r.url()).pathname==="/rest/v1/rpc/complete_sale_safe_v2"&&r.request().method()==="POST");
  await page.getByRole("button",{name:/^Complete Sale/}).click();
  const response=await reply;
  const result=await response.json();
  assert(response.ok()&&result.ok&&result.status==="CONFIRMED"&&result.sale_id,"Checkout not confirmed; no retry");
  report.confirmed=1;
  report.saleId=result.sale_id;
  await page.getByRole("heading",{name:/SALE COMPLETED/}).waitFor();
  await page.getByRole("button",{name:"Print Receipt",exact:true}).waitFor();
  await page.screenshot({path:"billing-evidence/receipt.png"});
  report.status="PASS";
}catch(e){
  report.status="FAILED";
  report.error=String(e.message).split("\n")[0].slice(0,200);
  throw Error(report.error);
}finally{
  fs.writeFileSync("billing-evidence/report.json",JSON.stringify(report,null,2));
  console.log("CONFIRMED_BILLS "+report.confirmed);
  await browser.close();
}
