import {reviseWorkspace,undoWorkspace,MAX_ROWS} from "./sakshWorkspace.mjs";
import {inspectBulkRows,isEnteredRow} from "./bulkProductEntry.js";
const clean=v=>String(v??"").trim();
const norm=v=>clean(v).toLowerCase().replace(/\s+/g," ");
const fields={name:"productName","product name":"productName",brand:"brand",category:"categoryId",subcategory:"subcategory",barcode:"barcode",size:"sizeMl","size ml":"sizeMl",abv:"alcoholPercentage","alcohol percentage":"alcoholPercentage","purchase price":"purchasePrice",mrp:"mrp","selling price":"sellingPrice",price:"sellingPrice","minimum stock":"minimumStock","low stock alert":"minimumStock","units per case":"unitsPerCase","pack size":"unitsPerCase"};
export const newProductRow=id=>({id,source:"SAKSH",barcode:"",productName:"",brand:"",categoryId:"",subcategory:"",sizeMl:"",alcoholPercentage:"",purchasePrice:"",mrp:"",sellingPrice:"",minimumStock:5,unitsPerCase:12,ocrLineIndex:null});
export function newProductWorkspace(id,rowId){return {kind:"productMaster",id,revision:0,rows:[newProductRow(rowId)],selected:rowId,undo:[],unresolved:false,status:"editing",notice:"Tell me the product name, size, category, barcode and prices, or edit the spreadsheet. Use Receive Stock separately for quantities."};}
export function isProductStart(raw){
 const text=norm(raw).replace(/’/g,"'").replace(/[.!?।]+$/u,"").replace(/^(?:hey saksh|hi|hello)[, ]+/i,"");
 return /^(?:(?:let'?s|let us|i (?:want|need) to|can you|could you|please)\s+)?(?:add|create|register|enter|upload|import|open|start)\s+(?:(?:a|some|the|new|multiple|bulk)\s+)*(?:products?|product entry|product form|product master entry|product import)(?:\s+please)?$/iu.test(text)||/^(?:new products?|bulk product import|product entry|add new product form|नया प्रोडक्ट जोड़ो|नए प्रोडक्ट जोड़ो|नवीन प्रोडक्ट जोडा|नवीन प्रोडक्ट जोडा करा|product add karo|product add kara)$/iu.test(text);
}
export function updateProductRows(d,updater){
 if(d?.status!=="editing")return d;
 const rows=typeof updater==="function"?updater(d.rows):updater;
 if(!Array.isArray(rows)||rows.length>MAX_ROWS)return flagProductInstruction(d,"Maximum 200 product rows. Split larger imports.");
 return reviseWorkspace(d,{rows,selected:rows.some(r=>r.id===d.selected)?d.selected:rows.at(-1)?.id??null,notice:"Product draft updated. Nothing saved to Product Master yet."});
}
export function flagProductInstruction(d,notice){return d?.status==="editing"?{...d,revision:d.revision+1,unresolved:true,notice}:d;}
export function acknowledgeProductInstruction(d){return reviseWorkspace(d,{unresolved:false,notice:"Unclear instruction acknowledged. Verify all product fields before creation."});}
const int=(s,min,max)=>clean(s)!==""&&/^\d+$/.test(clean(s))&&Number.isSafeInteger(Number(s))&&Number(s)>=min&&Number(s)<=max;
const money=(s,min=0)=>clean(s)!==""&&/^\d+(?:\.\d{1,6})?$/.test(clean(s))&&Number(s)>=min&&Number(s)<=10000000;
export function productDraftIssues(d,products,categories){
 const issues=[];
 if(d.unresolved)issues.push("Resolve or acknowledge the unclear instruction.");
 const checks=inspectBulkRows(d.rows,products);
 if(!checks.length)issues.push("Enter at least one product.");
 for(const {row:r,index,kind} of checks){
  const prefix="Row "+(index+1)+": ";
  if(kind!=="NEW")issues.push(prefix+"existing or repeated product. Use Receive Stock for existing items.");
  if(!clean(r.productName)||clean(r.productName).length>180)issues.push(prefix+"product name required.");
  if(!int(r.sizeMl,1,100000))issues.push(prefix+"valid size in ml required.");
  if(!int(r.unitsPerCase,1,10000))issues.push(prefix+"valid units per case required.");
  if(!int(r.minimumStock,0,1000000))issues.push(prefix+"valid minimum stock required.");
  if(!money(r.purchasePrice)||!money(r.mrp,0.01)||!money(r.sellingPrice,0.01))issues.push(prefix+"enter actual purchase price, MRP and selling price.");
  if(clean(r.alcoholPercentage)!==""&&(!money(r.alcoholPercentage)||Number(r.alcoholPercentage)>100))issues.push(prefix+"ABV must be between 0 and 100.");
  if(r.categoryId&&!categories.some(c=>c.id===r.categoryId&&c.active!==false))issues.push(prefix+"choose an active category.");
 }
 return issues;
}
function fieldValue(key,value,categories){
 let v=clean(value);if(!v||v.length>180)return null;
 if(key==="categoryId"){const found=categories.filter(c=>c.active!==false&&norm(c.name)===norm(v));return found.length===1?found[0].id:null;}
 if(key==="sizeMl")v=v.replace(/\s*ml$/i,"");
 if(key==="alcoholPercentage")v=v.replace(/\s*%$/,"");
 if(["purchasePrice","mrp","sellingPrice"].includes(key))v=v.replace(/^₹\s*/,"").replace(/\s*(?:rs\.?|rupees)$/i,"");
 if(["sizeMl","unitsPerCase","minimumStock"].includes(key)&&!int(v,key==="minimumStock"?0:1,key==="sizeMl"?100000:key==="unitsPerCase"?10000:1000000))return null;
 if(["purchasePrice","mrp","sellingPrice","alcoholPercentage"].includes(key)&&(!money(v)||key==="alcoholPercentage"&&Number(v)>100))return null;
 return v;
}
export function applyProductText(d,raw,categories,makeId){
 if(d.status!=="editing")return d;
 const text=clean(raw).replace(/[.!?।]$/u,"");
 if(/^(?:undo|undo last change)$/i.test(text))return undoWorkspace(d);
 if(/^(?:done|review|what (?:information )?is missing|missing fields)$/i.test(text))return {...d,notice:"Review the highlighted missing details and use Check & Create when all rows are correct. No stock is added."};
 if(/^(?:add|new) (?:row|product row)$/i.test(text)){const r=newProductRow(makeId());return updateProductRows({...d,selected:r.id},rows=>[...rows,r]);}
 const remove=text.match(/^remove (?:row|line) (\d+)$/i);
 if(remove){const i=Number(remove[1])-1;return d.rows[i]?updateProductRows(d,rows=>rows.filter((_,n)=>n!==i)):flagProductInstruction(d,"That row does not exist.");}
 const select=text.match(/^(?:select|edit) (?:row|line) (\d+)$/i);
 if(select){const r=d.rows[Number(select[1])-1];return r?{...d,selected:r.id,notice:"Editing row "+select[1]+"."}:flagProductInstruction(d,"That row does not exist.");}
 // Strict field grammar: all segments must validate before changing a row.
 // Do not treat 'initial stock' as a catalogue field.
 const parts=text.replace(/^(?:no|actually)[, ]+/i,"").replace(/^(row|line)\s+(\d+)\s*,\s*/i,"$1 $2 ").split(/\s*;\s*|\s*,\s*(?=(?:row \d+\s+)?(?:name|product name|brand|category|subcategory|barcode|size|abv|alcohol percentage|purchase price|mrp|selling price|price|minimum stock|units per case|pack size)\s*(?:is\b|:|=))/i);
 let rows=d.rows.map(r=>({...r})),selected=d.selected;
 for(const part of parts){
  const newMatch=part.match(/^(?:add|new|create)\s+(?:a\s+)?product\s*:\s*(.+)$/i);
  if(newMatch){
   const name=clean(newMatch[1]);if(!name||name.length>180||rows.length>=MAX_ROWS)return flagProductInstruction(d,"Check product name and row limit.");
   const blank=rows.find(r=>r.id===selected&&!isEnteredRow(r));
   const row={...(blank||newProductRow(makeId())),productName:name};
   rows=blank?rows.map(r=>r.id===blank.id?row:r):[...rows,row];selected=row.id;continue;
  }
  const m=part.match(/^(?:(?:row|line)\s+(\d+)\s*,?\s+)?(?:no[, ]+)?(name|product name|brand|category|subcategory|barcode|size ml|size|abv|alcohol percentage|purchase price|mrp|selling price|price|minimum stock|low stock alert|units per case|pack size)\s*(?:is\s+|:\s*|=\s*|to\s+)(.+)$/i);
  if(!m)return flagProductInstruction(d,"I could not understand the full product instruction. No fields changed. Try: product name: Example; size: 650; MRP: 150. Opening stock belongs in Receive Stock.");
  const key=fields[m[2].toLowerCase()],v=fieldValue(key,m[3],categories);
  let target=m[1]?rows[Number(m[1])-1]:rows.find(r=>r.id===selected);
  if(!target&&!m[1]&&!rows.length){target=newProductRow(makeId());rows.push(target);}
  if(v===null||!target)return flagProductInstruction(d,"Choose a row and a valid "+m[2]+". No fields changed.");
  rows=rows.map(r=>r.id===target.id?{...r,[key]:v}:r);selected=target.id;
 }
 return reviseWorkspace(d,{rows,selected,notice:"Product details updated. Review missing fields; no products or stock created."});
}
export function pasteProductRows(raw,categories,makeId){
 const lines=clean(raw).split(/\r?\n/).filter(Boolean);if(!lines.length||lines.length>MAX_ROWS)return null;
 const out=[];
 for(const line of lines){
  const cells=line.split("\t").map(clean);if(cells.length<6||cells.length>10)return null;
  const [productName,sizeMl,unitsPerCase,purchasePrice,mrp,sellingPrice,barcode="",brand="",category="",alcoholPercentage=""]=cells;
  const r={...newProductRow(makeId()),productName,sizeMl,unitsPerCase,purchasePrice,mrp,sellingPrice,barcode,brand,alcoholPercentage};
  if(category){r.categoryId=fieldValue("categoryId",category,categories);if(!r.categoryId)return null;}
  if(!productName||productName.length>180||!int(sizeMl,1,100000)||!int(unitsPerCase,1,10000)||!money(purchasePrice)||!money(mrp,0.01)||!money(sellingPrice,0.01)||(alcoholPercentage&&!fieldValue("alcoholPercentage",alcoholPercentage,categories)))return null;
  out.push(r);
 }
 return out;
}
