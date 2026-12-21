// Local structured user input, not a model prompt or transaction payload.
import {appendTurn,patchThread} from "./sakshThreads.mjs";
import {isEnteredRow} from "./bulkProductEntry.js";
import {productDraftIssues} from "./sakshProductWorkspace.mjs";
import {missingFields,rowAmount,rowQuantity,MAX_ROWS} from "./sakshWorkspace.mjs";
import {parseBillDraft,formatBillDraft} from "./sakshBillDraft.mjs";
import {resolveLiveBill} from "./sakshLiveBill.mjs";
const fields={
 productMaster:[["productName","Product"],["barcode","Barcode"],["brand","Brand"],["categoryId","Category"],["subcategory","Subcategory"],["sizeMl","Size ml"],["alcoholPercentage","ABV %"],["purchasePrice","Purchase price"],["mrp","MRP"],["sellingPrice","Selling price"],["unitsPerCase","Units/case"],["minimumStock","Minimum stock"]],
 receiveStock:[["name","Product"],["cases","Cases"],["pack","Units/case"],["loose","Loose"],["price","Price/case"],["mrp","MRP/unit"],["batch","Batch"],["expiry","Expiry"]],
 billing:[["query","Product"],["quantity","Quantity"]]
};
const names={productMaster:"Product entry sheet",receiveStock:"Purchase sheet",billing:"Billing draft"};
const str=(v,n=500)=>typeof v==="string"||typeof v==="number"?String(v).slice(0,n):"";
export function workspaceSnapshot(kind,draft,{products=[],categories=[]}={}){
 if(!Object.hasOwn(fields,kind)||!draft||!Number.isSafeInteger(draft.revision)||draft.revision<0||!Array.isArray(draft.rows)||draft.rows.length>MAX_ROWS)return null;
 if(kind!=="billing"&&(draft.kind!==kind||draft.status!=="editing"||!draft.id))return null;
 if(kind==="billing"&&!draft.rows.length)return null;
 const inputRows=kind==="productMaster"?draft.rows.filter(isEnteredRow):draft.rows;
 if(!inputRows.length&&kind!=="receiveStock")return null;
 const columns=fields[kind].map(([key,label])=>({key,label}));
 const rows=inputRows.map((row,i)=>{
  const values=Object.fromEntries(columns.map(({key})=>[key,str(row[key],180)]));
  if(kind==="productMaster"&&values.categoryId)values.categoryId=categories.find(c=>c.id===row.categoryId)?.name||values.categoryId;
  return {rowId:str(row.id||"bill-"+i,80),values};
 });
 const header=kind==="receiveStock"?[["Supplier",str(draft.header?.supplier)],["Invoice number",str(draft.header?.invoice)],["Invoice date",str(draft.header?.date)],["Notes",str(draft.header?.notes)]]:[];
 let issues=[],totals=null;
 if(kind==="productMaster")issues=productDraftIssues(draft,products,categories);
 if(kind==="receiveStock"){
  issues=missingFields(draft,products);
  const qty=inputRows.map(rowQuantity),amounts=inputRows.map(rowAmount);
  totals={units:qty.reduce((n,x)=>n+(x??0),0),amount:Math.round(amounts.reduce((n,x)=>n+(x??0),0)*100)/100,partial:qty.some(x=>x===null)||amounts.some(x=>x===null)};
 }
 if(kind==="billing"){
  const parsed=parseBillDraft(formatBillDraft(draft.rows));
  const resolved=parsed&&resolveLiveBill(draft,products,draft.revision);
  if(!resolved?.ok)issues.push(resolved?.error||"Review billing quantities and products.");
  totals={units:parsed?parsed.reduce((n,r)=>n+r.quantity,0):null};
 }
 return {kind,draftId:str(draft.id||"billing",80),revision:draft.revision,label:names[kind],columns,header,rows,issues:issues.map(x=>str(x,500)).slice(0,1200),totals};
}
export function workspaceReply(snapshot){
 const {label,rows,revision,issues,totals,kind}=snapshot;
 let text="Received "+label+" revision "+revision+" with "+rows.length+" row(s).";
 if(totals?.units!==null&&totals?.units!==undefined)text+=" "+(totals.partial?"Entered subtotal: ":"Total: ")+totals.units+" units.";
 if(kind==="receiveStock")text+=" Entered line value: ₹"+totals.amount.toLocaleString("en-IN")+(totals.partial?" (incomplete rows excluded).":" (before invoice adjustments).");
 if(issues.length)text+=" "+issues.length+" check(s) need attention: "+issues.slice(0,5).join(" · ")+(issues.length>5?" · See sheet for remaining checks.":"");
 else text+=" Current draft checks passed. Review before "+(kind==="productMaster"?"creating products":kind==="receiveStock"?"receiving stock":"adding to cart")+".";
 return text+" No transaction was executed.";
}
export function lastWorkspaceInput(thread,kind,draftId){
 return (thread?.turns||[]).findLast(t=>t.kind==="workspaceInput"&&t.workspace?.kind===kind&&t.workspace?.draftId===draftId)?.workspace||null;
}
// Revision comparisons are evaluated against current thread state, not a stale UI closure.
export function submitWorkspaceInput(threads,{threadId,kind,draftId,revision,userTurnId,replyTurnId,catalogue,liveDraft}){
 const thread=threads.find(t=>t.id===threadId);
 if(!thread)return threads;
 const draft=kind==="productMaster"?thread.productSheet:kind==="receiveStock"?thread.purchaseSheet:kind==="billing"?liveDraft:null;
 if(!draft||draft.revision!==revision||(draft.id||"billing")!==draftId)return threads;
 if(kind==="productMaster"&&thread.view!=="productSheet"||kind==="receiveStock"&&thread.view!=="purchaseSheet"||kind==="billing"&&thread.view!=="billing")return threads;
 if(lastWorkspaceInput(thread,kind,draftId)?.revision===revision)return threads;
 const workspace=workspaceSnapshot(kind,draft,catalogue);
 if(!workspace)return threads;
 const next=appendTurn(threads,threadId,{id:userTurnId,role:"You",kind:"workspaceInput",message:"Sent "+workspace.label+" · Revision "+revision+" · "+workspace.rows.length+" row(s)",workspace});
 // The reply and snapshot remain local, and never enter the provider context.
 return appendTurn(next,threadId,{id:replyTurnId,role:"Saksh",kind:"workspaceReceipt",message:workspaceReply(workspace),workspaceRef:userTurnId});
}
export function currentWorkspaceInput(thread,kind,draft){
 const previous=lastWorkspaceInput(thread,kind,draft?.id||"billing");
 return !previous?"Not sent yet":previous.revision===draft?.revision?"Sent revision "+previous.revision:"Edited since revision "+previous.revision+" was sent";
}
export function isWorkspaceRecall(raw){return /^(?:what did i send|show (?:my |the )?last (?:sent|submitted) (?:sheet|draft)|show last workspace input)[?.!]*$/i.test(String(raw||"").trim());}
export function lastWorkspaceReceipt(thread){
 const turn=(thread?.turns||[]).findLast(t=>t.kind==="workspaceInput"&&t.workspace);
 return turn?workspaceReply(turn.workspace):"No edited workspace has been sent in this conversation yet.";
}
