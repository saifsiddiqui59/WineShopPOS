import assert from 'node:assert/strict';
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { chromium } from '@playwright/test';

async function findGLB(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) if (entry.isFile() && entry.name.endsWith('.glb')) return join(dir, entry.name);
  for (const entry of entries) if (entry.isDirectory()) { const match = await findGLB(join(dir, entry.name)); if (match) return match; }
}
const model = await findGLB(resolve(process.argv[2]));
assert(model, 'Export must contain a GLB');
const bytes = await readFile(model);
assert.equal(bytes.toString('ascii',0,4),'glTF');
assert.equal(bytes.readUInt32LE(4),2);
assert.equal(bytes.readUInt32LE(8),bytes.length);
assert(bytes.length < 30 * 1024 * 1024);
const gltf=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
assert(gltf.skins?.length > 0,'No skin');
const names=gltf.animations?.map(a=>a.name||'')||[];
assert(names.some(n=>/model.walk|catwalk/i.test(n)),'No model walk: '+names);
assert(names.some(n=>/turn/i.test(n)),'No turn: '+names);
assert(names.some(n=>/idle/i.test(n)),'No idle: '+names);
assert(names.some(n=>/wave/i.test(n)),'No wave: '+names);
const evidence=resolve(process.argv[3]);
await mkdir(evidence,{recursive:true});
await writeFile(join(evidence,'character-evidence.json'),JSON.stringify({bytes:bytes.length,clips:names,skins:gltf.skins.length},null,2));
console.log('Actual exported GLB:',JSON.stringify({bytes:bytes.length,skins:gltf.skins.length,clips:names}));
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const context=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:'no-preference',recordVideo:{dir:evidence,size:{width:1280,height:800}}});
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
    const u=new URL(route.request().url());
    return ['http:','https:'].includes(u.protocol)&&u.hostname!=='127.0.0.1'?route.abort():route.continue();
  });
  await page.goto('http://127.0.0.1:4179/tools/saksh-runway/index.html');
  await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Ready.'),{},{timeout:30000});
  await page.locator('#file').setInputFiles(model);
  await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Model loaded'),{},{timeout:60000});
  const opts=await page.locator('#clip option').allTextContents();
  const poseMeta=JSON.parse(await page.locator('#meta').textContent());
  assert(!poseMeta.poseEvidence?.error,JSON.stringify(poseMeta.poseEvidence));
  assert(poseMeta.poseEvidence?.wristError < poseMeta.poseEvidence?.armLength*.03);
  const fashion=opts.findIndex(n=>/fashion.pose/i.test(n));assert(fashion>=0,'Fashion pose missing');
  await page.locator('#clip').selectOption(String(fashion));
  const seekPose=async time=>{await page.locator('#seek').evaluate((el,t)=>{el.value=String(t);el.dispatchEvent(new Event('input',{bubbles:true}));},time);await page.waitForTimeout(200)};
  await seekPose(0);const poseStart=await page.locator('#stage canvas').screenshot();
  await seekPose(1.5);const poseHold=await page.locator('#stage canvas').screenshot({path:join(evidence,'fashion-pose.png')});
  assert(!poseStart.equals(poseHold),'Fashion pose did not change the rendered image');
  console.log('Fashion pose IK evidence:',JSON.stringify(poseMeta.poseEvidence));
  await writeFile(join(evidence,'pose-evidence.json'),JSON.stringify(poseMeta.poseEvidence,null,2));
  const walk=opts.findIndex(n=>/model.walk|catwalk/i.test(n));
  assert(walk>=0);
  await page.locator('#clip').selectOption(String(walk));
  await page.locator('#play').click();
  await page.waitForFunction(()=>+document.querySelector('#seek').value>0.15,{},{timeout:15000});
  await page.locator('#play').click();
  const stage=page.locator('#stage canvas');
  const before=await stage.screenshot();
  await page.locator('#seek').evaluate(el=>{el.value=String(+el.max*.65);el.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.waitForTimeout(250);
  const after=await stage.screenshot();
  assert(!before.equals(after),'Rendered canvas did not change across timeline');
  await page.locator('#clip').selectOption(String(opts.findIndex(n=>/turn/i.test(n))));
  await page.locator('#restart').click();
  await page.waitForFunction(()=>+document.querySelector('#seek').value>0.15,{},{timeout:15000});
  await page.locator('#play').click();
  await page.locator('#conciergeDemo').click();
  const expected=['Entrance · model walk','Showcase · fashion pose','Showcase · full turn','Welcome · greeting','Ready · relaxed idle'];
  for(let i=0;i<expected.length;i++){
    await page.waitForFunction(label=>document.querySelector('#sequenceStatus').textContent===label,expected[i],{timeout:30000});
    await page.waitForFunction(()=>+document.querySelector('#seek').value>0.18,{},{timeout:15000});
    await stage.screenshot({path:join(evidence,'stage-'+(i+1)+'.png')});
  }
  await page.waitForFunction(()=>document.querySelector('#sequenceStatus').textContent==='Concierge sequence completed',{},{timeout:30000});
  await page.locator('#clear').click();
  assert.equal(await page.locator('#status').textContent(),'Model unloaded.');
  assert.deepEqual(errors,[]);
  console.log('PASS: exported concierge GLB rendered; catwalk, fashion pose, scrub, full turn, welcome, idle sequence and cleanup.');
  const video=page.video();
  await context.close();
  if(video)await video.saveAs(join(evidence,'concierge-preview.webm'));
} finally { await browser.close(); }
