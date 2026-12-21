// Shared, pure allowlist. A model may propose these commands but cannot execute them.
export const EXTRA_VIEWS=Object.freeze({
 "products":"Product master","receive stock":"Receive stock","purchase orders":"Purchase orders",
 "suppliers":"Suppliers","bills":"Previous bills","returns":"Returns and voids","shifts":"Cashier shifts",
 "physical count":"Physical stock count","transfers":"Stock transfers","approvals":"Approvals",
 "daily closing":"Daily closing","reports":"Reports and downloads","invoice profit":"Profit per invoice",
 "stock health":"Stock health","excise register":"Excise register","saved invoices":"Saved invoices",
 "users":"Users","audit history":"Audit history"
});
const standard=["dashboard","billing","inventory","low stock","purchase planner","telegram","staff","payroll","expenses","profit","cameras","camera setup",...Object.keys(EXTRA_VIEWS)];
export function extraView(raw){
 const text=String(raw||"").trim().toLowerCase().replace(/^(?:show|open)\s+/,"").replace(/[?.!]+$/,"");
 return Object.hasOwn(EXTRA_VIEWS,text)?text:null;
}
export function approvedIntentCommand(raw){
 const text=String(raw||"").trim();
 if(!text||text.length>1500||/[\u0000-\u001f\u007f]/.test(text))return null;
 const lower=text.toLowerCase();
 if(standard.some(v=>lower==="show "+v||lower==="open "+v))return text;
 if(/^(?:what should i order|purchase recommendations|business summary|(?:today's|yesterday's|this month|last 7 days|last 30 days) (?:sales|revenue|profit|expenses)|(?:sales|revenue|profit|expenses) (?:today|yesterday|this month|last 7 days|last 30 days))$/i.test(text))return text;
 if(/^stock of\s+[^;|]{1,120}$/i.test(text))return text;
 if(/^prepare (?:bill|purchase):\s*\d{1,4}\s*[x×]\s*[^;|]+(?:;\s*\d{1,4}\s*[x×]\s*[^;|]+)*$/i.test(text))return text;
 return null;
}
export function validateIntentReply(raw){
 if(typeof raw!=="string"||raw.length>3000)return null;
 try{
  const data=JSON.parse(raw);
  if(data?.kind==="clarify"&&typeof data.question==="string"&&data.question.trim()&&data.question.length<=500)return {kind:"clarify",question:data.question.trim()};
  if(data?.kind!=="command"||typeof data.command!=="string")return null;
  const command=approvedIntentCommand(data.command);
  return command?{kind:"command",command}:null;
 }catch{return null;}
}
