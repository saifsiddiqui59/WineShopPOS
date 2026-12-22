// No transcript, credential or executable operation is restored.
import {validContextId} from "../../supabase/functions/saksh-dev/context.mjs";
import {newWorkspace,MAX_ROWS} from "./sakshWorkspace.mjs";
import {newProductWorkspace} from "./sakshProductWorkspace.mjs";
import {newCountWorkspace} from "./sakshCountWorkspace.mjs";
import {newExtraSheet} from "./sakshExtraSheets.mjs";
const TTL=7*86400000;
const localFields={billingRecovery:["query","quantity"],expenseSheet:["categoryId","date","amount","description","method","reference"],productSheet:["barcode","productName","brand","categoryId","subcategory","sizeMl","alcoholPercentage","purchasePrice","mrp","sellingPrice","minimumStock","unitsPerCase"],countSheet:["productId","name","quantity"],payrollSheet:["operation","employee","date","month","amount","method"],orderSheet:["productId","name","quantity","price"]};
const kinds={billingRecovery:"billing",expenseSheet:"expense",productSheet:"productMaster",countSheet:"physicalCount",payrollSheet:"payroll",orderSheet:"purchaseOrder"};
// A small session-scoped retirement list prevents a stale encrypted save from
// resurrecting a draft after a user explicitly hands it to a transaction screen.
function retirementEntries(storage,scope,now){
 if(!scope)return new Map();
 const raw=storage.getItem(scope+":retired");
 if(!raw)return new Map();
 const entries=JSON.parse(raw);
 if(!Array.isArray(entries)||entries.length>5000)throw Error("Invalid retired draft list");
 const valid=new Map();
 for(const x of entries){
  if(validContextId(x?.id)&&Number.isFinite(x.at)&&x.at<=now&&now-x.at<=TTL){
   valid.set(x.id,Math.max(valid.get(x.id)??x.at,x.at));
  }
 }
 return valid;
}
export function retiredDraftIds(storage,scope,now=Date.now()){
 return new Set(retirementEntries(storage,scope,now).keys());
}
export function retireDraft(storage,scope,id,now=Date.now()){
 if(!scope)return true;
 if(!validContextId(id)||!Number.isFinite(now))return false;
 try{
  const entries=retirementEntries(storage,scope,now);
  // Only the current retirement receives a new timestamp. Other entries
  // keep their original expiry, even on a busy counter used every day.
  entries.set(id,now);
  if(entries.size>5000)return false;
  storage.setItem(scope+":retired",JSON.stringify([...entries].map(([id,at])=>({id,at}))));
  return true;
 }catch{return false;}
}
function localSheet(view,d){
 if(!Object.hasOwn(localFields,view)||d?.kind!==kinds[view]||d.status!=="editing"||!validContextId(d.id)||!Array.isArray(d.rows)||!d.rows.length||d.rows.length>MAX_ROWS)return null;
 if(view==="billingRecovery"){
  if(d.rows.length>20||!d.rows.every(r=>typeof r.query==="string"&&r.query.trim()&&r.query.length<=120&&!/[;\r\n]/.test(r.query)&&Number.isSafeInteger(r.quantity)&&r.quantity>=1&&r.quantity<=100)||d.rows.reduce((n,r)=>n+r.quantity,0)>200)return null;
  return {kind:"billing",id:d.id,status:"editing",revision:Number.isSafeInteger(d.revision)&&d.revision>=0?d.revision:0,rows:d.rows.map(r=>({query:r.query,quantity:r.quantity})),unresolved:true};
 }
 if(view==="expenseSheet"){
  if(d.rows.length!==1)return null;const r=d.rows[0];const row={id:d.id,...Object.fromEntries(localFields.expenseSheet.map(k=>[k,bounded(r?.[k],k==="description"?300:180)]))};
  if(!row.amount&&!row.description&&!row.categoryId&&!row.reference&&!d.interruptedCommands)return null;
  return {kind:"expense",id:d.id,status:"editing",revision:Number.isSafeInteger(d.revision)&&d.revision>=0?d.revision:0,rows:[row],unresolved:true,...(d.interruptedCommands===true?{interruptedCommands:true}:{})};
 }
 const rows=d.rows.map(r=>({id:r?.id,...Object.fromEntries(localFields[view].map(k=>[k,typeof r?.[k]==="number"?String(r[k]):bounded(r?.[k],180)])),...(view==="productSheet"?{source:"SAKSH",ocrLineIndex:null}:{})}));
 if(rows.some(r=>!validContextId(r.id))||new Set(rows.map(r=>r.id)).size!==rows.length||view==="payrollSheet"&&rows.length!==1)return null;
 if(view==="productSheet"&&!rows.some(r=>r.productName||r.barcode||r.sizeMl)||view==="payrollSheet"&&!rows[0].employee||view==="orderSheet"&&!rows.some(r=>r.productId||r.quantity||r.price)&&!d.header?.supplierId)return null;
 const initial=view==="productSheet"?newProductWorkspace(d.id,rows[0].id):view==="countSheet"?newCountWorkspace(d.id):newExtraSheet(kinds[view],d.id,rows[0].id,"2000-01-01");
 return {...initial,rows,revision:Number.isSafeInteger(d.revision)&&d.revision>=0?d.revision:0,header:view==="orderSheet"?{supplierId:bounded(d.header?.supplierId,180),expected:bounded(d.header?.expected,20)}:initial.header,selected:rows.some(r=>r.id===d.selected)?d.selected:rows[0].id,unresolved:true,notice:"Recovered draft. Verify current shop data and acknowledge before executing."};
}
export function localRecoveryEntries(threads){
 return threads.slice(0,12).flatMap(t=>{if(!validContextId(t.id))return [];return Object.keys(localFields).flatMap(view=>{
  // A transferred draft may have resulted in an actual transaction. Never resurrect it.
  if(view==="countSheet"&&t.countImport||view==="payrollSheet"&&t.financeImport||view==="orderSheet"&&t.orderImport)return [];
  let draft=t[view];
  if(view==="expenseSheet"&&t.expenseCommands?.length){
   // Store a warning, never queued speech. A placeholder handles a form that
   // has not mounted yet, and an attempted transaction is never resurrected.
   if(!draft&&validContextId(t.expenseCommands[0]?.id)){
    const id=t.expenseCommands[0].id;
    draft={kind:"expense",id,status:"editing",revision:0,rows:[{id}]};
   }
   if(draft?.status==="editing")draft={...draft,interruptedCommands:true};
  }
  const sheet=localSheet(view,draft);return sheet?[{threadId:t.id,title:bounded(t.title,80),view,sheet}]:[];
 });});
}
export function restoreLocalEntries(entries){
 if(!Array.isArray(entries)||entries.length>72)return [];
 const seen=new Set(),out=[];
 for(const e of entries){const sheet=localSheet(e.view,e.sheet),key=e.threadId+":"+e.view;if(!sheet||!validContextId(e.threadId)||seen.has(key))continue;seen.add(key);out.push({threadId:e.threadId,title:bounded(e.title,80),view:e.view,sheet});}
 return out;
}
const bounded=(v,n)=>typeof v==="string"?v.slice(0,n):"";
export function purchaseRecoveryKey(user,shop,tab){
 return [user,shop,tab].every(validContextId)?"saksh-sheet:"+user+":"+shop+":"+tab:null;
}
export function tabRecoveryId(storage,makeId){
 try{const k="wsp-saksh-purchase-tab-v1",old=storage.getItem(k);if(validContextId(old))return old;const id=makeId();storage.setItem(k,id);return id;}catch{return null;}
}
export function recoverableSheet(d){
 if(d?.kind!=="receiveStock"||!validContextId(d.id)||d.status!=="editing"||!Array.isArray(d.rows)||d.rows.length>MAX_ROWS)return null;
 const header=Object.fromEntries(["supplier","invoice","date","notes"].map(k=>[k,bounded(d.header?.[k],500)]));
 const rows=d.rows.map(r=>({id:r?.id,...Object.fromEntries(["name","productId","cases","pack","loose","price","mrp","batch","expiry"].map(k=>[k,bounded(r?.[k],180)]))}));
 if(rows.some(r=>!validContextId(r.id))||new Set(rows.map(r=>r.id)).size!==rows.length||(!rows.length&&!Object.values(header).some(v=>v.trim())))return null;
 return {...newWorkspace("receiveStock",d.id),revision:Number.isSafeInteger(d.revision)&&d.revision>=0?d.revision:0,header,rows,selected:rows.some(r=>r.id===d.selected)?d.selected:null,unresolved:true,notice:"Recovered draft. Verify against the invoice and acknowledge before review."};
}
export function reviewRecoveryKey(scope,draftId){return typeof scope==="string"&&scope.startsWith("saksh-sheet:")&&validContextId(draftId)?scope.replace("saksh-sheet:","saksh-review:")+":"+draftId:null;}
export function validReviewBackup(payload,draftId){return Boolean(payload?.version===2&&payload.receiveKey==="saksh-"+draftId&&!payload.ingestionId&&Array.isArray(payload.items)&&payload.items.length>0&&payload.items.length<=500&&typeof payload.invoiceNumber==="string"&&typeof payload.supplierName==="string");}
const recoverableViews=new Set(["purchaseSheet","purchaseReview","billing","expenses","productSheet","countSheet","payrollSheet","orderSheet"]);
export function preferredRecoveredView(thread,preferred){
 const key=preferred==="billing"?"billingRecovery":preferred==="expenses"?"expenseSheet":preferred==="purchaseReview"?"receivingPayload":preferred;
 return recoverableViews.has(preferred)&&thread?.[key]&&(preferred!=="purchaseSheet"||thread.purchaseSheet.status==="editing")?preferred:thread?.view;
}
export function recoverySnapshot(threads,activeId,now=Date.now()){
 const sheets=threads.slice(0,12).flatMap(t=>{const review=t.purchaseSheet?.status==="review"&&validReviewBackup(t.receivingPayload,t.purchaseSheet.id);const sheet=recoverableSheet(review?{...t.purchaseSheet,status:"editing"}:t.purchaseSheet);return validContextId(t.id)&&sheet?[{threadId:t.id,title:bounded(t.title,80),sheet, ...(review?{review:true}:{})}]:[]});
 const activeView=threads.find(t=>t.id===activeId)?.view;
 return {version:1,savedAt:now,activeId,activeView:recoverableViews.has(activeView)?activeView:null,sheets,localSheets:localRecoveryEntries(threads)};
}
export function restoreRecovery(payload,now=Date.now()){
 const r=payload?.sakshRecovery;
 if(r?.version!==1||!Number.isFinite(r.savedAt)||r.savedAt>now||now-r.savedAt>TTL||!Array.isArray(r.sheets)||r.sheets.length>12)return null;
 const sheets=r.sheets.flatMap(s=>{const sheet=recoverableSheet(s.sheet);return validContextId(s.threadId)&&sheet?[{threadId:s.threadId,title:bounded(s.title,80),sheet,...(s.review===true?{review:true}:{})}]:[]});
 if(new Set(sheets.map(s=>s.threadId)).size!==sheets.length||new Set(sheets.map(s=>s.sheet.id)).size!==sheets.length)return null;
 return {sheets,localSheets:restoreLocalEntries(r.localSheets),activeId:r.activeId,activeView:recoverableViews.has(r.activeView)?r.activeView:null};
}
