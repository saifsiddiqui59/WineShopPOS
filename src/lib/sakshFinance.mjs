// Explicit, deterministic financial drafts; no LLM sees salary or payment details.
export const methods=["CASH","UPI","CARD","BANK_TRANSFER","CHEQUE","OTHER"];
function validDate(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const d=new Date(value+"T00:00:00Z");return !Number.isNaN(+d)&&d.toISOString().slice(0,10)===value;}
function amount(value){const s=String(value).trim();if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(s))return null;const n=Number(s);return n>0&&n<=999999999?n:null;}
export function parseFinanceDraft(text,today){
 const raw=String(text||"").trim();
 let m=raw.match(/^(?:record |draft )?expense\s*:\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+?)(?:\|\s*(\d{4}-\d{2}-\d{2}))?$/iu);
 if(m){const category=m[1].trim(),value=amount(m[2]),method=m[3].trim().toUpperCase().replace(/ /g,"_"),description=m[4].trim(),date=m[5]||today;
  if(!category||category.length>100||value===null||!methods.includes(method)||!description||description.length>300||!validDate(date)||date>today)return null;
  return {kind:"expense",category,amount:value,method,description,date};}
 m=raw.match(/^(?:mark )?absent\s*:\s*([^|]+)\|\s*(\d{4}-\d{2}-\d{2})$/iu);
 if(m&&m[1].trim()&&m[1].trim().length<=120&&validDate(m[2])&&m[2]<=today)return {kind:"absence",employee:m[1].trim(),date:m[2]};
 m=raw.match(/^(?:record |draft )?advance\s*:\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+?)(?:\|\s*(\d{4}-\d{2}-\d{2}))?$/iu);
 if(m){const employee=m[1].trim(),value=amount(m[2]),method=m[3].trim().toUpperCase().replace(/ /g,"_"),date=m[4]||today;
  if(employee&&employee.length<=120&&value!==null&&methods.includes(method)&&validDate(date)&&date<=today)return {kind:"advance",employee,amount:value,method,date};}
 m=raw.match(/^(?:review |record )?salary\s*:\s*([^|]+)\|\s*(\d{4}-\d{2})\s*\|\s*([^|]+)$/iu);
 if(m){const employee=m[1].trim(),month=m[2],method=m[3].trim().toUpperCase().replace(/ /g,"_");
  if(employee&&employee.length<=120&&validDate(month+"-01")&&month<=today.slice(0,7)&&methods.includes(method))return {kind:"salary",employee,month,method};}
 return null;
}
export function formatFinanceDraft(d){
 if(d.kind==="expense")return "expense: "+[d.category,d.amount,d.method,d.description,d.date].join(" | ");
 if(d.kind==="absence")return "absent: "+[d.employee,d.date].join(" | ");
 if(d.kind==="advance")return "advance: "+[d.employee,d.amount,d.method,d.date].join(" | ");
 if(d.kind==="salary")return "salary: "+[d.employee,d.month,d.method].join(" | ");
 return "";
}
export function findUniqueActive(rows,name,key="name"){
 const q=String(name||"").trim().toLowerCase();
 if(!q)return null;
 const m=rows.filter(x=>x.active!==false&&String(x[key]||"").trim().toLowerCase()===q);
 return m.length===1?m[0]:null;
}
export function reportIntent(text){
 const raw=String(text||"").trim().replace(/[?।.!]+$/u,"");
 const m=raw.match(/^(?:show |what (?:is|was) |how much (?:is|was) )?(?:the )?(?:(today|today's|yesterday|yesterday's|this month|month to date|last 7 days|last 30 days)\s+)?(sales|revenue|profit|expenses|business summary)(?:\s+(today|yesterday|this month|month to date|last 7 days|last 30 days))?$/iu);
 if(!m||(!m[1]&&!m[3]&&m[2].toLowerCase()!=="business summary"))return null;
 const when=String(m[1]||m[3]||"today").toLowerCase().replace(/'s$/,"");
 return {metric:m[2].toLowerCase(),period:({"today":"TODAY","yesterday":"YESTERDAY","this month":"MTD","month to date":"MTD","last 7 days":"D7","last 30 days":"D30"})[when]};
}
