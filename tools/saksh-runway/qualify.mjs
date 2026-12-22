import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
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
console.log('Actual exported GLB:',JSON.stringify({bytes:bytes.length,skins:gltf.skins.length,clips:names}));
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'no-preference'});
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
  await page.locator('#clear').click();
  assert.equal(await page.locator('#status').textContent(),'Model unloaded.');
  assert.deepEqual(errors,[]);
  console.log('PASS: local GLB decoded and rendered; walk playback, scrub with changed pixels, turn playback and cleanup.');
} finally { await browser.close(); }
