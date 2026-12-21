// No transcript, credential or executable operation is restored.
import {validContextId} from "../../supabase/functions/saksh-dev/context.mjs";
import {newWorkspace,MAX_ROWS} from "./sakshWorkspace.mjs";
import {newProductWorkspace} from "./sakshProductWorkspace.mjs";
import {newCountWorkspace} from "./sakshCountWorkspace.mjs";
import {newExtraSheet} from "./sakshExtraSheets.mjs";
const TTL=7*86400000;
const localFields={productSheet:["barcode","productName","brand","categoryId","subcategory","sizeMl","alcoholPercentage","purchasePrice","mrp","sellingPrice","minimumStock","unitsPerCase"],countSheet:["productId","name","quantity"],payrollSheet:["operation","employee","date","month","amount","method"],orderSheet:["productId","name","quantity","price"]};
const kinds={productSheet:"productMaster",countSheet:"physicalCount",payrollSheet:"payroll",orderSheet:"purchaseOrder"};
function localSheet(view,d){
 if(!Object.hasOwn(localFields,view)||d?.kind!==kinds[view]||d.status!=="editing"||!validContextId(d.id)||!Array.isArray(d.rows)||!d.rows.length||d.rows.length>MAX_ROWS)return null;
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
  const sheet=localSheet(view,t[view]);return sheet?[{threadId:t.id,title:bounded(t.title,80),view,sheet}]:[];
 });});
}
export function restoreLocalEntries(entries){
 if(!Array.isArray(entries)||entries.length>48)return [];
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
export function recoverySnapshot(threads,activeId,now=Date.now()){
 const sheets=threads.slice(0,12).flatMap(t=>{const review=t.purchaseSheet?.status==="review"&&validReviewBackup(t.receivingPayload,t.purchaseSheet.id);const sheet=recoverableSheet(review?{...t.purchaseSheet,status:"editing"}:t.purchaseSheet);return validContextId(t.id)&&sheet?[{threadId:t.id,title:bounded(t.title,80),sheet, ...(review?{review:true}:{})}]:[]});
 return {version:1,savedAt:now,activeId,sheets,localSheets:localRecoveryEntries(threads)};
}
export function restoreRecovery(payload,now=Date.now()){
 const r=payload?.sakshRecovery;
 if(r?.version!==1||!Number.isFinite(r.savedAt)||r.savedAt>now||now-r.savedAt>TTL||!Array.isArray(r.sheets)||r.sheets.length>12)return null;
 const sheets=r.sheets.flatMap(s=>{const sheet=recoverableSheet(s.sheet);return validContextId(s.threadId)&&sheet?[{threadId:s.threadId,title:bounded(s.title,80),sheet,...(s.review===true?{review:true}:{})}]:[]});
 if(new Set(sheets.map(s=>s.threadId)).size!==sheets.length||new Set(sheets.map(s=>s.sheet.id)).size!==sheets.length)return null;
 return {sheets,localSheets:restoreLocalEntries(r.localSheets),activeId:r.activeId};
}
