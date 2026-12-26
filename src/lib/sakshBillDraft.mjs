// Catalogue-only matching. No fuzzy guessing, pricing inference or external API.
const catalogueTokens=value=>String(value||"").normalize("NFKC").toLowerCase()
 .replace(/:selected:/gu," ").replace(/(\d+)\s*ml\b/gu,"$1 ml")
 .replace(/\b(?:cans|bottles|snacks)\b/gu,m=>m.slice(0,-1))
 .replace(/\bkf\b/gu,"kingfisher")
 .replace(/\b(?:cartsberg)\b/gu,"carlsberg")
 .replace(/[^\p{L}\p{M}\p{N}]+/gu," ").trim().split(/\s+/u).filter(Boolean);
const normalizedCatalogue=value=>catalogueTokens(value).join(" ");
const unitWords={"कैन":"can","कॅन":"can","केन":"can","कॅन्स":"can","कैन्स":"can","बोतल":"bottle","बोतलें":"bottle","बॉटल":"bottle","बाटली":"bottle","बाटल्या":"bottle","बॉटल्स":"bottle","पीस":"piece","नग":"piece","पैक":"pack","पॅक":"pack","पैकेट":"pack","पॅकेट":"pack"};
export const normalizeBillUnitToken=x=>Object.hasOwn(unitWords,x)?unitWords[x]:x;

// Existing stored names remain unchanged. Compare their unit spellings using the
// same vocabulary as the live parser, including Devanagari numerals.
const aliasMatchKey=value=>catalogueTokens(String(value||"").replace(/[०-९]/gu,d=>String(d.charCodeAt(0)-0x0966))).map(normalizeBillUnitToken).join(" ");

