// Silent live billing is local-only. Final utterances revise an uncommitted draft,
// never the POS cart, payment, sale, stock or other shop data.
import {parseBillDraft,formatBillDraft} from "./sakshBillDraft.mjs";
const words={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20};
const NUM="(?:\\d{1,3}|"+Object.keys(words).join("|")+")";
const quantity=x=>/^\d+$/u.test(x)?Number(x):words[x.toLowerCase()];
const clean=x=>String(x||"").trim().replace(/[.!?।]+$/u,"").trim();
const normalized=x=>clean(x).toLowerCase().replace(/\b(cans|bottles|pieces|packs)\b/gu,m=>m.slice(0,-1)).replace(/\s+/gu," ").trim();
const unitOnly=x=>/^(?:more|can|cans|bottle|bottles|piece|pieces|pack|packs|of them|of those|of these|it|them)$/iu.test(x);
const initial=/^(?:(?:prepare|make|create|draft)(?:\s+(?:a|the|new))?\s+bill|bill)(?:\s+for|\s*:)\s*/iu;
const cancel=/^(?:cancel (?:that|this|the bill|bill|draft)|discard (?:that|this|the bill|bill|draft)|start over)$/iu;
export const emptyLiveBill=()=>({revision:0,rows:[],status:"empty",notice:"Say: bill for 2 Tuborg cans."});
function fail(state,notice){return {...state,revision:state.revision+1,status:"clarify",notice};}
function result(state,rows,notice){
 if(!rows.length)return {...state,revision:state.revision+1,rows:[],status:"empty",notice};
 const validated=parseBillDraft(formatBillDraft(rows));
 return validated?{revision:state.revision+1,rows:validated,status:"ready",notice}:fail(state,"Check quantities and product names. Draft was not changed.");
}
function readLine(text){
 const match=clean(text).match(new RegExp("^("+NUM+")\\s*(?:[x×]\\s*)?\\s+(.+)$","iu"))||clean(text).match(new RegExp("^("+NUM+")\\s*[x×]\\s*(.+)$","iu"));
 if(!match)return null;
 const n=quantity(match[1]),query=clean(match[2]);
 if(!Number.isInteger(n)||n<1||n>100||!query||query.length>120||/[;\n]/u.test(query)||/\b(?:payment|confirm|checkout|send|delete|refund|finish|complete)\b/iu.test(query))return null;
 return {quantity:n,query};
}
function target(rows,query){
 const q=normalized(query);
 if(!q)return rows.length===1?0:-1;
 if(/^(?:can|bottle|piece|pack)$/iu.test(q)){const matches=rows.map((r,i)=>normalized(r.query).split(" ").includes(q)?i:-1).filter(i=>i>=0);return matches.length===1?matches[0]:-1;}
 if(unitOnly(q))return rows.length===1?0:-1;
 const matches=rows.map((r,i)=>normalized(r.query)===q?i:-1).filter(i=>i>=0);
 return matches.length===1?matches[0]:-1;
}
function mergeAdd(rows,line){
 const next=rows.map(r=>({...r}));
 const i=target(next,line.query);
 if(i>=0)next[i].quantity+=line.quantity;else next.push(line);
 return next;
}
export function reviseLiveBill(previous,raw){
 const state=previous||emptyLiveBill(),text=clean(raw);
 if(!text||text.length>500)return fail(state,"Speech was incomplete or too long. Repeat the instruction.");
 if(cancel.test(text))return result(state,[],"Draft cancelled. No cart changes.");
 if(initial.test(text)){
   // A correction can occur inside the same final speech result.
   const parts=text.replace(initial,"").split(/\s*[,;]\s*(?=(?:no|actually|make it|change it)\b)|\s+(?=(?:no|actually)\s+(?:\d|one|two|three|four|five|six|seven|eight|nine|ten)\b)/iu);
   const lines=parts.shift().split(/\s*(?:;|\band\b)\s*/iu).map(readLine);
   if(!lines.length||lines.some(x=>!x))return fail(state,"Say bill for a quantity and exact product name.");
   let next=result(state,lines,"Draft prepared. Keep speaking to correct it.");
   for(const correction of parts){if(next.status!=="ready")break;next=reviseLiveBill(next,correction);}
   return next;
 }
 if(!state.rows.length)return fail(state,"Start with: bill for 2 Tuborg cans.");
 const rows=state.rows.map(r=>({...r}));
 const set=text.match(new RegExp("^(?:no[, ]*(?:make it\\s+)?|actually[, ]*(?:make it\\s+)?|make it\\s+|change it to\\s+|set it to\\s+)("+NUM+")(?:\\s+(.+))?$","iu"));
 if(set){
   const n=quantity(set[1]),i=target(rows,set[2]||"");
   if(i<0||!Number.isInteger(n)||n<0||n>100)return fail(state,"Which product should I change? Say the exact product name and quantity.");
   if(n===0)rows.splice(i,1);else rows[i].quantity=n;
   return result(state,rows,"Quantity corrected.");
 }
 const more=text.match(new RegExp("^(?:add|remove|subtract)\\s+("+NUM+")(?:\\s+(.+))?$","iu"));
 if(more){
   const n=quantity(more[1]),tail=clean(more[2]||"");
   if(!Number.isInteger(n)||n<1||n>100)return fail(state,"Use a quantity from 1 to 100.");
   if(/^add\b/iu.test(text)&&tail&&!unitOnly(tail)){
     const line=readLine(more[1]+" "+tail);
     return line?result(state,mergeAdd(rows,line),"Product added to draft."):fail(state,"Check the product name.");
   }
   const i=target(rows,tail);
   if(i<0)return fail(state,"Which product should I change? Say its exact name.");
   const next=rows[i].quantity+(/^add\b/iu.test(text)?n:-n);
   if(next<0)return fail(state,"Cannot remove more than the draft quantity.");
   if(next===0)rows.splice(i,1);else rows[i].quantity=next;
   return result(state,rows,"Quantity corrected.");
 }
 const replace=text.match(/^(?:actually|replace it with|change product to)\s+(.+)$/iu);
 if(replace&&rows.length===1&&!unitOnly(replace[1])&&!/\b(?:payment|confirm|checkout|send|delete|refund|finish|complete|bill)\b/iu.test(replace[1])){
   rows[0].query=clean(replace[1]);return result(state,rows,"Product corrected.");
 }
 return fail(state,"Not a recognized draft instruction. Repeat the correction or start a new draft.");
}
// Only a unique active catalogue match may be transferred to the existing review flow.
export function resolveLiveBill(state,products,expectedRevision){
 if(state?.revision!==expectedRevision||state.status!=="ready"||!state.rows.length)return {ok:false,error:"Draft changed or needs clarification. Review the latest version."};
 const rows=[];
 for(const row of state.rows){
   const matches=products.filter(p=>p.active&&normalized(p.name)===normalized(row.query));
   if(matches.length!==1)return {ok:false,error:"Choose a unique exact catalogue product: "+row.query};
   rows.push({query:matches[0].name,quantity:row.quantity});
 }
 const valid=parseBillDraft(formatBillDraft(rows));
 return valid?{ok:true,rows:valid}:{ok:false,error:"Invalid bill quantities."};
}

