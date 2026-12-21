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
    const matches=products.filter(p=>p.active&&String(p.name||"").trim().toLowerCase()===query);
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
