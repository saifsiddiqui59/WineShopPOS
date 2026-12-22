import assert from 'node:assert/strict';
import {readdir,mkdir,copyFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {chromium} from '@playwright/test';
import {conciergeVisible} from '../../src/lib/sakshConcierge.mjs';
const base={enabled:true,file:{},active:true,emptyHome:true,listening:false,voiceSession:false,voiceMode:"off",liveBilling:false,pending:false,counterHasWork:false};
assert.equal(conciergeVisible(base),true);
for(const [key,value] of Object.entries({enabled:false,file:null,active:false,emptyHome:false,listening:true,voiceSession:true,voiceMode:"wake",liveBilling:true,pending:true,counterHasWork:true}))assert.equal(conciergeVisible({...base,[key]:value}),false,key);
async function find(dir){for(const e of await readdir(dir,{withFileTypes:true})){const p=join(dir,e.name);if(e.isFile()&&e.name.endsWith('.glb'))return p;if(e.isDirectory()){const m=await find(p);if(m)return m;}}}
const model=await find(resolve(process.argv[2]));assert(model);
const out=resolve(process.argv[3]);await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 const context=await browser.newContext({viewport:{width:1000,height:800},recordVideo:{dir:out,size:{width:1000,height:800}}});const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));const blocked=[];
 await page.route('**/*',route=>{const u=new URL(route.request().url());if(['http:','https:'].includes(u.protocol)&&u.hostname!=='127.0.0.1'){blocked.push(u.origin);return route.abort();}return route.continue();});
 await page.goto('http://127.0.0.1:4179/tools/saksh-runway/integration-harness.html');await page.locator('#model').setInputFiles(model);
 const view=page.getByTestId('saksh-concierge');await view.locator('canvas').waitFor({timeout:60000});
 await page.addStyleTag({content:'[data-testid=saksh-concierge]{width: min(530px,100%) !important;} [data-testid=saksh-concierge]>div{height:620px !important;}'});
 for(const [i,phase] of ['Entrance','Fashion pose','Full turn','Welcome','Ready'].entries()){
   await page.waitForFunction(phase=>document.querySelector('[data-testid=saksh-concierge] small')?.textContent.endsWith(' · '+phase),phase,{timeout:30000});
   await page.waitForTimeout(i===1?1000:400);
   await view.screenshot({path:join(out,'phase-'+(i+1)+'.png')});
 }
 await view.screenshot({path:join(out,'concierge-ready.png')});
 for(const mode of ['inactive','workspace','listening','voice','wake','billing','pending','cart']){await page.locator('#mode').selectOption(mode);await view.waitFor({state:'detached'});assert.equal(await page.locator('canvas').count(),0);await page.locator('#mode').selectOption('idle');await view.locator('canvas').waitFor({timeout:60000});}
 await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>document.querySelector('[data-testid=saksh-concierge] small')?.textContent.endsWith('reduced motion'));
 await page.locator('#enabled').uncheck();await view.waitFor({state:'detached'});assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
 const video=page.video();await context.close();if(video)await video.saveAs(join(out,'integration-preview.webm'));
 await copyFile(model,join(out,'SAKSH_Cocktail_Concierge.glb'));
 console.log('PASS: real React component, all five phases, eight activity guards, reduced motion, disabled state, zero external network requests and no page errors.');
}finally{await browser.close()}
