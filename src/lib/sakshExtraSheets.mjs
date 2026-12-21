import {parseFinanceDraft,formatFinanceDraft,methods} from "./sakshFinance.mjs";
import {MAX_ROWS,reviseWorkspace} from "./sakshWorkspace.mjs";
export const extraKinds={payrollSheet:"payroll",orderSheet:"purchaseOrder"};
export function extraStart(raw){
 const s=String(raw||"").trim().replace(/’/g,"'").replace(/[.!?]+$/,"");
 if(/^(?:(?:let'?s|i want to|please)\s+)?(?:prepare|create|add|record|draft|open)\s+(?:a |an |new )?(?:salary|salary advance|payroll|attendance|absence)(?: draft| sheet| form)?$/i.test(s))return "payrollSheet";
 if(/^(?:(?:let'?s|i want to|please)\s+)?(?:create|add|draft|open|enter)\s+(?:a |new )?purchase order(?: draft| sheet| form)?$/i.test(s))return "orderSheet";
 return null;
}
export const newExtraSheet=(kind,id,rowId,today)=>({kind,id,status:"editing",revision:0,undo:[],unresolved:false,header:{supplierId:"",expected:""},rows:[kind==="payroll"?{id:rowId,operation:"advance",employee:"",date:today,month:today.slice(0,7),amount:"",method:"CASH"}:{id:rowId,productId:"",name:"",quantity:"",price:""}],notice:"Edit the draft and send it to SAKSH. Nothing is executed."});
export function payrollData(row,today){
 const d={kind:row.operation,employee:row.employee,date:row.date,month:row.month,method:row.method,amount:row.amount};
 if(!["advance","salary","absence"].includes(d.kind)||/[|\r\n]/.test(d.employee||""))return null;
 return parseFinanceDraft(formatFinanceDraft(d),today);
}
export function extraIssues(d,{products=[],suppliers=[],today=""}={}){
 const issues=[];
 if(d.unresolved)issues.push("Verify recovered or unclear instructions first.");
 if(d.kind==="payroll"){
  if(d.rows.length!==1||!payrollData(d.rows[0],today))issues.push("Enter a valid employee name, operation, date/month and applicable amount/payment method.");
  return issues;
 }
 if(!suppliers.some(s=>s.id===d.header.supplierId&&s.active!==false))issues.push("Choose an active supplier.");
 if(d.header.expected&&!/^\d{4}-\d{2}-\d{2}$/.test(d.header.expected))issues.push("Choose a valid expected date.");
 if(!d.rows.length)issues.push("Add at least one product.");
 const seen=new Set();
 d.rows.forEach((r,i)=>{
  const p=products.find(p=>p.id===r.productId&&p.active===true);
  if(!p||p.name!==r.name||seen.has(r.productId))issues.push("Row "+(i+1)+": choose a unique active catalogue product.");
  seen.add(r.productId);
  if(!/^\d{1,7}$/.test(r.quantity)||Number(r.quantity)<1||Number(r.quantity)>1000000)issues.push("Row "+(i+1)+": enter positive whole units.");
  if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(r.price)||Number(r.price)<=0)issues.push("Row "+(i+1)+": enter actual quoted unit price.");
 });
 return issues;
}
export function extraPatch(d,rowId,key,value,products){
 const allowed=d.kind==="payroll"?["operation","employee","date","month","amount","method"]:["productId","quantity","price"];
 if(!allowed.includes(key)||String(value).length>180)return d;
 return reviseWorkspace(d,{rows:d.rows.map(r=>r.id!==rowId?r:{...r,[key]:String(value),...(key==="productId"?{name:products.find(p=>p.id===value)?.name||"",price:""}:{})})});
}
export function extraText(d,raw,products,suppliers){
 const m=String(raw||"").trim().match(/^(?:(?:no|actually)[, ]+)?(?:(?:row|line)\s+(\d+)\s+)?(employee|operation|date|month|amount|method|supplier|expected date|product|quantity|price)\s*(?:is\s+|:\s*|=\s*)(.+)$/i);
 if(!m)return {...d,notice:"Use explicit field instructions, for example row 1 quantity: 12. No fields changed."};
 let k=m[2].toLowerCase(),v=m[3].trim();
 if(k==="supplier"&&d.kind==="purchaseOrder"){const s=suppliers.filter(s=>s.active!==false&&s.supplier_name?.toLowerCase()===v.toLowerCase());return s.length===1?reviseWorkspace(d,{header:{...d.header,supplierId:s[0].id}}):{...d,notice:"Choose an exact supplier."};}
 if(k==="expected date"&&d.kind==="purchaseOrder")return reviseWorkspace(d,{header:{...d.header,expected:v}});
 const r=d.rows[Number(m[1]||1)-1];if(!r)return {...d,notice:"Select a valid row."};
 if(k==="product"&&d.kind==="purchaseOrder"){const p=products.filter(p=>p.active===true&&[p.name,p.barcode,p.sku].some(x=>String(x||"").toLowerCase()===v.toLowerCase()));if(p.length!==1)return {...d,notice:"Choose a unique product."};k="productId";v=p[0].id;}
 if(k==="method")v=v.toUpperCase().replace(/ /g,"_");
 if(k==="operation")v=v.toLowerCase();
 return extraPatch(d,r.id,k,v,products);
}
