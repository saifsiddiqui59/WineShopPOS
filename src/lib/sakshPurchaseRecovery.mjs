// No transcript, credential or executable operation is restored.
import {validContextId} from "../../supabase/functions/saksh-dev/context.mjs";
import {newWorkspace,MAX_ROWS} from "./sakshWorkspace.mjs";
const TTL=7*86400000;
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
 return {version:1,savedAt:now,activeId,sheets};
}
export function restoreRecovery(payload,now=Date.now()){
 const r=payload?.sakshRecovery;
 if(r?.version!==1||!Number.isFinite(r.savedAt)||r.savedAt>now||now-r.savedAt>TTL||!Array.isArray(r.sheets)||r.sheets.length>12)return null;
 const sheets=r.sheets.flatMap(s=>{const sheet=recoverableSheet(s.sheet);return validContextId(s.threadId)&&sheet?[{threadId:s.threadId,title:bounded(s.title,80),sheet,...(s.review===true?{review:true}:{})}]:[]});
 if(new Set(sheets.map(s=>s.threadId)).size!==sheets.length||new Set(sheets.map(s=>s.sheet.id)).size!==sheets.length)return null;
 return {sheets,activeId:r.activeId};
}
