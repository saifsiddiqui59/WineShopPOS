import test from 'node:test';import assert from 'node:assert/strict';
import {localNaturalCommand,isAutomaticReadOnly,requiresLocalFinancialReview,summarizeInventory} from '../src/lib/sakshNatural.mjs';
test('ordinary language and reported examples route locally',()=>{
 for(const s of ['show me the dashboards','Could you show me my dashboard please?','open dashboard'])assert.equal(localNaturalCommand(s),'show dashboard');
 for(const s of ['tell me all the inventory I have','show me my stock','what inventory do I have','list all products in stock'])assert.equal(localNaturalCommand(s),'show inventory');
 assert.equal(localNaturalCommand('show me today’s sales'),"today's sales");
 assert.equal(localNaturalCommand('how much did I sell today?'),"today's sales");
 assert.equal(localNaturalCommand('delete all inventory'),null);
 assert.equal(localNaturalCommand('prepare bill: 2 x Product A'),null);
});
test('AI fallback may navigate and read but cannot apply mutations',()=>{
 for(const s of ['show dashboard','show inventory',"today's sales",'stock of Product A'])assert.equal(isAutomaticReadOnly(s),true);
 for(const s of ['prepare bill: 1 x Product A','prepare purchase: 1 x Product A','complete sale','send telegram: test'])assert.equal(isAutomaticReadOnly(s),false);
 assert.equal(requiresLocalFinancialReview('record salary for A'),true);
 assert.equal(requiresLocalFinancialReview('my password is example'),true);
 assert.equal(requiresLocalFinancialReview('What is in stock?'),false);
});
test('inventory totals distinguish missing stock data from zero',()=>{
 const products=[{id:'a',name:'A',active:true,minimumStock:2},{id:'b',name:'B',active:true},{id:'c',name:'C',active:true},{id:'d',name:'D',active:false}];
 const stock={a:1,b:0,d:9};
 const r=summarizeInventory(products,stock,id=>stock[id]);assert.equal(r.active,3);assert.equal(r.known,2);assert.equal(r.unknown,1);assert.equal(r.units,1);assert.equal(r.rows.length,2);
});

test('reported typos are locally understood without guessing mutations or names',()=>{
 for(const q of ['show me dashboprd','hi can you show me any dashobard','show me dashbaord','show me the dashbord'])assert.equal(localNaturalCommand(q),'show dashboard');
 assert.equal(localNaturalCommand('show inventroy'),'show inventory');
 assert.equal(localNaturalCommand('show me dashboprd',{spelling:false}),null);
 assert.equal(localNaturalCommand('delete dashboprd'),null);
 assert.equal(localNaturalCommand('show stock of Tuborg'),null);
 assert.equal(localNaturalCommand('prepare bill: 2 x dashboprd'),null);
});

test('bounded multilingual navigation and local sales requests',()=>{
 for(const q of ['डैशबोर्ड दिखाओ','मला डॅशबोर्ड दाखवा','dashboard dikhao'])assert.equal(localNaturalCommand(q),'show dashboard');
 for(const q of ['स्टॉक दिखाओ','मला स्टॉक दाखवा','stock dikhao'])assert.equal(localNaturalCommand(q),'show inventory');
 for(const q of ['आज की बिक्री बताओ','आजची विक्री सांगा','aaj ki sale batao','how are my sales today'])assert.equal(localNaturalCommand(q),"today's sales");
 assert.equal(localNaturalCommand('कालची विक्री सांगा'),"yesterday's sales");
 assert.equal(localNaturalCommand('kal ki sale batao'),null);
 assert.equal(localNaturalCommand('स्टॉक हटाओ'),null);
 assert.equal(localNaturalCommand('delete dashboard'),null);
});

test('Luna greetings preserve local read-only reports and spelling corrections',()=>{
 for(const [command,expected] of [
 ['Hey Luna, show me the dashboprd','show dashboard'],
 ['Hello Luna, show me my stock','show inventory'],
 ['Hey Loona, how much did I sell today?', "today's sales"],
 ['हे लूना आजची विक्री सांगा',"today's sales"],
 ['हे लुना डॅशबोर्ड दाखवा','show dashboard'],
 ['Hey Saksh, show me my inventory','show inventory']
 ])assert.equal(localNaturalCommand(command),expected,command);
 for(const command of ['Hey Lunatic, show dashboard','Hey Luna, delete inventory','Hey Luna, show inventory and approve','हे लूना स्टॉक हटाओ','Hey Luna, prepare bill: 2 x Product A'])assert.equal(localNaturalCommand(command),null,command);
});
