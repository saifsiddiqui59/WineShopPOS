import {cleanContext,safeReportTopic,validContextId} from "../../supabase/functions/saksh-dev/context.mjs";
// Optional device-local history, scoped to the authenticated user and shop.
// A restored transcript is display-only: no pending operation, draft, action ID,
// token, recipient list or stock/payment mutation is persisted.
const PREFIX="wsp-saksh-history-v1:";
const TTL=7*24*60*60*1000;
const MAX_BYTES=200000;
export function historyKey(user,shop){
  return user&&shop?PREFIX+encodeURIComponent(user)+":"+encodeURIComponent(shop):null;
}
function clean(threads){
  return threads.slice(0,12).map(t=>({
    id:String(t.id).slice(0,80),
    title:String(t.title||"Conversation").slice(0,80),
    turns:(Array.isArray(t.turns)?t.turns:[]).slice(-60).filter(x=>x.role==="You"||x.role==="Saksh").map(x=>({
      id:String(x.id).slice(0,80),role:x.role,message:String(x.kind==="workspaceReceipt"?"Local workspace review received. Structured details are not saved in conversation history.":x.message||"").slice(0,4000),kind:"archived"
    })),
    context:cleanContext(t.context),reportTopic:safeReportTopic(t.reportTopic),
    draft:"",view:"home",pending:false,edit:null
  }));
}
export function loadHistory(storage,key,now=Date.now()){
  if(!key)return null;
  try{
    const raw=storage.getItem(key);
    if(!raw||raw.length>MAX_BYTES)return null;
    const data=JSON.parse(raw);
    if(data.version!==1||!Number.isFinite(data.savedAt)||data.savedAt>now||now-data.savedAt>TTL||!Array.isArray(data.threads)){storage.removeItem(key);return null;}
    const threads=clean(data.threads);
    if(!threads.length||new Set(threads.map(t=>t.id)).size!==threads.length)return null;
    return {threads,activeId:threads.some(t=>t.id===data.activeId)?data.activeId:threads[0].id};
  }catch{return null;}
}
export function saveHistory(storage,key,threads,activeId,now=Date.now()){
  if(!key)return false;
  try{
    const data={version:1,savedAt:now,threads:clean(threads),activeId};
    let raw=JSON.stringify(data);
    while(raw.length>MAX_BYTES&&data.threads.some(t=>t.turns.length)){
      const longest=data.threads.reduce((a,b)=>a.turns.length>=b.turns.length?a:b);
      longest.turns.shift();raw=JSON.stringify(data);
    }
    if(raw.length>MAX_BYTES)return false;
    storage.setItem(key,raw);return true;
  }catch{return false;}
}
export function clearHistory(storage,key){
  if(!key)return false;
  try{storage.removeItem(key);return true;}catch{return false;}
}
