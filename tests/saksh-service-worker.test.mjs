import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const code=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8');
test('service worker never intercepts authenticated or cross-origin shop requests',async()=>{
 const handlers={},deleted=[],stored=[];
 const cache={addAll:async()=>{},put:async(r)=>stored.push(r.url),match:async()=>null};
 const ctx={URL,Request,Response,fetch:async()=>({ok:true,type:'basic',headers:new Headers(),clone:()=>({})}),self:{location:{origin:'https://app.example'},addEventListener:(k,fn)=>handlers[k]=fn,skipWaiting:async()=>{},clients:{claim:async()=>{}}},caches:{open:async()=>cache,keys:async()=>['wineshoppos-shell-v21-safe-scope-cleanup','wineshoppos-shell-v22-static-assets-only','other-app'],delete:async k=>deleted.push(k)}};
 vm.runInNewContext(code,ctx);
 let wait;handlers.activate({waitUntil:p=>wait=p});await wait;assert.deepEqual(deleted,['wineshoppos-shell-v21-safe-scope-cleanup']);
 for(const req of [new Request('https://db.example/rest/v1/expense_categories'),new Request('https://app.example/api/private'),new Request('https://app.example/assets/private.js',{headers:{Authorization:'Bearer fake'}}),new Request('https://app.example/index.html',{method:'POST'})]){
  let intercepted=false;handlers.fetch({request:req,respondWith:()=>intercepted=true});assert.equal(intercepted,false,req.url);
 }
 let response;handlers.fetch({request:new Request('https://app.example/assets/index-a123.js'),respondWith:p=>response=p});assert.ok(response);await response;await Promise.resolve();assert.deepEqual(stored,['https://app.example/assets/index-a123.js']);
});
