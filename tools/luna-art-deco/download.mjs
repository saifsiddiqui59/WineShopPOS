import {chromium} from "@playwright/test";
import {mkdir} from "node:fs/promises";
const dir=process.argv[2];await mkdir(dir,{recursive:true});
const browser=await chromium.launch({headless:true});
try{
 const context=await browser.newContext({acceptDownloads:true});const page=await context.newPage();
 await page.goto("https://tenacityclothworks.itch.io/tcw-runway-catwalk",{waitUntil:"domcontentloaded"});
 const button=page.getByRole("button",{name:"Download",exact:true}).first();
 const link=page.getByRole("link",{name:"Download",exact:true}).first();
 let download;context.on("page",p=>p.on("download",d=>download=d));page.on("download",d=>download=d);
 if(await button.count())await button.click();else if(await link.count())await link.click();else throw Error("Public Download control unavailable");
 for(let i=0;i<12&&!download;i++){for(const p of context.pages()){
 const skip=p.getByText("No thanks, just take me to the downloads",{exact:false}).first();
 if(await skip.isVisible().catch(()=>false)){await skip.click();continue;}
 const file=p.getByText("TCW_Runway_Catwalk_FreeMocap_v06.zip",{exact:false}).first();
 if(await file.isVisible().catch(()=>false)){const row=file.locator("..");const dl=row.getByRole("button",{name:"Download",exact:true}).or(row.getByRole("link",{name:"Download",exact:true})).first();if(await dl.isVisible().catch(()=>false))await dl.click();else{const links=p.getByRole("button",{name:"Download",exact:true}).or(p.getByRole("link",{name:"Download",exact:true}));if(await links.count()===1&&await links.first().isVisible())await links.first().click();}}
 }await new Promise(r=>setTimeout(r,1000));}
 if(!download)throw Error("Public download did not complete. Do not bypass login or payment.");
 await download.saveAs(dir+"/runway.zip");console.log("Downloaded via publisher's normal public flow.");
}finally{await browser.close();}
