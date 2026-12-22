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
 if(d.header.expected&&!validDate(d.header.expected))issues.push("Choose a valid expected date.");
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
function validDate(v){if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const d=new Date(v+"T00:00:00Z");return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v;}
const digits=v=>v.replace(/[०-९]/g,c=>String(c.charCodeAt(0)-0x966));
const numberWords={zero:"0",one:"1",two:"2",three:"3",four:"4",five:"5",six:"6",seven:"7",eight:"8",nine:"9",ten:"10",twelve:"12",twenty:"20"};
export function extraText(d,raw,products,suppliers){
 if(d?.status!=="editing")return d;
 const fail=message=>({...d,revision:d.revision+1,unresolved:true,notice:message+" No fields changed. Repeat or verify the draft."});
 const text=String(raw||"").trim();
 if(!text||text.length>1000)return fail("Instruction is empty or too long.");
 let next={...d,header:{...d.header},rows:d.rows.map(r=>({...r}))};
 const seen=new Set();
 const aliases={"payment method":"method","unit price":"price","रक्कम":"amount","राशि":"amount","संख्या":"quantity","मात्रा":"quantity","किंमत":"price","कीमत":"price"};
 for(let part of text.split(/\s*;\s*/)){
  part=part.replace(/^(?:no|actually|correction)[,\s:]+/i,"").replace(/^(?:set|change|make|update)\s+(?:the\s+)?/i,"");
  const m=part.match(/^(?:(?:row|line)\s+(\d+)\s*,?\s*)?(employee|operation|date|month|amount|payment method|method|supplier|expected date|product|quantity|unit price|price|रक्कम|राशि|संख्या|मात्रा|किंमत|कीमत)(?:\s*[:=]\s*|\s+(?:is\s+|to\s+)?)(.+)$/iu);
  if(!m)return fail("Use explicit fields, such as employee, amount, product or row 1 quantity.");
  let k=aliases[m[2].toLowerCase()]||m[2].toLowerCase(),v=m[3].trim();
  if(!v||v.length>180)return fail("Check the field length.");
  const index=Number(m[1]||1)-1,r=next.rows[index];
  const headerField=k==="supplier"||k==="expected date";
  if(headerField&&(d.kind!=="purchaseOrder"||m[1]))return fail("Choose a purchase-order header field without a row number.");
  if(!headerField&&!r)return fail("Select a valid row.");
  const allowed=d.kind==="payroll"?["employee","operation","date","month","amount","method"]:["supplier","expected date","product","quantity","price"];
  if(!allowed.includes(k))return fail("That field does not belong to this workspace.");
  const key=(headerField?"header":index)+":"+k;if(seen.has(key))return fail("A field occurs twice.");seen.add(key);
  if(k==="supplier"){
   const found=suppliers.filter(s=>s.active!==false&&String(s.supplier_name||"").trim().toLowerCase()===v.toLowerCase());
   if(found.length!==1)return fail("Choose one exact active supplier.");next.header.supplierId=found[0].id;continue;
  }
  if(k==="expected date"){v=digits(v);if(!validDate(v))return fail("Use a valid expected date.");next.header.expected=v;continue;}
  if(k==="product"){
   const found=products.filter(p=>p.active===true&&[p.name,p.barcode,p.sku].some(x=>x&&String(x).trim().toLowerCase()===v.toLowerCase()));
   if(found.length!==1)return fail("Choose one exact active product.");
   if(next.rows.some((other,i)=>i!==index&&other.productId===found[0].id))return fail("Product already occurs on another row.");
   if(r.productId!==found[0].id){r.productId=found[0].id;r.name=found[0].name;r.price="";}
   continue;
  }
  if(["amount","price","quantity"].includes(k)){
   v=digits(v).replace(/^₹\s*/,"").replace(/\s*(?:rupees|rs\.?|रुपये)$/iu,"").trim();v=numberWords[v.toLowerCase()]||v;
   if(k==="quantity"?(!/^\d{1,7}$/.test(v)||Number(v)<1||Number(v)>1000000):(!/^\d{1,9}(?:\.\d{1,2})?$/.test(v)||Number(v)<=0||Number(v)>999999999))return fail("Enter a valid positive "+k+".");
  }
  if(k==="employee"&&(/[|\r\n]/.test(v)||v.length>120))return fail("Enter a valid employee name.");
  if(k==="method"){v=v.toUpperCase().replace(/\s+/g,"_");if(!methods.includes(v))return fail("Choose a supported payment method.");}
  if(k==="operation"){v=v.toLowerCase();if(!["advance","salary","absence"].includes(v))return fail("Choose advance, salary or absence.");}
  if(k==="date"){v=digits(v);if(!validDate(v))return fail("Use a valid date.");}
  if(k==="month"){v=digits(v);if(!/^\d{4}-\d{2}$/.test(v)||!validDate(v+"-01"))return fail("Use a valid month.");}
  r[k]=v;
 }
 return reviseWorkspace(d,{header:next.header,rows:next.rows,notice:"Draft updated locally. Review before approval."});
}
