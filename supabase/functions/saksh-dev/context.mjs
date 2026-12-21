// Request correlation IDs are not authentication credentials. Never use them to authorize a shop.
export const validContextId=value=>typeof value==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
export const CONTEXT_MODES=["intent","draft","voice_chat"];
const limit=6, perTurn=800, total=4000;
export function safeContextText(value){
 if(typeof value!=="string")return null;
 const s=value.trim();
 if(!s||/\b(?:password|passcode|secret|credential|api[ -]?key|otp|aadhaar|pan number|bank account|card number|credit card|customer|employee|salary|payroll|advance|payment|upi|telegram|phone|email|invoice number)\b/i.test(s)||/https?:\/\/|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|\b\d{9,}\b|(?:₹|INR|Rs\.?)\s*\d/i.test(s))return null;
 return s.slice(0,perTurn);
}
// Only explicit prior AI exchanges or safe command descriptions, never the full shop transcript.
export function contextHistory(raw,mode){
 if(!CONTEXT_MODES.includes(mode)||!Array.isArray(raw))return [];
 const out=[];let size=0;
 for(const row of raw.slice(-24).reverse()){
  if(row?.mode!==mode||!["user","assistant"].includes(row.role))continue;
  const content=safeContextText(row.content);
  if(!content)continue;
  if(size+content.length>total||out.length>=limit)break;
  out.unshift({role:row.role,content});size+=content.length;
 }
 return out;
}
export function addContextExchange(old,mode,question,answer){
 if(!CONTEXT_MODES.includes(mode))return Array.isArray(old)?old:[];
 const q=safeContextText(question),a=safeContextText(answer);
 if(!q||!a)return Array.isArray(old)?old:[];
 return [...(Array.isArray(old)?old:[]),{mode,role:"user",content:q},{mode,role:"assistant",content:a}].slice(-18);
}
export function cleanContext(raw){
 return CONTEXT_MODES.flatMap(mode=>contextHistory(raw,mode).map(turn=>({...turn,mode}))).slice(-18);
}
export function safeReportTopic(topic){
 if(!topic||!["sales","revenue","profit","expenses","business summary"].includes(topic.metric)||!["TODAY","YESTERDAY","MTD","D7","D30"].includes(topic.period))return null;
 return {metric:topic.metric,period:topic.period};
}
export function followupReport(raw,topic){
 const previous=safeReportTopic(topic);if(!previous)return null;
 const s=String(raw||"").trim().toLowerCase().replace(/[?!।.]+$/u,"").replace(/^(?:and |what about |how about |now show |show me |show )/u,"").replace(/^for /u,"");
 const period=({"today":"TODAY","yesterday":"YESTERDAY","this month":"MTD","month to date":"MTD","last 7 days":"D7","last 30 days":"D30"})[s];
 return period?{metric:previous.metric,period}:null;
}
export function requestContext(sessionId,conversationId,raw,mode){
 if(!validContextId(sessionId)||!validContextId(conversationId))throw new Error("Invalid conversation context");
 return {session_id:sessionId,conversation_id:conversationId,history:contextHistory(raw,mode)};
}
export function parseContextIds(body){
 const sessionId=body.session_id??null,conversationId=body.conversation_id??null;
 if(sessionId===null&&conversationId===null)return {sessionId:null,conversationId:null};
 if(!validContextId(sessionId)||!validContextId(conversationId))throw Object.assign(new Error("Invalid session or conversation ID."),{statusCode:400});
 return {sessionId,conversationId};
}
export function responseContext(body){
 return body.sessionId&&body.conversationId?{session_id:body.sessionId,conversation_id:body.conversationId}:{};
}
export function sanitizeModelHistory(history){
 if(!Array.isArray(history))return [];
 let size=0;const out=[];
 for(const item of history.slice(-6).reverse()){
  if(!["user","assistant"].includes(item?.role))continue;
  const content=safeContextText(item.content);if(!content)continue;
  if(size+content.length>total)break;
  out.unshift({role:item.role,content});size+=content.length;
 }
 return out;
}
