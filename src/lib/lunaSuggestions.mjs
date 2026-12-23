// Local task categories only: no chat text, analytics, or AI calls.
export function normalActivity(path){
 const p=String(path||"").split("/").filter(Boolean);
 return ({pos:"billing",inventory:"stock",purchasing:"purchase",products:"products",reports:"reports"})[p[0]]|| (p[0]==="operations"&&p[1]==="expenses"?"expenses":null);
}
// Keep a bounded category only, scoped to the current authenticated user/shop.
const activityCategories=new Set(["billing","stock","purchase","products","reports","expenses"]);
const activityKey=(userId,shopId)=>userId&&shopId?"luna-last-task:v1:"+encodeURIComponent(userId)+":"+encodeURIComponent(shopId):null;
export function readNormalActivity(storage,userId,shopId){
 const key=activityKey(userId,shopId);if(!key)return null;
 try{const value=storage.getItem(key);return activityCategories.has(value)?value:null;}catch{return null;}
}
export function rememberNormalActivity(storage,userId,shopId,path){
 const key=activityKey(userId,shopId),task=normalActivity(path);
 if(!key||!activityCategories.has(task))return null;
 try{storage.setItem(key,task);}catch{}
 return task;
}
const views={billing:"billing",inventory:"stock",countSheet:"stock","risk count":"stock",purchaseSheet:"purchase",purchaseReview:"purchase",purchasing:"purchase",productSheet:"products",products:"products",expenses:"expenses",profit:"reports"};
const actions={billing:["Start billing","open billing"],stock:["Check inventory","show inventory"],low:["Check low stock","show low stock"],count:["Start a stock count","show risk count"],purchase:["What should I order?","what should I order"],products:["Add products","open product entry sheet"],expenses:["Review expenses","open expenses"],reports:["Today's sales","How much did I sell today?"],dashboard:["View dashboard","show dashboard"]};
const labels={billing:"Resume bill",purchaseSheet:"Continue purchase entry",purchaseReview:"Review pending purchase",productSheet:"Continue product entry",countSheet:"Resume stock count",expenses:"Resume expense entry",payrollSheet:"Resume payroll draft",orderSheet:"Resume purchase order"};
export function suggestedPrompts({activity,threads=[],activeId,recovery,cartPending=false,liveBills={},catalogueKnown=false,productCount=0,lowCount=0,recentSale=false,recentPurchase=false}={}){
 const out=[],seen=new Set();
 const add=(key,label)=>{if(seen.has(key)||!actions[key])return;seen.add(key);out.push({id:key,label:label||actions[key][0],prompt:actions[key][1]});};
 const resume=(threadId,view)=>{if(!labels[view]||!threads.some(t=>t.id===threadId)||seen.has("draft:"+view))return;seen.add("draft:"+view);out.push({id:"draft:"+threadId+":"+view,label:labels[view],threadId,view});};
 if(cartPending)resume(activeId,"billing");
 for(const [id,d] of Object.entries(liveBills||{}))if(d?.rows?.length&&d.status==="ready")resume(id,"billing");
 for(const e of recovery?.sheets||[])resume(e.threadId,e.review?"purchaseReview":"purchaseSheet");
 for(const e of recovery?.localSheets||[]){if(e.view==="billingRecovery"&&!liveBills[e.threadId]?.rows?.length)continue;resume(e.threadId,e.view==="expenseSheet"?"expenses":e.view==="billingRecovery"?"billing":e.view);}
 const recent=activity||views[threads.filter(t=>t.id!==activeId).at(-1)?.view];
 if(catalogueKnown&&productCount===0){add("products","Add my first product");add("dashboard");add("billing");return out.slice(0,4);}
 if(catalogueKnown&&lowCount>0)add("low");
 if(recent){add(recent);if(recent==="stock")add("count");}
 if(recentSale)add("billing");
 if(recentPurchase)add("purchase");
 for(const key of ["reports","stock","purchase","dashboard","billing"])add(key);
 return out.slice(0,4);
}
