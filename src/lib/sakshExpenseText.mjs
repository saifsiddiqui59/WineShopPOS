import {methods,findUniqueActive} from "./sakshFinance.mjs";
const words={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,"पांच":5,"पाँच":5,"पाच":5,"दस":10,"दहा":10,"बीस":20,"वीस":20};
const digits=s=>s.replace(/[०-९]/gu,d=>String(d.charCodeAt(0)-0x966));
const fieldAliases={
 category:"category","श्रेणी":"category","वर्ग":"category","कैटेगरी":"category","कॅटेगरी":"category",
 amount:"amount","राशि":"amount","रक्कम":"amount","रकम":"amount",
 "payment method":"method",method:"method","भुगतान का तरीका":"method","भुगतान विधि":"method","पेमेंट मेथड":"method","पेमेंट पद्धत":"method",
 description:"description","विवरण":"description","वर्णन":"description","तपशील":"description",
 reference:"reference","संदर्भ":"reference","रेफरेंस":"reference","रेफरन्स":"reference",
 date:"date","तारीख":"date","दिनांक":"date"
};
const methodAliases={"नकद":"CASH","नगद":"CASH","रोख":"CASH","कैश":"CASH","कॅश":"CASH","यूपीआई":"UPI","यूपीआय":"UPI","यूपीआइ":"UPI","कार्ड":"CARD","बैंक ट्रांसफर":"BANK_TRANSFER","बँक ट्रान्सफर":"BANK_TRANSFER","चेक":"CHEQUE","धनादेश":"CHEQUE"};
const labels=Object.keys(fieldAliases).sort((a,b)=>b.length-a.length).join("|");
const fieldPattern=new RegExp("^("+labels+")(?:\\s*[:=]\\s*|\\s+(?:is\\s+|to\\s+)?)(.+)$","iu");
const fieldPrefix=new RegExp("^(?:"+labels+")(?=\\s|[:=]|$)","iu");
const correction=/^(?:no|actually|correction|नहीं|नही|नको|नाही|दुरुस्ती|सुधारणा)[,\s:]+/iu;
function stripPrefix(raw){return raw.replace(correction,"").replace(/^(?:set|change|make|update)\s+(?:the\s+)?/i,"").replace(/^expense\s+/i,"");}
export function isExpenseFieldText(raw){
 const s=String(raw||"").trim();
 return correction.test(s)||fieldPrefix.test(stripPrefix(s));
}
export function applyExpenseText(form,raw,categories,today){
 const fail=reason=>({ok:false,form,notice:reason+" No fields changed. Verify or repeat the instruction."});
 const text=String(raw||"").trim();if(!text||text.length>500)return fail("Instruction too long or empty.");
 const next={...form},seen=new Set();
 for(const part of text.split(/\s*;\s*/)){
  const m=stripPrefix(part).match(fieldPattern);
  if(!m)return fail("Use explicit fields: category, amount, method, description, reference or date.");
  const k=fieldAliases[m[1].toLowerCase()];let v=m[2].trim();
  if(seen.has(k))return fail("A field occurs twice.");seen.add(k);
  if(k==="category"){const found=findUniqueActive(categories,v);if(!found)return fail("Choose one exact active expense category.");next.categoryId=found.id;}
  else if(k==="amount"){
   v=digits(v).replace(/^₹\s*/,"").replace(/\s*(?:rupees|rs\.?|रुपये|रुपए)$/iu,"").trim();
   if(Object.hasOwn(words,v.toLowerCase()))v=String(words[v.toLowerCase()]);
   if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(v)||Number(v)<=0)return fail("Enter a positive amount with at most two decimals.");
   next.amount=v;
  }else if(k==="method"){v=Object.hasOwn(methodAliases,v)?methodAliases[v]:v.toUpperCase().replace(/\s+/g,"_");if(!methods.includes(v))return fail("Choose a supported payment method.");next.method=v;}
  else if(k==="date"){v=digits(v);if(["today","आज"].includes(v.toLowerCase()))v=today;const d=new Date(v+"T00:00:00Z");if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(+d)||d.toISOString().slice(0,10)!==v||v>today)return fail("Use a valid expense date no later than today.");next.date=v;}
  else {if(!v||v.length>(k==="description"?300:180))return fail("Check the field length.");next[k]=v;}
 }
 return {ok:true,form:next,notice:"Expense draft updated locally. Review before recording."};
}

 // Bounded, ephemeral per-conversation input queue. Overflow is an explicit
 // unresolved instruction, not a silently dropped correction.
 export function enqueueExpenseCommand(queue,id,raw){
  const old=Array.isArray(queue)?queue:[];
  if(old.length>=17)return old;
  const text=String(raw||"");
  return [...old,{id,raw:old.length>=16||text.length>500?"correction: incomplete instruction":text}];
 }
 export function applyExpenseCommands(state,commands,categories,today){
  if(state.status!=="editing")return {...state,notice:"Expense has already been attempted. Check history before starting a new draft."};
  let next=state;
  for(const command of commands){
   const result=applyExpenseText(next.form,command.raw,categories,today);
   next={...next,revision:next.revision+1,form:result.form,unclear:!result.ok||next.unclear,notice:result.notice};
  }
  return next;
 }
