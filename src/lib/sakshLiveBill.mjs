// Silent live billing is local-only. Final utterances revise an uncommitted draft,
// never the POS cart, payment, sale, stock or other shop data.
import {parseBillDraft,formatBillDraft,matchBillProducts,catalogueBillKey,suggestBillProducts,prepareBillCatalogue,normalizeBillUnitToken,matchSpokenBillProducts} from "./sakshBillDraft.mjs";
const words={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20};
Object.assign(words,{"शून्य":0,"एक":1,"दो":2,"दोन":2,"तीन":3,"चार":4,"पाँच":5,"पांच":5,"पाच":5,"छह":6,"सहा":6,"सात":7,"आठ":8,"नौ":9,"नऊ":9,"दस":10,"दहा":10,"ग्यारह":11,"अकरा":11,"बारह":12,"बारा":12,"तेरह":13,"तेरा":13,"चौदह":14,"चौदा":14,"पंद्रह":15,"पंधरा":15,"सोलह":16,"सोळा":16,"सत्रह":17,"सतरा":17,"अठारह":18,"अठरा":18,"उन्नीस":19,"एकोणीस":19,"बीस":20,"वीस":20,ek:1,do:2,don:2,teen:3,tin:3,chaar:4,char:4,paanch:5,panch:5,paach:5,chhe:6,saha:6,saat:7,aath:8,nau:9,nauu:9,das:10,daha:10});
const NUM="(?:\\d{1,3}|"+Object.keys(words).sort((a,b)=>b.length-a.length).join("|")+")";
const quantity=x=>/^\d+$/u.test(x)?Number(x):words[x.toLowerCase()];
const clean=x=>String(x||"").normalize("NFC").replace(/[०-९]/gu,d=>String(d.charCodeAt(0)-0x0966)).trim().replace(/[.!?।]+$/u,"").trim();
const normalized=x=>clean(x).toLowerCase().replace(/\b(cans|bottles|pieces|packs)\b/gu,m=>m.slice(0,-1)).split(/\s+/u).map(normalizeBillUnitToken).join(" ").trim();
const unitOnly=x=>/^(?:more|can|bottle|piece|pack|of them|of those|of these|it|them)$/iu.test(normalized(x));
const initial=/^(?:(?:prepare|make|create|draft)(?:\s+(?:a|the|new))?\s+bill|bill)(?:\s+for|\s*:)\s*/iu;
const cancel=/^(?:cancel (?:that|this|the bill|bill|draft)|discard (?:that|this|the bill|bill|draft)|start over)$/iu;
// Normalize only anchored command phrases; never transliterate or guess a brand.
// The browser's chosen language pack remains responsible for the actual transcript.
export function normalizeLiveInstruction(raw){
 let s=clean(raw);
 const localCancel=/^(?:(?:बिल|ड्राफ्ट|मसुदा|bill)\s+(?:रद्द (?:करो|करा|कर दो)|कॅन्सल (?:करा|करो)|कैंसल (?:करो|कर दो)|cancel (?:karo|kara))|रद्द करा|रद्द करो|cancel karo|cancel kara)$/iu;
 if(localCancel.test(s))return "cancel draft";
 // Local-language billing prefixes and common noun-first suffixes.
 s=s.replace(/^(?:बिल (?:बनाओ|बनाइए|बनाएं|बनवा|तयार करा|बनाना है|के लिए|फॉर)|बिलासाठी|bill (?:banao|banwa|ke liye|sathi))[\s,:]+/iu,"bill for ");
 if(!initial.test(s)){
   const m=s.match(/^(.+?)(?:\s+(?:का|की|के|चं|चा|ची|चे)|चे|चा|ची|चं)?\s+(?:बिल|bill)\s+(?:बनाओ|बनाइए|बनाएं|बनवा|तयार करा|करा|banao|banwa|kara)$/iu);
   if(m)s="bill for "+m[1].trim();
 }
 // Local correction boundaries can occur in a combined utterance.
 s=s.replace(/(^|[\s,;])(?:नहीं|नही|नाही|नको|nahi|nako)(?=$|[\s,])/giu,(_,p)=>p+"no");
 const stripSet=x=>x.replace(/(?:\s+(?:कर दो|कर देना|करो|करा|करून द्या|ठेवा|रखो|kar do|karo|kara))$/iu,"").trim();
 if(initial.test(s)){
   const parts=s.split(/(?:\s*[,;]\s*|\s+)(?=no(?:[, ]|$))/iu);
   if(parts.length>1)return parts[0]+parts.slice(1).map(p=>"; "+normalizeLiveInstruction(p)).join("");
   return s;
 }
 if(/^no(?:[, ]|$)/iu.test(s))return stripSet(s);
 const addSuffix=s.match(new RegExp("^(?:और\\s+|आणखी\\s+|aur\\s+|aankhi\\s+)?("+NUM+")(?:\\s+(.+?))?\\s+(?:और जोड़ो|और डालो|जोड़ो|डालो|वाढवा|जोडा|टाका|add karo|add kara)$","iu"));
 if(addSuffix)return "add "+addSuffix[1]+" "+(addSuffix[2]||"more");
 const removeSuffix=s.match(new RegExp("^("+NUM+")(?:\\s+(.+?))?\\s+(?:कम करो|हटाओ|निकालो|कमी करा|काढा|remove karo|remove kara)$","iu"));
 if(removeSuffix)return "remove "+removeSuffix[1]+(removeSuffix[2]?" "+removeSuffix[2]:"");
 const extra=s.match(new RegExp("^(?:और|आणखी|aur|aankhi)\\s+("+NUM+")(?:\\s+(.+))?$","iu"));
 if(extra)return "add "+extra[1]+" "+(extra[2]||"more");
 const explicitSet=s.match(new RegExp("^("+NUM+")(?:\\s+(.+?))?\\s+(?:कर दो|करो|करा|करून द्या|ठेवा|रखो|kar do|karo|kara)$","iu"));
 if(explicitSet)return "make it "+explicitSet[1]+(explicitSet[2]?" "+explicitSet[2]:"");
 const englishMore=s.match(new RegExp("^("+NUM+")\\s+(?:more|और|aur)(?:\\s+(.+))?$","iu"));
 if(englishMore)return "add "+englishMore[1]+" "+(englishMore[2]||"more");
 const nounFirst=s.match(new RegExp("^(.+?)\\s+("+NUM+")\\s+(?:कर दो|करो|करा|करून द्या|ठेवा|रखो|kar do|karo|kara)$","iu"));
 if(nounFirst&&!new RegExp("^"+NUM+"(?:\\s|$)","iu").test(nounFirst[1]))return "make it "+nounFirst[2]+" "+nounFirst[1];
 return s;
}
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
function target(rows,query,products=[],aliases=[]){
 const q=normalized(query);
 if(!q)return rows.length===1?0:-1;
 if(/^(?:can|bottle|piece|pack)$/iu.test(q)){const matches=rows.map((r,i)=>{const items=matchingLiveProducts(r.query,products,aliases);const named=items.length===1?normalized(items[0].name).split(" "):[];return normalized(r.query).split(" ").includes(q)||named.includes(q)||(q==="bottle"&&items.length===1&&items[0].sizeMl>1&&!named.includes("can"))?i:-1;}).filter(i=>i>=0);return matches.length===1?matches[0]:-1;}
 if(unitOnly(q))return rows.length===1?0:-1;
 const wanted=matchingLiveProducts(query,products,aliases);
 const same=(a,b)=>a===b||Boolean(a.id&&b.id&&a.id===b.id);
 const matches=rows.map((r,i)=>{
   const exact=normalized(r.query)===q;
   const found=matchingLiveProducts(r.query,products,aliases);
   const overlap=found.some(p=>wanted.some(w=>same(p,w)));
   return exact||overlap?{i,confirmed:exact||found.length===1}:null;
 }).filter(Boolean);
 // Corrections can use the current draft as context, but never choose between
 // two existing rows or modify a row with an unresolved variant by inference.
 return matches.length===1&&matches[0].confirmed?matches[0].i:-1;
}
// A report of unavailability is not consent to remove or replace anything.
function unavailableProductQuery(raw){
 const m=clean(raw).match(/^(.+?)\s+(?:(?:is\s+)?(?:out of stock|not available|unavailable)|(?:नहीं|नही|nahi|no)\s+(?:है|hai)|नाही|नाहीये|nahiye|no)$/iu);
 return m?m[1].trim():null;
}
function reviewUnavailableProduct(state,query,products,aliases){
 const wanted=matchingLiveProducts(query,products,aliases);
 const same=(a,b)=>a===b||Boolean(a.id&&b.id&&a.id===b.id);
 const rows=wanted.length===1?state.rows.filter(row=>{
   const found=matchingLiveProducts(row.query,products,aliases);
   return found.length===1&&same(found[0],wanted[0]);
 }):[];
 if(rows.length!==1)return fail(state,"Product availability unclear. Name the exact draft product and explicitly remove or replace it. Draft unchanged.");
 const name=rows[0].query;
 return fail(state,"Product reported unavailable. Say remove all "+name+" or replace "+name+" with the exact replacement. Draft unchanged.");
}
function mergeAdd(rows,line,products,aliases){
 const next=rows.map(r=>({...r}));
 // New items must still resolve independently; an ambiguous brand is not
 // permission to add the existing variant merely because it is on the bill.
 const wanted=matchingLiveProducts(line.query,products,aliases);
 const matches=next.map((r,i)=>{
   const found=matchingLiveProducts(r.query,products,aliases);
   return normalized(r.query)===normalized(line.query)||(wanted.length===1&&found.length===1&&(wanted[0]===found[0]||Boolean(wanted[0].id&&wanted[0].id===found[0].id)))?i:-1;
 }).filter(i=>i>=0);
 const i=matches.length===1?matches[0]:-1;
 if(i>=0)next[i].quantity+=line.quantity;else next.push(line);
 return next;
}
// Recognize bounded operation boundaries without splitting a product name on
// an ordinary "and". The quantity/command must actually follow the connector.
function compoundParts(raw){
 const text=clean(raw);
 const marker="(?:no|actually|make it|change it to|set|change|add|remove|subtract|replace|cancel|discard|start over|नहीं|नही|नाही|नको|nahi|nako|आणखी|aankhi|aur|और)";
 const next="(?=(?:"+marker+"|"+NUM+")(?:[\\s,;]|$))";
 const separator=new RegExp("(?:\\s*[,;]\\s*(?:(?:and|then|और|आणि|मग|फिर)\\s+)?|\\s+(?:and then|and|then|और|आणि|मग|फिर)\\s+)"+next+"|\\s+(?=(?:no|actually|नहीं|नही|नाही|नको|nahi|nako)(?:[\\s,]|$))","giu");
 const parts=[];let from=0;
 for(const match of text.matchAll(separator)){
   const prefix=text.slice(from,match.index).trim();
   // "No, make it three" is one correction, not two instructions.
   if(!prefix||/^(?:no|actually|नहीं|नही|नाही|नको|nahi|nako)$/iu.test(prefix))continue;
   parts.push(prefix);from=match.index+match[0].length;
 }
 parts.push(text.slice(from).trim());
 return parts;
}
export function reviseLiveBill(previous,raw,products=[],aliases=[]){
 const state=previous||emptyLiveBill(),input=clean(raw);
 if(!input||input.length>500)return fail(state,"Speech was incomplete or too long. Repeat the instruction.");
 const unavailable=unavailableProductQuery(input);
 if(unavailable!==null)return reviewUnavailableProduct(state,unavailable,products,aliases);
 const counter=input.startsWith("counter sequence: ");
 const parts=compoundParts(counter?input.slice("counter sequence: ".length):input);
 if(parts.length===1&&!counter)return reviseSingleBill(state,input,products,aliases);
 if(parts.length>10||parts.some(p=>!p))return fail(state,"Repeat a shorter billing instruction.");
 let next=state;
 for(let i=0;i<parts.length;i++){
   let command=normalizeLiveInstruction(parts[i]);
   if((i>0||counter)&&!isLiveBillInstruction(command,Boolean(next.rows.length))){
     const line=readLine(command);
     if(!line||unitOnly(line.query))return fail(state,"Part of the instruction was unclear. The previous draft was kept.");
     if(products.length&&!matchingLiveProducts(line.query,products,aliases).length&&!suggestBillProducts(normalized(line.query),products,aliases).length)return fail(state,"Product not verified. The previous draft was kept.");
     command=next.rows.length?"add "+line.quantity+" "+line.query:"bill for "+line.quantity+" "+line.query;
   }
   // Starting/cancelling an entirely different bill mid-command is not additive.
   if(i>0&&(initial.test(command)||cancel.test(command)))return fail(state,"Start or cancel a bill separately. The previous draft was kept.");
   const revised=reviseSingleBill(next,command,products,aliases);
   if(revised.status==="clarify")return fail(state,"Part of the instruction was unclear. The previous draft was kept. "+revised.notice);
   if(products.length&&revised.rows.some(r=>!matchingLiveProducts(r.query,products,aliases).length&&!suggestBillProducts(normalized(r.query),products,aliases).length))return fail(state,"Product not verified. The previous draft was kept.");
   next=revised;
 }
 return {...next,revision:state.revision+1,notice:"Combined billing instruction applied. Review the latest draft."};
}
function reviseSingleBill(previous,raw,products=[],aliases=[]){
 const state=previous||emptyLiveBill(),text=normalizeLiveInstruction(raw);
 if(!text||text.length>500)return fail(state,"Speech was incomplete or too long. Repeat the instruction.");
 const unavailable=unavailableProductQuery(raw);
 if(unavailable!==null)return reviewUnavailableProduct(state,unavailable,products,aliases);
 if(cancel.test(text))return result(state,[],"Draft cancelled. No cart changes.");
 if(initial.test(text)){
   // A correction can occur inside the same final speech result.
   const parts=text.replace(initial,"").split(/\s*[,;]\s*(?=(?:no|actually|make it|change it)\b)|\s+(?=(?:no|actually)\s+(?:\d|one|two|three|four|five|six|seven|eight|nine|ten)\b)/iu);
   // compoundParts already identifies explicit quantity/operation boundaries.
   // Keep ordinary conjunctions inside a catalogue name.
   const lines=[readLine(parts.shift())];
   if(!lines.length||lines.some(x=>!x))return fail(state,"Say bill for a quantity and exact product name.");
   let next=result(state,lines,"Draft prepared. Keep speaking to correct it.");
   for(const correction of parts){if(next.status!=="ready")break;next=reviseLiveBill(next,correction,products,aliases);}
   return next;
 }
 if(text.startsWith("counter add: ")&&state.rows.length){
   const lines=parseBillDraft(text.slice("counter add: ".length));
   if(!lines||lines.some(line=>!matchingLiveProducts(line.query,products,aliases).length&&!suggestBillProducts(normalized(line.query),products,aliases).length))return fail(state,"Repeat the product and quantity.");
   // A standalone repeat may be the cashier echoing the customer, not an
   // additional order. Require a unique catalogue identity and equal quantity.
   // Explicit "add" instructions and compound sequences retain their meaning.
   if(lines.length===1){
     const line=lines[0],wanted=matchingLiveProducts(line.query,products,aliases);
     if(wanted.length===1&&state.rows.some(row=>{
       if(row.quantity!==line.quantity)return false;
       const found=matchingLiveProducts(row.query,products,aliases);
       return found.length===1&&(found[0]===wanted[0]||Boolean(found[0].id&&found[0].id===wanted[0].id));
     }))return fail(state,"Possible repeated order. Say add "+line.quantity+" "+line.query+" for extra items, or keep the previous draft.");
   }
   let rows=state.rows;
   for(const line of lines)rows=mergeAdd(rows,line,products,aliases);
   return result(state,rows,"Products added to draft.");
 }
 if(!state.rows.length)return fail(state,"Start with: bill for 2 Tuborg cans.");
 const rows=state.rows.map(r=>({...r}));
 // Explicitly named operations let a cashier correct one line of a multi-item
 // draft without relying on "it", guessing a variant, or touching the cart.
 const namedSet=text.match(new RegExp("^(?:set|change)\\s+(.+?)\\s+to\\s+("+NUM+")$","iu"));
 if(namedSet&&!/^it$/iu.test(namedSet[1])){
   const query=clean(namedSet[1]),n=quantity(namedSet[2]);
   const i=unitOnly(query)||/^all$/iu.test(query)?-1:target(rows,query,products,aliases);
   if(i<0||!Number.isInteger(n)||n<0||n>100)return fail(state,"Choose a unique draft product and a quantity from 0 to 100.");
   if(n===0)rows.splice(i,1);else rows[i].quantity=n;
   return result(state,rows,"Named product quantity corrected.");
 }
 const removeAll=text.match(/^remove\s+all\s+(.+)$/iu);
 if(removeAll){
   const query=clean(removeAll[1]),i=unitOnly(query)||/^all$/iu.test(query)?-1:target(rows,query,products,aliases);
   if(i<0)return fail(state,"Choose a unique draft product to remove.");
   rows.splice(i,1);return result(state,rows,"Product removed from draft. No cart changes.");
 }
 const namedReplace=text.match(/^replace\s+(.+?)\s+with\s+(.+)$/iu);
 if(namedReplace&&!/^it$/iu.test(namedReplace[1])){
   const query=clean(namedReplace[1]),i=unitOnly(query)||/^all$/iu.test(query)?-1:target(rows,query,products,aliases);
   if(i<0)return fail(state,"Choose a unique draft product to replace.");
   const line=readLine(rows[i].quantity+" "+namedReplace[2]);
   if(!line||unitOnly(line.query)||matchingLiveProducts(line.query,products,aliases).length!==1)return fail(state,"Choose a unique catalogue replacement. The previous draft was kept.");
   rows.splice(i,1);
   return result(state,mergeAdd(rows,line,products,aliases),"Named product replaced. Review quantities.");
 }
 const set=text.match(new RegExp("^(?:no[, ]*(?:make it\\s+)?|actually[, ]*(?:make it\\s+)?|make it\\s+|change it to\\s+|set it to\\s+)("+NUM+")(?:\\s+(.+))?$","iu"));
 if(set){
   const n=quantity(set[1]),i=target(rows,set[2]||"",products,aliases);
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
     return line?result(state,mergeAdd(rows,line,products,aliases),"Product added to draft."):fail(state,"Check the product name.");
   }
   const i=target(rows,tail,products,aliases);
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
// Short quantity-first phrases are accepted only after entering Billing.
// A repeated quantity-first phrase adds a line; explicit "no/make it" changes it.
// Exact, non-order conversation only. Do not swallow stock shortages, quantities,
// product names, mixed utterances or explicit correction/cancellation commands.
export function isCounterSmallTalk(raw){
 const text=clean(raw).toLowerCase().replace(/\s+/gu," ");
 return /^(?:ok|okay|yes|thank you|thanks|alright|ठीक है|हाँ|हां|धन्यवाद|ठीक आहे|हो|बरं|बरं आहे|haan|ha|theek hai|thik hai|thik aahe|barobar)$/u.test(text)
   || /^(?:how much(?: is (?:it|this|that))?|what(?: is|'s) the (?:price|total)(?: of (?:this|that|it))?|कितने का है|कितना हुआ|कितने पैसे हुए|किंमत किती|किती झाले|kitna hua|kitne ka hai|kiti zale|kiti jhale)$/u.test(text);
}
// Read-only counter price replies. Never infer a missing price or mutate a draft.
export function localBillPriceReply(raw,state,products,aliases=[],catalogueReady=true){
 const text=clean(raw).replace(/\s+/gu," ");
 if(!text||text.length>500||/[;\n]/u.test(String(raw))||compoundParts(text).length!==1)return null;
 const total=/^(?:what(?: is|'s) the (?:bill )?total|bill total|total price|कितना हुआ|कितने पैसे हुए|किती झाले|kitna hua|kiti zale|kiti jhale)$/iu.test(text);
 const generic=/^(?:how much(?: is (?:it|this|that))?|what(?: is|'s) the price(?: of (?:this|that|it))?|कितने का है|किंमत किती|kitne ka hai)$/iu.test(text);
 const named=text.match(/^(?:what(?: is|'s) the price of|price of|how much is)\s+(.+)$/iu)||text.match(/^(.+?)\s+(?:कितने का है|किंमत किती|kitne ka hai)$/iu);
 if(!total&&!generic&&!named)return null;
 if(named&&!generic&&/\b(?:checkout|payment|confirm|cancel|discard|add|remove|subtract|replace|undo|delete|send|refund)\b/iu.test(named[1]))return null;
 if(!catalogueReady)return "Catalogue not ready. Check prices after it loads.";
 if(total){
   if(state?.status!=="ready"||!state.rows.length)return "Review the draft before requesting its total.";
   const summary=liveBillSummary(state,products,aliases);
   return summary.totalPaise===null?"Total not verified. Check all draft products and prices.":"Draft total: ₹"+(summary.totalPaise/100).toFixed(2)+".";
 }
 let query=named?.[1];
 if(generic){
   if(state?.rows?.length!==1)return "Which product? Say its exact name, or ask for the bill total.";
   query=state.rows[0].query;
 }
 const matches=matchingLiveProducts(query,products,aliases);
 const p=matches.length===1?matches[0]:null;
 const price=p?.price==null?NaN:Number(p.price),paise=Math.round(price*100);
 if(!p?.id||!Number.isFinite(price)||price<=0||!Number.isSafeInteger(paise)||paise<=0)return "Price not verified. Say the exact product name and size.";
 return p.name+": ₹"+(paise/100).toFixed(2)+" each.";
}
// Shop-scoped snapshot only. Missing stock is not a confirmed zero.
export function localBillStockReply(raw,state,products,aliases=[],inventory={},syncStatus="IDLE",catalogueReady=true){
 const text=clean(raw).replace(/\s+/gu," ");
 if(!text||text.length>500||/[;\n]/u.test(String(raw))||compoundParts(text).length!==1||unavailableProductQuery(text)!==null)return null;
 const generic=/^(?:is (?:it|this|that) (?:available|in stock)|(?:it|this|that) in stock)$/iu.test(text);
 const named=text.match(/^is\s+(.+?)\s+(?:available|in stock)$/iu)||text.match(/^how many\s+(.+?)\s+(?:are|is) in stock$/iu)||text.match(/^stock of\s+(.+)$/iu)||text.match(/^(.+?)\s+(?:स्टॉक में है|स्टॉकमध्ये आहे)$/iu);
 if(!generic&&!named)return null;
 if(named&&!generic&&/\b(?:not|no|checkout|payment|confirm|cancel|discard|add|remove|subtract|replace|undo|delete|send|refund)\b/iu.test(named[1]))return null;
 if(!catalogueReady)return "Catalogue not ready. Check stock after it loads.";
 let query=named?.[1];
 if(generic){
   if(state?.rows?.length!==1)return "Which product? Say its exact name.";
   query=state.rows[0].query;
 }
 const matches=matchingLiveProducts(query,products,aliases);
 const p=matches.length===1?matches[0]:null;
 if(!p?.id)return "Stock not verified. Say the exact product name and size.";
 const known=inventory!=null&&Object.hasOwn(inventory,p.id),rawStock=known?inventory[p.id]:null;
 const stock=rawStock==null||rawStock===""?NaN:Number(rawStock);
 if(!Number.isSafeInteger(stock)||stock<0)return p.name+": stock not verified.";
 return p.name+": "+stock+" units in the current stock snapshot."+(syncStatus==="LIVE"?"":" Live sync is not confirmed.");
}
// Polite words around an order. Only these are removed: anything else left over
// ("tomorrow", "in the fridge") still fails the product match below.
const CALL="(?:भैया|भाई|भाऊ|दादा|bhaiya|bhai|bhau|boss|please|प्लीज)";
const ASK="(?:(?:can|could|may) (?:i|we|you)(?: please)? (?:get|have|give (?:me|us))|(?:i|we)(?: want|(?: would|[’']d) like| need|(?: will|[’']ll) (?:take|have))|(?:give|get) (?:me|us)|मुझे|मुझको|हमें|हमको|मला|आम्हाला|mujhe|hume|mala|amhala)";
const GIVE="(?:दे दो|दे दीजिए|दे दीजिये|दे देना|देना|दीजिए|दीजिये|चाहिए|चाहिये|दे द्या|द्या|पाहिजे|पाहिजेत|हवी|हवे|de do|dedo|de dena|dena|dijiye|chahiye|dya|pahije|pahijet)";
const politeStart=new RegExp("^(?:"+CALL+"[\\s,]+)*(?:"+ASK+"\\s+)?(?:"+CALL+"[\\s,]+)*","iu");
const politeEnd=new RegExp("(?:[\\s,]+"+CALL+")*(?:\\s+"+GIVE+")?(?:[\\s,]+"+CALL+")*$","iu");
// "एक Corona दो" is "give", but "तीन कर दो" is the existing "make it three".
const giveOne=new RegExp("^("+NUM+"\\s+.+?)(?<!\\s(?:कर|kar))\\s+(?:दो|do)$","iu");
// "I do not want two" must never become an order for two.
const REFUSAL=/(?:^|\s)(?:not|no|don[’']?t|never|without|नहीं|नही|नाही|नको|मत|nahi|nako|mat)(?=\s|$)/iu;
function withoutPoliteWords(input){
 if(input.length>500||REFUSAL.test(input))return input;
 const start=input.replace(politeStart,"").replace(/^an?\s+/iu,"one "),parts=compoundParts(start);
 const plain=parts.map(part=>part.replace(politeEnd,"").replace(giveOne,"$1").replace(/\b(bottles?|cans?) of\s+/iu,"$1 "));
 return start===input&&plain.every((part,i)=>part===parts[i])?input:plain.join(", ")||input;
}
export function counterBillInstruction(raw,state,products,aliases=[],inBilling=false){
 const input=clean(raw),plain=inBilling?withoutPoliteWords(input):input;
 if(plain!==input){
   const command=counterInstruction(plain,state,products,aliases,inBilling);
   if(isLiveBillInstruction(command,Boolean(state?.rows.length)))return command;
 }
 return counterInstruction(raw,state,products,aliases,inBilling);
}
function counterInstruction(raw,state,products,aliases,inBilling){
 const input=clean(raw);
 if(inBilling&&state?.rows.length&&unavailableProductQuery(input)!==null)return input;
 const clauses=compoundParts(input);
 if(clauses.length>1){
   const first=normalizeLiveInstruction(clauses[0]);
   if(isLiveBillInstruction(first,Boolean(state?.rows.length)))return input;
   if(inBilling){
     const lead=readLine(first);
     if(lead&&!unitOnly(lead.query)&&(matchingLiveProducts(lead.query,products,aliases).length||suggestBillProducts(normalized(lead.query),products,aliases).length))return "counter sequence: "+input;
   }
   return input;
 }
 const text=normalizeLiveInstruction(raw);
 if(!inBilling||isLiveBillInstruction(text,Boolean(state?.rows.length)))return text;
 if(!text||text.length>500)return text;
 // A single remaining clause can contain a conjunction in a product name.
 const parts=[readLine(text)];
 if(!parts.length||parts.some(line=>!line||unitOnly(line.query)||(!matchingLiveProducts(line.query,products,aliases).length&&!suggestBillProducts(normalized(line.query),products,aliases).length)))return text;
 if(!state?.rows.length)return "bill for "+text;
 // Preserve all validated items without treating a second bare quantity as a replacement.
 return "counter add: "+formatBillDraft(parts);
}
// Only a unique active catalogue match may be transferred to the existing review flow.
export function resolveLiveBill(state,products,expectedRevision,aliases=[]){
 if(state?.revision!==expectedRevision||state.status!=="ready"||!state.rows.length)return {ok:false,error:"Draft changed or needs clarification. Review the latest version."};
 const rows=[];
 for(const row of state.rows){
   const matches=matchingLiveProducts(row.query,products,aliases);
   if(matches.length!==1)return {ok:false,error:"Choose a unique exact catalogue product: "+row.query};
   const key=catalogueBillKey(matches[0],products);
   if(!key)return {ok:false,error:"Catalogue item needs a unique barcode or SKU: "+row.query};
   rows.push({query:key,quantity:row.quantity});
 }
 const valid=parseBillDraft(formatBillDraft(rows));
 return valid?{ok:true,rows:valid}:{ok:false,error:"Invalid bill quantities."};
}


export function matchingLiveProducts(query,products,aliases=[]){
 // Exact identifiers are catalogue keys, not spoken language. Preserve
 // punctuation, plural-looking segments and case-insensitive SKU identity
 // before applying voice normalization. Duplicate identifiers stay ambiguous.
 const raw=String(query??"").trim().toLowerCase();
 const identifiers=prepareBillCatalogue(products).identifiers.get(raw);
 if(identifiers?.length)return identifiers.slice();
 return matchSpokenBillProducts(normalized(query),products,aliases);
}
export function chooseLiveBillProduct(state,index,name,products,expectedRevision){
 if(state?.revision!==expectedRevision||state.status!=="ready"||!Number.isInteger(index)||index<0||index>=state.rows.length)return null;
 const matches=matchingLiveProducts(name,products);
 if(matches.length!==1||![matches[0].name,matches[0].barcode,matches[0].sku].includes(name))return null;
 const key=catalogueBillKey(matches[0],products);if(!key)return null;
 const rows=state.rows.map((r,i)=>i===index?{...r,query:key}:r);
 return result(state,rows,"Catalogue product selected. Verify the quantity before review.");
}

// Identify only explicit billing instructions and bounded correction prefixes.
// Unknown speech must never automatically dispatch a transactional command.
export function isLiveBillInstruction(raw,hasDraft=false){
 const input=clean(raw);
 if(unavailableProductQuery(input)!==null)return Boolean(hasDraft);
 if(input.startsWith("counter sequence: "))return true;
 const text=normalizeLiveInstruction(compoundParts(input)[0]);
 if(initial.test(text))return true;
 return Boolean(hasDraft&&(isLiveBillUndo(text)||cancel.test(text)||text.startsWith("counter add: ")||/^(?:no(?:[, ]|$)|actually(?:[, ]|$)|make it\s+|change it to\s+|(?:set|change)\s+.+?\s+to\s+|add\s+|remove\s+|subtract\s+|replace\s+.+?\s+with\s+|change product to\s+)/iu.test(text)));
}
export function renewLiveVoiceDeadline(session,now){
 return Math.min(session.hardUntil,now+300000);
}

// Only explicit correction markers supersede an in-flight request. A new ordinary
// utterance is not consent to cancel, and an unrecognized replacement is reviewed.
export function pendingVoiceCorrection(raw,draftSource=null,products=[],aliases=[]){
 const text=clean(raw);
 if(!text||text.length>500)return null;
 const normalizedText=normalizeLiveInstruction(text);
 if(cancel.test(normalizedText)||/^(?:cancel (?:request|task)|stop (?:that|this|request|task))$/iu.test(normalizedText))return {kind:"cancel"};
 const marker=normalizedText.match(/^(?:no[, ]+|actually[, ]+|instead[, ]+|correction\s*:\s*|change (?:the )?(?:request|task) to\s+)(.+)$/iu);
 if(!marker)return null;
 const replacement=marker[1].trim();
 if(draftSource){
   const initialText=normalizeLiveInstruction(draftSource);
   const base=reviseLiveBill(emptyLiveBill(),initial.test(initialText)?initialText:"bill for "+initialText,products,aliases);
   if(base.status==="ready"&&isLiveBillInstruction(normalizedText,true)){
     const revised=reviseLiveBill(base,normalizedText,products,aliases);
     if(revised.status==="ready"||revised.status==="empty")return {kind:"bill",state:revised};
   }
   // Preserve the original request and correction for the user's explicit review.
   // Never truncate the product or quantity, or silently make another AI call.
   const prompt="AI bill: "+draftSource+"; correction: "+text;
   return prompt.length<=500?{kind:"review",text:prompt}:{kind:"clarify"};
 }
 return replacement.length<=500?{kind:"review",text:replacement}:{kind:"clarify"};
}

// Manual quantity edits use the same bounded draft reducer as voice corrections.
// An explicit acknowledgement discards the unrecognized instruction, not
// the preserved rows. It cannot resolve catalogue ambiguity or approve a sale.
export function keepPreviousLiveBill(state,expectedRevision){
 if(state?.revision!==expectedRevision||state.status!=="clarify"||!state.rows.length)return null;
 const rows=parseBillDraft(formatBillDraft(state.rows));
 if(!rows)return null;
 return {...state,rows,revision:state.revision+1,status:"ready",notice:"Previous draft kept. Unclear instruction ignored. Verify products and quantities before adding to cart."};
}
export function editLiveBillQuantity(state,index,raw,expectedRevision){
 if(state?.revision!==expectedRevision||state.status!=="ready"||!Number.isInteger(index)||index<0||index>=state.rows.length||!/^\d{1,3}$/.test(String(raw)))return null;
 const quantity=Number(raw);if(!Number.isInteger(quantity)||quantity<1||quantity>100)return null;
 const next=result(state,state.rows.map((row,i)=>i===index?{...row,quantity}:row),"Quantity edited. Review the latest draft.");
 return next.status==="ready"?next:null;
}

// Pure speculative rendering: incomplete speech must never update the saved draft,
// cancel a request, persist data, transfer a cart, or invoke AI.
export function previewLiveBill(previous,partial,products,aliases=[]){
 const state=previous||emptyLiveBill();
 if(!isLiveBillInstruction(partial,state.rows.length>0||state.status==="clarify"))return null;
 const next=reviseLiveBill(state,partial,products,aliases);
 if(next.status!=="ready"||!next.rows.length)return null;
 return {rows:next.rows.map(row=>{
   const matches=matchingLiveProducts(row.query,products,aliases);
   return {query:row.query,quantity:row.quantity,name:matches.length===1?matches[0].name:null,ambiguous:matches.length>1};
 })};
}

// In-memory, bounded history of uncommitted edits only.
export const isLiveBillUndo=raw=>/^(?:undo(?: that| last (?:change|instruction|correction))?|पिछला बदलाव वापस लो|मागचा बदल मागे घ्या)$/iu.test(clean(raw));
export const isLiveBillCancel=raw=>cancel.test(normalizeLiveInstruction(raw));
export function recordLiveBillEdit(previous,next){
 const history=previous?.undoHistory||[];
 if(!next||!Array.isArray(next.rows))return next;
 const changed=JSON.stringify(previous?.rows||[])!==JSON.stringify(next.rows);
 const snapshot={rows:(previous?.rows||[]).map(r=>({...r})),recovered:Boolean(previous?.recovered)};
 return {...next,undoHistory:changed&&next.status!=="clarify"?[...history,snapshot].slice(-10):history};
}
export function undoLiveBill(state,expectedRevision){
 if(state?.revision!==expectedRevision||!state.undoHistory?.length)return null;
 const history=state.undoHistory,prior=history.at(-1);
 if(prior.rows.length&&!parseBillDraft(formatBillDraft(prior.rows)))return null;
 return {...result(state,prior.rows,"Last draft edit undone. Review current products and quantities."),undoHistory:history.slice(0,-1),recovered:Boolean(state.recovered||prior.recovered)};
}
export function removeLiveBillRow(state,index,expectedRevision){
 if(state?.revision!==expectedRevision||state.status!=="ready"||!Number.isInteger(index)||index<0||index>=state.rows.length)return null;
 return result(state,state.rows.filter((_,i)=>i!==index),"Product removed from draft. No cart changes.");
}
// Amounts use integer paise; unresolved rows never contribute guessed prices.
export function liveBillSummary(state,products,aliases=[],getStock=()=>null){
 const items=new Map(),units=(state?.rows||[]).reduce((n,r)=>n+r.quantity,0);
 let subtotalPaise=0,unresolved=0,invalidPrice=0;
 for(const row of state?.rows||[]){
   const matches=matchingLiveProducts(row.query,products,aliases),p=matches.length===1?matches[0]:null;
   const price=p?.price==null?NaN:Number(p.price),paise=Math.round(price*100);
   const valid=Number.isFinite(price)&&price>0&&Number.isSafeInteger(paise)&&paise>0&&Number.isSafeInteger(paise*row.quantity);
   if(!p?.id)unresolved++;else if(!valid)invalidPrice++;
   if(p?.id&&valid)subtotalPaise+=paise*row.quantity;
   if(p?.id){const old=items.get(p.id);items.set(p.id,{product:p,quantity:(old?.quantity||0)+row.quantity});}
 }
 let shortStock=0,unknownStock=0;
 for(const item of items.values()){
   const raw=getStock(item.product.id),stock=raw==null||raw===""?NaN:Number(raw);
   if(!Number.isFinite(stock)||stock<0)unknownStock++;
   else if(item.quantity>stock)shortStock++;
 }
 return {units,subtotalPaise,totalPaise:!unresolved&&!invalidPrice&&Number.isSafeInteger(subtotalPaise)?subtotalPaise:null,unresolved,invalidPrice,shortStock,unknownStock};
}
// Never auto-select a secondary transcript. Confidence zero or absent is
// treated as unavailable (common for local recognition), not a score.
export function reviewLiveBillSpeech(state,alternatives,products,aliases=[],inBilling=false){
 const list=(alternatives||[]).slice(0,3).map(a=>({text:clean(a?.transcript),confidence:typeof a?.confidence==="number"&&a.confidence>0&&a.confidence<=1?a.confidence:null})).filter(a=>a.text&&a.text.length<=500);
 if(!list.length||(list.length===1&&(list[0].confidence===null||list[0].confidence>=0.55)))return null;
 const hasDraft=Boolean(state.rows.length||state.status==="clarify"||state.undoHistory?.length);
 const candidate=a=>{
   const command=counterBillInstruction(a.text,state,products,aliases,inBilling);
   if(isLiveBillUndo(command))return hasDraft&&inBilling?{...a,command,signature:"undo"}:null;
   if(!isLiveBillInstruction(command,hasDraft))return null;
   const next=reviseLiveBill(state,command,products,aliases);
   if(next.status==="clarify")return null;
   const signature=JSON.stringify([next.status,next.rows.map(r=>{
     const matched=matchingLiveProducts(r.query,products,aliases);
     return [matched.length===1&&matched[0].id?matched[0].id:normalized(r.query),r.quantity];
   })]);
   return {...a,command,signature};
 };
 const primary=candidate(list[0]);
 const secondary=list.slice(1).map(candidate).filter(Boolean);
 // Unclear top results may offer a review of a recognized alternative only
 // inside Billing, not navigate or execute commands in other workspaces.
 if(!primary)return inBilling&&secondary.length?{choices:secondary.map(({text,command})=>({text,command})),notice:"Speech was unclear. Choose a suggested instruction or keep the previous draft."}:null;
 const low=primary.confidence!==null&&primary.confidence<0.55;
 const competing=secondary.some(c=>c.signature!==primary.signature&&(primary.confidence===null||c.confidence===null||c.confidence>=primary.confidence-0.15));
 if(!low&&!competing)return null;
 const unique=new Map();for(const c of [primary,...secondary])if(!unique.has(c.signature))unique.set(c.signature,c);
 return {choices:[...unique.values()].map(({text,command})=>({text,command})),notice:"Speech was uncertain. Choose the intended instruction or keep the previous draft."};
}
