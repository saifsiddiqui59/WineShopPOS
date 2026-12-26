import test from 'node:test';
import assert from 'node:assert/strict';
import {applyCounterCommand,followCounter,catalogueWords,ECHO_MS} from '../src/lib/lunaCounter.mjs';
import {emptyLiveBill,reviseLiveBill,matchingLiveProducts} from '../src/lib/sakshLiveBill.mjs';
// Shape of a real shop catalogue: same names in several sizes, long names, a misspelt brand.
const products=[['BUDWEISER BEER','BUDWEISER',330],['BUDWEISER BEER','BUDWEISER',650],['BUDWEISER BEER CAN','BUDWEISER',500],['Budweiser Magnum Strong Beer','Budweiser',330],['Budweiser Magnum Strong Beer','Budweiser',650],['Budweiser Magnum Strong Beer Can','Budweiser',500],['Carlsberg Elephant Strong Super premium Beer','Carlsberg',650],['Corona Extra Premium Beer','Corona',330],['Corona Extra Premium Beer Can','Corona',500],['Haywards 2000 Strong Beer','Haywards',650],['HEINEKEN SILVER LAGER BEER','HEINEKEN',650],['KF STRONG BEER','KF',650],['KF ULTRA MAX STRONG BEER','KF',650],['KF ULTRA MAX STRONG BEER','KF',330],['KF ULTRA MAX STRONG BEER CAN','KF',500],['Royal Challenge Strong Premium Beer','Royal',650],['Tuborg Classic Premium Scotch Beer','Tuborg',650],['Tuborg Classic Premium Scotch beer CAN','Tuborg',500],['TUBORG STRONG PREMIUM BEER','TUBORG',650],['TUBORG STRONG PREMIUM BEER','TUBORG',330],['TUBORG STRONG PREMIUM CAN','TUBORG',500],['Old Monk','Old Monk',180],['Old Monk','Old Monk',750],['LETS GO CRANBERY','LETS GO',180]].map(([name,brand,sizeMl],i)=>({id:String(i),active:true,name,brand,sizeMl,price:100}));
function talk(...lines){
 let state=emptyLiveBill(),last=null,asks=[],now=1000;
 for(const line of lines){
   const r=followCounter(line,state,products,[],{last,now});now+=3000;last=r.last;asks.push(...r.asks);
   for(const {command} of r.commands){const next=applyCounterCommand(state,command,products);assert.equal(next.status,'ready',line+' -> '+command+': '+next.notice);state=next;}
 }
 const bill=state.rows.map(r=>{const m=matchingLiveProducts(r.query,products);return r.quantity+' '+(m.length===1?m[0].name+' '+m[0].sizeMl:'?'+r.query);});
 return {bill,asks:asks.map(a=>a.command)};
}
test('Hindi, Marathi, Hinglish and English orders become draft lines',()=>{
 for(const line of ['भैया दो टुबोर्ग स्ट्रॉन्ग देना','भाऊ दोन टुबोर्ग स्ट्रॉंग द्या','bhaiya do tuborg strong dena','give me two Tuborg strong please','Two Tuborg Strong.'])
   assert.deepEqual(talk(line),{bill:['2 TUBORG STRONG PREMIUM BEER 650'],asks:[]},line);
 assert.deepEqual(talk('एक बडवायझर मॅग्नम मोठी बाटली पाहिजे').bill,['1 Budweiser Magnum Strong Beer 650']);
 assert.deepEqual(talk('दो कोरोना और एक हैनिकेन की बोतल देना').bill,['2 ?corona','1 HEINEKEN SILVER LAGER BEER 650']);
 assert.deepEqual(talk('give me two tuborg strong and one budweiser magnum can').bill,['2 TUBORG STRONG PREMIUM BEER 650','1 Budweiser Magnum Strong Beer Can 500']);
 assert.deepEqual(talk('old monk quarter do dena').bill,['2 Old Monk 180']);
 assert.deepEqual(talk('एक old monk क्वार्टर देना').bill,['1 Old Monk 180']);
 // "Tuborg do" can mean two Tuborg or give Tuborg.
 assert.deepEqual(talk('tuborg strong do'),{bill:[],asks:['add 1 tuborg strong']});
});
test('corrections follow the product being discussed',()=>{
 assert.deepEqual(talk('दो टुबोर्ग स्ट्रॉन्ग देना','नहीं नहीं तीन कर दो').bill,['3 TUBORG STRONG PREMIUM BEER 650']);
 assert.deepEqual(talk('दो कोरोना देना','एक हैनिकेन देना','make it four').bill,['2 ?corona','4 HEINEKEN SILVER LAGER BEER 650']);
 assert.deepEqual(talk('एक हेनिकेन द्या','आणखी दोन').bill,['3 HEINEKEN SILVER LAGER BEER 650']);
 // Can or bottle was not said, so the cashier picks; saying it settles the line.
 assert.deepEqual(talk('two corona please','can').bill,['2 Corona Extra Premium Beer Can 500']);
 assert.deepEqual(talk('two tuborg please','strong wala can').bill,['2 TUBORG STRONG PREMIUM CAN 500']);
});
test('the cashier repeating an order back does not bill it twice',()=>{
 assert.deepEqual(talk('दो कोरोना देना','दो कोरोना, ठीक है'),{bill:['2 ?corona'],asks:[]});
 const state=reviseLiveBill(emptyLiveBill(),'bill for 2 corona beer 330 ml',products);
 const r=followCounter('two corona please',state,products,[],{last:{query:'corona',at:0},now:ECHO_MS+1});
 assert.equal(r.commands.length,0);assert.equal(r.asks.length,1);
});
test('ordinary talk, prices, money and questions never change or block the draft',()=>{
 const chatter=['कितने का हुआ भाई','आज बहुत गर्मी है यार','पांच सौ का छुट्टा है क्या','अच्छा ठीक है कैश दूंगा','किती पैसे झाले','उद्या दुकान बंद आहे का','is it going to rain today','टुबोर्ग कितने की है','how much is tuborg','do you have corona','कोरोना है क्या','दो मिनट रुको','two minutes please','यहाँ गाड़ी मत लगाओ','काम करना है','let us go','I will go to work at two','दो सौ रुपये लो','give me two hundred rupees','मेरा दोस्त आ रहा है','थोड़ा जल्दी करो','ek minute bhai','दो लोग आए थे','तीन बजे आना','mala ek pishvi dya','एक पानी की बोतल देना','make it fast','UPI कर दो','and one packet cigarettes'];
 for(const line of chatter)assert.deepEqual(followCounter(line,emptyLiveBill(),products),{commands:[],asks:[],last:null},line);
 assert.deepEqual(talk('दो कोरोना देना',...chatter).bill,['2 ?corona']);
});
test('badly heard brands, removals and low confidence only ask',()=>{
 // Transcripts produced by a real recogniser from noisy synthetic speech.
 assert.equal(catalogueWords('कारिल सबर्ग',products).words.join(' '),'carlsberg');
 for(const [line,want] of [['एक बरवाईजर मगनम मोटी बाटली पहीजे',/budweiser magnum/],['दो कोरोना और एक हैकनी केन की बोतल देया',/heineken/],['give me two to work strong',/tuborg strong/],['एक कार्ज सबर्ग दीजिये',/carlsberg/],['Two Howards and one royal challenge.',/haywards/]]){
   const r=followCounter(line,emptyLiveBill(),products);
   assert.ok(r.asks.some(a=>want.test(a.command)),line+' '+JSON.stringify(r));
   assert.ok(!r.commands.some(a=>want.test(a.command)),line);
 }
 const t=talk('एक कार्ल्सबर्ग देना','कार्ल्सबर्ग रहने दो उसकी जगह');
 assert.equal(t.bill.length,1);assert.equal(t.asks.length,1);assert.match(t.asks[0],/^remove all carlsberg/);
 const low=followCounter('two corona please',emptyLiveBill(),products,[],{confidence:0.5});
 assert.equal(low.commands.length,0);assert.equal(low.asks.length,1);
});
