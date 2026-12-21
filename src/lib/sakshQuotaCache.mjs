import {validGroqUsage,quotaPercent} from "../../supabase/functions/saksh-dev/usage.mjs";
// Tab-local quota metadata only. Do not persist any chat text, token, or key.
export function quotaCacheKey(user,shop){return user&&shop?"wsp-saksh-quota-v1:"+encodeURIComponent(user)+":"+encodeURIComponent(shop):null;}
export function loadQuota(storage,key,now=Date.now()){
 if(!key)return null;
 try{
  const raw=storage.getItem(key);
  if(!raw||raw.length>1024)return null;
  const u=JSON.parse(raw);
  if(!validGroqUsage(u)||quotaPercent(u,now)===null||now-u.observed_at>86400000){storage.removeItem(key);return null;}
  return u;
 }catch{return null;}
}
export function saveQuota(storage,key,u){
 if(!key||!validGroqUsage(u))return false;
 try{storage.setItem(key,JSON.stringify({provider:u.provider,model:u.model,limit:u.limit,remaining:u.remaining,observed_at:u.observed_at,reset_at:u.reset_at}));return true;}catch{return false;}
}
