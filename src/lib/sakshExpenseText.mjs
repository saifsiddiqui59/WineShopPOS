import {methods,findUniqueActive} from "./sakshFinance.mjs";
const words={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10};
const normalize=s=>String(s||"").trim().replace(/[०-९]/g,d=>String(d.charCodeAt(0)-0x966));
const prefix=/^(?:(?:no|actually|correction)[,\s:]+)?(?:(?:set|change|make|update)\s+(?:the\s+)?)?(?:expense\s+)?(category|amount|payment method|method|description|reference|date|राशि|रक्कम)\b/iu;
export function isExpenseFieldText(raw){const s=normalize(raw);return prefix.test(s)||/^(?:राशि|रक्कम)(?:\s|:)/u.test(s)||/^(?:no|actually|correction)[,\s:]+/i.test(s);}
export function applyExpenseText(form,raw,categories,today){
 const fail=reason=>({ok:false,form,notice:reason+" No fields changed. Verify or repeat the instruction."});
 let text=normalize(raw);if(!text||text.length>500)return fail("Instruction too long or empty.");
 const next={...form},seen=new Set();
 for(let part of text.split(/\s*;\s*/)){
  part=part.replace(/^(?:no|actually|correction)[,\s:]+/i,"").replace(/^(?:set|change|make|update)\s+(?:the\s+)?/i,"").replace(/^expense\s+/i,"");
  const m=part.match(/^(category|amount|payment method|method|description|reference|date|राशि|रक्कम)(?:\s*[:=]\s*|\s+(?:is\s+|to\s+)?)(.+)$/iu);
  if(!m)return fail("Use explicit fields: category, amount, method, description, reference or date.");
  let k=m[1].toLowerCase(),v=m[2].trim();
  if(["राशि","रक्कम"].includes(k))k="amount";
  if(k==="payment method")k="method";
  if(seen.has(k))return fail("A field occurs twice.");seen.add(k);
  if(k==="category"){const found=findUniqueActive(categories,v);if(!found)return fail("Choose one exact active expense category.");next.categoryId=found.id;}
  else if(k==="amount"){
   v=v.replace(/^₹\s*/,"").replace(/\s*(?:rupees|rs\.?|रुपये)$/iu,"").trim();
   if(Object.hasOwn(words,v.toLowerCase()))v=String(words[v.toLowerCase()]);
   if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(v)||Number(v)<=0)return fail("Enter a positive amount with at most two decimals.");
   next.amount=v;
  }else if(k==="method"){v=v.toUpperCase().replace(/\s+/g,"_");if(!methods.includes(v))return fail("Choose a supported payment method.");next.method=v;}
  else if(k==="date"){if(v.toLowerCase()==="today")v=today;const d=new Date(v+"T00:00:00Z");if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(+d)||d.toISOString().slice(0,10)!==v||v>today)return fail("Use a valid expense date no later than today.");next.date=v;}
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
