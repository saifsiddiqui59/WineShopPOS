// Local physical count draft only. Blank is not zero. Never writes count sessions or inventory.
import {MAX_ROWS,reviseWorkspace} from "./sakshWorkspace.mjs";
export const isCountStart=raw=>/^(?:(?:let'?s|i (?:want|need) to|please)\s+)?(?:start|do|prepare|create|open|enter)\s+(?:(?:a|new|the)\s+)*(?:physical stock count|stock count|physical count|stock counting)(?:[.!?])?$/i.test(String(raw||"").trim())||/^(?:physical stock count|stock count|physical count)$/i.test(String(raw||"").trim());
export const newCountWorkspace=id=>({kind:"physicalCount",id,revision:0,status:"editing",rows:[],undo:[],notice:"Choose products and enter actual physical quantities. Blank rows are not counted."});
export const validCountQuantity=value=>/^\d{1,7}$/.test(String(value))&&Number(value)<=1000000;
export function countIssues(draft,products){
 const issues=[],seen=new Set();
 if(!draft.rows.length)issues.push("Choose at least one product.");
 draft.rows.forEach((row,i)=>{
  const prefix="Row "+(i+1)+": ";
  const p=products.find(p=>p.id===row.productId&&p.active===true);
  if(!p||p.name!==row.name)issues.push(prefix+"choose a current active product.");
  if(seen.has(row.productId))issues.push(prefix+"duplicate product.");
  seen.add(row.productId);
  if(!validCountQuantity(row.quantity))issues.push(prefix+"enter an actual whole-number count, including explicit zero.");
 });
 return issues;
}
export function chooseCountProduct(draft,productId,products,rowId){
 const p=products.find(p=>p.id===productId&&p.active===true);
 if(!p)return draft;
 if(draft.rows.some(r=>r.productId===productId))return {...draft,notice:"Product is already on the sheet. Edit its counted quantity."};
 if(draft.rows.length>=MAX_ROWS)return {...draft,notice:"Maximum 200 products per local draft."};
 return reviseWorkspace(draft,{rows:[...draft.rows,{id:rowId,productId,name:p.name,quantity:""}],notice:"Product added. Enter physical quantity."});
}
export function editCountQuantity(draft,rowId,value){
 if(!draft.rows.some(r=>r.id===rowId)||String(value).length>12)return draft;
 return reviseWorkspace(draft,{rows:draft.rows.map(r=>r.id===rowId?{...r,quantity:String(value)}:r),notice:"Count edited locally. Inventory is unchanged."});
}
export function applyCountText(draft,raw,products,rowId){
 const text=String(raw||"").trim();
 const m=text.match(/^count\s*:\s*(\d{1,7})\s*[x×]\s*(.+)$/iu);
 if(!m||!validCountQuantity(m[1]))return {...draft,notice:"Use count: 5 x exact product name, or edit the sheet. Nothing changed."};
 const q=m[2].trim().toLowerCase();
 const matches=products.filter(p=>p.active===true&&[p.name,p.barcode,p.sku].some(v=>String(v||"").trim().toLowerCase()===q));
 if(matches.length!==1)return {...draft,notice:"Product not uniquely matched. Select it manually. Nothing changed."};
 const existing=draft.rows.find(r=>r.productId===matches[0].id);
 if(existing)return editCountQuantity(draft,existing.id,m[1]);
 const next=chooseCountProduct(draft,matches[0].id,products,rowId);
 return next.rows.some(r=>r.id===rowId)?editCountQuantity(next,rowId,m[1]):next;
}
