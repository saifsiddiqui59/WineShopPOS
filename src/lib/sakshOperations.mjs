export function operationIntent(raw){
 const text=String(raw||"").trim().replace(/^hey\s+saksh[,! ]*/i,"").trim().replace(/[।.!?]+$/u,"");
 if(/^(?:show (?:the )?)?(?:inventory|stock|current stock|स्टॉक दिखाओ|स्टॉक दाखवा)$/iu.test(text))return {type:"inventory"};
 if(/^(?:show (?:the )?)?(?:purchase planner|what should i order|what to order|reorder recommendations|खरीद योजना|खरेदी योजना)$/iu.test(text))return {type:"purchasing"};
 if(/^(?:open |show )?telegram(?: alerts)?$/iu.test(text))return {type:"telegram"};
 if(/^(?:show )?low stock$/i.test(text))return {type:"lowStock"};
 const stock=text.match(/^(?:stock of|check stock of|how many in stock:)\s+(.+)$/iu);
 if(stock)return {type:"stockQuery",query:stock[1].trim()};
 const loss=text.match(/^(?:record |report )?(broken|damaged|missing)\s*:\s*(\d{1,3})\s*[x×]\s*(.{1,120})$/iu);
 if(loss&&Number(loss[2])>=1&&Number(loss[2])<=100)return {type:"loss",kind:{broken:"BROKEN",damaged:"DAMAGE",missing:"MISSING"}[loss[1].toLowerCase()],quantity:Number(loss[2]),query:loss[3].trim()};
 return null;
}
export function findStockProduct(products,query){
 const q=String(query||"").trim().toLowerCase();
 if(!q)return null;
 const matches=products.filter(p=>p.active&&[p.name,p.barcode,p.sku].some(v=>v&&String(v).trim().toLowerCase()===q));
 return matches.length===1?matches[0]:null;
}
export function validateLoss(intent,products,getStock){
 if(!["BROKEN","DAMAGE","MISSING"].includes(intent?.kind)||!Number.isSafeInteger(intent.quantity)||intent.quantity<1||intent.quantity>100)return {ok:false,error:"Invalid loss draft."};
 const product=findStockProduct(products,intent.query);
 if(!product)return {ok:false,error:"Choose one exact active catalogue product or barcode."};
 const stock=Number(getStock(product.id));
 if(!Number.isFinite(stock)||stock<intent.quantity)return {ok:false,error:"Insufficient available stock."};
 return {ok:true,product,quantity:intent.quantity,stock};
}
