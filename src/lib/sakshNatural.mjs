import {approvedIntentCommand} from "../../supabase/functions/saksh-dev/intent.mjs";
// Small, local vocabulary only. Never autocorrect transaction verbs, brand names or quantities.
const VIEW_WORDS=["dashboard","inventory","stock","cameras","reports","products","suppliers","billing","profit","sales","purchase","planner","orders","low","today","yesterday","month"];
function distance(a,b){
 const d=Array.from({length:a.length+1},(_,i)=>Array.from({length:b.length+1},(_,j)=>i===0?j:j===0?i:0));
 for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++){
  d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
  if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d[i][j]=Math.min(d[i][j],d[i-2][j-2]+1);
 }
 return d[a.length][b.length];
}
function correctViewWord(word){
 if(word.length<5||word.length>20||VIEW_WORDS.includes(word))return word;
 const scored=VIEW_WORDS.filter(w=>w[0]===word[0]&&Math.abs(w.length-word.length)<=2).map(w=>[w,distance(word,w)]).sort((a,b)=>a[1]-b[1]);
 if(scored.length&&scored[0][1]<=(word.length>=8?2:1)&&(!scored[1]||scored[1][1]>scored[0][1]))return scored[0][0];
 return word;
}
function cleanRequest(raw){
 return String(raw||"").normalize("NFKC").trim().toLowerCase().replace(/[।.!?]+$/u,"").replace(/’/g,"'").replace(/\s+/g," ")
  .replace(/^(?:hi|hello|hey|हे|हेय)[\s,।.!?]+(?:luna|loona|लूना|लुना|saksh|saaksh|साक्ष|सक्ष|साक्श)(?=$|[\s,।.!?])[\s,।.!?]*/iu,"")
  .replace(/^(?:hi|hello|hey)[,! ]+/u,"").trim();
}
export function correctedReadRequest(raw){
 const text=cleanRequest(raw);
 // No guessing outside a clearly read-only navigation request.
 const m=text.match(/^((?:(?:please|can you|could you|would you)\s+)*(?:show|open|display|check|list|bring up|pull up)\s+(?:me\s+)?(?:all\s+)?(?:(?:the|my|our|any|current)\s+)*)([a-z ]{5,50})$/u);
 if(!m)return null;
 const tail=m[2].split(" ").map(correctViewWord).join(" ");
 if(tail===m[2])return null;
 const corrected=m[1]+tail;
 return localNaturalCommand(corrected,{spelling:false})?corrected:null;
}
// Normalize common read-only requests before consulting an AI.
export function localNaturalCommand(raw,{spelling=true}={}){
 const text=cleanRequest(raw).normalize("NFC");
 // Anchored local-language aliases; no product/quantity inference.
 const multilingual=[
  [/^(?:(?:मुझे|मला)\s+)?(?:डैशबोर्ड|डॅशबोर्ड|dashboard)\s+(?:दिखाओ|दिखाइए|दाखवा|खोलो|उघडा|dikhao|dikha do|dakhva|kholo)$/u,"show dashboard"],
  [/^(?:(?:मुझे|मला)\s+)?(?:स्टॉक|इन्वेंटरी|inventory|stock)\s+(?:दिखाओ|दिखाइए|दाखवा|खोलो|उघडा|dikhao|dikha do|dakhva|kholo)$/u,"show inventory"],
  [/^(?:कम स्टॉक|कम स्टॉक वाले प्रोडक्ट|कमी स्टॉक|low stock)\s+(?:दिखाओ|दाखवा|dikhao|dakhva)$/u,"show low stock"],
  [/^(?:आज की बिक्री|आज की सेल|आजची विक्री|आजचा सेल|aaj ki sale|aaj ki sales|aajcha sale)(?:\s+(?:बताओ|दिखाओ|सांगा|दाखवा|batao|dikhao|sanga|dakhva))?$/u,"today's sales"],
  [/^(?:कल की बिक्री|कालची विक्री|kal ki sale|kal ki sales)\s+(?:बताओ|दिखाओ|सांगा|दाखवा|batao|dikhao|sanga)$/u,"yesterday's sales"],
  [/^(?:इस महीने का प्रॉफिट|इस महीने का मुनाफा|या महिन्याचा नफा|is mahine ka profit|ya mahinyacha profit)(?:\s+(?:बताओ|सांगा|batao|sanga))?$/u,"profit this month"]
 ].find(([pattern])=>pattern.test(text));
 // Hindi 'kal' may mean tomorrow. Do not assume its date.
 if(multilingual&&multilingual[1]!=="yesterday's sales")return multilingual[1];
 if(/^(?:कालची विक्री)(?:\s+(?:सांगा|दाखवा))?$/u.test(text))return "yesterday's sales";
 const q=text.replace(/^(?:please\s+)?(?:could you |can you |would you )?/u,"").replace(/^(?:show|open|display|bring up|pull up|tell|give|list|check)\s+(?:me\s+)?/u,"").replace(/^(?:all\s+)?(?:the\s+|my\s+|our\s+|current\s+|any\s+)?/u,"").replace(/\s+please$/u,"").trim();
 if(/^(?:dashboards?|owner dashboards?|shop dashboards?|business dashboards?|shop overview|business overview)$/u.test(q))return "show dashboard";
 if(/^(?:inventory|stock|products in stock|stock list|inventory list|stock levels|inventory levels)(?:\s+(?:i have|we have|in my shop|in the shop|available|on hand))?$/u.test(q)||/^(?:what (?:inventory|stock) do (?:i|we) have|what(?:'s| is) in stock|how much stock do (?:i|we) have)$/u.test(text))return "show inventory";
 if(/^(?:low stock|low stock products|products running low|items running low)$/u.test(q))return "show low stock";
 if(/^(?:today's sales|today sales|sales today|today's revenue|revenue today)$/u.test(q)||/^how much (?:did (?:i|we) sell|have (?:i|we) sold) today$/u.test(text))return "today's sales";
 if(/^(?:profit this month|this month's profit|this month profit|monthly profit)$/u.test(q))return "profit this month";
 if(/^(?:yesterday's sales|yesterday sales|sales yesterday|yesterday's revenue|revenue yesterday)$/u.test(q))return "yesterday's sales";
 if(/^(?:how much (?:did (?:i|we) sell|have (?:i|we) sold) yesterday|how were (?:my |our )?sales yesterday)$/u.test(text))return "yesterday's sales";
 if(/^(?:how (?:is|was) (?:my |our |the )?shop doing today|how is business today|how are (?:my |our )?sales today)$/u.test(text))return "today's sales";
 if(/^(?:purchase recommendations|reorder recommendations|what should (?:i|we) order)$/u.test(q))return "what should I order";
 if(/^(?:cctv|live cameras|camera wall|cameras)$/u.test(q))return "show cameras";
 if(/^(?:reports|products|suppliers|purchase orders|purchase planner)$/u.test(q))return "show "+q;
 if(/^(?:which (?:items|products) are (?:sitting )?(?:on (?:the |my )?shelves|in stock)(?: right now)?|what products are available)$/u.test(text))return "show inventory";
 if(spelling){const corrected=correctedReadRequest(text);if(corrected)return localNaturalCommand(corrected,{spelling:false});}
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