// Shop convention for same-name bottles: small < 500 ml; large >= 500 ml.
// Never infer the size from price, stock or the relative ordering of volumes.
const relativeSizeWords=new Map(Object.entries({
 small:"small",smaller:"small",choti:"small",chhoti:"small",chota:"small",chhota:"small",chote:"small",chhote:"small",lahan:"small",
 "छोटी":"small","छोटा":"small","छोटे":"small","छोटं":"small","लहान":"small",
 big:"large",bigger:"large",large:"large",larger:"large",badi:"large",bada:"large",bade:"large",mothi:"large",motha:"large",
 "बड़ी":"large","बड़ा":"large","बड़ा":"large","बडे":"large","बड़े":"large","मोठी":"large","मोठा":"large","मोठे":"large","मोठं":"large"
}));
const sizeOnlyWords=new Set(["can","bottle","beer","wine","pack","piece","ml","strong","classic","premium","light","ultra","max","of","the","small","large"]);
function relativeSizeRequest(query){
 const words=catalogueTokens(query).map(normalizeBillUnitToken),sizes=words.filter(w=>relativeSizeWords.has(w));
 if(!sizes.length)return null;
 const base=words.filter(w=>!relativeSizeWords.has(w)).join(" ");
 if(sizes.length!==1||!base||!base.split(" ").some(w=>!sizeOnlyWords.has(w)&&/\p{L}/u.test(w)))return {invalid:true};
 return {size:relativeSizeWords.get(sizes[0]),base};
}
function volumeRequest(query){
 const words=catalogueTokens(query),values=[];
 for(let i=1;i<words.length;i++)if(words[i]==="ml"&&/^\d{1,5}$/u.test(words[i-1]))values.push(Number(words[i-1]));
 return values.length===0?null:values.length===1&&values[0]>0?values[0]:NaN;
}
function relativeFamilyKey(p){
 const name=String(p.name||"").normalize("NFKC").replace(/\b\d+\s*ml\b/giu,"");
 return catalogueTokens(name).filter(w=>!relativeSizeWords.has(w)).join(" ");
}
function sameBottleFamily(candidates){
 return candidates.length>1&&candidates.every(p=>Number.isFinite(Number(p.sizeMl))&&Number(p.sizeMl)>1)&&
 new Set(candidates.map(relativeFamilyKey)).size===1&&
 !candidates.some(p=>catalogueTokens(p.name).some(w=>["can","pack","piece","tin","pouch","sachet"].includes(normalizeBillUnitToken(w))))&&
 new Set(candidates.map(p=>Number(p.sizeMl))).size>=2;
}
// A can with the same brand/style may coexist with a multi-size bottle
// family. Unqualified bottle shorthand can select that one bottle family,
// but must not hide another style or unrelated product.
function spokenBottleFamily(candidates){
 if(sameBottleFamily(candidates))return candidates;
 const packWords=new Set(["can","pack","piece","tin","pouch","sachet"]);
 const namedPack=p=>catalogueTokens(p.name).map(normalizeBillUnitToken).some(w=>packWords.has(w));
 const bottles=candidates.filter(p=>!namedPack(p));
 if(!sameBottleFamily(bottles))return [];
 const style=p=>relativeFamilyKey(p).split(" ").filter(w=>w!=="bottle"&&w!=="can"&&w!=="beer").join(" ");
 const key=style(bottles[0]);
 const siblings=candidates.filter(namedPack);
 if(siblings.some(p=>!catalogueTokens(p.name).map(normalizeBillUnitToken).includes("can")||style(p)!==key))return [];
 return bottles;
}
function relativeSizeMatches(request,candidates){
 if(request.invalid||!sameBottleFamily(candidates))return [];
 // Fixed threshold, not smallest/largest. Multiple matches remain ambiguous
 // and must be selected by exact ml or barcode before transfer to the cart.
 return candidates.filter(p=>request.size==="small"?Number(p.sizeMl)<500:Number(p.sizeMl)>=500);
}
// Rebuild only when ShopContext supplies a new immutable catalogue snapshot.
const catalogueIndexes=new WeakMap();
export function prepareBillCatalogue(products){
 let index=catalogueIndexes.get(products);
 if(index)return index;
 const identifiers=new Map(),exact=new Map(),tokens=new Map(),byId=new Map();
 const add=(map,key,p)=>{if(!key)return;const bucket=map.get(key)||[];if(!bucket.includes(p))bucket.push(p);map.set(key,bucket);};
 for(const p of products){
   if(!p.active||!p.name)continue;
   if(p.id)byId.set(p.id,p);
   for(const value of [p.barcode,p.sku])if(value)add(identifiers,String(value).trim().toLowerCase(),p);
   add(exact,normalizedCatalogue(p.name),p);
   const name=catalogueTokens(p.name);
   const details=new Set([...name,...catalogueTokens(p.brand),...catalogueTokens(p.sizeMl?String(p.sizeMl)+" ml":"")]);
   if(name.includes("can")&&!name.includes("bottle"))details.delete("bottle");
   else if(Number(p.sizeMl)>1&&!name.includes("can"))details.add("bottle");
   for(const token of details)add(tokens,token,p);
 }
 index={identifiers,exact,tokens,byId};catalogueIndexes.set(products,index);return index;
}
export function matchBillProducts(query,products,aliases=[]){
 const q=normalizedCatalogue(query),raw=String(query||"").trim().toLowerCase();
 if(!q)return [];
 const index=prepareBillCatalogue(products);
 const identifiers=index.identifiers.get(raw);if(identifiers?.length)return identifiers.slice();
 const exact=index.exact.get(q);if(exact?.length)return exact.slice();
 const relative=relativeSizeRequest(query);
 if(relative)return relativeSizeMatches(relative,relative.invalid?[]:matchBillProducts(relative.base,products,[]));
 const volume=volumeRequest(query);
 const withVolume=items=>volume===null?items:items.filter(p=>Number(p.sizeMl)===volume);
 const aliasKey=aliasMatchKey(query);
 // A canonical catalogue name still takes precedence over a remembered name.
 const canonicalExact=index.exact.get(aliasKey);
 if(canonicalExact?.length)return withVolume(canonicalExact.slice());
 const nicknames=aliases.filter(a=>aliasMatchKey(a.name)===aliasKey);
 if(nicknames.length){
   const ids=new Set(nicknames.map(a=>a.productId));
   if(ids.size!==1)return []; // conflicting legacy spellings must be resolved explicitly
   const product=index.byId.get(nicknames[0].productId);return product?withVolume([product]):[];
 }
 const words=catalogueTokens(query);
 if(!words.length||(words.length===1&&/^(?:can|bottle|beer|wine|pack|piece|ml|\d+)$/u.test(words[0])))return [];
 const buckets=words.map(word=>index.tokens.get(word)||[]).sort((a,b)=>a.length-b.length);
 return withVolume(buckets[0].filter(p=>buckets.every(bucket=>bucket.includes(p))));
}
// Spoken default is separate from strict POS matching and identifier creation.
export function matchSpokenBillProducts(query,products,aliases=[]){
 const raw=String(query||"").trim(),index=prepareBillCatalogue(products);
 const identifiers=index.identifiers.get(raw.toLowerCase());
 if(identifiers?.length)return identifiers.slice();
 const exact=index.exact.get(normalizedCatalogue(raw));
 const relative=relativeSizeRequest(raw);
 if(relative){
   if(exact?.length)return exact.slice();
   if(relative.invalid)return [];
   const candidates=matchBillProducts(relative.base,products,[]);
   return relativeSizeMatches(relative,spokenBottleFamily(candidates));
 }
 if(volumeRequest(raw)!==null)return matchBillProducts(raw,products,aliases);
 const bare=raw.match(/^(.+?)\s+([0-9]{2,5})$/u);
 if(bare&&!exact?.length){
   const family=matchBillProducts(bare[1],products,[]);
   if(spokenBottleFamily(family).length)return family.filter(p=>Number(p.sizeMl)===Number(bare[2]));
 }
 const family=matchBillProducts(raw,products,[]);
 const bottles=spokenBottleFamily(family);
 if(bottles.length){
   const large=bottles.filter(p=>Number(p.sizeMl)>=500);
   return large.length?large:family;
 }
 return matchBillProducts(raw,products,aliases);
}
// Suggestions never participate in automatic resolution. A cashier must select one.
function oneEdit(a,b){
 if(a===b)return true;
 if(Math.abs(a.length-b.length)>1)return false;
 if(a.length>b.length)[a,b]=[b,a];
 let i=0,j=0,differences=0;
 while(i<a.length&&j<b.length){
   if(a[i]===b[j]){i++;j++;continue;}
   if(++differences>1)return false;
   if(a.length===b.length){
     if(i+1<a.length&&a[i]===b[j+1]&&a[i+1]===b[j]){i+=2;j+=2;}else{i++;j++;}
   }else j++;
 }
 return differences+(b.length-j)>1?false:true;
}
const fixedTokens=new Set(["can","bottle","pack","piece","ml","beer","wine","strong","classic","premium","light","ultra","max"]);
// Curated Hindi/Marathi transcript spellings, for suggestions only.
// Require every requested token (including package, size and variant).
// No inferred alias or automatic selection.
const localBrandSpellings=new Map(Object.entries({
 "टुबॉर्ग":"tuborg","टुबोर्ग":"tuborg","ट्यूबॉर्ग":"tuborg","ट्यूबोर्ग":"tuborg","टुबर्ग":"tuborg","ट्यूबर्ग":"tuborg",
 "बडवाइजर":"budweiser","बडवाइज़र":"budweiser","बडवाईजर":"budweiser","बडवाईझर":"budweiser","बडवायझर":"budweiser",
 "किंगफिशर":"kingfisher","किंगफिशर्":"kingfisher","कार्ल्सबर्ग":"carlsberg","कार्लसबर्ग":"carlsberg","कार्ल्सबर्ग्":"carlsberg",
 "वॉकर":"walker","मॅग्नम":"magnum","मैग्नम":"magnum","मॅगनम":"magnum","मैगनम":"magnum"
}));
const localDescriptorSpellings=new Map(Object.entries({
 "क्लासिक":"classic","क्लॅसिक":"classic","स्ट्रॉन्ग":"strong","स्ट्रॉंग":"strong","स्ट्रांग":"strong",
 "प्रीमियम":"premium","अल्ट्रा":"ultra","मैक्स":"max","मॅक्स":"max","लाइट":"light","लाईट":"light",
 "कैन":"can","कॅन":"can","कैन्स":"can","कॅन्स":"can","बोतल":"bottle","बोतलें":"bottle","बॉटल":"bottle","बाटली":"bottle","बाटल्या":"bottle",
 "बीयर":"beer","बियर":"beer","बिअर":"beer","वाइन":"wine","वाईन":"wine","एमएल":"ml"
}));
const localLatinBrands=new Set(localBrandSpellings.values());
function localScriptSuggestions(words,index,localizedVolume=false){
 // Speech engines frequently mix English brand names with Hindi/Marathi
 // variant or volume words. Require a known brand anchor and actual local
 // script conversion; generic descriptors alone cannot select candidates.
 const translated=words.map(w=>localBrandSpellings.get(w)||localDescriptorSpellings.get(w)||normalizeBillUnitToken(w));
 const hasLocalBrand=words.some(w=>localBrandSpellings.has(w));
 const hasLatinBrand=words.some(w=>localLatinBrands.has(w)&&index.tokens.has(w));
 const hasLocalConversion=localizedVolume||translated.some((w,i)=>w!==words[i]);
 if(!hasLocalBrand&&!(hasLatinBrand&&hasLocalConversion))return null;
 const buckets=translated.map(w=>index.tokens.get(w)||[]).sort((a,b)=>a.length-b.length);
 return buckets[0].filter(p=>buckets.every(b=>b.includes(p))).slice(0,12);
}
// Microphones split and misspell brands ("किंग फिशर", "मैकटॉवेज"), so compare how
// the whole spoken name sounds with how each catalogue name starts. The cashier
// still chooses; nothing found this way is ever picked automatically. A letter
// heard as a close one (k/g, t/d, ड/र) costs less than a missing or different one.
const letterSounds=Object.fromEntries("कk खk गg घg चc छc जj झj शs षs सs टt ठt डd ढd तt थt दd धd नn णn ञn ङn ंn ँn मm पp फf बb भb वv यy रr लl ळl हh िiीiेiैiॅiएiऐiइiईiऍiृi ुuूuोuौuॉuओuऔuउuऊuऑu".split(" ").flatMap(x=>x.match(/[^a-z][a-z]/gu)).map(x=>[...x]));
const spokenSound=text=>[...text.normalize("NFD").replace(/\u093c/gu,"")].map((c,i,all)=>c==="्"?"":/[a-z]/u.test(c)?c:/[कखगघचछजझशषसटठडढतथदधनणमपफबभवयरलळह]/u.test(c)&&!/[\u093e-\u094d]/u.test(all[i+1]||"्")?letterSounds[c]+"a":letterSounds[c]||"a").join("");
const spelledSound=text=>text.replace(/^kn/u,"n").replace(/^mc/u,"mak").replace(/ph/gu,"f").replace(/[cg]h$|gh/gu,"k").replace(/tch|ch/gu,"C").replace(/sh/gu,"s").replace(/(?<=[a-z])h/gu,"").replace(/qu/gu,"kv").replace(/x/gu,"ks").replace(/c(?=[eiy])/gu,"s").replace(/[cq]/gu,"k").replace(/C/gu,"c").replace(/w/gu,"v").replace(/z/gu,"j").replace(/(?<=..)e$/u,"").replace(/[ey]/gu,"i").replace(/o/gu,"u");
const soundGroup=Object.fromEntries(["kg","td","nm","pfbv","scj","rl"].flatMap((g,i)=>[...g].map(c=>[c,i])));
const joinSounds=words=>spokenSound(words.map(w=>/^[a-z]+$/u.test(w)?spelledSound(w):w).join("")).replace(/(.)\1+/gu,"$1");
const isVowel=c=>/[aiu]/u.test(c),countConsonants=sound=>[...sound].filter(c=>!isVowel(c)).length,dropCost=c=>isVowel(c)?.15:/[hy]/u.test(c)?.25:1;
const changeCost=(a,b)=>a===b?0:isVowel(a)&&isVowel(b)?.15:(soundGroup[a]!==undefined&&soundGroup[a]===soundGroup[b])||a+b==="rd"?.4:1;
function soundDistance(a,b){
 let row=[0];for(const c of b)row.push(row.at(-1)+dropCost(c));
 for(const x of a){const next=[row[0]+dropCost(x)];[...b].forEach((y,j)=>next.push(Math.min(row[j+1]+dropCost(x),next[j]+dropCost(y),row[j]+changeCost(x,y))));row=next;}
 return row.at(-1)/Math.max(countConsonants(a),countConsonants(b));
}
function catalogueSounds(index){
 if(index.sounds)return index.sounds;
 index.sounds=new Map();
 for(const p of index.byId.values())for(const text of [p.brand,p.name]){
   const names=catalogueTokens(text).filter(w=>/^[a-z]+$/u.test(w)&&!fixedTokens.has(w));
   // "start": how a name may begin. "whole": the full brand, or two words of the name.
   [...names.map(w=>[w]),names.slice(0,2),names.slice(0,3)].forEach((part,i)=>{
     const key=joinSounds(part);if(!key)return;
     const entry=index.sounds.get(key)||{key,items:new Set(),start:false,whole:false};
     entry.items.add(p);entry.start||=i===0||i>=names.length;entry.whole||=part.length===(text===p.brand?names.length:2);
     index.sounds.set(key,entry);
   });
 }
 return index.sounds;
}
function soundAlikeSuggestions(words,index){
 const plain=words.map(w=>localDescriptorSpellings.get(w)||normalizeBillUnitToken(w)),isDetail=w=>fixedTokens.has(w)||/^\d+$/u.test(w);
 const details=plain.filter(isDetail),spoken=plain.filter(w=>!isDetail(w)),sound=joinSounds(spoken),size=countConsonants(sound);
 if(size<2)return [];
 const sounds=[...catalogueSounds(index).values()];
 // Short words and words from the middle of a name ("Moments") sound like
 // everyday talk ("two minutes"), so those must agree almost exactly.
 const near=sounds.map(x=>({score:soundDistance(sound,x.key),limit:x.start&&size>2?.35:.15,items:[...x.items].filter(p=>details.every(d=>index.tokens.get(d)?.includes(p)))}))
   .filter(x=>x.score<x.limit&&x.items.length).sort((a,b)=>a.score-b.score);
 // "Blenders Pride tomorrow" is a brand plus a word that is not part of it, so
 // it is not a plain order. Offer nothing when leaving a word out fits better.
 const extraWord=near.length&&[spoken.slice(0,-1),spoken.slice(0,-2),spoken.slice(1)].map(joinSounds)
   .some(rest=>countConsonants(rest)>=size*.6&&rest!==sound&&sounds.some(x=>x.whole&&soundDistance(rest,x.key)<near[0].score));
 if(!near.length||extraWord)return [];
 return [...new Set(near.filter(x=>x.score<=near[0].score+.08).flatMap(x=>x.items))].slice(0,12);
}
const emptySuggestionAliases=[];
const suggestionCaches=new WeakMap();
// Immutable catalogue and alias snapshots bound cache lifetime. Limit each
// cache to 128 queries; return copies so callers cannot corrupt cached arrays.
export function suggestBillProducts(query,products,aliases=emptySuggestionAliases){
 let byAliases=suggestionCaches.get(products);
 if(!byAliases){byAliases=new WeakMap();suggestionCaches.set(products,byAliases);}
 let cache=byAliases.get(aliases);
 if(!cache){cache=new Map();byAliases.set(aliases,cache);}
 const key=String(query??"").trim();
 if(cache.has(key)){const hit=cache.get(key);cache.delete(key);cache.set(key,hit);return hit.slice();}
 const suggestions=computeBillSuggestions(query,products,aliases);
 if(key.length<=120){cache.set(key,suggestions);if(cache.size>128)cache.delete(cache.keys().next().value);}
 return suggestions.slice();
}
function computeBillSuggestions(query,products,aliases){
 if(matchBillProducts(query,products,aliases).length)return [];
 const relative=relativeSizeRequest(query);
 if(relative){
   if(relative.invalid)return [];
   const exact=matchBillProducts(relative.base,products,[]);
   const candidates=exact.length?exact:suggestBillProducts(relative.base,products,[]);
   return relativeSizeMatches(relative,spokenBottleFamily(candidates));
 }
 const words=catalogueTokens(query);
 if(!words.length||words.length>10)return [];
 const index=prepareBillCatalogue(products),matched=new Map();
 // Normalize only explicit volume tokens for local-script suggestions.
 // Keep identifiers, product names and remembered aliases untouched.
 const localWords=words.flatMap(word=>{
   const volume=word.match(/^([0-9०-९]{1,5})(?:एमएल|मिलीलीटर|मिलीलिटर|मिलीलीटर्)$/u);
   if(volume)return [volume[1].replace(/[०-९]/gu,d=>String(d.charCodeAt(0)-0x966)),"ml"];
   return [word.replace(/^[०-९]{1,5}$/u,d=>d.replace(/[०-९]/gu,c=>String(c.charCodeAt(0)-0x966)))];
 }).map(word=>/^(?:मिलीलीटर|मिलीलिटर|मिलीलीटर्)$/u.test(word)?"एमएल":word);
 const close=closeSpellingSuggestions(words,localWords,index,matched);
 return close.length?close:soundAlikeSuggestions(localWords,index);
}
function closeSpellingSuggestions(words,localWords,index,matched){
 const local=localScriptSuggestions(localWords,index,localWords.join(' ')!==words.join(' '));
 if(local!==null)return local;
 for(const word of words){
   const exact=index.tokens.get(word);
   if(exact?.length){matched.set(word,new Map(exact.map(p=>[p,0])));continue;}
   if(fixedTokens.has(word)||!(/^[a-z]{4,24}$/u.test(word)))return [];
   const candidates=new Map();
   for(const [token,items] of index.tokens){
     if(fixedTokens.has(token)||!/^[a-z]{4,24}$/u.test(token)||!oneEdit(word,token))continue;
     for(const item of items)candidates.set(item,1);
   }
   if(!candidates.size)return [];
   matched.set(word,candidates);
 }
 const maps=[...matched.values()].sort((a,b)=>a.size-b.size);
 return [...maps[0].keys()].map(p=>({p,score:maps.reduce((n,m)=>n+(m.get(p)??100),0)}))
   .filter(x=>x.score===1).slice(0,12).map(x=>x.p);
}
export function billingAliasKey(userId,shopId){
 return userId&&shopId?"saksh-billing-aliases:v1:"+encodeURIComponent(userId)+":"+encodeURIComponent(shopId):null;
}
export function readBillingAliases(storage,key){
 if(!key)return [];
 try{const data=JSON.parse(storage.getItem(key)||"[]");return Array.isArray(data)?data.filter(a=>a&&typeof a.name==="string"&&a.name.length<=80&&a.name===normalizedCatalogue(a.name)&&typeof a.productId==="string"&&a.productId.length<=100).slice(0,200):[];}catch{return [];}
}
export function setBillingAlias(aliases,raw,product,products){
 const name=normalizedCatalogue(raw),aliasKey=aliasMatchKey(raw);
 if(!name||name.length>80||!/\p{L}/u.test(name)||/^(?:can|bottle|beer|wine|pack|piece|ml|more|it|them|cash|upi|card|cancel|bill|billing|stop|checkout|payment)$/u.test(aliasKey))return null;
 if(!product?.active||!product.id||!products.some(p=>p.id===product.id&&p.active))return null;
 // Never override a genuine catalogue name or identifier, even on later catalogue changes.
 if(products.some(p=>p.active&&(aliasMatchKey(p.name)===aliasKey||[p.barcode,p.sku].some(x=>x&&aliasMatchKey(x)===aliasKey))))return null;
 const equivalent=aliases.filter(a=>aliasMatchKey(a.name)===aliasKey);
 if(equivalent.length){
   if(equivalent.some(a=>a.productId!==product.id))return null;
   const existing=equivalent[0];
   return [...aliases.filter(a=>a!==existing),existing];
 }
 if(aliases.length>=200)return null;
 return [...aliases,{name,productId:product.id}];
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
