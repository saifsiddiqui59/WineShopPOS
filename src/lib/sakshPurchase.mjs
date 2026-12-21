// Only local, reviewed case counts. The purchase planner resolves the current
// product, supplier, pack size and cost; chat cannot submit a purchase order.
export function purchaseDraftRows(plan){
  const items=Array.isArray(plan?.items)?plan.items:[];
  return items.filter(x=>["ORDER_NOW","ORDER_7D","ORDER_14D"].includes(x.bucket)&&Number.isSafeInteger(Number(x.order_cases))&&Number(x.order_cases)>0&&Number(x.order_cases)<=1000&&x.product_name)
    .slice(0,30).map(x=>({name:String(x.product_name).trim(),cases:Number(x.order_cases)}));
}
export const formatPurchaseDraft=rows=>rows.map(x=>x.cases+" × "+x.name).join("\n");
export function parsePurchaseDraft(text){
  const lines=String(text||"").trim().split(/[\n;]+/).map(x=>x.trim()).filter(Boolean);
  if(!lines.length||lines.length>30)return null;
  const rows=[];
  for(const line of lines){
    const m=line.match(/^(\d{1,4})\s*[x×]\s*(.{1,180})$/u);
    if(!m||Number(m[1])<1||Number(m[1])>1000||!m[2].trim())return null;
    rows.push({cases:Number(m[1]),name:m[2].trim()});
  }
  return rows;
}
export function resolvePurchaseDraft(rows,items){
  if(!Array.isArray(rows)||!rows.length||rows.length>30)return {ok:false,error:"Invalid purchase draft."};
  const selected=new Set(),cases={};
  for(const row of rows){
    if(!Number.isSafeInteger(row.cases)||row.cases<1||row.cases>1000)return {ok:false,error:"Invalid case quantity."};
    const name=String(row.name||"").trim().toLowerCase();
    const found=items.filter(x=>String(x.product_name||"").trim().toLowerCase()===name);
    if(found.length!==1||!found[0].product_id)return {ok:false,error:"No unique current forecast match: "+row.name};
    const id=found[0].product_id;
    if(selected.has(id))return {ok:false,error:"Duplicate product in draft: "+row.name};
    if(found[0].bucket==="AVOID")return {ok:false,error:"Forecast advises avoiding "+row.name+". Review manually."};
    selected.add(id);cases[id]=row.cases;
  }
  return {ok:true,selected,cases};
}
export function telegramDraft(raw){
  const m=String(raw||"").trim().match(/^(?:telegram message|draft telegram|send telegram)\s*:\s*([\s\S]+)$/iu);
  const text=m?.[1]?.trim();
  return text&&text.length<=4000?text:null;
}
