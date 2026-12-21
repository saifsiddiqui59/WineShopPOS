import test from 'node:test';import assert from 'node:assert/strict';
import {durationMs,groqUsage,mergeGroqUsage,quotaPercent} from '../supabase/functions/saksh-dev/usage.mjs';
test('Groq request usage is header-derived, including exhausted quota',()=>{
 const h=new Headers({'x-ratelimit-limit-requests':'100','x-ratelimit-remaining-requests':'76','x-ratelimit-reset-requests':'2h3m4.5s'});
 const u=groqUsage(h,'openai/gpt-oss-120b',1000);
 assert.equal(quotaPercent(u,1001),24);assert.equal(u.reset_at,1000+7384500);
 h.set('x-ratelimit-remaining-requests','0');assert.equal(quotaPercent(groqUsage(h,'model',1000),1001),100);
 assert.equal(groqUsage(new Headers(),'model',1000),null);
 h.set('x-ratelimit-remaining-requests','101');assert.equal(groqUsage(h,'model',1000),null);
 assert.equal(quotaPercent(u,u.reset_at),null);
 assert.equal(durationMs('3m2.5s'),182500);assert.equal(durationMs('nonsense'),null);
 assert.equal(mergeGroqUsage(u,{...u,observed_at:999}),u);
 assert.equal(mergeGroqUsage(u,null),u);
});

import {quotaCacheKey,loadQuota,saveQuota} from '../src/lib/sakshQuotaCache.mjs';
test('tab cache retains only latest quota metadata for the same owner and shop',()=>{
 const m=new Map(),storage={getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
 const key=quotaCacheKey('owner','shop'),usage={provider:'groq',model:'model',limit:100,remaining:76,observed_at:1000,reset_at:100000,token:'must not be saved'};
 assert.equal(saveQuota(storage,key,usage),true);
 assert.equal(loadQuota(storage,key,1001).remaining,76);
 assert.equal(loadQuota(storage,key,1001).token,undefined);
 assert.equal(loadQuota(storage,quotaCacheKey('other','shop'),1001),null);
 assert.equal(loadQuota(storage,quotaCacheKey('owner','other'),1001),null);
 assert.equal(loadQuota(storage,key,100000),null);
 assert.equal(loadQuota(storage,key,100001),null);
});
