import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const root=new URL('..',import.meta.url).pathname,LIVE='https://wineshoppos.z29.web.core.windows.net/';
const SETUP='WineShopPOS_Windows_App_Setup.cmd',REMOVE='WineShopPOS_Windows_App_Remove.cmd';
const inside=(zip,file)=>execFileSync('unzip',['-p',zip,file],{encoding:'utf8'});

test('the live package is built from the current files and opens the live site with the AI step',()=>{
  const zip=join(root,'public/downloads/WineShopPOS_Customer_Windows_Setup.zip');
  for(const [name,source] of [[SETUP,SETUP],[REMOVE,REMOVE],['README.txt','WineShopPOS_Windows_App_README.txt']])
    assert.equal(inside(zip,name),readFileSync(join(root,source),'utf8').replace(/\n/g,'\r\n'),name);
  const setup=inside(zip,SETUP);
  assert.ok(setup.includes('set "APP_URL='+LIVE+'"')&&setup.includes('--app="%APP_URL%?setup=ai"'));
  // The shortcuts open the plain app: only the setup itself starts the AI step.
  assert.equal(setup.split('?setup=ai').length,2);
});

test('the DEV package never opens the live site or replaces the live shortcut',()=>{
  const folder=mkdtempSync(join(tmpdir(),'wsp-package-'));
  try{
    const zip=join(folder,'dev.zip');
    execFileSync('bash',[join(root,'scripts/build-windows-package.sh'),zip,'WineShopPOS DEV','https://dev.example/']);
    const setup=inside(zip,SETUP);
    assert.ok(setup.includes('set "APP_NAME=WineShopPOS DEV"')&&setup.includes('set "APP_URL=https://dev.example/"'));
    assert.ok(inside(zip,REMOVE).includes('set "APP_NAME=WineShopPOS DEV"'));
    assert.ok(!(setup+inside(zip,REMOVE)+inside(zip,'README.txt')).includes(LIVE));
  }finally{rmSync(folder,{recursive:true});}
});
