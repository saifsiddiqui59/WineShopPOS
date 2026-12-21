// A draft belongs to one conversation. Revisions are immutable snapshots, never DB actions.
export const MAX_ROWS=200;
export const newWorkspace=(kind,id)=>({kind,id,revision:0,header:{supplier:"",invoice:"",date:"",notes:""},rows:[],selected:null,undo:[],notice:"Tell me the supplier, invoice number, date and product details.",unresolved:false,status:"editing"});
export function reviseWorkspace(d,patch){
 if(!d||d.status!=="editing")return d;
 const {undo,...snapshot}=d;
 return {...d,...patch,revision:d.revision+1,undo:[...undo,snapshot].slice(-30)};
}
export function undoWorkspace(d){
 if(d?.status!=="editing"||!d.undo.length)return d;
 return {...d.undo.at(-1),revision:d.revision+1,undo:d.undo.slice(0,-1),notice:"Last change undone."};
}
export function flagPurchaseInstruction(d,notice){return {...d,revision:d.revision+1,unresolved:true,notice};}
export function acknowledgePurchaseInstruction(d){return reviseWorkspace(d,{unresolved:false,notice:"Unresolved speech acknowledged. Verify the sheet against your invoice."});}
export function patchHeader(d,key,value){
 if(!["supplier","invoice","date","notes"].includes(key))return d;
 return reviseWorkspace(d,{header:{...d.header,[key]:String(value).slice(0,500)}});
}
export function newPurchaseRow(id,name=""){return {id,name,productId:"",cases:"",pack:"",loose:"0",price:"",mrp:"",batch:"",expiry:""};}
export function addRows(d,rows){
 if(!rows.length||d.rows.length+rows.length>MAX_ROWS)return {...d,notice:"Maximum 200 rows per draft. Review or split the invoice."};
 return reviseWorkspace(d,{rows:[...d.rows,...rows],selected:rows.at(-1).id,notice:rows.length+" row(s) added. Review any missing fields."});
}
const fields=["name","productId","cases","pack","loose","price","mrp","batch","expiry"];
export function patchRow(d,id,changes){
 if(!d.rows.some(r=>r.id===id))return d;
 const clean=Object.fromEntries(Object.entries(changes).filter(([k])=>fields.includes(k)).map(([k,v])=>[k,String(v??"").slice(0,180)]));
 return reviseWorkspace(d,{rows:d.rows.map(r=>r.id===id?{...r,...clean}:r),selected:id,notice:"Row updated."});
}
export function removeRow(d,id){return reviseWorkspace(d,{rows:d.rows.filter(r=>r.id!==id),selected:null,notice:"Draft row removed. Undo is available."});}
const norm=s=>String(s||"").trim().toLowerCase().replace(/\s+/g," ");
export function matchProduct(query,products){
 const q=norm(query);if(!q)return null;
 const found=products.filter(p=>p.active!==false&&[p.name,p.barcode,p.sku].some(v=>norm(v)===q));
 return found.length===1?found[0]:null;
}
export function selectProduct(row,p){
 return {...row,name:p.name,productId:p.id,pack:row.pack||String(p.unitsPerCase||""),mrp:row.mrp||String(p.mrp||"")};
}
const numeric=(s,max,integer=false)=>s!==""&&Number.isFinite(Number(s))&&Number(s)>=0&&Number(s)<=max&&(!integer||Number.isSafeInteger(Number(s)));
export function rowQuantity(r){
 if(!numeric(r.cases,100000,true)||!numeric(r.pack,10000,true)||Number(r.pack)<1||!numeric(r.loose,100000,true))return null;
 const n=Number(r.cases)*Number(r.pack)+Number(r.loose);return n>0&&n<=1000000?n:null;
}
export function rowAmount(r){const q=rowQuantity(r);return q!==null&&numeric(r.price,10000000)?Math.round((Number(r.cases)*Number(r.price)+Number(r.loose)*Number(r.price)/Number(r.pack))*100)/100:null;}
function realDate(v){if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const date=new Date(v+"T00:00:00Z");return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===v;}
export function missingFields(d,products){
 const missing=[];
 if(d.unresolved)missing.push("Resolve or acknowledge the unclear instruction");
 if(!d.header.supplier.trim())missing.push("Supplier");
 if(!d.header.invoice.trim())missing.push("Invoice number");
 if(!realDate(d.header.date))missing.push("Invoice date");
 if(!d.rows.length)missing.push("At least one product");
 d.rows.forEach((r,i)=>{
  const p=products.find(p=>p.id===r.productId&&p.active!==false);
  if(!p||norm(p.name)!==norm(r.name))missing.push("Row "+(i+1)+": choose exact Product Master item");
  if(rowQuantity(r)===null)missing.push("Row "+(i+1)+": cases / pack / loose quantity");
  if(!numeric(r.price,10000000)||Number(r.price)<=0)missing.push("Row "+(i+1)+": actual price per case");
  if(!numeric(r.mrp,10000000)||Number(r.mrp)<=0)missing.push("Row "+(i+1)+": MRP");
  if(r.expiry&&!realDate(r.expiry))missing.push("Row "+(i+1)+": expiry date");
 });
 return missing;
}
export function receivingPayload(d,products,suppliers){
 if(d.status!=="editing"||missingFields(d,products).length)return null;
 const matches=suppliers.filter(s=>s.active!==false&&norm(s.supplier_name)===norm(d.header.supplier));
 return {version:2,receiveKey:"saksh-"+d.id,supplierId:matches.length===1?matches[0].id:null,supplierName:d.header.supplier.trim(),invoiceNumber:d.header.invoice.trim(),invoiceDate:d.header.date,notes:d.header.notes,items:d.rows.map(r=>{
  const p=products.find(p=>p.id===r.productId),q=rowQuantity(r),amount=rowAmount(r);
  return {lineKey:r.id,sourceDescription:p.name,productId:p.id,productName:p.name,sizeMl:Number(p.sizeMl||0),caseCount:Number(r.cases),unitsPerCase:Number(r.pack),looseBottles:Number(r.loose),quantity:q,ratePerCase:Number(r.price),purchasePrice:Number((amount/q).toFixed(6)),mrp:Number(r.mrp),lineAmount:amount,batchNumber:r.batch,expiryDate:r.expiry,barcodeState:p.barcode?"KNOWN":"ASSIGN_LATER",scannedBarcode:p.barcode||"",matchSource:"USER_SELECTED",packResolution:{state:"NEEDS_REVIEW",source:"SAKSH_DRAFT"},batchReviewRequired:Boolean(r.batch),batchResolution:{state:r.batch?"NEEDS_REVIEW":"NOT_PRESENT"},sourceItem:{}};
 })};
}
export function normalizePurchaseVoice(raw){
 let s=String(raw||"").normalize("NFC").trim().replace(/[०-९]/gu,d=>String(d.charCodeAt(0)-0x0966));
 const numbers={"एक":"one","दो":"two","दोन":"two","तीन":"three","चार":"four","पांच":"five","पाँच":"five","पाच":"five","छह":"six","सहा":"six","सात":"seven","आठ":"eight","नौ":"nine","नऊ":"nine","दस":"ten","दहा":"ten","बारह":"twelve","बारा":"twelve","बीस":"twenty","वीस":"twenty","पचास":"fifty","पन्नास":"fifty"};
 s=s.replace(/\s+(?:कर दो|करो|करा|करून द्या|ठेवा)$/u,"");
 s=s.replace(/(^|[\s,;])([^\s,;]+)(?=$|[\s,;])/gu,(all,space,word)=>space+(numbers[word]||word));
 s=s.replace(/^(?:नहीं|नही|नाही|नको)[,\s]+/u,"no, ").replace(/\s+(?:कर दो|करो|करा|करून द्या|ठेवा)$/u,"").replace(/(?:केस|पेटी|पेट्या|केसेस)(?=$|[\s,;])/gu,"cases").replace(/^(no, )([^\s]+) cases$/iu,"$1make it $2 cases");
 const m=s.match(/^(.+?)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|twenty|fifty)\s+cases$/iu);if(m&&!/^(?:add|next|no|make it|row|line|set|cases)\b/i.test(m[1]))s="add "+m[2]+" cases of "+m[1];
 return s;
}
export function isPurchaseStart(text){
 if(/^(?:नई खरीद दर्ज करो|नई खरीद जोड़ो|स्टॉक खरीदा है|नवीन खरेदी नोंदवा|नवीन खरेदी|खरेदी केली आहे)$/u.test(String(text).trim().replace(/[।.!?]$/u,"")))return true;
 return /^(?:(?:i (?:have |just )?purchased(?: some)?(?: stock| products)?(?:[ ,.]*(?:let'?s (?:do|enter) (?:a |the )?purchase))?|i (?:want|need) to (?:upload|enter|record|add|receive) (?:a |the )?(?:new )?(?:purchase|stock|purchase invoice)|(?:let'?s (?:do|enter)|start|open|record|add|enter|upload|create) (?:a |the )?(?:new )?purchase|new purchase|receive stock|(?:open|show) receive stock|purchase receiving))(?:[.!?])?$/i.test(String(text).trim());
}
const words={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fifty:50};
const num="(?:\\d+(?:\\.\\d+)?|"+Object.keys(words).join("|")+")";
const value=s=>String(Object.hasOwn(words,String(s).toLowerCase())?words[String(s).toLowerCase()]:s);
function makeLine(text,products,id){
 const m=text.match(new RegExp("^(?:add\\s+|next\\s+)?("+num+")\\s+cases?\\s+(?:of\\s+)?(.+?)(?=,|\\s+at\\s+|\\s+pack\\s+|\\s+with\\s+|$)(.*)$","i"));
 if(!m)return null;
 let row={...newPurchaseRow(id,m[2].trim()),cases:value(m[1])};
 const p=matchProduct(row.name,products);if(p)row=selectProduct(row,p);
 const tail=m[3];
 const pack=tail.match(new RegExp("(?:pack(?: size)?\\s*(?:of|is|:)?\\s*|with\\s+)("+num+")\\s*(?:bottles?|units?)?(?:\\s+per\\s+case)?","i"))||tail.match(new RegExp("("+num+")\\s+(?:bottles?|units?)\\s+per\\s+case","i"));
 const price=tail.match(new RegExp("(?:at|price(?: per case)?(?: is)?|rate(?: is)?)\\s*₹?\\s*("+num+")\\s*(?:rupees?)?\\s*(?:per case)?","i"))||tail.match(new RegExp("₹?\\s*("+num+")\\s+rupees?\\s+per\\s+case","i"));
 if(pack)row.pack=value(pack[1]);if(price)row.price=value(price[1]);
 // Unknown remainder must be reviewed, not silently dropped.
 let rest=tail;if(pack)rest=rest.replace(pack[0],"");if(price)rest=rest.replace(price[0],"");
 if(rest.replace(/[\s,;]+/g,""))return null;
 return row;
}
export function applyPurchaseText(d,raw,products,makeId){
 if(d.status!=="editing")return d;
 const text=normalizePurchaseVoice(raw).replace(/[.!?]$/,"");
 if(/^(?:undo|undo last change)$/i.test(text))return undoWorkspace(d);
 if(/^(?:what(?: information)? is missing|missing fields|review|purchase is complete|done)$/i.test(text))return {...d,notice:missingFields(d,products).slice(0,6).join("; ")||"All required fields entered. Use Review receiving to verify and approve."};
 const header=text.match(/^(supplier|invoice(?: number| no)?|invoice date|date|notes)\s*(?:is|:)\s*(.+)$/i);
 if(header){const key=/^supplier/i.test(header[1])?"supplier":/^notes/i.test(header[1])?"notes":/date/i.test(header[1])?"date":"invoice";return patchHeader(d,key,header[2]);}
 const remove=text.match(/^remove (?:row|line|product) (\d+)$/i);
 if(remove){const r=d.rows[Number(remove[1])-1];return r?removeRow(d,r.id):{...d,notice:"That row does not exist."};}
 const choose=text.match(/^(?:select|edit) (?:row|line) (\d+)$/i);
 if(choose){const r=d.rows[Number(choose[1])-1];return r?{...d,selected:r.id,notice:"Editing row "+choose[1]+"."}:{...d,notice:"That row does not exist."};}
 const correction=text.match(new RegExp("^(?:(?:row|line) (\\d+)\\s+)?(?:no[, ]+)?(?:make it|set cases(?: to)?|cases(?: is| are)?)\\s+("+num+")(?:\\s+cases?)?$","i"));
 const field=text.match(new RegExp("^(?:(?:row|line) (\\d+)\\s+)?(price(?: per case)?|rate|pack(?: size)?|loose(?: bottles)?|mrp)\\s*(?:is|:|to)?\\s*₹?\\s*("+num+")(?:\\s+(?:rupees|per case|bottles|units))*$","i"));
 if(correction||field){
  const m=correction||field,target=m[1]?d.rows[Number(m[1])-1]:d.rows.find(r=>r.id===d.selected);
  if(!target)return flagPurchaseInstruction(d,"Select a row first or say row 2, price 1200.");
  const key=correction?"cases":/^pack/i.test(m[2])?"pack":/^loose/i.test(m[2])?"loose":/^mrp/i.test(m[2])?"mrp":"price";
  return patchRow(d,target.id,{[key]:value(correction?m[2]:m[3])});
 }
 const batch=text.match(/^(?:(?:row|line) (\d+)\s+)?(batch|expiry)(?: number| date)?\s*(?:is|:)\s*(.+)$/i);
 if(batch){const r=batch[1]?d.rows[Number(batch[1])-1]:d.rows.find(r=>r.id===d.selected);return r?patchRow(d,r.id,{[batch[2].toLowerCase()]:batch[3]}):{...d,notice:"Select a row first."};}
 const lines=text.split(/\n|;|\s*,\s*(?=(?:next|add)\s+)/i).map(s=>s.trim()).filter(Boolean);
 const rows=lines.map(s=>makeLine(s,products,makeId()));
 return rows.length&&rows.every(Boolean)?addRows(d,rows):flagPurchaseInstruction(d,"I did not understand the complete instruction. No cells changed. Repeat it or edit the sheet and acknowledge the unclear instruction.");
}
export function pastePurchaseRows(text,products,makeId){
 const lines=String(text||"").trim().split(/\r?\n/).filter(Boolean);
 if(!lines.length||lines.length>MAX_ROWS)return null;
 const out=[];
 for(const line of lines){
  const cells=line.split("\t").map(s=>s.trim());
  if(cells.length<4||cells.length>8||!cells[0]||!numeric(cells[1],100000,true)||!numeric(cells[2],10000,true)||!numeric(cells[3],10000000))return null;
  let row={...newPurchaseRow(makeId(),cells[0]),cases:cells[1],pack:cells[2],price:cells[3],loose:cells[4]||"0",mrp:cells[5]||"",batch:cells[6]||"",expiry:cells[7]||""};
  const p=matchProduct(row.name,products);if(p)row=selectProduct(row,p);
  out.push(row);
 }
 return out;
}
