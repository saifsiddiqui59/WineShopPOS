// Counter mode: follow an ordinary counter conversation and turn only clear
// orders into draft instructions. Anything uncertain becomes a question for the
// cashier to tap; everything else is ignored and never blocks the draft.
import {matchingLiveProducts,reviseLiveBill} from "./sakshLiveBill.mjs";
import {prepareBillCatalogue} from "./sakshBillDraft.mjs";

const set=text=>new Set(text.trim().split(/\s+/u));
const NUMBERS=new Map(Object.entries({one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,twelve:12,
 "एक":1,"दो":2,"दोन":2,"तीन":3,"चार":4,"पांच":5,"पाँच":5,"पाच":5,"छह":6,"छः":6,"सहा":6,"सात":7,"आठ":8,"नौ":9,"नऊ":9,"दस":10,"दहा":10,"बारह":12,"बारा":12,
 ek:1,do:2,don:2,teen:3,tin:3,char:4,chaar:4,paanch:5,panch:5,paach:5,chhe:6,saha:6,saat:7,aath:8,nau:9,das:10,daha:10}));
// Spoken bottle sizes. Only exact phrases; never inferred from price or stock.
const SIZES=[[/(?:पांच|पाँच)\s*सौ|पाचशे|five hundred|paanch sau|pachshe/giu," 500 ml "],[/(?:साढ़े|साढे)\s*(?:छह|छः)\s*सौ|साडे\s*सहाशे|six fifty/giu," 650 ml "],[/तीन\s*सौ\s*तीस|तीनशे\s*तीस|three thirty/giu," 330 ml "],[/\b(?:quarter|pauwa|pavva)\b|क्वार्टर|पव्वा|पाव्हा/giu," 180 ml "],[/\bhalf\b|हाफ/giu," 375 ml "]];
const MONEY=/(?:₹|\brs\.?|\brupees?|\brupaye|रुपये|रुपए|रुपया|रूपये|छुट्टा|छुट्टे|खुल्ला|सुट्टे|नोट|\bchange\b|\bchhutta\b)/iu;
const FILLER=set(`भैया भाई भाऊ भाउ दादा काका अंकल साहब सर जी यार अरे हाँ हां हो अच्छा ठीक है आहे ना तो मुझे मुझको हमें मला आम्हाला मेरे को के लिए वाली वाला वाले वाली की का के चा ची चे ठंडी ठंडा थंड थंडी एकदम बस और आणि आणखी फिर मग
 bhaiya bhai bhau dada uncle boss sir madam hey hi ok okay yes please and also then a an the of me i us we want need would like could get have some cold chilled haan ha accha theek thik hai aahe mujhe mala aur ani wali wala wale ka ki ke`);
