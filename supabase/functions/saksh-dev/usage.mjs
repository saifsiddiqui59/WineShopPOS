// Only provider-reported request capacity, no invented quota or extra API request.
function integer(value){
 if(typeof value!=="string"||!/^\d+$/.test(value))return null;
 const n=Number(value);return Number.isSafeInteger(n)?n:null;
}
export function durationMs(raw){
 if(typeof raw!=="string"||raw.length>80)return null;
 const parts=[...raw.trim().matchAll(/(\d+(?:\.\d+)?)(ms|d|h|m|s)/g)];
 if(!parts.length||parts.map(m=>m[0]).join("")!==raw.trim())return null;
 const result=parts.reduce((sum,m)=>sum+Number(m[1])*({ms:1,s:1000,m:60000,h:3600000,d:86400000})[m[2]],0);
 return Number.isFinite(result)&&result>=0&&result<=7*86400000?Math.round(result):null;
}
export function groqUsage(headers,model,now=Date.now()){
 const limit=integer(headers.get("x-ratelimit-limit-requests")),remaining=integer(headers.get("x-ratelimit-remaining-requests"));
 if(limit===null||limit<=0||remaining===null||remaining>limit)return null;
 const reset=durationMs(headers.get("x-ratelimit-reset-requests"));
 return {provider:"groq",model,limit,remaining,observed_at:now,reset_at:reset===null?null:now+reset};
}
export function validGroqUsage(u){
 return Boolean(u?.provider==="groq"&&typeof u.model==="string"&&Number.isSafeInteger(u.limit)&&u.limit>0&&Number.isSafeInteger(u.remaining)&&u.remaining>=0&&u.remaining<=u.limit&&Number.isFinite(u.observed_at)&&(u.reset_at===null||Number.isFinite(u.reset_at)&&u.reset_at>=u.observed_at));
}
export function mergeGroqUsage(old,next){
 if(!validGroqUsage(next))return old;
 return !validGroqUsage(old)||next.observed_at>=old.observed_at?next:old;
}
export function quotaPercent(u,now=Date.now()){
 if(!validGroqUsage(u)||u.observed_at>now+60000||u.reset_at!==null&&now>=u.reset_at)return null;
 return Math.round(100*(u.limit-u.remaining)/u.limit);
}
