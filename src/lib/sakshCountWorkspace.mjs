// Local physical count draft only. Blank is not zero. Never writes count sessions or inventory.
import {MAX_ROWS,reviseWorkspace} from "./sakshWorkspace.mjs";
export const isCountStart=raw=>/^(?:(?:let'?s|i (?:want|need) to|please)\s+)?(?:start|do|prepare|create|open|enter)\s+(?:(?:a|new|the)\s+)*(?:physical stock count|stock count|physical count|stock counting)(?:[.!?])?$/i.test(String(raw||"").trim())||/^(?:physical stock count|stock count|physical count)$/i.test(String(raw||"").trim());
export const newCountWorkspace=id=>({kind:"physicalCount",id,revision:0,status:"editing",rows:[],undo:[],notice:"Choose products and enter actual physical quantities. Blank rows are not counted."});
export const validCountQuantity=value=>/^\d{1,7}$/.test(String(value))&&Number(value)<=1000000;
export function countIssues(draft,products){
 const issues=[],seen=new Set();
 if(draft.unresolved)issues.push("Verify the recovered count sheet first.");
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
export function isCountFieldText(raw){return /^(?:count(?:\s|:)|(?:no|actually|correction)[,\s:]+|(?:row|line)\s+\d+\s+|(?:संख्या|मात्रा)\s+)/iu.test(String(raw||"").trim());}
export function applyCountText(draft,raw,products,rowId){
 if(draft?.status!=="editing")return draft;
 const fail=message=>({...draft,revision:draft.revision+1,unresolved:true,notice:message+" Nothing changed. Verify or repeat."});
 const text=String(raw||"").trim().replace(/^(?:no|actually|correction)[,\s:]+/i,"").replace(/^(?:set|change|make|update)\s+(?:the\s+)?/i,"");
 const number=v=>{const s=v.trim().replace(/[०-९]/g,c=>String(c.charCodeAt(0)-0x966)).toLowerCase();const words={zero:"0",one:"1",two:"2",three:"3",four:"4",five:"5",six:"6",seven:"7",eight:"8",nine:"9",ten:"10",twelve:"12"};return Object.hasOwn(words,s)?words[s]:s;};
 const row=text.match(/^(?:row|line)\s+(\d+)\s+(?:count|quantity|संख्या|मात्रा)(?:\s*[:=]\s*|\s+(?:is\s+|to\s+)?)(.+)$/iu);
 if(row){const r=draft.rows[Number(row[1])-1],v=number(row[2]);return r&&validCountQuantity(v)?editCountQuantity(draft,r.id,v):fail("Select an existing row and a valid physical count.");}
 const m=text.match(/^count\s*:?\s+(.+?)\s+(?:x|×|of)\s+(.+)$/iu)||text.match(/^count\s*:\s*(.+?)\s*[x×]\s*(.+)$/iu);
 if(!m||!validCountQuantity(number(m[1])))return fail("Use count: 5 x exact product name, or row 1 count: 5.");
 const v=number(m[1]),q=m[2].trim().toLowerCase();
 const matches=products.filter(p=>p.active===true&&[p.name,p.barcode,p.sku].some(x=>x&&String(x).trim().toLowerCase()===q));
 if(matches.length!==1)return fail("Product not uniquely matched.");
 const existing=draft.rows.find(r=>r.productId===matches[0].id);
 if(existing)return editCountQuantity(draft,existing.id,v);
 const next=chooseCountProduct(draft,matches[0].id,products,rowId);
 return next.rows.some(r=>r.id===rowId)?editCountQuantity(next,rowId,v):fail("Count sheet is full.");
}

export function scanCountDraft(draft,barcode,products,rowId){
 const matches=products.filter(p=>p.active===true&&p.barcode&&String(p.barcode)===String(barcode));
 if(matches.length!==1)return {...draft,notice:"Barcode not uniquely matched; choose the product manually."};
 const p=matches[0],old=draft.rows.find(r=>r.productId===p.id);
 if(old){
  if(old.quantity!==""&&!validCountQuantity(old.quantity)||Number(old.quantity)>=1000000)return {...draft,notice:"Check the existing count before scanning again."};
  return editCountQuantity(draft,old.id,String(Number(old.quantity||0)+1));
 }
 const next=chooseCountProduct(draft,p.id,products,rowId);
 return next.rows.some(r=>r.id===rowId)?editCountQuantity(next,rowId,"1"):next;
}
export function countImportPayload(draft,products){
 if(draft?.status!=="editing"||countIssues(draft,products).length)return null;
 return {draftId:draft.id,revision:draft.revision,rows:draft.rows.map(r=>({productId:r.productId,name:r.name,quantity:Number(r.quantity)}))};
}
// Existing counted values are never replaced by this import. Identical values are skipped.
export function planCountImport(payload,items,products){
 if(!payload?.rows?.length||payload.rows.length>MAX_ROWS)return {ok:false,reason:"No valid reviewed counts."};
 const pending=[],seen=new Set();let unchanged=0;
 for(const row of payload.rows){
  if(seen.has(row.productId)||!validCountQuantity(row.quantity)||!products.some(p=>p.active===true&&p.id===row.productId&&p.name===row.name))return {ok:false,reason:"Catalogue or draft changed. Review the local sheet again."};
  seen.add(row.productId);
  const item=items.find(i=>i.product_id===row.productId);
  if(!item)return {ok:false,reason:row.name+" is not part of the selected count session."};
  if(item.counted_quantity==null)pending.push(row);
  else if(Number(item.counted_quantity)===row.quantity)unchanged++;
  else return {ok:false,reason:row.name+" already has a different count. Resolve in the official count screen first."};
 }
 return {ok:true,pending,unchanged};
}
