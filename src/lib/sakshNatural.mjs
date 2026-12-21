import {approvedIntentCommand} from "../../supabase/functions/saksh-dev/intent.mjs";
// Normalize common read-only requests before consulting an AI.
export function localNaturalCommand(raw){
 const text=String(raw||"").trim().toLowerCase().replace(/[।.!?]+$/u,"").replace(/’/g,"'").replace(/\s+/g," ").trim();
 const q=text.replace(/^(?:please\s+)?(?:could you |can you |would you )?/u,"").replace(/^(?:show|open|display|bring up|pull up|tell|give|list|check)\s+(?:me\s+)?/u,"").replace(/^(?:all\s+)?(?:the\s+|my\s+|our\s+|current\s+)?/u,"").replace(/\s+please$/u,"").trim();
 if(/^(?:dashboards?|owner dashboards?|shop dashboards?|business dashboards?)$/u.test(q))return "show dashboard";
 if(/^(?:inventory|stock|products in stock|stock list|inventory list|stock levels|inventory levels)(?:\s+(?:i have|we have|in my shop|in the shop|available|on hand))?$/u.test(q)||/^(?:what (?:inventory|stock) do (?:i|we) have|what(?:'s| is) in stock|how much stock do (?:i|we) have)$/u.test(text))return "show inventory";
 if(/^(?:low stock|low stock products|products running low|items running low)$/u.test(q))return "show low stock";
 if(/^(?:today's sales|today sales|sales today|today's revenue|revenue today)$/u.test(q)||/^how much (?:did (?:i|we) sell|have (?:i|we) sold) today$/u.test(text))return "today's sales";
 if(/^(?:profit this month|this month's profit|this month profit|monthly profit)$/u.test(q))return "profit this month";
 if(/^(?:purchase recommendations|reorder recommendations|what should (?:i|we) order)$/u.test(q))return "what should I order";
 if(/^(?:cctv|live cameras|camera wall|cameras)$/u.test(q))return "show cameras";
 return null;
}
export function isAutomaticReadOnly(command){
 const approved=approvedIntentCommand(command);
 return Boolean(approved&&!/^prepare (?:bill|purchase):/i.test(approved));
}
export function requiresLocalFinancialReview(raw){
 const text=String(raw||"");
 return /\b(?:password|passcode|api[ -]?key|otp|credit card|card number|bank account|aadhaar|customer (?:phone|address|email)|salary|salaries|payroll|advance|expense|expenses|upi id)\b/i.test(text)||/\b(?:send|record|delete|adjust|remove|refund|transfer|pay|approve|complete|finish|cancel)\b/i.test(text)&&/\b(?:telegram|stock|payment|sale|bill|order|employee|money|cash|upi|product|supplier)\b/i.test(text);
}
export function summarizeInventory(products,inventory,getStock,{lowOnly=false}={}){
 const active=products.filter(p=>p.active);
 const known=active.filter(p=>Object.hasOwn(inventory,p.id)&&inventory[p.id]!==null&&Number.isFinite(Number(getStock(p.id))));
 const rows=known.map(p=>({name:p.name,quantity:Number(getStock(p.id)),minimum:Number(p.minimumStock)||0})).filter(p=>!lowOnly||p.quantity<=p.minimum);
 return {active:active.length,known:known.length,unknown:active.length-known.length,units:rows.reduce((n,p)=>n+p.quantity,0),rows,lowOnly};
}
