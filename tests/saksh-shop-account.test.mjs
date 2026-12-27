import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {exchangeCode,lockKey,openKey} from '../supabase/functions/saksh-dev/shopAccount.mjs';

const KEY='sk-or-v1-'+'a1'.repeat(32),SHOP='00000000-0000-4000-8000-00000000000a',SECRET='server-secret',VERIFIER='v'.repeat(43);
let handler;
globalThis.Deno={serve:h=>{handler=h;},env:{get:k=>({SUPABASE_URL:'https://juhcypzoacauzmtzqnwd.supabase.co',SUPABASE_ANON_KEY:'test-key',GROQ_API_KEY:'shared-groq',OPENROUTER_API_KEY:'shared-openrouter',SUPABASE_SERVICE_ROLE_KEY:SECRET})[k]}};
const {providerConfigs,createProviderRouter,testFreeServices}=await import('../supabase/functions/saksh-dev/index.ts');
const own={key:KEY,shop:SHOP},env=k=>Deno.env.get(k);
const says=text=>Response.json({choices:[{message:{role:'assistant',content:text}}]});
const keyOf=init=>init.headers.Authorization.slice(7);

test('a stored key opens only for its own shop, unchanged, with the same server secret',async()=>{
  const locked=await lockKey(KEY,SECRET,SHOP);
  assert.ok(!locked.includes(KEY)&&!locked.includes(btoa(KEY)));
  assert.notEqual(locked,await lockKey(KEY,SECRET,SHOP));
  assert.equal(await openKey(locked,SECRET,SHOP),KEY);
  assert.equal(await openKey(locked,SECRET,'another shop'),null);
  assert.equal(await openKey(locked,'new secret',SHOP),null);
  assert.equal(await openKey(locked.slice(0,-6)+'AAAAA=',SECRET,SHOP),null);
  assert.equal(await openKey('nonsense',SECRET,SHOP),null);
  assert.ok(locked.length>=40&&locked.length<=600,'fits the database check');
  await assert.rejects(lockKey(KEY,'',SHOP));
});

test('the approval code is swapped for a key, and anything unexpected is refused',async()=>{
  let sent;
  const send=reply=>async(url,init)=>{sent={url,body:JSON.parse(init.body)};return reply;};
  assert.equal(await exchangeCode('code',VERIFIER,send(Response.json({key:KEY}))),KEY);
  assert.deepEqual(sent,{url:'https://openrouter.ai/api/v1/auth/keys',body:{code:'code',code_verifier:VERIFIER,code_challenge_method:'S256'}});
  assert.equal(await exchangeCode('code',VERIFIER,send(new Response('{}',{status:403}))),null);
  assert.equal(await exchangeCode('code',VERIFIER,send(Response.json({key:'other'}))),null);
  assert.equal(await exchangeCode('code',VERIFIER,send(new Response('<html>'))),null);
  for(const [code,verifier] of [['',VERIFIER],[undefined,VERIFIER],['code','short'],['code',undefined]])
    assert.equal(await exchangeCode(code,verifier,()=>assert.fail('Must not be sent')),null);
});

test("the shop's own account is used first, for free models only",async()=>{
  const configs=providerConfigs(env,false,true,own),calls=[];
  assert.deepEqual(configs.map(c=>[c.name,Boolean(c.own)]),[['openrouter',true],['openrouter',true],['groq',false],['openrouter',false]]);
  const router=createProviderRouter(configs,async(url,init)=>{calls.push({key:keyOf(init),body:JSON.parse(init.body)});return says('OK');},()=>1000,new Map());
  await router.complete({messages:[]});
  assert.equal(calls.length,1);
  assert.equal(calls[0].key,KEY);
  assert.equal(calls[0].body.model,'openai/gpt-oss-120b:free');
  assert.deepEqual(calls[0].body.provider.max_price,{prompt:0,completion:0});
  assert.equal(calls[0].body.provider.data_collection,'deny');
  assert.ok(!providerConfigs(env,false,false,own).some(c=>c.own),'business chat never uses it');
});

test('a used up, revoked or broken own account hands over to the shared ones',async()=>{
  for(const status of [400,401,403,404,429,500]){
    const used=[];
    const router=createProviderRouter(providerConfigs(env,false,true,own),async(url,init)=>{used.push(keyOf(init));return keyOf(init)===KEY?new Response(null,{status}):says('OK');},()=>1000,new Map());
    await router.complete({messages:[]});
    assert.deepEqual(used,[KEY,KEY,'shared-groq'],String(status));
  }
});

test("one shop's used up account does not pause another shop or the shared account",async()=>{
  const paused=new Map(),other={key:KEY.replace('a1','b2'),shop:'shop b'};
  const run=async account=>{const used=[];await createProviderRouter(providerConfigs(env,false,true,account),async(url,init)=>{used.push(keyOf(init));return keyOf(init)===KEY||keyOf(init)==='shared-groq'?new Response(null,{status:429}):says('OK');},()=>1000,paused).complete({messages:[]});return used;};
  assert.deepEqual(await run(own),[KEY,KEY,'shared-groq','shared-openrouter']);
  assert.deepEqual(await run(own),['shared-openrouter']);
  assert.deepEqual(await run(other),[other.key]);
});

