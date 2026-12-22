// Catalogue-only matching. No fuzzy guessing, pricing inference or external API.
const catalogueTokens=value=>String(value||"").normalize("NFKC").toLowerCase()
 .replace(/:selected:/gu," ").replace(/(\d+)\s*ml\b/gu,"$1 ml")
 .replace(/\b(?:cans|bottles|snacks)\b/gu,m=>m.slice(0,-1))
 .replace(/\bkf\b/gu,"kingfisher")
 .replace(/\b(?:cartsberg)\b/gu,"carlsberg")
 .replace(/[^\p{L}\p{M}\p{N}]+/gu," ").trim().split(/\s+/u).filter(Boolean);
const normalizedCatalogue=value=>catalogueTokens(value).join(" ");
export function matchBillProducts(query,products,aliases=[]){
 const q=normalizedCatalogue(query),raw=String(query||"").trim().toLowerCase();
 const active=products.filter(p=>p.active&&p.name);
 if(!q)return [];
 const identifiers=active.filter(p=>[p.barcode,p.sku].some(x=>x&&String(x).trim().toLowerCase()===raw));
 if(identifiers.length)return identifiers;
 const exact=active.filter(p=>normalizedCatalogue(p.name)===q);
 if(exact.length)return exact;
 const nickname=aliases.find(a=>a.name===q);
 if(nickname)return active.filter(p=>p.id===nickname.productId);
 // A spoken shorthand must match every meaningful token; no editing distance.
 // Explicit quantities, variant words and sizes are never discarded.
 const tokens=catalogueTokens(query);
 if(!tokens.length||(tokens.length===1&&/^(?:can|bottle|beer|wine|pack|piece|ml|\d+)$/u.test(tokens[0])))return [];
 return active.filter(p=>{
   const name=catalogueTokens(p.name),details=new Set([...name,...catalogueTokens(p.brand),...catalogueTokens(p.sizeMl?String(p.sizeMl)+" ml":"")]);
   if(tokens.includes("bottle")&&!name.includes("bottle")&&name.includes("can"))return false;
   if(tokens.includes("bottle")&&!name.includes("bottle")&&Number(p.sizeMl)>1&&!name.includes("can"))details.add("bottle");
   return tokens.every(token=>details.has(token));
 });
}
export function billingAliasKey(userId,shopId){
 return userId&&shopId?"saksh-billing-aliases:v1:"+encodeURIComponent(userId)+":"+encodeURIComponent(shopId):null;
}
export function readBillingAliases(storage,key){
 if(!key)return [];
 try{const data=JSON.parse(storage.getItem(key)||"[]");return Array.isArray(data)?data.filter(a=>a&&typeof a.name==="string"&&a.name.length<=80&&a.name===normalizedCatalogue(a.name)&&typeof a.productId==="string"&&a.productId.length<=100).slice(0,200):[];}catch{return [];}
}
export function setBillingAlias(aliases,raw,product,products){
 const name=normalizedCatalogue(raw);
 if(!name||name.length>80||!/\p{L}/u.test(name)||/^(?:can|bottle|beer|wine|pack|piece|ml|more|it|them|cash|upi|card|cancel|bill|billing|stop|checkout|payment)$/u.test(name))return null;
 if(!product?.active||!product.id||!products.some(p=>p.id===product.id&&p.active))return null;
 // Never override a genuine catalogue name or identifier, even on later catalogue changes.
 if(products.some(p=>p.active&&(normalizedCatalogue(p.name)===name||[p.barcode,p.sku].some(x=>x&&normalizedCatalogue(x)===name))))return null;
 const next=aliases.filter(a=>a.name!==name);
 if(next.length>=200)return null;
 return [...next,{name,productId:product.id}];
}
export function catalogueBillKey(product,products){
 if(!product?.active)return null;
 for(const key of [product.name,product.barcode,product.sku]){
   if(!key||String(key).length>120||/[;\n]/u.test(key))continue;
   const matches=matchBillProducts(key,products);
   if(matches.length===1&&matches[0]===product)return String(key);
 }
 return null;
}
// Deliberately deterministic: draft quantities and catalogue text are not trusted prices or IDs.
export function parseBillDraft(input){
  const raw=String(input||"").trim().replace(/^(?:prepare|draft)\s+(?:a\s+)?bill\s*:\s*/i,"");
  const lines=raw.split(/[;\n]+/).map(x=>x.trim()).filter(Boolean);
  if(!lines.length||lines.length>20)return null;
  const rows=[];
  for(const line of lines){
    const match=line.match(/^(\d{1,3})\s*[x×]\s*(.{1,120})$/u);
    if(!match)return null;
    const quantity=Number(match[1]),query=match[2].trim();
    if(!Number.isSafeInteger(quantity)||quantity<1||quantity>100||!query)return null;
    rows.push({quantity,query});
  }
  if(rows.reduce((n,r)=>n+r.quantity,0)>200)return null;
  return rows;
}
export const formatBillDraft=rows=>rows.map(r=>r.quantity+" × "+r.query).join("\n");
export function resolveBillDraft(rows,products,cart,getStock,isQuickSnack){
  if(!Array.isArray(rows)||!rows.length||rows.length>20) return {ok:false,error:"Invalid bill draft."};
  const merged=new Map();let total=0;
  for(const row of rows){
    const query=String(row?.query||"").trim().toLowerCase(),quantity=row?.quantity;
    if(!query||!Number.isSafeInteger(quantity)||quantity<1||quantity>100||(total+=quantity)>200)return {ok:false,error:"Invalid quantity or product."};
    const matches=matchBillProducts(query,products);
    if(matches.length!==1)return {ok:false,error:"Choose an exact, unique catalogue product: "+row.query};
    const p=matches[0],old=merged.get(p.id);
    if(!Number.isFinite(Number(p.price))||Number(p.price)<=0)return {ok:false,error:p.name+" has no valid selling price."};
    merged.set(p.id,{product:p,quantity:(old?.quantity||0)+quantity});
  }
  for(const [id,row] of merged){
    const existing=cart.find(x=>x.product.id===id)?.quantity||0;
    const stock=Number(getStock(id));
    if(!isQuickSnack(row.product)&&(!Number.isFinite(stock)||Number(existing)+row.quantity>stock))return {ok:false,error:"Insufficient stock for "+row.product.name};
  }
  return {ok:true,rows:[...merged.values()]};
}