const REQUEST=/(?:^|\s)(?:देना|दे|दीजिए|दीजिये|दीजे|दो|दें|देदो|चाहिए|चाहिये|लगेगा|लूंगा|लूँगा|लेना|डालो|जोड़ो|द्या|दे|पाहिजे|पाहिजेत|हवी|हवे|हवा|घ्या|टाका|dena|de|do|dedo|dijiye|chahiye|lagega|lunga|dya|pahije|have|ghya|give|want|need|get|take|please|add)(?=\s|$)/iu;
const MORE=/(?:^|\s)(?:और|एक्स्ट्रा|आणखी|अजून|aur|ankhi|ajun|another|more|extra|add|जोड़ो|डालो|वाढवा|टाका)(?=\s|$)/iu;
const CORRECTION=/^(?:नहीं|नही|नाही|नको|no|nahi|nako|sorry|सॉरी|actually|not)(?=\s|$)|(?:^|\s)(?:कर दो|कर दीजिए|कर देना|करा|करो|make (?:it|that|them)|change (?:it|that) to|kar do|kara)(?=\s|$)/iu;
const NEGATIVE=/(?:^|\s)(?:नहीं|नही|नाही|नको|मत|रहने|राहू|राहूदे|हटाओ|हटा|निकालो|काढा|कैंसल|कॅन्सल|no|not|don't|dont|without|remove|cancel|leave|instead|nahi|nako|mat|rehne|hatao)(?=\s|$)/iu;
const QUESTION=/[?？]|(?:^|\s)(?:कितने|कितना|कितनी|किती|कितीला|कौन|कौनसी|कोणती|क्या|काय|का|मिलेगा|मिलेगी|मिळेल|भाव|रेट|किंमत|स्टॉक|कब|कधी|kitne|kitna|kitni|kiti|kya|kaay|milega|milegi|price|rate|cost|costs|much|stock|available|which|what|when|why|how|is|are|do you|does)(?=\s|$)/iu;
const GENERIC=set("beer wine can bottle strong premium classic light lager extra ultra max super silver white red green gold rare aged scotch pack piece snacks crisp and the of no pre bear ml number xxx selected go lets let");
const DESCRIPTORS=new Map(Object.entries({"स्ट्रॉन्ग":"strong","स्ट्रॉंग":"strong","स्ट्रांग":"strong","स्ट्रंग":"strong","क्लासिक":"classic","क्लॅसिक":"classic","प्रीमियम":"premium","अल्ट्रा":"ultra","मैक्स":"max","मॅक्स":"max","अल्ट्रामैक्स":"ultra max","अल्ट्रामॅक्स":"ultra max","लाइट":"light","सिल्वर":"silver","सिल्व्हर":"silver","रेड":"red","व्हाइट":"white","वाइट":"white","कैन":"can","कॅन":"can","केन":"can","कैन्स":"can","कॅन्स":"can","cans":"can","बोतल":"bottle","बोतलें":"bottle","बॉटल":"bottle","बाटली":"bottle","बाटल्या":"bottle","bottles":"bottle","bottel":"bottle","बीयर":"beer","बियर":"beer","बिअर":"beer","beers":"beer","एमएल":"ml",
 "छोटी":"small","छोटा":"small","लहान":"small",chhoti:"small",choti:"small",lahan:"small",small:"small","बड़ी":"large","बड़ा":"large","मोठी":"large","मोठा":"large","मोटी":"large",badi:"large",mothi:"large",large:"large",big:"large"}));
const LATIN=/^[a-z0-9]+$/u;
// Never read an ordinary word as a badly heard brand.
const COMMON=new Set([...FILLER,...NUMBERS.keys(),...DESCRIPTORS.keys(),...GENERIC,...set(`देना दीजिए चाहिए पाहिजे द्या करा करो करना कर नहीं नाही नको रहने उसकी उसके जगह दुकान बंद आज कल उद्या बहुत गर्मी पैसे कितने कितना किती झाले हुआ हुए कैश रुपये बारिश पार्किंग गाड़ी पानी सोडा ग्लास
 kar karo kara dena chahiye pahije nahi nako dukan aaj kal give make that this it is going rain today thank thanks what much how cash card upi bill total money where when parking water soda glass change`)]);

// Compare sounds, not spelling: Devanagari and Latin spellings of one brand
// ("तुबूर्ग", "Tuborg") reduce to the same consonants.
const CONSONANTS=Object.fromEntries("क:k ख:kh ग:g घ:gh ङ:n च:ch छ:ch ज:j झ:jh ञ:n ट:t ठ:th ड:d ढ:dh ण:n त:t थ:th द:d ध:dh न:n प:p फ:f ब:b भ:bh म:m य:y र:r ल:l ळ:l व:v श:sh ष:sh स:s ह:h".split(" ").map(x=>x.split(":")));
const VOWELS=Object.fromEntries("अ:a आ:a इ:i ई:i उ:u ऊ:u ए:e ऐ:e ओ:o औ:o ऑ:o ऍ:e ा:a ि:i ी:i ु:u ू:u े:e ै:e ो:o ौ:o ॉ:o ॅ:e ं:n ँ:n".split(" ").map(x=>x.split(":")));
export function romanize(word){
 const chars=[...String(word).normalize("NFD").replace(/\u093c/gu,"")];let out="";
 chars.forEach((c,i)=>{
   if(Object.hasOwn(CONSONANTS,c)){const next=chars[i+1];out+=CONSONANTS[c]+(next&&(Object.hasOwn(CONSONANTS,next)||next==="ं"||next==="ँ")?"a":"");}
   else out+=VOWELS[c]??(c==="्"?"":c);
 });
 return out.replace(/्/gu,"");
}
const loose=s=>s.replace(/ph/gu,"f").replace(/[cq]/gu,"k").replace(/w/gu,"v").replace(/z/gu,"j").replace(/(.)\1+/gu,"$1");
export function soundKey(roman){
 return roman.replace(/ph/gu,"f").replace(/x/gu,"ks").replace(/s?ch|sh|c(?=[eiy])|[jz]/gu,"s").replace(/(?<=[a-z])h/gu,"").replace(/[ckgq]/gu,"K").replace(/[dt]/gu,"T").replace(/[bpfvw]/gu,"B").replace(/[mn]/gu,"N")
  .replace(/s/gu,"S").replace(/l/gu,"L").replace(/r/gu,"R").replace(/h/gu,"H").replace(/[a-z0-9]/gu,m=>/[aeiouy]/u.test(m)?".":m).replace(/([A-Z])\1+/gu,"$1").replace(/\./gu,"");
}
function distance(a,b){
 let row=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){
   const next=[i];
   for(let j=1;j<=b.length;j++)next[j]=Math.min(row[j]+1,next[j-1]+1,row[j-1]+(a[i-1]===b[j-1]?0:1));
   row=next;
 }
 return row[b.length];
}
const brandCache=new WeakMap();
function brandSounds(products){
 let list=brandCache.get(products);if(list)return list;
 const names=new Set();
 for(const p of products){
   if(!p.active||!p.name)continue;
   const brand=String(p.brand||"").toLowerCase().replace(/[^a-z0-9 ]+/gu,"").trim();
   if(brand.includes(" "))names.add(brand);
   for(const w of (p.name+" "+brand).toLowerCase().split(/[^a-z]+/u))if(w.length>=5&&!GENERIC.has(w))names.add(w);
   if(/\bkf\b/iu.test(p.name))names.add("kingfisher");
 }
 list=[...names].map(name=>({name,roman:loose(name.replaceAll(" ","")),key:soundKey(name.replaceAll(" ",""))})).filter(x=>x.key.length>=3);
 brandCache.set(products,list);return list;
}
// sure: same consonants from local script. Otherwise only good enough to ask.
function heardBrand(words,products){
 const latin=words.every(w=>LATIN.test(w)),roman=words.map(romanize).join(""),key=soundKey(roman);
 if(key.length<3)return null;
 let best=null;
 for(const b of brandSounds(products)){
   const d=distance(key,b.key),allowed=b.key.length<=3?0:b.key.length<6?1:2;
   if(d>allowed)continue;
   const spelling=distance(loose(roman),b.roman);
   // Short names share consonants with everyday words, so vowels must agree too.
   if(b.key.length<=4&&spelling>(b.key.length<=3?1:3))continue;
   if(spelling>Math.ceil(b.roman.length*.6))continue;
   const score=d*10+spelling;
   if(!best||score<best.score)best={name:b.name,score,sure:d===0&&!latin&&(b.key.length>3||spelling<=1)};
 }
 return best;
}
const tokens=text=>String(text||"").normalize("NFC").replace(/ड़/gu,"ड़").replace(/ढ़/gu,"ढ़").toLowerCase().replace(/[०-९]/gu,d=>String(d.charCodeAt(0)-0x966)).replace(/(\d)\s*ml\b/gu,"$1 ml")
 .replace(/\b(?:k\.?\s?f\.?)(?=\s|$)|के\s?एफ/gu," kf ").replace(/[^\p{L}\p{M}\p{N}'?]+/gu," ").trim().split(/\s+/u).filter(Boolean);
// Replace badly spelt brands and local pack words with catalogue words.
export function catalogueWords(text,products,aliases=[]){
 const index=prepareBillCatalogue(products),known=new Set(aliases.flatMap(a=>tokens(a.name))),words=tokens(text),out=[];
 let guessed=false;
 for(let i=0;i<words.length;){
   const w=words[i],literal=LATIN.test(w)&&index.tokens.has(w);
   let best=null;
   if(!literal&&!known.has(w)&&!COMMON.has(w))for(let n=1;n<=3&&i+n<=words.length;n++){
     const span=words.slice(i,i+n);
     if(span.some(x=>COMMON.has(x)&&(n===1||x!==span.at(-1)||!["केन","can"].includes(x))||/\d/u.test(x)||known.has(x)))break;
     const hit=heardBrand(span,products);
     if(hit&&(!best||hit.score<best.score))best={...hit,n};
   }
   if(best){out.push(...best.name.split(" "));guessed||=!best.sure;i+=best.n;}
   else{out.push(...(DESCRIPTORS.get(w)||w).split(" "));i++;}
 }
 return {words:out,guessed};
}
const clauses=text=>String(text||"").split(/[,;।!\n]+|(?<=[?])|\.(?=\s|$)|\s+(?:instead|(?:उसकी|उसके|इसकी|uski|uske)\s+(?:जगह|जगा|बदले|jagah|badle)|त्या\s?ऐवजी)(?=\s|$)|(?:\s+(?:and|और|आणि|aur|ani|plus|then|फिर|मग)\s+)(?=(?:\d|\p{L}))/giu).map(x=>x.trim()).filter(Boolean);
const isSize=(w,next,sizes)=>/^\d+$/u.test(w)&&(next==="ml"||Number(w)>24&&sizes.has(Number(w)));

export const ECHO_MS=15000;
/**
 * Read one finished utterance. Returns
 *  commands: instructions for reviseLiveBill that are clear enough to apply
 *  asks: instructions the cashier must tap first
 *  last: the product the conversation is currently about
 */
export function followCounter(raw,state,products,aliases=[],{last=null,now=Date.now(),confidence=null}={}){
 let text=String(raw||"").normalize("NFC").trim().slice(0,500).replace(/\b(?:can|could) (?=(?:i|we|you)\b)/giu,"");
 const result={commands:[],asks:[],last};
 if(!text)return result;
 const money=MONEY.test(text);
 if(!money)for(const [pattern,size] of SIZES)text=text.replace(pattern,size);
 const sizes=new Set(products.map(p=>Number(p.sizeMl))),index=prepareBillCatalogue(products),nicknames=new Set(aliases.flatMap(a=>tokens(a.name)));
 const unclear=confidence!==null&&confidence<0.6;
 // The one draft line this could mean; none when two lines fit.
 const rowFor=query=>{
   const exact=(state?.rows||[]).find(r=>r.query===query);if(exact)return exact;
   const wanted=matchingLiveProducts(query,products,aliases);
   const rows=(state?.rows||[]).filter(r=>matchingLiveProducts(r.query,products,aliases).some(p=>wanted.includes(p)));
   return rows.length===1?rows[0]:undefined;
 };
 const put=(command,label,sure)=>(sure&&!unclear?result.commands:result.asks).push({command,label});
 for(const [clauseIndex,clause] of clauses(text).entries()){
   const {words,guessed}=catalogueWords(clause,products,aliases);
   const spoken=words.join(" "),plain=clause.toLowerCase();
   const product=words.filter((w,i)=>{
     if(isSize(w,words[i+1],sizes)||w==="ml")return true;
     if(NUMBERS.has(w)||/^\d+$/u.test(w))return index.tokens.has(w)&&Number(w)>=1000;
     return !FILLER.has(w)&&(index.tokens.has(w)||nicknames.has(w)||w==="small"||w==="large"||w==="bottle"||w==="can");
   });
   const named=product.some(w=>!GENERIC.has(w)&&!/^\d+$/u.test(w)&&w!=="small"&&w!=="large");
   const numbers=words.map((w,i)=>({i,n:NUMBERS.get(w)??(/^\d{1,2}$/u.test(w)?Number(w):null)})).filter(x=>x.n>=1&&x.n<=24&&!isSize(words[x.i],words[x.i+1],sizes));
   const firstProduct=words.findIndex(w=>product.includes(w));
   // "दो" / "do" is also "give". It is a quantity only before the product.
   const quantities=numbers.filter(x=>!(["दो","do"].includes(words[x.i])&&x.i>0&&(/^(?:दे|कर|de|kar|रहने|rehne)$/u.test(words[x.i-1])||named&&x.i>firstProduct&&!REQUEST.test(" "+(words[x.i+1]||"")))));
   const asked=REQUEST.test(" "+plain),more=MORE.test(" "+plain)||clauseIndex>0&&/(?:^|\s)(?:और|आणखी|another|extra)\s/iu.test(plain);
   if(named){
     const query=product.join(" "),matches=matchingLiveProducts(query,products,aliases);
     if(NEGATIVE.test(plain)&&!CORRECTION.test(plain)||/रहने|नको|rehne|nako|remove|cancel|हटा/iu.test(plain)){
       const row=rowFor(query);
       if(row)put("remove all "+row.query,"Remove "+row.query,false);
       continue;
     }
     if(QUESTION.test(plain)||money)continue;
     if(!quantities.length&&!asked)continue;
     if(quantities.length>1)continue;
     const quantity=quantities[0]?.n||1,label=quantity+" × "+(matches.length===1?matches[0].name:query);
     const extraWords=words.filter(w=>!product.includes(w)&&!NUMBERS.has(w)&&!/^\d+$/u.test(w)&&!FILLER.has(w)&&!COMMON.has(w)&&!REQUEST.test(" "+w)).length;
     const sure=!guessed&&matches.length>0&&extraWords<=1&&!(asked&&!quantities.length&&/(?:^|\s)(?:दो|do)$/iu.test(plain)&&!/(?:दे|de)\s+(?:दो|do)$/iu.test(plain));
     // Words that match nothing in the catalogue are not worth interrupting for.
     if(!matches.length)continue;
     // A guessed brand needs a second sign that this is an order.
     if(guessed&&!asked&&product.length<2&&extraWords)continue;
     const existing=rowFor(query);
     if(existing&&CORRECTION.test(plain)&&quantities.length)put("make it "+quantity+" "+existing.query,"Change to "+label,sure);
     else if(existing&&!more){
       // The cashier repeating the order back is not a second order.
       if(existing.quantity===quantity&&last&&now-last.at<ECHO_MS)result.last={query,at:now};
       else if(existing.quantity!==quantity)put("make it "+quantity+" "+existing.query,"Change to "+label,false);
       else put("add "+quantity+" "+query,"Add "+label+" more",false);
       continue;
     }else put("add "+quantity+" "+query,"Add "+label,sure);
     result.last={query,at:now};
     continue;
   }
   if(!last||now-last.at>60000||money)continue;
   const row=rowFor(last.query);if(!row)continue;
   const spokenOnly=words.every(w=>product.includes(w)||FILLER.has(w)||NUMBERS.has(w)||/^\d+$/u.test(w)||REQUEST.test(" "+w)||/^(?:नहीं|नही|नाही|नको|no|nahi|nako|sorry|actually|make|that|it|them|कर|करा|करो|kar|kara|karo|more|another|extra|आणखी|अजून)$/u.test(w));
   if(!spokenOnly)continue;
   if(product.length){
     // "strong wali" or "can" narrows the product just named.
     const query=row.query+" "+product.join(" "),before=matchingLiveProducts(row.query,products,aliases),after=matchingLiveProducts(query,products,aliases);
     if(!QUESTION.test(plain)&&before.length>1&&after.length===1&&!quantities.length){put("replace "+row.query+" with "+query,"Choose "+after[0].name,true);result.last={query,at:now};}
     continue;
   }
   if(quantities.length!==1)continue;
   const n=quantities[0].n;
   if(MORE.test(" "+plain)&&!/^(?:नहीं|नाही|no)(?=\s)/iu.test(plain))put("add "+n+" "+row.query,"Add "+n+" more "+row.query,true);
   else if(CORRECTION.test(plain))put("make it "+n+" "+row.query,"Change to "+n+" × "+row.query,true);
   else continue;
   result.last={query:last.query,at:now};
 }
 return result;
}
// The reducer starts a draft with "bill for"; later items are added to it.
export const applyCounterCommand=(state,command,products,aliases=[])=>
 reviseLiveBill(state,state.rows.length?command:command.replace(/^add /u,"bill for "),products,aliases);