const every=k=>({CLOUDFLARE_ACCOUNT_ID:'0'.repeat(32),CLOUDFLARE_API_TOKEN:'shared-cloudflare',SAKSH_CLOUDFLARE_FREE_ONLY:'true',MISTRAL_API_KEY:'shared-mistral'})[k]||env(k);

test('Luna goes on to the next free service when one is used up, refuses its key or is down',async()=>{
  const configs=providerConfigs(every,false,true),used=[];
  assert.deepEqual(configs.map(c=>c.name),['groq','openrouter','cloudflare','mistral']);
  assert.ok(!providerConfigs(every).some(c=>c.name==='mistral'),'its free plan may learn from what it gets, so business data never goes there');
  const status={'shared-groq':429,'shared-openrouter':503,'shared-cloudflare':401};
  const router=createProviderRouter(configs,async(url,init)=>{used.push({url,key:keyOf(init),body:JSON.parse(init.body)});return status[keyOf(init)]?new Response(null,{status:status[keyOf(init)]}):says('OK');},()=>1000,new Map());
  assert.equal((await router.complete({messages:[],json:true})).content,'OK');
  assert.deepEqual(used.map(x=>x.key),['shared-groq','shared-openrouter','shared-cloudflare','shared-mistral']);
  const {url,body}=used[3];
  assert.equal(url,'https://api.mistral.ai/v1/chat/completions');
  assert.deepEqual([body.max_tokens,body.max_completion_tokens,body.reasoning_effort,body.response_format],[1200,undefined,'none',{type:'json_object'}]);
  const refused=createProviderRouter(configs,async()=>new Response(null,{status:401}),()=>1000,new Map());
  await assert.rejects(refused.complete({messages:[]}),e=>e.safeCode==='PROVIDER_AUTH');
});

test('the test of the free services asks each one once and says which one has a problem',async()=>{
  const used=[],status={'shared-groq':429,'shared-cloudflare':403,'shared-mistral':500};
  const send=async(url,init)=>{used.push(keyOf(init));return status[keyOf(init)]?new Response(null,{status:status[keyOf(init)]}):says('SAKSH_OK');};
  const result=await testFreeServices(providerConfigs(every,true,false,own),send);
  assert.deepEqual(used,[KEY,'shared-groq','shared-openrouter','shared-cloudflare','shared-mistral']);
  assert.equal(result.answer,"OpenRouter (this shop's own account): works. Groq: free limit used up. OpenRouter: works. Cloudflare: key refused. Mistral: no answer.");
  await assert.rejects(testFreeServices([],send));
});

test('connecting stores a locked key for the owner, and Luna then uses it',async()=>{
  const realFetch=globalThis.fetch;
  let stored=null,owner=true;const asked=[];
  globalThis.fetch=async(url,init={})=>{
    const name=String(url).split('/').at(-1),body=init.body?JSON.parse(init.body):null;
    if(name==='user')return Response.json({id:'user'});
    if(name==='ai_resolve_context')return owner?Response.json({anchor_shop_id:SHOP,scope:'SHOP'}):Response.json({message:'AI_OWNER_ACCESS_DENIED'},{status:400});
    if(name==='ai_rate_limit_check')return Response.json({allowed:true});
    if(name==='ai_log_activity')return new Response(null,{status:204});
    if(name==='ai_set_shop_account'){assert.equal(body.p_anchor_shop_id,SHOP);stored=body.p_locked_key;return Response.json(true);}
    if(name==='ai_shop_account')return Response.json(stored&&{locked_key:stored});
    if(name==='keys')return body.code==='good'?Response.json({key:KEY}):Response.json({error:'no'},{status:403});
    asked.push(keyOf(init));return says('{"kind":"command","command":"show inventory"}');
  };
  const call=body=>handler(new Request('https://example.test',{method:'POST',headers:{Authorization:'Bearer a.b.c','Content-Type':'application/json'},body:JSON.stringify({selected_shop_id:SHOP,...body})}));
  try{
    const refused=await call({mode:'connect_ai',code:'bad',verifier:VERIFIER});
    assert.equal(refused.status,400);assert.match((await refused.json()).error,/Press Connect/);assert.equal(stored,null);
    assert.equal((await call({mode:'intent',message:'what is in stock'})).status,200);
    const connected=await call({mode:'connect_ai',code:'good',verifier:VERIFIER});
    assert.deepEqual([connected.status,await connected.json()],[200,{connected:true}]);
    assert.equal(await openKey(stored,SECRET,SHOP),KEY);
    assert.equal((await call({mode:'intent',message:'what is in stock'})).status,200);
    assert.deepEqual(asked,['shared-groq',KEY]);
    owner=false;
    assert.equal((await call({mode:'connect_ai',code:'good',verifier:VERIFIER})).status,403);
  }finally{globalThis.fetch=realFetch;}
});

test("Luna's help answers come from the same text as the AI Manager's",()=>{
  const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
  assert.equal(read('../supabase/functions/saksh-dev/appKnowledge.mjs'),read('../azure-functions/ai-owner-assistant/src/appKnowledge.js'),'Run npm run sync:user-manual');
});
