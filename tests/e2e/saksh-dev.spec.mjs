import {test,expect} from '@playwright/test';
import {createHash} from 'node:crypto';
// Synthetic HTTP mocks must not be bypassed by the application service worker.
test.use({trace:'off',video:'off',screenshot:'off',serviceWorkers:'block'});
const WEB='https://wspv5qa3a5e8018.z29.web.core.windows.net';
const DB='https://juhcypzoacauzmtzqnwd.supabase.co';
const uid='10000000-0000-4000-8000-000000000001',shop='10000000-0000-4000-8000-000000000002',pid='10000000-0000-4000-8000-000000000003';
const product={id:pid,product_name:'Synthetic Bottle A',sku:'TEST-A',barcode:'8901234567890',size_ml:650,selling_price:100,purchase_price:75,mrp:100,units_per_case:12,minimum_stock:2,active:true};
const user={id:uid,aud:'authenticated',role:'authenticated',email:'fixture@example.invalid',app_metadata:{provider:'email'},user_metadata:{},created_at:'2026-01-01T00:00:00Z'};
function token(){
 const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
 return enc({alg:'HS256',typ:'JWT'})+'.'+enc({sub:uid,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,aud:'authenticated'})+'.fixture';
}
const rpc={
 my_profile:[{id:uid,user_id:uid,shop_id:shop,role:'ADMIN',active:true,full_name:'Synthetic owner',email:user.email,theme:'SYSTEM'}],
 my_shop_access:[{allowed:true,shop_id:shop,shop_name:'Synthetic test shop'}],
 my_saas_context:[{allowed:true,mode:'LIVE',plan_code:'LEGACY',subscription_status:'ACTIVE'}],
 my_legal_notice:[{enabled:false,accepted:true}],
 get_products:[product],get_product_images:[],
 current_shift_state_v2:{status:'OPEN',id:'10000000-0000-4000-8000-000000000004'},
 owner_center_summary:{revenue:1234,cogs:700,gross_profit:534,expenses:100,operating_profit:434,bills:7,trend:[],top_products:[],payment_mix:[]},
 predictive_purchase_plan_v1:{items:[],summary:{},settings:{},owner_questions:[],upcoming_events:[]},
 telegram_status_v1:{ready:false,chats:[],pending:[],recent:[]},
 // Existing stable SELECT-only owner alert RPC; not a stock or financial mutation.
 loss_control_exceptions_v3:[],
 // Verified STABLE read-only demand calendar; normal owner page requests it during mode switch.
 demand_events_v1:[{id:'synthetic-event',title:'Fixture calendar event',event_type:'FESTIVAL',start_date:'2026-12-24',end_date:'2026-12-24'}],
 ai_shop_account:null,
 vision_samples_v1:[],vision_events_list_v1:[],vision_share_settings_v1:{share_photos:false,use_shared:false},
};
const cors={'access-control-allow-origin':'*','access-control-allow-headers':'authorization,apikey,x-client-info,content-type,accept,accept-profile,content-profile,prefer,range,range-unit,x-supabase-api-version,x-retry-count','access-control-allow-methods':'GET,HEAD,POST,DELETE,OPTIONS','access-control-expose-headers':'content-range,content-profile'};
async function setup(page,{catalog=[product],sharedAliases=[],autoConcierge=false,saasContext=null}={}){
 const mutations=[],errors=[],aiRequests=[];
 if(!autoConcierge)await page.addInitScript(()=>localStorage.setItem('saksh_concierge_auto_v1','off'));
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(({session})=>localStorage.setItem('sb-juhcypzoacauzmtzqnwd-auth-token',JSON.stringify(session)),{session:{access_token:token(),refresh_token:'synthetic-refresh',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user}});
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url()),method=req.method();
  if(url.origin===WEB){if(method==='GET'||method==='HEAD')return route.continue();mutations.push(method+' '+url.pathname);return route.abort();}
  if(url.origin!==DB)return route.abort();
  const respond=(data,status=200)=>route.fulfill({status,headers:cors,contentType:'application/json',body:JSON.stringify(data)});
  if(method==='OPTIONS'||method==='HEAD')return route.fulfill({status:200,headers:cors,body:''});
  if(url.pathname==='/auth/v1/user')return respond(user);
  if(url.pathname==='/functions/v1/saksh-dev'){
   if(method==='GET')return respond({ok:true,configured:true,providers:[{name:'groq'}]});
   const body=req.postDataJSON();aiRequests.push(body);
   if(body?.mode==='voice_chat')return route.fulfill({status:200,headers:cors,contentType:'application/x-ndjson',body:[{type:'delta',text:'A barcode identifies a product. '},{type:'delta',text:'A scanner reads it.'},{type:'done',provider:'fixture'}].map(x=>JSON.stringify(x)).join('\n')+'\n'});
   if(body?.mode==='voice_help')return route.fulfill({status:200,headers:cors,contentType:'application/x-ndjson',body:[{type:'delta',text:'Open Stock In. '},{type:'delta',text:'Review the receipt.'},{type:'done',provider:'fixture'}].map(x=>JSON.stringify(x)).join('\n')+'\n'});
   if(body?.mode==='intent')return respond({kind:'command',command:'show inventory',provider:'fixture',actions:[],groq_usage:{provider:'groq',model:'openai/gpt-oss-120b',limit:100,remaining:76,observed_at:Date.now(),reset_at:Date.now()+3600000}});
   if(body?.mode==='draft')return respond({kind:'draft',rows:[{query:product.product_name,quantity:2}],provider:'fixture',actions:[]});
   if(body?.mode==='smoke')return respond(body.test_provider==='openrouter'?{answer:'Synthetic connectivity confirmed.',provider:'openrouter',synthetic:true,actions:[]}:{answer:'Revenue INR 1234; 7 bills.',synthetic:true});
  }
  if(url.pathname.startsWith('/rest/v1/rpc/')){
   const name=url.pathname.split('/').at(-1);
   if(name==='get_products')return respond(catalog);
   if(name==='my_saas_context'&&saasContext)return respond([saasContext]);
   if(Object.hasOwn(rpc,name))return respond(rpc[name]);
   if(/^(?:get_|my_|list_|current_|owner_|purchase_alert|terminal_|counter_|pos_|vision_|shop_|payroll_month|payroll_employee)/.test(name)&&!/(?:record|insert|delete|update|save|add|set_|apply|open_shift|close_shift|confirm|approve|complete|send|sync)/.test(name))return respond([]);
   mutations.push('RPC '+name);return respond({message:'Blocked in synthetic browser test'},403);
  }
  // Synthetic shared alias backend; no actual Supabase writes.
  if(url.pathname==='/rest/v1/saksh_billing_aliases'){
   if(url.searchParams.get('shop_id')!=='eq.'+shop&&method!=='POST')return respond([]);
   if(method==='GET')return respond(sharedAliases.map(a=>({name:a.name,product_id:a.product_id})));
   if(method==='POST'){
    const a=req.postDataJSON();
    if(a.shop_id!==shop||!catalog.some(p=>p.id===a.product_id&&p.active)||sharedAliases.some(x=>x.name===a.name))return respond({message:'Invalid or conflicting alias'},409);
    sharedAliases.push(a);return respond(null,201);
   }
   if(method==='DELETE'){
    const i=sharedAliases.findIndex(a=>url.searchParams.get('name')==='eq.'+a.name&&url.searchParams.get('product_id')==='eq.'+a.product_id);
    if(i>=0)sharedAliases.splice(i,1);
    return respond(null);
   }
  }
  if(method==='GET'&&url.pathname.startsWith('/rest/v1/')){
   const name=url.pathname.split('/').at(-1);
   if(name==='expense_categories')return respond([{id:'10000000-0000-4000-8000-000000000009',name:'Rent',active:true}]);
   if(name==='inventory')return respond(catalog.map(p=>({product_id:p.id,quantity:12,reserved_quantity:0})));
   if(name==='products')return respond(catalog);
   if(name==='shops')return respond([{id:shop,name:'Synthetic test shop',active:true}]);
   return respond([]);
  }
  if(method==='GET')return respond([]);
  mutations.push(method+' '+url.pathname);return respond({message:'Blocked in synthetic browser test'},403);
 });
 await page.goto(WEB+'/#/saksh');
 await expect(page.getByRole('heading',{name:'LUNA',exact:true})).toBeVisible({timeout:20000});
 await expect(page.locator('.saksh-input')).toHaveAttribute('data-purchase-recovery-ready','yes');
 return {mutations,errors,aiRequests};
}
async function send(page,value){await page.getByLabel('Luna command',{exact:true}).fill(value);await page.locator('.saksh-input').getByRole('button',{name:'Send',exact:true}).click();}
test('synthetic browser: reviewed drafts, isolated conversations, stock scan and mode switch',async({page})=>{
 const {mutations,errors}=await setup(page);
 const log=page.getByRole('log');
 await expect(page.getByRole('heading',{name:'Welcome, Synthetic test shop',exact:true})).toBeVisible();
 await expect(page.getByTestId('luna-brewery-background')).toHaveCount(0);
 await expect(page.getByTestId('saksh-ink-background')).toBeVisible();
 await expect(page.getByRole('button',{name:'Check inventory',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Today\'s sales',exact:true})).toBeVisible();
 await expect.poll(()=>page.getByTestId('saksh-ink-background').locator('canvas').evaluate(c=>{const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;for(let i=3;i<pixels.length;i+=4)if(pixels[i]>0)return true;return false;})).toBe(true);

 await page.getByRole('button',{name:'Luna settings',exact:true}).click();
 await page.getByLabel('Home background',{exact:true}).selectOption('none');
 await expect(page.getByTestId('saksh-ink-background')).toHaveCount(0);
 await page.getByLabel('Home background',{exact:true}).selectOption('ink');
 await expect(page.getByTestId('saksh-ink-background')).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(page.getByRole('heading',{name:'Fast POS Billing',exact:true})).not.toBeVisible();
 await expect(page.getByRole('button',{name:'Test AI (synthetic)',exact:true})).not.toBeVisible();
 await page.getByRole('button',{name:'Workspaces',exact:true}).click();
 await page.getByLabel('Search workspaces',{exact:true}).fill('inventory');
 await expect(page.getByRole('button',{name:'Inventory',exact:true})).toBeVisible();
 await page.keyboard.press('Escape');
 await send(page,'prepare bill: 2 x Synthetic Bottle A');
 await expect(page.getByTestId('saksh-ink-background')).toHaveCount(0);
 await expect(log.getByRole('button',{name:'Review & add to cart'})).toBeVisible();
 const first=await log.locator('.saksh-user').first().boundingBox();const canvas=await log.boundingBox();expect(first.y-canvas.y).toBeLessThan(65);
 await log.getByRole('button',{name:'Edit Luna reply'}).click();
 await log.getByLabel('Correct Luna’s reply').fill('3 x Synthetic Bottle A');
 await log.getByRole('button',{name:'OK · Send as my reply'}).click();
 await expect(log).toContainText('Replaced by correction');
 await expect(log).toContainText('3 × Synthetic Bottle A');
 await expect(log.getByRole('button',{name:'Review & add to cart'})).toHaveCount(1);
 await page.getByRole('button',{name:'+ New conversation',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Welcome, Synthetic test shop',exact:true})).toBeVisible();
 await expect(log).toHaveCount(0);
 await expect(page.locator('.saksh-log')).toBeEmpty();
 await send(page,'tell me all the inventory I have');
 await expect(page.getByRole('heading',{name:'Current stock',exact:true})).toBeVisible();
 await expect(log).not.toContainText('Try a shop command');
 await expect(page.getByRole('cell',{name:'Synthetic Bottle A',exact:true})).toBeVisible();
 await page.getByLabel('Luna command',{exact:true}).focus();
 await page.keyboard.type(product.barcode,{delay:5});await page.keyboard.press('Enter');
 await expect(log).toContainText('12 units in the current shop snapshot.');
 await page.getByRole('button',{name:'Counter',exact:true}).click();
 await expect(log).toContainText('3 × Synthetic Bottle A');
 await page.getByRole('button',{name:'Normal app',exact:true}).click();
 await expect(page.getByRole('navigation',{name:'Main navigation'})).toBeVisible();
 await page.getByRole('button',{name:'Luna AI',exact:true}).click();
 await expect(log).toContainText('3 × Synthetic Bottle A');
 expect(errors).toEqual([]);
 expect(mutations.filter(x=>/sale|adjust|expense|payroll_pay|telegram_send|purchase_order/i.test(x))).toEqual([]);
});
test('synthetic browser: AI interpretation requires review; finance and Telegram stay drafts',async({page})=>{
 const {mutations,errors}=await setup(page);
 const log=page.getByRole('log');
 await send(page,'AI: Show my stock');
 await expect(page.getByLabel('Groq usage 24 percent',{exact:true})).toBeVisible();
 await page.getByLabel('Groq usage 24 percent',{exact:true}).click();
 await expect(page.getByText('24 / 100 used · 76 remaining',{exact:true})).toBeVisible();
 await page.getByLabel('Groq usage 24 percent',{exact:true}).click();
 await expect(log.getByRole('button',{name:'Use reviewed command'})).toBeVisible();
 await log.getByRole('button',{name:'Use reviewed command'}).click();
 await expect(page.getByRole('heading',{name:'Current stock',exact:true})).toBeVisible();
 await send(page,'expense: Rent | 1000 | CASH | Test rent');
 await expect(log.getByRole('button',{name:'Review in expenses'})).toBeVisible();
 await send(page,'telegram message: synthetic message');
 await expect(log.getByRole('button',{name:'Review message and recipients'})).toBeVisible();
 expect(errors).toEqual([]);
 expect(mutations.filter(x=>/record_expense|telegram_send|complete_sale|adjust_stock/i.test(x))).toEqual([]);
});
test('synthetic browser: natural language dashboard and automatic fallback',async({page})=>{
 const {mutations,errors,aiRequests}=await setup(page);
 const log=page.getByRole('log');
 await send(page,'Ai');
 await expect(log).toContainText("I'm here.");
 await send(page,'show me the dashboards');
 await expect(log).toContainText('Opening dashboard.');
 await send(page,'show me dashboprd');
 await expect(log).toContainText('Understood as: show me dashboard.');
 expect(aiRequests).toHaveLength(0);
 await send(page,'hi can you show me any dashobard');
 await expect(log).toContainText('Understood as: can you show me any dashboard.');
 expect(aiRequests).toHaveLength(0);
 await send(page,'Which items are sitting on the shelves right now?');
 await expect(page.getByRole('heading',{name:'Current stock',exact:true})).toBeVisible();
 await expect(log.getByRole('button',{name:'Use reviewed command'})).toHaveCount(0);
 expect(errors).toEqual([]);
 expect(mutations.filter(x=>/record_expense|telegram_send|complete_sale|adjust_stock/i.test(x))).toEqual([]);
});
test('synthetic browser: language pack install and local multilingual navigation',async({page})=>{
 await page.addInitScript(()=>{
  window.__packInstalled=false;window.__packCalls=[];
  class RecognitionFixture{
   constructor(){this.processLocally=false;}
   static async available(options){window.__packCalls.push({type:'available',options});return window.__packInstalled?'available':'downloadable';}
   static async install(options){window.__packCalls.push({type:'install',options});window.__packInstalled=true;return true;}
   start(){this.onstart?.();}
   abort(){this.onend?.();}
  }
  Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:RecognitionFixture});
 });
 const {mutations,errors,aiRequests}=await setup(page);
 await page.getByRole('button',{name:'Luna settings',exact:true}).click();
 await page.getByLabel('Voice language',{exact:true}).selectOption('en-US');
 await page.getByRole('button',{name:'Install local language pack',exact:true}).click();
 await expect(page.getByText('Language pack installed. Press Speak again.',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>window.__packCalls.filter(c=>c.type==='install'))).toEqual([{type:'install',options:{langs:['en-US'],processLocally:true}}]);
 await page.keyboard.press('Escape');
 await send(page,'मला डॅशबोर्ड दाखवा');
 await expect(page.getByRole('log')).toContainText('Opening dashboard.');
 await send(page,'stock dikhao');
 await expect(page.getByRole('heading',{name:'Current stock',exact:true})).toBeVisible();
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/complete_sale|adjust_stock|record_expense|telegram_send/i.test(x))).toEqual([]);
});
test('synthetic browser: streamed app guidance queues spoken phrases and preserves transaction safeguards',async({page})=>{
 await page.addInitScript(()=>{
   window.__fixtureSpoken=[];
   Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{
     speaking:false,pending:false,getVoices:()=>[],cancel:()=>{},speak:utterance=>{
       window.__fixtureSpoken.push(utterance.text);
       if(typeof utterance.onstart==='function')utterance.onstart();
     }
   }});
 });
 const {mutations,errors}=await setup(page);
 const log=page.getByRole('log');
 await page.getByRole('button',{name:'Luna settings',exact:true}).click();
 await page.getByLabel('Spoken replies',{exact:true}).check();
 await page.keyboard.press('Escape');
 await send(page,'AI help: how to receive stock');
 await expect(log).toContainText('Open Stock In. Review the receipt.');
 await expect(log).toContainText('App guidance complete');
 await expect(log).toContainText('First spoken phrase:');
 await expect.poll(()=>page.evaluate(()=>window.__fixtureSpoken)).toEqual(['Open Stock In.','Review the receipt.']);
 await send(page,'AI chat: explain barcodes');
 await expect(log).toContainText('General chat complete');
 await expect(log).toContainText('A barcode identifies a product. A scanner reads it.');
 await expect.poll(()=>page.evaluate(()=>window.__fixtureSpoken)).toEqual(['Open Stock In.','Review the receipt.','A barcode identifies a product.','A scanner reads it.']);
 await send(page,'AI chat: customer password');
 await expect(log).toContainText('Keep sensitive shop details out of general AI chat.');
 await page.getByRole('button',{name:'Luna settings',exact:true}).click();
 await expect(page.getByLabel('Match spoken reply to detected text language')).toBeChecked();
 await expect(page.getByLabel('Enhanced microphone (experimental echo/noise suppression)')).not.toBeChecked();
 await page.keyboard.press('Escape');

 await send(page,'prepare bill: 2 x Synthetic Bottle A');
 await expect(log.getByRole('button',{name:'Review & add to cart'})).toBeVisible();
 expect(errors).toEqual([]);
 expect(mutations.filter(x=>/sale|adjust|expense|payroll_pay|telegram_send|purchase_order/i.test(x))).toEqual([]);
});
test('synthetic browser: silent live billing retains microphone and accepts corrections before review',async({page})=>{
 await page.addInitScript(()=>{
   window.__liveRecognizers=[];
   class RecognitionFixture{
     constructor(){this.processLocally=false;this.results=[];window.__liveRecognizers.push(this);}
     static async available(){return 'available';}
     start(){this.started=true;this.onstart?.();}
     abort(){this.started=false;this.onend?.();}
     emit(text,final=true){
       const index=this.results.length;
       const item=[{transcript:text}];item.isFinal=final;
       this.results.push(item);this.onresult?.({resultIndex:index,results:this.results});
     }
   }
   Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:RecognitionFixture});
 });
 const {mutations,errors}=await setup(page);
 expect(await page.evaluate(()=>window.__liveRecognizers.length)).toBe(0);
 await page.getByRole('button',{name:'Speak',exact:true}).click();
 await expect(page.getByText('Listening · live corrections enabled',{exact:true})).toBeVisible();
 await page.evaluate(()=>window.__liveRecognizers.at(-1).emit('show dashboard'));
 await expect(page.getByLabel('Review voice transcript')).toHaveValue('show dashboard');
 await page.getByRole('button',{name:'Discard',exact:true}).click();
 const draft=page.getByLabel('Live billing draft',{exact:true});
 await expect(draft).toHaveCount(0);
 await page.evaluate(()=>window.__liveRecognizers.at(-1).emit('bill for 2 Synthetic Bottle A'));
 await expect(draft).toContainText('2 × Synthetic Bottle A');
 await page.evaluate(()=>window.__liveRecognizers.at(-1).emit('no, make it three'));
 await expect(draft).toContainText('3 × Synthetic Bottle A');
 await expect(draft).not.toContainText('2 × Synthetic Bottle A');
 expect(await page.evaluate(()=>window.__liveRecognizers.filter(r=>r.started).length)).toBe(1);
 expect(await page.evaluate(()=>window.__liveRecognizers.length)).toBe(1);
 await page.evaluate(()=>window.__liveRecognizers.at(-1).emit('no 4 bottles',false));
 const preview=page.getByLabel('Provisional billing preview',{exact:true});
 await expect(preview).toContainText('4 × Synthetic Bottle A');
 await expect(draft).toContainText('3 × Synthetic Bottle A');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeDisabled();
 await page.evaluate(()=>window.__liveRecognizers.at(-1).emit('no 4 bottles'));
 await expect(draft).toContainText('4 × Synthetic Bottle A');
 await expect(preview).toHaveCount(0);
 await expect(page.getByLabel('Local voice timing',{exact:true})).toContainText('Local event processing:');
 await page.evaluate(()=>window.__liveRecognizers.at(-1).emit('नहीं तीन बोतल कर दो'));
 await expect(draft).toContainText('3 × Synthetic Bottle A');
 await page.evaluate(()=>window.__liveRecognizers.at(-1).emit('नको ४ बाटल्या करा'));
 await expect(draft).toContainText('4 × Synthetic Bottle A');
 await draft.getByRole('button',{name:'Send to Luna',exact:true}).click();
 await expect(page.getByRole('log')).toContainText('Received Billing draft revision');
 await expect(draft.getByRole('button',{name:'Send to Luna',exact:true})).toBeDisabled();
 await draft.getByLabel('Bill row 1 quantity',{exact:true}).fill('5');
 await expect(draft).toContainText('5 × Synthetic Bottle A');
 await draft.getByRole('button',{name:'Send to Luna',exact:true}).click();
 await expect(page.getByRole('log')).toContainText('5 units');
 await draft.getByLabel('Bill row 1 quantity',{exact:true}).fill('4');
 await draft.getByRole('button',{name:'Add to cart',exact:true}).click();
 await expect(page.getByRole('log')).toContainText('4 × Synthetic Bottle A');
 await expect(page.getByRole('log')).toContainText(/Added to cart|Draft added to the existing cart/);
 await expect(page.getByRole('log').getByRole('button',{name:'Review & add to cart'})).toHaveCount(0);
 expect(await page.evaluate(()=>window.__liveRecognizers.filter(r=>r.started).length)).toBe(0);
 expect(errors).toEqual([]);
 expect(mutations.filter(x=>/sale|adjust|expense|payroll_pay|telegram_send|purchase_order/i.test(x))).toEqual([]);
});
test('synthetic browser: recognizer restarts after final speech and rejects stale callbacks',async({page})=>{
 await page.addInitScript(()=>{
   window.__restartRecognizers=[];
   class RecognitionFixture{
     constructor(){this.processLocally=false;this.results=[];window.__restartRecognizers.push(this);}
     static async available(){return 'available';}
     start(){this.started=true;this.onstart?.();}
     abort(){this.started=false;this.onend?.();}
     emit(text){const index=this.results.length,item=[{transcript:text}];item.isFinal=true;this.results.push(item);this.onresult?.({resultIndex:index,results:this.results});}
     finish(){this.started=false;this.onend?.();}
   }
   Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:RecognitionFixture});
 });
 const {mutations,errors,aiRequests}=await setup(page);
 await page.getByRole('button',{name:'Speak',exact:true}).click();
 await expect(page.getByText('Listening · live corrections enabled',{exact:true})).toBeVisible();
 const draft=page.getByLabel('Live billing draft',{exact:true});
 await page.evaluate(()=>{const r=window.__restartRecognizers[0];r.onspeechstart?.();r.onspeechend?.();r.emit('bill for 2 Synthetic Bottle A');r.finish();});
 await expect(draft).toContainText('2 × Synthetic Bottle A');
 await expect.poll(()=>page.evaluate(()=>window.__restartRecognizers.length)).toBe(2);
 await expect(page.getByText('Listening · live corrections enabled',{exact:true})).toBeVisible();
 await expect(page.getByLabel('Local voice timing',{exact:true})).toContainText('Microphone restart:');
 await page.evaluate(()=>{window.__restartRecognizers[0].emit('no nine');window.__restartRecognizers[1].emit('no three');});
 await expect(draft).toContainText('3 × Synthetic Bottle A');
 await expect(draft).not.toContainText('9 × Synthetic Bottle A');
 expect(await page.evaluate(()=>window.__restartRecognizers.filter(r=>r.started).length)).toBe(1);
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/complete_sale|adjust_stock|record_expense/i.test(x))).toEqual([]);
});
test('synthetic browser: wake word opens billing and corrections use zero AI requests',async({page})=>{
 await page.addInitScript(()=>{
  class RecognitionFixture{
   constructor(){this.processLocally=false;this.results=[];window.__wakeRecognizer=this;}
   static async available(){return 'available';}
   start(){this.started=true;this.onstart?.();}
   abort(){this.started=false;this.onend?.();}
   emit(text){this.emitAlternatives([{transcript:text}]);}
   emitAlternatives(alternatives){const index=this.results.length,item=alternatives;item.isFinal=true;this.results.push(item);this.onresult?.({resultIndex:index,results:this.results});}
  }
  Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:RecognitionFixture});
 });
 const {mutations,errors,aiRequests}=await setup(page);
 await page.getByRole('button',{name:'Luna settings',exact:true}).click();
 await page.getByRole('button',{name:'Enable Hey Luna (optional local wake word)',exact:true}).click();
 await expect(page.getByLabel('Luna settings panel',{exact:true})).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>!!window.__wakeRecognizer?.started)).toBe(true);
 await page.evaluate(()=>window.__wakeRecognizer.emit('ambient bill for 9 Synthetic Bottle A'));
 expect(aiRequests).toHaveLength(0);
 await page.evaluate(()=>window.__wakeRecognizer.emit('Hey Saksh, start billing'));
 await page.evaluate(()=>window.__wakeRecognizer.emit('two Synthetic Bottle A'));
 const draft=page.getByLabel('Live billing draft',{exact:true});
 await expect(draft).toContainText('2 × Synthetic Bottle A');
 await page.evaluate(()=>window.__wakeRecognizer.emit('no, make it three'));
 await expect(draft).toContainText('3 × Synthetic Bottle A');
 await page.evaluate(()=>window.__wakeRecognizer.emit('one Synthetic Bottle A'));
 await expect(draft).toContainText('4 × Synthetic Bottle A');
 await page.evaluate(()=>window.__wakeRecognizer.emit('no three, and add two Synthetic Bottle A'));
 await expect(draft).toContainText('5 × Synthetic Bottle A');
 await page.evaluate(()=>window.__wakeRecognizer.emit('remove one Synthetic Bottle A and add 999 Synthetic Bottle A'));
 await expect(draft).toContainText('5 × Synthetic Bottle A');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeDisabled();
 await page.evaluate(()=>window.__wakeRecognizer.emit('Synthetic Bottle A तीन कर दो'));
 await expect(draft).toContainText('3 × Synthetic Bottle A');
 await page.evaluate(()=>window.__wakeRecognizer.emit('bill for two Synthetci Bottle A'));
 const picker=draft.getByLabel('Choose catalogue product for row 1',{exact:true});
 await expect(picker.locator('optgroup[label="Possible pronunciation matches — verify"] option')).toHaveCount(1);
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeDisabled();
 await picker.selectOption(product.product_name);
 await expect(draft).toContainText('2 × Synthetic Bottle A');
 await expect(draft.getByLabel('Live bill total',{exact:true})).toContainText('₹200.00');
 expect(await page.evaluate(()=>window.__wakeRecognizer.maxAlternatives)).toBe(3);
 await page.evaluate(()=>window.__wakeRecognizer.emitAlternatives([{transcript:'no three Synthetic Bottle A',confidence:0.8},{transcript:'no four Synthetic Bottle A',confidence:0.76}]));
 const uncertain=draft.getByLabel('Uncertain voice instruction',{exact:true});
 await expect(uncertain.getByRole('button',{name:'Use: no three Synthetic Bottle A',exact:true})).toBeVisible();
 // An interrupted subsequent utterance must not discard unresolved choices.
 await page.evaluate(()=>window.__wakeRecognizer.onspeechstart?.());
 await page.getByRole('button',{name:'Stop listening',exact:true}).click();
 await expect(uncertain.getByRole('button',{name:'Use: no three Synthetic Bottle A',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Speak',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>window.__wakeRecognizer.started)).toBe(true);
 await expect(draft).toContainText('2 × Synthetic Bottle A');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeDisabled();
 await page.evaluate(()=>window.__wakeRecognizer.emit('add one Synthetic Bottle A'));
 await expect(uncertain).toBeVisible();
 await uncertain.getByRole('button',{name:'Use: no four Synthetic Bottle A',exact:true}).click();
 await expect(draft).toContainText('4 × Synthetic Bottle A');
 await expect(draft.getByLabel('Live bill total',{exact:true})).toContainText('₹400.00');
 await page.evaluate(()=>window.__wakeRecognizer.emit('undo that'));
 await expect(draft).toContainText('2 × Synthetic Bottle A');
 await draft.getByRole('button',{name:'Remove bill row 1',exact:true}).click();
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeDisabled();
 await draft.getByRole('button',{name:'Undo last edit',exact:true}).click();
 await expect(draft).toContainText('2 × Synthetic Bottle A');
 await expect.poll(()=>page.evaluate(()=>window.__wakeRecognizer.started)).toBe(true);
 await page.evaluate(()=>window.__wakeRecognizer.emit('no thirteen Synthetic Bottle A'));
 await expect(draft.getByLabel('Live bill total',{exact:true})).toContainText('exceed stock');
 await draft.getByRole('button',{name:'Undo last edit',exact:true}).click();
 await expect(draft.getByLabel('Live bill total',{exact:true})).toContainText('₹200.00');
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/complete_sale|adjust_stock|record_expense/i.test(x))).toEqual([]);
});
test('synthetic browser: shortened catalogue names and explicit duplicate-pack selection reach the cart',async({page})=>{
 await page.addInitScript(()=>{
   class RecognitionFixture{
     constructor(){this.processLocally=false;this.results=[];window.__catalogueRecognizer=this;}
     static async available(){return 'available';}
     start(){this.onstart?.();}
     abort(){this.onend?.();}
     emit(text){const index=this.results.length,item=[{transcript:text}];item.isFinal=true;this.results.push(item);this.onresult?.({resultIndex:index,results:this.results});}
   }
   Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:RecognitionFixture});
 });
 const classic={...product,product_name:'Tuborg Classic Premium Scotch beer CAN',size_ml:500,selling_price:200,mrp:200,sku:'CLASSIC-CAN',barcode:'8906018945192'};
 const strong={...product,id:'10000000-0000-4000-8000-000000000031',product_name:'Tuborg Strong Premium Can',size_ml:500,selling_price:175,mrp:175,sku:'STRONG-CAN',barcode:'8906018940104'};
 const small={...product,id:'10000000-0000-4000-8000-000000000032',product_name:'KF Ultra Max Strong Beer',size_ml:330,selling_price:195,mrp:195,sku:'KF-330',barcode:'8905002030012'};
 const large={...small,id:'10000000-0000-4000-8000-000000000033',size_ml:650,selling_price:275,mrp:275,sku:'KF-650',barcode:'8905002030005'};
 const sharedAliases=[];
 const {mutations,errors,aiRequests}=await setup(page,{catalog:[classic,strong,small,large],sharedAliases});
 const draft=page.getByLabel('Live billing draft',{exact:true});
 await page.getByRole('button',{name:'Speak',exact:true}).click();
 await expect(page.getByText('Listening · live corrections enabled',{exact:true})).toBeVisible();
 // A local-script pronunciation must be explicitly verified, even when unique.
 await page.evaluate(()=>window.__catalogueRecognizer.emit('बिल बनाओ दोन टुबॉर्ग क्लासिक कॅन'));
 const pronunciationPicker=draft.getByLabel('Choose catalogue product for row 1',{exact:true});
 const pronunciationOptions=pronunciationPicker.locator('optgroup[label="Possible pronunciation matches — verify"] option');
 await expect(pronunciationOptions).toHaveCount(1);
 await expect(pronunciationOptions).toContainText(classic.product_name);
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeDisabled();
 await pronunciationPicker.selectOption(classic.product_name);
 await expect(draft).toContainText('2 × Tuborg Classic Premium Scotch beer CAN');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeEnabled();
 expect(sharedAliases).toEqual([]);
 // Mixed-script product descriptions are suggestions, never automatic matches.
 await page.evaluate(()=>window.__catalogueRecognizer.emit('बिल बनाओ दोन Tuborg क्लासिक कॅन'));
 await expect(pronunciationOptions).toHaveCount(1);
 await expect(pronunciationOptions).toContainText(classic.product_name);
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeDisabled();
 await pronunciationPicker.selectOption(classic.product_name);
 await expect(draft).toContainText('2 × Tuborg Classic Premium Scotch beer CAN');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeEnabled();
 await page.evaluate(()=>window.__catalogueRecognizer.emit('bill for two Kingfisher अल्ट्रा मॅक्स ६५०एमएल'));
 await expect(pronunciationOptions).toHaveCount(1);
 await expect(pronunciationOptions).toContainText('650 ml');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeDisabled();
 await pronunciationPicker.selectOption(large.barcode);
 await expect(draft).toContainText('650 ml');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeEnabled();
 expect(sharedAliases).toEqual([]);
 await page.evaluate(()=>window.__catalogueRecognizer.emit('bill for two टुबॉर्ग'));
 await expect(pronunciationOptions).toHaveCount(2);
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeDisabled();
 await page.evaluate(()=>window.__catalogueRecognizer.emit('bill for two Tuborg Classic cans'));
 await expect(draft).toContainText('2 × Tuborg Classic Premium Scotch beer CAN');
 await page.evaluate(()=>window.__catalogueRecognizer.emit('no three cans'));
 await expect(draft).toContainText('3 × Tuborg Classic Premium Scotch beer CAN');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeEnabled();
 // Without a remembered alias, correct the one already resolved draft variant.
 await page.evaluate(()=>window.__catalogueRecognizer.emit('no four Tuborg'));
 await expect(draft).toContainText('4 × Tuborg Classic Premium Scotch beer CAN');
 await page.evaluate(()=>window.__catalogueRecognizer.emit('remove one Tuborg'));
 await expect(draft).toContainText('3 × Tuborg Classic Premium Scotch beer CAN');
 await page.evaluate(()=>window.__catalogueRecognizer.emit('add one Tuborg Strong'));
 await expect(draft).toContainText('1 × Tuborg Strong Premium Can');
 await page.evaluate(()=>window.__catalogueRecognizer.emit('no five Tuborg'));
 await expect(draft).toContainText('3 × Tuborg Classic Premium Scotch beer CAN');
 await expect(draft).toContainText('1 × Tuborg Strong Premium Can');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeDisabled();
 await page.evaluate(()=>window.__catalogueRecognizer.emit('bill for 2 Tuborg'));
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeDisabled();
 await draft.getByRole('checkbox',{name:'Remember short name for row 1'}).check();
 const aliasRefresh=page.waitForResponse(r=>r.url().includes('/rest/v1/saksh_billing_aliases?')&&r.request().method()==='GET'&&r.ok());
 await draft.getByLabel('Choose catalogue product for row 1',{exact:true}).selectOption(classic.product_name);
 await aliasRefresh;
 expect(sharedAliases).toEqual([{shop_id:shop,name:'tuborg',product_id:classic.id}]);
 await expect(draft).toContainText('2 × Tuborg Classic Premium Scotch beer CAN');
 await page.evaluate(()=>window.__catalogueRecognizer.emit('bill for two Tuborg'));
 await expect(draft).toContainText('2 × Tuborg Classic Premium Scotch beer CAN');
 await page.evaluate(()=>window.__catalogueRecognizer.emit('no three cans'));
 await expect(draft).toContainText('3 × Tuborg Classic Premium Scotch beer CAN');
 // Remember a verified Devanagari short name, then use another local pack spelling.
 await page.evaluate(()=>window.__catalogueRecognizer.emit('बिल बनाओ दोन टुबॉर्ग क्लासिक कॅन'));
 await expect(pronunciationOptions).toHaveCount(1);
 await draft.getByRole('checkbox',{name:'Remember short name for row 1'}).check();
 const localAliasRefresh=page.waitForResponse(r=>r.url().includes('/rest/v1/saksh_billing_aliases?')&&r.request().method()==='GET'&&r.ok());
 await pronunciationPicker.selectOption(classic.product_name);
 await localAliasRefresh;
 expect(sharedAliases).toContainEqual({shop_id:shop,name:'टुबॉर्ग क्लासिक कॅन',product_id:classic.id});
 await page.evaluate(()=>window.__catalogueRecognizer.emit('बिल बनाओ तीन टुबॉर्ग क्लासिक कैन'));
 await expect(draft).toContainText('3 × Tuborg Classic Premium Scotch beer CAN');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeEnabled();
 await page.evaluate(()=>window.__catalogueRecognizer.emit('bill for 2 Tuborg cans'));
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeDisabled();
 const picker=draft.getByLabel('Choose catalogue product for row 1',{exact:true});
 await expect(picker.locator('option')).toHaveCount(3);
 await page.evaluate(()=>window.__catalogueRecognizer.emit('bill for 2 Kingfisher Ultra Max Strong Beer'));
 await expect(draft).toContainText('650 ml');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeEnabled();
 await page.evaluate(()=>window.__catalogueRecognizer.emit('bill for 2 Kingfisher Ultra Max Strong Beer 330'));
 await expect(draft).toContainText('330 ml');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeEnabled();
 await draft.getByRole('button',{name:'Add to cart',exact:true}).click();
 await expect(page.getByRole('log')).toContainText(/Added to cart|Draft added to the existing cart/);
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/complete_sale|adjust_stock|record_expense/i.test(x))).toEqual([]);
});
test('synthetic browser: microphone prepares a downloadable local pack without a settings step',async({page})=>{
 await page.addInitScript(()=>{
   window.__pack={installed:false,attempts:0,started:0};
   class RecognitionFixture{
     constructor(){this.processLocally=false;this.results=[];window.__packRecognizer=this;}
     static async available(){return window.__pack.installed?'available':'downloadable';}
     static async install(options){if(options.processLocally!==true)throw Error('Not local');window.__pack.attempts++;window.__pack.installed=true;return true;}
     start(){if(!this.processLocally)throw Error('Cloud not allowed');window.__pack.started++;this.onstart?.();}
     abort(){this.onend?.();}
     emit(text){const index=this.results.length,item=[{transcript:text}];item.isFinal=true;this.results.push(item);this.onresult?.({resultIndex:index,results:this.results});}
   }
   Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:RecognitionFixture});
 });
 const {errors,aiRequests}=await setup(page);
 await page.getByRole('button',{name:'Speak',exact:true}).click();
 await expect(page.getByText('Listening · live corrections enabled',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>window.__pack)).toEqual({installed:true,attempts:1,started:1});
 await page.evaluate(()=>window.__packRecognizer.emit('bill for 2 Synthetic Bottle A'));
 await expect(page.getByLabel('Live billing draft')).toContainText('2 × Synthetic Bottle A');
 expect(errors).toEqual([]);expect(aiRequests).toHaveLength(0);
});
test('synthetic browser: unavailable local language offers explicit English US alternative',async({page})=>{
 await page.addInitScript(()=>{
   window.__packStarted=[];
   class RecognitionFixture{
     constructor(){this.processLocally=false;}
     static async available({langs}){return langs[0]==='en-US'?'available':'unavailable';}
     start(){if(!this.processLocally)throw Error('Cloud not allowed');window.__packStarted.push(this.lang);this.onstart?.();}
     abort(){this.onend?.();}
   }
   Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:RecognitionFixture});
 });
 const {errors,aiRequests}=await setup(page);
 await page.getByRole('button',{name:'Speak',exact:true}).click();
 await expect(page.getByRole('button',{name:'Try English (US)',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>window.__packStarted)).toEqual([]);
 await page.getByRole('button',{name:'Try English (US)',exact:true}).click();
 await expect(page.getByText('Listening · live corrections enabled',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>window.__packStarted)).toEqual(['en-US']);
 expect(errors).toEqual([]);expect(aiRequests).toHaveLength(0);
});
test('synthetic browser: correction cancels an in-flight AI bill and preserves latest quantities',async({page})=>{
 await page.addInitScript(()=>{
   class RecognitionFixture{
     constructor(){this.processLocally=false;this.results=[];window.__correctionRecognizer=this;}
     static async available(){return 'available';}
     start(){this.onstart?.();}
     abort(){this.onend?.();}
     emit(text){const index=this.results.length,item=[{transcript:text}];item.isFinal=true;this.results.push(item);this.onresult?.({resultIndex:index,results:this.results});}
   }
   Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:RecognitionFixture});
 });
 const {mutations,errors}=await setup(page);
 let release;const delayed=new Promise(resolve=>{release=resolve;});
 let sawRequest=false;
 await page.route('**/functions/v1/saksh-dev',async route=>{
   if(route.request().method()!=='POST'||route.request().postDataJSON()?.mode!=='draft')return route.fallback();
   sawRequest=true;await delayed;
   await route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify({kind:'draft',rows:[{query:product.product_name,quantity:2}],provider:'fixture'})}).catch(()=>{});
 });
 try{
   await page.getByRole('button',{name:'Speak',exact:true}).click();
   await expect(page.getByText('Listening · live corrections enabled',{exact:true})).toBeVisible();
   await send(page,'AI bill: 2 Synthetic Bottle A');
   await expect.poll(()=>sawRequest).toBe(true);
   await expect(page.getByRole('button',{name:'Cancel active request'})).toBeVisible();
   await page.evaluate(()=>window.__correctionRecognizer.emit('no, make it three'));
   const draft=page.getByLabel('Live billing draft',{exact:true});
   await expect(draft).toContainText('3 × Synthetic Bottle A');
   await expect(page.getByRole('button',{name:'Cancel active request'})).toHaveCount(0);
   release();
   await expect(page.getByRole('log')).not.toContainText('2 × Synthetic Bottle A');
   await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeEnabled();
   expect(errors).toEqual([]);
   expect(mutations.filter(x=>/sale|adjust|expense|payroll_pay|telegram_send|purchase_order/i.test(x))).toEqual([]);
 }finally{release();}
});
test('synthetic browser: scoped context IDs, continuation and cached quota',async({page})=>{
 const {mutations,errors,aiRequests}=await setup(page);
 const log=page.getByRole('log');
 await send(page,'AI: Show my stock');
 await expect(log.getByRole('button',{name:'Use reviewed command'})).toBeVisible();
 const first=aiRequests.at(-1);
 expect(first.session_id).toMatch(/^[0-9a-f-]{36}$/i);
 expect(first.conversation_id).toMatch(/^[0-9a-f-]{36}$/i);
 expect(first.history).toEqual([]);
 await send(page,'AI: show those products again');
 await expect.poll(()=>aiRequests.length).toBe(2);
 await expect(log.getByRole('button',{name:'Use reviewed command'})).toHaveCount(2);
 const second=aiRequests.at(-1);
 expect(second.session_id).toBe(first.session_id);
 expect(second.conversation_id).toBe(first.conversation_id);
 expect(second.history).toEqual([{role:'user',content:'Show my stock'},{role:'assistant',content:'show inventory'}]);
 await page.getByRole('button',{name:'Continue with context',exact:true}).click();
 await send(page,'AI: show those again');
 await expect(log.getByRole('button',{name:'Use reviewed command'})).toBeVisible();
 const related=aiRequests.at(-1);
 expect(related.session_id).toBe(first.session_id);
 expect(related.conversation_id).not.toBe(first.conversation_id);
 expect(related.history.length).toBe(4);
 await page.getByRole('button',{name:'+ New conversation',exact:true}).click();
 await send(page,'AI: show stock');
 await expect(log.getByRole('button',{name:'Use reviewed command'})).toBeVisible();
 const fresh=aiRequests.at(-1);
 expect(fresh.session_id).toBe(first.session_id);
 expect(fresh.conversation_id).not.toBe(related.conversation_id);
 expect(fresh.history).toEqual([]);
 await expect(page.getByLabel('Groq usage 24 percent',{exact:true})).toBeVisible();
 const count=aiRequests.length;
 await page.reload();
 await expect(page.getByLabel('Groq usage 24 percent',{exact:true})).toBeVisible();
 expect(aiRequests.length).toBe(count);
 expect(errors).toEqual([]);
 expect(mutations.filter(x=>/record_expense|telegram_send|complete_sale|adjust_stock/i.test(x))).toEqual([]);
});
test('synthetic browser: conversational purchase sheet preserves draft and hands off without receiving stock',async({page})=>{
 const {mutations,errors,aiRequests}=await setup(page);
 await send(page,'I want to upload a new purchase');
 const sheet=page.getByLabel('Purchase draft sheet',{exact:true});
 await expect(sheet.getByRole('heading',{name:'New purchase',exact:true})).toBeVisible();
 await send(page,'supplier: Test Supplier');
 await send(page,'invoice number: SYN-2026-1');
 await send(page,'invoice date: 2026-12-21');
 await send(page,'add five cases of Synthetic Bottle A, 12 bottles per case, at 1200 per case');
 await expect(sheet.getByLabel('Row 1 Cases',{exact:true})).toHaveValue('5');
 await send(page,'no, make it seven cases');
 await expect(sheet.getByLabel('Row 1 Cases',{exact:true})).toHaveValue('7');
 await expect(sheet.getByLabel('Row 1 ₹/case',{exact:true})).toHaveValue('1200');
 await sheet.getByLabel('Row 1 MRP/unit',{exact:true}).fill('150');
 await sheet.getByRole('button',{name:'Undo',exact:true}).click();
 await sheet.getByLabel('Row 1 MRP/unit',{exact:true}).fill('150');
 await page.getByRole('button',{name:'+ New conversation',exact:true}).click();
 await expect(sheet).toHaveCount(0);
 await page.getByRole('button',{name:'Counter',exact:true}).click();
 await expect(sheet.getByLabel('Row 1 Cases',{exact:true})).toHaveValue('7');
 await expect(sheet.getByLabel('Purchase invoice',{exact:true})).toHaveValue('SYN-2026-1');
 await sheet.getByLabel('Row 1 Cases',{exact:true}).fill('8');
 await sheet.getByRole('button',{name:'Send to Luna',exact:true}).click();
 await expect(page.getByRole('log')).toContainText('96 units');
 await expect(sheet.getByRole('button',{name:'Send to Luna',exact:true})).toBeDisabled();
 await sheet.getByRole('button',{name:'Review receiving',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Purchase Receiving Workspace',exact:true})).toBeVisible();
 await expect(page.getByLabel('Invoice Number',{exact:true})).toHaveValue('SYN-2026-1');
 await expect(page.getByText('Receive Stock Blocked',{exact:true})).toBeVisible();
 expect(aiRequests).toHaveLength(0);
 expect(errors).toEqual([]);
 expect(mutations.filter(x=>/receive_stock|purchase_receive|complete_sale|adjust_stock/i.test(x))).toEqual([]);
});
test('synthetic browser: one live recognition event can open and populate purchase sheet',async({page})=>{
 await page.addInitScript(()=>{
  window.__purchaseRecognizer=null;
  class RecognitionFixture{
   constructor(){this.processLocally=false;this.results=[];window.__purchaseRecognizer=this;}
   static async available(){return 'available';}
   start(){this.started=true;this.onstart?.();}
   abort(){this.started=false;this.onend?.();}
   emitBatch(texts){const resultIndex=this.results.length;for(const text of texts){const item=[{transcript:text}];item.isFinal=true;this.results.push(item);}this.onresult?.({resultIndex,results:this.results});}
  }
  Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:RecognitionFixture});
 });
 const {mutations,errors,aiRequests}=await setup(page);
 await page.getByRole('button',{name:'Speak',exact:true}).click();
 await expect(page.getByText('Listening · live corrections enabled',{exact:true})).toBeVisible();
 await page.evaluate(()=>window.__purchaseRecognizer.emitBatch(['new purchase','supplier: Test Supplier','invoice number: TEST-42','invoice date: 2026-12-21','add five cases of Synthetic Bottle A, 12 bottles per case, at 1200 per case','no, make it seven cases']));
 const sheet=page.getByLabel('Purchase draft sheet',{exact:true});
 await expect(sheet.getByLabel('Purchase supplier',{exact:true})).toHaveValue('Test Supplier');
 await expect(sheet.getByLabel('Row 1 Cases',{exact:true})).toHaveValue('7');
 await page.evaluate(()=>window.__purchaseRecognizer.emitBatch(['quantity 4 bottles']));
 await expect(sheet.getByRole('button',{name:'Review receiving',exact:true})).toBeDisabled();
 await expect(sheet.getByRole('button',{name:'I checked the unclear instruction',exact:true})).toBeVisible();
 await sheet.getByRole('button',{name:'I checked the unclear instruction',exact:true}).click();
 await expect(sheet.getByRole('button',{name:'Review receiving',exact:true})).toBeEnabled();
 expect(aiRequests).toHaveLength(0);
 expect(errors).toEqual([]);
 expect(mutations.filter(x=>/receive_stock|purchase_receive|complete_sale|adjust_stock/i.test(x))).toEqual([]);
});
test('synthetic browser: unfinished purchase sheet recovers after tab refresh',async({page})=>{
 const {mutations,errors,aiRequests}=await setup(page);
 await send(page,'new purchase');
 const sheet=page.getByLabel('Purchase draft sheet',{exact:true});
 await expect(sheet).toBeVisible();
 await send(page,'supplier: Synthetic Supplier');
 await send(page,'invoice number: RECOVERY-1');
 await send(page,'invoice date: 2026-12-21');
 await send(page,'add five cases of Synthetic Bottle A, at 1200 per case');
 await expect(sheet.getByLabel('Row 1 Cases',{exact:true})).toHaveValue('5');
 await expect(page.getByText('Purchase draft saved on this device.',{exact:true})).toBeVisible();
 // Wait for the encrypted latest write, not just an earlier header save.
 await expect.poll(()=>page.evaluate(async()=>{const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('wineshoppos_purchase_drafts_v1');q.onsuccess=()=>resolve(q.result);q.onerror=reject;});try{const rows=await new Promise((resolve,reject)=>{const q=db.transaction('purchase_drafts').objectStore('purchase_drafts').getAll();q.onsuccess=()=>resolve(q.result);q.onerror=reject;});const r=rows.find(x=>x.id.startsWith('saksh-sheet:'));if(!r)return false;const key=await new Promise((resolve,reject)=>{const q=db.transaction('crypto_keys').objectStore('crypto_keys').get('purchase-draft-aes-key');q.onsuccess=()=>resolve(q.result.key);q.onerror=reject;});const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(r.iv)},key,bytes(r.cipher));return JSON.parse(new TextDecoder().decode(plain)).sakshRecovery.sheets[0].sheet.rows[0]?.cases==='5';}finally{db.close();}})).toBe(true);
 await page.reload();
 await expect(sheet.getByLabel('Purchase invoice',{exact:true})).toHaveValue('RECOVERY-1');
 await expect(sheet.getByLabel('Row 1 Cases',{exact:true})).toHaveValue('5');
 await expect(sheet.getByRole('button',{name:'Review receiving',exact:true})).toBeDisabled();
 await expect(sheet.getByRole('button',{name:'I checked the unclear instruction',exact:true})).toBeVisible();
 const oldRecord=await page.evaluate(async()=>{
  const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('wineshoppos_purchase_drafts_v1');q.onsuccess=()=>resolve(q.result);q.onerror=reject;});
  try{return await new Promise((resolve,reject)=>{const q=db.transaction('purchase_drafts').objectStore('purchase_drafts').getAll();q.onsuccess=()=>resolve(q.result.find(r=>r.id.startsWith('saksh-sheet:')));q.onerror=reject;});}finally{db.close();}
 });
 expect(oldRecord).toBeTruthy();
 page.once('dialog',d=>d.accept());
 await sheet.getByRole('button',{name:'Discard draft',exact:true}).click();
 await expect(sheet).toHaveCount(0);
 await expect.poll(()=>page.evaluate(async key=>{
  const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('wineshoppos_purchase_drafts_v1');q.onsuccess=()=>resolve(q.result);q.onerror=reject;});
  try{return await new Promise((resolve,reject)=>{const q=db.transaction('purchase_drafts').objectStore('purchase_drafts').get(key);q.onsuccess=()=>resolve(!q.result);q.onerror=reject;});}finally{db.close();}
 },oldRecord.id)).toBe(true);
 await page.evaluate(async record=>{
  const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('wineshoppos_purchase_drafts_v1');q.onsuccess=()=>resolve(q.result);q.onerror=reject;});
  try{await new Promise((resolve,reject)=>{const tx=db.transaction('purchase_drafts','readwrite');tx.objectStore('purchase_drafts').put(record);tx.oncomplete=resolve;tx.onerror=reject;});}finally{db.close();}
 },oldRecord);
 await page.reload();
 await expect(page.locator('.saksh-input')).toHaveAttribute('data-purchase-recovery-ready','yes');
 await expect(sheet).toHaveCount(0);
 await send(page,'new purchase');
 await expect(sheet.getByLabel('Purchase invoice',{exact:true})).toHaveValue('');
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/receive_stock|purchase_receive|complete_sale|adjust_stock/i.test(x))).toEqual([]);
});
test('synthetic browser: reviewed purchase draft restores safely after refresh',async({page})=>{
 const {mutations,errors,aiRequests}=await setup(page);
 await send(page,'new purchase');
 const sheet=page.getByLabel('Purchase draft sheet',{exact:true});
 await send(page,'supplier: Synthetic Supplier');
 await send(page,'invoice number: REVIEW-RECOVERY-1');
 await send(page,'invoice date: 2026-12-21');
 await send(page,'add five cases of Synthetic Bottle A, at 1200 per case');
 await sheet.getByRole('button',{name:'Review receiving',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Purchase Receiving Workspace',exact:true})).toBeVisible();
 await page.getByLabel('Invoice Number',{exact:true}).fill('REVIEW-RECOVERY-2');
 await expect.poll(()=>page.evaluate(async()=>{const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('wineshoppos_purchase_drafts_v1');r.onsuccess=()=>resolve(r.result);r.onerror=reject;});try{const records=await new Promise((resolve,reject)=>{const r=db.transaction('purchase_drafts').objectStore('purchase_drafts').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=reject;});const key=await new Promise((resolve,reject)=>{const r=db.transaction('crypto_keys').objectStore('crypto_keys').get('purchase-draft-aes-key');r.onsuccess=()=>resolve(r.result?.key);r.onerror=reject;});if(!key)return false;const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));const read=async r=>JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(r.iv)},key,bytes(r.cipher))));const manifest=records.find(r=>r.id.startsWith('saksh-sheet:')),review=records.find(r=>r.id.startsWith('saksh-review:'));return !!manifest&&!!review&&(await read(manifest)).sakshRecovery.sheets[0]?.review===true&&(await read(review)).invoiceNumber==='REVIEW-RECOVERY-2';}finally{db.close();}}),{timeout:15000}).toBe(true);
 await page.reload();
 await expect(page.getByRole('heading',{name:'Purchase Receiving Workspace',exact:true})).toBeVisible();
 await expect(page.getByLabel('Invoice Number',{exact:true})).toHaveValue('REVIEW-RECOVERY-2');
 await expect(page.getByLabel('I verified this recovered receiving draft against the invoice and checked previous receipts.',{exact:true})).not.toBeChecked();
 await expect(page.getByRole('button',{name:'Approve & Receive Stock',exact:true})).toBeDisabled();
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/receive_stock|purchase_receive|complete_sale|adjust_stock/i.test(x))).toEqual([]);
});
test('synthetic browser: add products opens editable Product Master sheet without AI or writes',async({page})=>{
 const {mutations,errors,aiRequests}=await setup(page);
 await send(page,'lets add products');
 const sheet=page.getByLabel('Product entry sheet',{exact:true});
 await expect(sheet.getByRole('heading',{name:'Add products',exact:true})).toBeVisible();
 await send(page,'add product: Synthetic New; size: 650; purchase price: 100; MRP: 150; selling price: 145');
 await expect(sheet.getByLabel('Product row 1 Product name',{exact:true})).toHaveValue('Synthetic New');
 await expect(sheet.getByLabel('Product row 1 Size ml',{exact:true})).toHaveValue('650');
 await send(page,'no, selling price is 146');
 await expect(sheet.getByLabel('Product row 1 Selling price',{exact:true})).toHaveValue('146');
 await sheet.getByLabel('Product row 1 Selling price',{exact:true}).fill('147');
 await sheet.getByRole('button',{name:'Send to Luna',exact:true}).click();
 const log=page.getByRole('log');
 await expect(log).toContainText('Received Product entry sheet revision');
 await log.getByText('View sent sheet (1 rows)',{exact:true}).click();
 await expect(log.getByRole('cell',{name:'147',exact:true})).toBeVisible();
 await expect(sheet.getByRole('button',{name:'Send to Luna',exact:true})).toBeDisabled();
 await sheet.getByLabel('Product row 1 Selling price',{exact:true}).fill('148');
 await expect(sheet.getByText(/Edited since revision/)).toBeVisible();
 await sheet.getByRole('button',{name:'Send to Luna',exact:true}).click();
 await expect(log.getByText('View sent sheet (1 rows)',{exact:true})).toHaveCount(2);
 await expect(log.getByRole('cell',{name:'147',exact:true})).toBeVisible();
 await send(page,'what did I send');
 await expect(log).toContainText('No transaction was executed.');
 await send(page,'add product: Synthetic Bottle A; size: 650; purchase price: 100; MRP: 150; selling price: 145');
 await expect(sheet.getByText('Existing product',{exact:true})).toBeVisible();
 await expect(sheet.getByRole('button',{name:'Check & Create 2 Products',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'+ New conversation',exact:true}).click();
 await expect(sheet).not.toBeVisible();
 await page.getByRole('button',{name:'Counter',exact:true}).click();
 await expect(sheet.getByLabel('Product row 1 Selling price',{exact:true})).toHaveValue('148');
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/bulk_create_products|create_new_product|receive_stock|adjust_stock/i.test(x))).toEqual([]);
});
test('synthetic browser: edit expense form and submit as local input without recording',async({page})=>{
 const {mutations,errors,aiRequests}=await setup(page);
 await page.route(url=>url.origin===DB&&url.pathname==='/rest/v1/expense_categories',route=>route.request().method()==='OPTIONS'?route.fulfill({status:204,headers:cors}):route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify([{id:'10000000-0000-4000-8000-000000000009',name:'Rent',active:true}])}));
 await send(page,"let's add an expense");
 const form=page.locator('form.panel').filter({has:page.getByRole('heading',{name:'Record Expense',exact:true})});
 await expect(form).toBeVisible();
 await expect(form.getByLabel('Category',{exact:true}).locator('option',{hasText:'Rent'})).toHaveCount(1,{timeout:15000});
 await form.getByLabel('Category',{exact:true}).selectOption({label:'Rent'});
 await form.getByLabel('Amount',{exact:true}).fill('1250.50');
 await form.getByLabel('Description',{exact:true}).fill('Synthetic rent');
 await form.getByRole('button',{name:'Send to Luna',exact:true}).click();
 const log=page.getByRole('log');
 await expect(log).toContainText('Received Expense form revision');
 await log.getByText('View sent sheet (1 rows)',{exact:true}).click();
 await expect(log.getByRole('cell',{name:'1250.50',exact:true})).toBeVisible();
 await expect(form.getByRole('button',{name:'Send to Luna',exact:true})).toBeDisabled();
 await form.getByLabel('Amount',{exact:true}).fill('1400');
 await form.getByRole('button',{name:'Send to Luna',exact:true}).click();
 await expect(log.getByText('View sent sheet (1 rows)',{exact:true})).toHaveCount(2);
 await page.getByRole('button',{name:'+ New conversation',exact:true}).click();
 await expect(form).not.toBeVisible();
 await page.getByRole('button',{name:'Counter',exact:true}).click();
 await expect(form.getByLabel('Amount',{exact:true})).toHaveValue('1400');
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/record_expense|void_expense|complete_sale|adjust_stock/i.test(x))).toEqual([]);
});
test('synthetic browser: editable physical count is a local input and zero is explicit',async({page})=>{
 const {mutations,errors,aiRequests}=await setup(page);
 await send(page,"let's do stock count");
 const sheet=page.getByLabel('Physical count draft sheet',{exact:true});
 await expect(sheet).toBeVisible();
 await sheet.getByLabel('Count product',{exact:true}).selectOption(pid);
 await sheet.getByRole('button',{name:'Add count row',exact:true}).click();
 await expect(sheet.getByLabel('Count row 1 quantity',{exact:true})).toHaveValue('');
 await sheet.getByLabel('Count row 1 quantity',{exact:true}).fill('0');
 await sheet.getByRole('button',{name:'Send to Luna',exact:true}).click();
 const log=page.getByRole('log');
 await expect(log).toContainText('Total: 0 units.');
 await send(page,'count: 7 x Synthetic Bottle A');
 await expect(sheet.getByLabel('Count row 1 quantity',{exact:true})).toHaveValue('7');
 await sheet.getByRole('button',{name:'Send to Luna',exact:true}).click();
 await expect(log).toContainText('Total: 7 units.');
 await page.getByRole('button',{name:'+ New conversation',exact:true}).click();
 await expect(sheet).not.toBeVisible();
 await page.getByRole('button',{name:'Counter',exact:true}).click();
 await expect(sheet.getByLabel('Count row 1 quantity',{exact:true})).toHaveValue('7');
 await sheet.getByRole('button',{name:'Review transfer to stock count',exact:true}).click();
 await expect(page.getByLabel('Reviewed stock count transfer',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Confirm transfer to count session',exact:true})).toBeDisabled();
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/stock_count|adjust_stock|complete_sale/i.test(x))).toEqual([]);
});
test('synthetic browser: payroll and purchase order draft opening and local input',async({page})=>{
 const {mutations,errors,aiRequests}=await setup(page);
 await send(page,'draft payroll');
 const payroll=page.getByLabel('Payroll draft sheet',{exact:true});
 await expect(payroll).toBeVisible();
 await payroll.getByLabel('Employee name',{exact:true}).fill('Synthetic Employee');
 await payroll.getByLabel('Advance amount',{exact:true}).fill('500');
 await payroll.getByRole('button',{name:'Send to Luna',exact:true}).click();
 await expect(page.getByRole('log')).toContainText('Received Payroll draft revision');
 await send(page,'create purchase order');
 const order=page.getByLabel('Purchase order draft sheet',{exact:true});
 await expect(order).toBeVisible();
 await order.getByLabel('Order row 1 product',{exact:true}).selectOption(pid);
 await order.getByLabel('Order row 1 quantity',{exact:true}).fill('12');
 await order.getByLabel('Order row 1 price',{exact:true}).fill('75');
 await order.getByRole('button',{name:'Send to Luna',exact:true}).click();
 await expect(page.getByRole('log')).toContainText('Received Purchase order draft revision');
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/payroll_pay|payroll_add_advance|create_purchase_order|record_expense/i.test(x))).toEqual([]);
});
test('synthetic browser: count transfer verifies a mocked open session and never adjusts inventory',async({page})=>{
 const {mutations,errors}=await setup(page);
 const countId='10000000-0000-4000-8000-000000000019';
 let counted=null;const writes=[];
 const respond=(route,data)=>route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify(data)});
 await page.route(url=>url.origin===DB&&url.pathname==='/rest/v1/stock_counts',route=>route.request().method()==='OPTIONS'?route.fulfill({status:204,headers:cors}):respond(route,route.request().headers().accept?.includes('vnd.pgrst.object')?{id:countId,status:'OPEN',count_number:'TEST-COUNT'}:[{id:countId,status:'OPEN',count_number:'TEST-COUNT'}]));
 await page.route(url=>url.origin===DB&&url.pathname==='/rest/v1/stock_count_items',route=>route.request().method()==='OPTIONS'?route.fulfill({status:204,headers:cors}):respond(route,[{id:'item',product_id:pid,expected_quantity:12,counted_quantity:counted}]));
 await page.route('**/rest/v1/rpc/set_stock_count_quantity',route=>{const data=route.request().postDataJSON();writes.push(data);counted=data.p_quantity;return respond(route,null);});
 await send(page,"let's do stock count");const sheet=page.getByLabel('Physical count draft sheet',{exact:true});
 await send(page,'count: 7 x Synthetic Bottle A');
 await expect(sheet.getByLabel('Count row 1 quantity',{exact:true})).toHaveValue('7');
 await sheet.getByRole('button',{name:'Review transfer to stock count',exact:true}).click();
 const confirm=page.getByRole('button',{name:'Confirm transfer to count session',exact:true});
 await expect(confirm).toBeEnabled();expect(writes).toHaveLength(0);
 page.once('dialog',d=>d.accept());await confirm.click();
 await expect(page.getByText('Transfer verified.',{exact:true})).toBeVisible();
 expect(writes).toEqual([{p_stock_count_id:countId,p_product_id:pid,p_quantity:7}]);
 await expect(confirm).toBeDisabled();expect(errors).toEqual([]);
 expect(mutations.filter(x=>/approve_stock_count|submit_stock_count|adjust_stock/i.test(x))).toEqual([]);
});
// Read the encrypted manifest only in the synthetic browser fixture. Wait for
// the specific revision to reach IndexedDB before simulating refresh.
async function savedLocalSheet(page,view){
 return page.evaluate(async view=>{
  const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('wineshoppos_purchase_drafts_v1');q.onsuccess=()=>resolve(q.result);q.onerror=reject;});
  try{
   const req=(store,key)=>new Promise((resolve,reject)=>{const s=db.transaction(store).objectStore(store),q=key?s.get(key):s.getAll();q.onsuccess=()=>resolve(q.result);q.onerror=reject;});
   if(!db.objectStoreNames.contains('purchase_drafts')||!db.objectStoreNames.contains('crypto_keys'))return null;
   const r=(await req('purchase_drafts')).find(x=>x.id.startsWith('saksh-sheet:')),key=(await req('crypto_keys','purchase-draft-aes-key'))?.key;
   if(!r||!key)return null;
   const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
   const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(r.iv)},key,bytes(r.cipher));
   const manifest=JSON.parse(new TextDecoder().decode(plain)).sakshRecovery;
   return {sheet:manifest.localSheets?.find(x=>x.view===view)?.sheet||null,activeView:manifest.activeView};
  }finally{db.close();}
 },view);
}
test('synthetic browser: billing and expenses recover across refresh with separate review guards',async({page})=>{
 await page.addInitScript(()=>{
  class RecognitionFixture{
   constructor(){this.processLocally=false;this.results=[];window.__recoverBillRecognizer=this;}
   static async available(){return 'available';}
   start(){this.started=true;this.onstart?.();}
   abort(){this.started=false;this.onend?.();}
   emit(text){const index=this.results.length,item=[{transcript:text}];item.isFinal=true;this.results.push(item);this.onresult?.({resultIndex:index,results:this.results});}
  }
  Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:RecognitionFixture});
 });
 const {mutations,errors,aiRequests}=await setup(page);
 await page.getByRole('button',{name:'Speak',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>!!window.__recoverBillRecognizer?.started)).toBe(true);
 await page.evaluate(()=>window.__recoverBillRecognizer.emit('bill for 3 Synthetic Bottle A'));
 const bill=page.getByLabel('Live billing draft',{exact:true});
 await expect(bill).toContainText('3 × Synthetic Bottle A');
 await expect.poll(async()=> (await savedLocalSheet(page,'billingRecovery'))?.sheet?.rows[0]?.quantity).toBe(3);
 await page.reload();
 await expect(bill).toContainText('3 × Synthetic Bottle A');
 await expect(bill.getByRole('button',{name:'Add to cart',exact:true})).toBeDisabled();
 await expect(bill.getByRole('button',{name:'I checked the recovered bill and previous sales',exact:true})).toBeVisible();
 await send(page,"let's add an expense");
 const form=page.locator('form.panel').filter({has:page.getByRole('heading',{name:'Record Expense',exact:true})});
 await expect(form).toBeVisible();
 await form.getByLabel('Category',{exact:true}).selectOption({label:'Rent'});
 await form.getByLabel('Amount',{exact:true}).fill('325.50');
 await form.getByLabel('Description',{exact:true}).fill('Synthetic recovery expense');
 await expect.poll(async()=>{const r=await savedLocalSheet(page,'expenseSheet');return r?.activeView==='expenses'?r.sheet?.rows[0]?.description:null;}).toBe('Synthetic recovery expense');
 await page.reload();
 await expect(form.getByLabel('Amount',{exact:true})).toHaveValue('325.50');
 await expect(form.getByLabel('Description',{exact:true})).toHaveValue('Synthetic recovery expense');
 await expect(form.getByRole('button',{name:'Record Expense',exact:true})).toBeDisabled();
 await expect(form.getByRole('button',{name:'I checked the recovered expense and history',exact:true})).toBeVisible();
 await send(page,'open billing');
 await expect(bill).toContainText('3 × Synthetic Bottle A');
 await expect(bill.getByRole('button',{name:'Add to cart',exact:true})).toBeDisabled();
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/record_expense|complete_sale|adjust_stock/i.test(x))).toEqual([]);
});
test('synthetic browser: interrupted expense queue recovers warning without replaying speech',async({page})=>{
 const {mutations,errors,aiRequests}=await setup(page);
 let release;const blocked=new Promise(resolve=>{release=resolve;});
 let hold=true;
 await page.route(url=>url.origin===DB&&url.pathname==='/rest/v1/expense_categories',async route=>{
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
  if(hold)await blocked;
  try{await route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify([{id:'10000000-0000-4000-8000-000000000009',name:'Rent',active:true}])});}catch{}
 });
 try{
  await send(page,"let's add an expense");
  const form=page.locator('form.panel').filter({has:page.getByRole('heading',{name:'Record Expense',exact:true})});
  await expect(form).toBeVisible();
  await send(page,'amount 789; description Unapplied synthetic speech');
  await expect(form).toContainText('Applying queued expense instructions');
  await expect.poll(async()=> (await savedLocalSheet(page,'expenseSheet'))?.sheet?.interruptedCommands).toBe(true);
  const saved=await savedLocalSheet(page,'expenseSheet');expect(JSON.stringify(saved)).not.toContain('Unapplied synthetic speech');
  await expect(form.getByRole('button',{name:'Record Expense',exact:true})).toBeDisabled();
  hold=false;await page.reload({waitUntil:'domcontentloaded'});release();
  await expect(form.getByText(/Some voice corrections were interrupted before saving/)).toBeVisible();
  await expect(form.getByLabel('Amount',{exact:true})).toHaveValue('');
  await expect(form.getByRole('button',{name:'Record Expense',exact:true})).toBeDisabled();
  expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
  expect(mutations.filter(x=>/record_expense|complete_sale|adjust_stock/i.test(x))).toEqual([]);
 }finally{release();}
});
test('synthetic browser: catalogue and count drafts recover with verification',async({page})=>{
 const {mutations,errors,aiRequests}=await setup(page);
 await send(page,'lets add products');
 const productSheet=page.getByLabel('Product entry sheet',{exact:true});
 await expect(productSheet).toBeVisible();
 await send(page,'add product: Synthetic Recovery Item; size: 650; purchase price: 100; MRP: 150; selling price: 145');
 await expect(productSheet.getByLabel('Product row 1 Product name',{exact:true})).toHaveValue('Synthetic Recovery Item');
 await expect.poll(async()=> (await savedLocalSheet(page,'productSheet'))?.sheet?.rows[0]?.sellingPrice).toBe('145');
 await page.reload();
 await expect(productSheet.getByLabel('Product row 1 Product name',{exact:true})).toHaveValue('Synthetic Recovery Item');
 await expect(productSheet.getByRole('button',{name:'I checked the unclear instruction',exact:true})).toBeVisible();
 await send(page,"let's do stock count");
 const count=page.getByLabel('Physical count draft sheet',{exact:true});
 await send(page,'count: 7 x Synthetic Bottle A');
 await expect(count.getByLabel('Count row 1 quantity',{exact:true})).toHaveValue('7');
 await expect.poll(async()=>{const r=await savedLocalSheet(page,'countSheet');return r?.activeView==='countSheet'?r.sheet?.rows[0]?.quantity:null;}).toBe('7');
 await page.reload();
 await expect(count.getByLabel('Count row 1 quantity',{exact:true})).toHaveValue('7');
 await expect(count.getByRole('button',{name:'Review transfer to stock count',exact:true})).toBeDisabled();
 await expect(count.getByRole('button',{name:'I verified the draft',exact:true})).toBeVisible();
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/bulk_create_products|stock_count|adjust_stock/i.test(x))).toEqual([]);
});
test('synthetic browser: payroll and purchase order draft fields recover after refresh',async({page})=>{
 const {mutations,errors,aiRequests}=await setup(page);
 await send(page,'draft payroll');
 const payroll=page.getByLabel('Payroll draft sheet',{exact:true});
 await payroll.getByLabel('Employee name',{exact:true}).fill('Synthetic recovery employee');
 await payroll.getByLabel('Advance amount',{exact:true}).fill('575');
 await expect.poll(async()=> (await savedLocalSheet(page,'payrollSheet'))?.sheet?.rows[0]?.amount).toBe('575');
 await page.reload();
 await expect(payroll.getByLabel('Employee name',{exact:true})).toHaveValue('Synthetic recovery employee');
 await expect(payroll.getByRole('button',{name:'Review in payroll',exact:true})).toBeDisabled();
 await send(page,'create purchase order');
 const order=page.getByLabel('Purchase order draft sheet',{exact:true});
 await order.getByLabel('Order row 1 product',{exact:true}).selectOption(pid);
 await order.getByLabel('Order row 1 quantity',{exact:true}).fill('12');
 await order.getByLabel('Order row 1 price',{exact:true}).fill('75');
 await expect.poll(async()=>{const r=await savedLocalSheet(page,'orderSheet');return r?.activeView==='orderSheet'?r.sheet?.rows[0]?.price:null;}).toBe('75');
 await page.reload();
 await expect(order.getByLabel('Order row 1 quantity',{exact:true})).toHaveValue('12');
 await expect(order.getByLabel('Order row 1 price',{exact:true})).toHaveValue('75');
 await expect(order.getByRole('button',{name:'Review in procurement',exact:true})).toBeDisabled();
 await expect(order.getByRole('button',{name:'I verified the draft',exact:true})).toBeVisible();
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/payroll_pay|payroll_add_advance|create_purchase_order/i.test(x))).toEqual([]);
});
test('synthetic browser: expense text corrections update the form locally without recording',async({page})=>{
 const {mutations,errors,aiRequests}=await setup(page);
 await send(page,"let's add an expense");
 const form=page.locator('form.panel').filter({has:page.getByRole('heading',{name:'Record Expense',exact:true})});
 await expect(form.getByLabel('Category',{exact:true}).locator('option').filter({hasText:'Rent'})).toHaveCount(1);
 await send(page,'category Rent; amount 500; payment method UPI; description Synthetic rent');
 await expect(form.getByLabel('Amount',{exact:true})).toHaveValue('500');
 await expect(form.getByLabel('Payment Method',{exact:true})).toHaveValue('UPI');
 await send(page,'no, make the amount 600');
 await expect(form.getByLabel('Amount',{exact:true})).toHaveValue('600');
 await send(page,'नाही, रक्कम ६५०; पेमेंट पद्धत रोख; तपशील दुकान क्रमांक ५');
 await expect(form.getByLabel('Amount',{exact:true})).toHaveValue('650');
 await expect(form.getByLabel('Payment Method',{exact:true})).toHaveValue('CASH');
 await expect(form.getByLabel('Description',{exact:true})).toHaveValue('दुकान क्रमांक ५');
 await send(page,'राशि ६००; भुगतान का तरीका यूपीआई');
 await expect(form.getByLabel('Amount',{exact:true})).toHaveValue('600');
 await expect(form.getByLabel('Payment Method',{exact:true})).toHaveValue('UPI');
 await send(page,'amount 800; category unknown');
 await expect(form.getByLabel('Amount',{exact:true})).toHaveValue('600');
 await expect(form.getByRole('button',{name:'Record Expense',exact:true})).toBeDisabled();
 await form.getByRole('button',{name:'I checked the unclear expense instruction',exact:true}).click();
 await form.getByRole('button',{name:'Send to Luna',exact:true}).click();
 await expect(page.getByRole('log')).toContainText('Received Expense form revision');
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/record_expense|complete_sale|adjust_stock/i.test(x))).toEqual([]);
});
test('synthetic browser: switch workspaces and retain independent edits',async({page})=>{
 const {mutations,errors,aiRequests}=await setup(page);
 await send(page,'new purchase');
 const purchase=page.getByLabel('Purchase draft sheet',{exact:true});
 await send(page,'supplier: Synthetic Supplier');
 await send(page,'invoice number: SWITCH-1');
 await send(page,'add five cases of Synthetic Bottle A, at 1200 per case');
 await expect(purchase.getByLabel('Row 1 Cases',{exact:true})).toHaveValue('5');
 await send(page,'show dashboard');
 await expect(purchase).not.toBeVisible();
 await send(page,'switch to product entry');
 const product=page.getByLabel('Product entry sheet',{exact:true});
 await expect(product).toBeVisible();
 await send(page,'add product: Synthetic Switch Item; size: 650; purchase price: 100; MRP: 150; selling price: 145');
 await send(page,'resume purchase draft');
 await expect(purchase.getByLabel('Row 1 Cases',{exact:true})).toHaveValue('5');
 await send(page,'no, make it seven');
 await expect(purchase.getByLabel('Row 1 Cases',{exact:true})).toHaveValue('7');
 await send(page,'resume product draft');
 await expect(product.getByLabel('Product row 1 Product name',{exact:true})).toHaveValue('Synthetic Switch Item');
 await expect(product.getByLabel('Product row 1 Selling price',{exact:true})).toHaveValue('145');
 await send(page,'खरेदीचा ड्राफ्ट उघडा');
 await expect(purchase.getByLabel('Row 1 Cases',{exact:true})).toHaveValue('7');
 await send(page,'product entry kholo');
 await expect(product.getByLabel('Product row 1 Selling price',{exact:true})).toHaveValue('145');
 await send(page,'return to billing');
 await expect(product).not.toBeVisible();
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/complete_sale|receive_stock|bulk_create_products|adjust_stock/i.test(x))).toEqual([]);
});
test('synthetic browser: one microphone session switches and corrects independent drafts',async({page})=>{
 await page.addInitScript(()=>{
  class RecognitionFixture{
   constructor(){this.processLocally=false;this.results=[];window.__switchRecognizer=this;}
   static async available(){return 'available';}
   start(){this.started=true;this.onstart?.();}
   abort(){this.started=false;this.onend?.();}
   emitBatch(texts){const resultIndex=this.results.length;for(const text of texts){const item=[{transcript:text}];item.isFinal=true;this.results.push(item);}this.onresult?.({resultIndex,results:this.results});}
  }
  Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:RecognitionFixture});
 });
 const {mutations,errors,aiRequests}=await setup(page);
 await page.getByRole('button',{name:'Speak',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>!!window.__switchRecognizer?.started)).toBe(true);
 await page.evaluate(()=>window.__switchRecognizer.emitBatch(['new purchase','supplier: Synthetic Supplier','add five cases of Synthetic Bottle A, at 1200 per case','switch to product entry','add product: Synthetic Voice Item; size: 650; purchase price: 100; MRP: 150; selling price: 145']));
 const product=page.getByLabel('Product entry sheet',{exact:true});
 await expect(product.getByLabel('Product row 1 Product name',{exact:true})).toHaveValue('Synthetic Voice Item');
 await page.evaluate(()=>window.__switchRecognizer.emitBatch(['resume purchase draft','no, make it seven']));
 const purchase=page.getByLabel('Purchase draft sheet',{exact:true});
 await expect(purchase.getByLabel('Row 1 Cases',{exact:true})).toHaveValue('7');
 await page.evaluate(()=>window.__switchRecognizer.emitBatch(['switch to payroll','employee: Synthetic Worker','amount: 500']));
 await expect(page.getByLabel('Payroll draft sheet',{exact:true}).getByLabel('Advance amount',{exact:true})).toHaveValue('500');
 await page.evaluate(()=>window.__switchRecognizer.emitBatch(['switch to stock count','count: 4 x Synthetic Bottle A']));
 await expect(page.getByLabel('Count row 1 quantity',{exact:true})).toHaveValue('4');
 await page.evaluate(()=>window.__switchRecognizer.emitBatch(['खर्चाचा फॉर्म उघडा','category Rent; amount 500; description Synthetic rent','no, make the amount 600','payment method UPI']));
 const expense=page.locator('form.panel').filter({has:page.getByRole('heading',{name:'Record Expense',exact:true})});
 await expect(expense.getByLabel('Amount',{exact:true})).toHaveValue('600');
 await expect(expense.getByLabel('Category',{exact:true})).toHaveValue('10000000-0000-4000-8000-000000000009');
 await expect(expense.getByLabel('Payment Method',{exact:true})).toHaveValue('UPI');
 await page.evaluate(()=>window.__switchRecognizer.emitBatch(['खरीद का ड्राफ्ट खोलो','no, make it eight']));
 await expect(purchase.getByLabel('Row 1 Cases',{exact:true})).toHaveValue('8');
 await page.evaluate(()=>window.__switchRecognizer.emitBatch(['product entry ughada','selling price: 146']));
 await expect(product.getByLabel('Product row 1 Selling price',{exact:true})).toHaveValue('146');
 await page.evaluate(()=>window.__switchRecognizer.emitBatch(['बिलिंगवर परत जा','bill for 2 Synthetic Bottle A','no, make it three']));
 await expect(page.getByLabel('Live billing draft',{exact:true})).toContainText('3 × Synthetic Bottle A');
 expect(await page.evaluate(()=>window.__switchRecognizer.started)).toBe(true);
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/complete_sale|receive_stock|bulk_create_products|adjust_stock|payroll_pay/i.test(x))).toEqual([]);
});
test('synthetic browser: natural payroll, order and count corrections are local and guarded',async({page})=>{
 const {mutations,errors,aiRequests}=await setup(page);
 await send(page,'draft payroll');
 const payroll=page.getByLabel('Payroll draft sheet',{exact:true});
 await send(page,'employee Synthetic Worker; amount 500; payment method UPI');
 await expect(payroll.getByLabel('Advance amount',{exact:true})).toHaveValue('500');
 await send(page,'no, make the amount 600');
 await expect(payroll.getByLabel('Advance amount',{exact:true})).toHaveValue('600');
 await send(page,'amount 800; method unknown');
 await expect(payroll.getByLabel('Advance amount',{exact:true})).toHaveValue('600');
 await expect(payroll.getByRole('button',{name:'Review in payroll',exact:true})).toBeDisabled();
 await send(page,'switch to purchase order');
 const order=page.getByLabel('Purchase order draft sheet',{exact:true});
 await send(page,'product Synthetic Bottle A; quantity twelve; unit price 75');
 await expect(order.getByLabel('Order row 1 quantity',{exact:true})).toHaveValue('12');
 await send(page,'no, row 1 quantity to 15');
 await expect(order.getByLabel('Order row 1 quantity',{exact:true})).toHaveValue('15');
 await send(page,'switch to stock count');
 const count=page.getByLabel('Physical count draft sheet',{exact:true});
 await send(page,'count five of Synthetic Bottle A');
 await expect(count.getByLabel('Count row 1 quantity',{exact:true})).toHaveValue('5');
 await send(page,'no, row 1 count to seven');
 await expect(count.getByLabel('Count row 1 quantity',{exact:true})).toHaveValue('7');
 await send(page,'no, make it nine');
 await expect(count.getByLabel('Count row 1 quantity',{exact:true})).toHaveValue('7');
 await expect(count.getByRole('button',{name:'Review transfer to stock count',exact:true})).toBeDisabled();
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/payroll_pay|create_purchase_order|stock_count|adjust_stock/i.test(x))).toEqual([]);
});
test('synthetic browser: explicit OpenRouter diagnostic excludes private history',async({page})=>{
 const {mutations,errors,aiRequests}=await setup(page);
 await page.getByRole('button',{name:'Luna settings',exact:true}).click();
 await page.getByRole('button',{name:'Test OpenRouter (free)',exact:true}).click();
 await expect(page.getByRole('log')).toContainText('Synthetic OpenRouter test: Synthetic connectivity confirmed.');
 expect(aiRequests).toHaveLength(1);expect(aiRequests[0].mode).toBe('smoke');expect(aiRequests[0].test_provider).toBe('openrouter');expect(aiRequests[0].history||[]).toEqual([]);expect(aiRequests[0].message).toBeUndefined();expect(errors).toEqual([]);
 expect(mutations.filter(x=>/complete_sale|adjust_stock|record_expense/i.test(x))).toEqual([]);
});
test('real DEV: one synthetic AI inference using dedicated test credentials',async({page})=>{
 const email=process.env.DEV_E2E_EMAIL,password=process.env.DEV_E2E_PASSWORD;
 test.skip(!email||!password,'Dedicated DEV test account secrets are missing.');
 // Explicitly restrict the browser to the DEV host. No recording of credentials or screen contents.
 await page.route('**/*',route=>{const u=new URL(route.request().url());return [WEB,DB].includes(u.origin)?route.continue():route.abort()});
 await page.goto(WEB+'/#/login');
 await page.getByLabel('Email').fill(email);await page.getByLabel('Password').fill(password);
 await page.getByRole('button',{name:'Login',exact:true}).click();
 await page.waitForURL(u=>u.hash!=='#/login',{timeout:20000});
 await page.goto(WEB+'/#/saksh');
 await expect(page.getByRole('heading',{name:'LUNA',exact:true})).toBeVisible({timeout:20000});
 const result=page.waitForResponse(r=>r.url()===DB+'/functions/v1/saksh-dev'&&r.request().method()==='POST');
 await page.getByRole('button',{name:'Luna settings',exact:true}).click();
 await page.getByRole('button',{name:'Test AI (synthetic)',exact:true}).click();
 const res=await result;expect(res.status()).toBe(200);
 const data=await res.json();expect(data.synthetic).toBe(true);expect(data.tools_called).toContain('get_sales_summary');expect(data.actions).toEqual([]);
 expect(data.answer).toMatch(/1[,\s]?234/);
});

test('real DEV: explicit OpenRouter Free inference with dedicated credentials',async({page})=>{
 const email=process.env.DEV_E2E_EMAIL,password=process.env.DEV_E2E_PASSWORD;
 test.skip(!email||!password,'Dedicated DEV test account secrets are missing.');
 // One explicitly selected free-provider request. No automatic fallback, screenshots,
 // traces, shop data sent to the model, or execution of a proposed action.
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  return [WEB,DB].includes(url.origin)?route.continue():route.abort();
 });
 await page.goto(WEB+'/#/login');
 await page.getByLabel('Email').fill(email);
 await page.getByLabel('Password').fill(password);
 await page.getByRole('button',{name:'Login',exact:true}).click();
 await page.waitForURL(u=>u.hash!=='#/login',{timeout:20000});
 await page.goto(WEB+'/#/saksh');
 await expect(page.getByRole('heading',{name:'LUNA',exact:true})).toBeVisible({timeout:20000});
 const result=page.waitForResponse(r=>r.url()===DB+'/functions/v1/saksh-dev'&&r.request().method()==='POST'&&r.request().postDataJSON()?.test_provider==='openrouter',{timeout:25000});
 await page.getByRole('button',{name:'Luna settings',exact:true}).click();
 await page.getByRole('button',{name:'Test OpenRouter (free)',exact:true}).click();
 const res=await result;
 // Assert sanitized response properties only; never print request headers or bodies.
 expect(res.status()).toBe(200);
 const data=await res.json();
 expect(data.synthetic).toBe(true);
 expect(data.provider).toBe('openrouter');
 expect(data.answered_by).toBe('openrouter/free');
 expect(data.answer).toBe('Synthetic connectivity confirmed.');
 expect(data.actions).toEqual([]);
 await expect(page.getByRole('log')).toContainText('Synthetic OpenRouter test: Synthetic connectivity confirmed.');
});

test('synthetic browser: shared short names can be created, refreshed and removed across devices',async({page,browser})=>{
 const sharedAliases=[{shop_id:shop,name:'fixture short',product_id:pid}];
 const second=await browser.newContext({serviceWorkers:'block'});
 try{
  await setup(page,{sharedAliases});
  await page.getByRole('button',{name:'Luna settings',exact:true}).click();
  await page.getByText('Billing short names',{exact:true}).click();
  await expect(page.getByText('fixture short → Synthetic Bottle A',{exact:true})).toBeVisible();
  const other=await second.newPage();
  const {errors,mutations}=await setup(other,{sharedAliases});
  await other.getByRole('button',{name:'Luna settings',exact:true}).click();
  await other.getByText('Billing short names',{exact:true}).click();
  await expect(other.getByText('fixture short → Synthetic Bottle A',{exact:true})).toBeVisible();
  await other.getByLabel('Billing short name',{exact:true}).fill('fixture new');
  await other.getByLabel('Short name default product',{exact:true}).selectOption(pid);
  await other.getByRole('button',{name:'Save short name',exact:true}).click();
  await expect(other.getByText('fixture new → Synthetic Bottle A',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Refresh shared short names',exact:true}).click();
  await expect(page.getByText('fixture new → Synthetic Bottle A',{exact:true})).toBeVisible();
  other.once('dialog',d=>d.accept());
  await other.getByRole('button',{name:'Remove short name fixture short',exact:true}).click();
  await expect(other.getByText('fixture short → Synthetic Bottle A',{exact:true})).toHaveCount(0);
  expect(sharedAliases).toEqual([{shop_id:shop,name:'fixture new',product_id:pid}]);
  await page.getByRole('button',{name:'Refresh shared short names',exact:true}).click();
  await expect(page.getByText('fixture short → Synthetic Bottle A',{exact:true})).toHaveCount(0);
  await expect(page.getByText('fixture new → Synthetic Bottle A',{exact:true})).toBeVisible();
  expect(errors).toEqual([]);expect(mutations).toEqual([]);
 }finally{await second.close();}
});
test('synthetic browser: risk-ranked count opens selected snapshot without inventory adjustment',async({page})=>{
 const {mutations,errors}=await setup(page);
 const countId='10000000-0000-4000-8000-000000000041',otherId='10000000-0000-4000-8000-000000000042';let created=false;
 const respond=(route,data)=>route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify(data)});
 await page.route('**/rest/v1/rpc/stock_count_risk_v1',route=>respond(route,[{product_id:pid,product_name:product.product_name,score:55,previous_variances:1,units_prior:10,units_recent:0,system_stock:12,stock_value:900},{product_id:otherId,product_name:'Other fixture',score:20,previous_variances:0,units_prior:0,units_recent:0,system_stock:12,stock_value:12000}]));
 const selections=[];
 await page.route('**/rest/v1/rpc/create_risk_stock_count_v1',route=>{selections.push(route.request().postDataJSON());created=true;return respond(route,countId);});
 await page.route(url=>url.origin===DB&&url.pathname==='/rest/v1/stock_counts',route=>respond(route,created?[{id:countId,status:'OPEN',count_number:'TEST-RISK',notes:'Risk-priority count: selected products only'}]:[]));
 await page.route(url=>url.origin===DB&&url.pathname==='/rest/v1/stock_count_items',route=>respond(route,created?[{id:'risk-item',product_id:pid,expected_quantity:12,counted_quantity:null}]:[]));
 await page.goto(WEB+'/#/inventory/count');
 const panel=page.getByLabel('Risk-based stock count',{exact:true});
 await expect(panel).toBeVisible();
 await panel.getByRole('button',{name:'Find products to verify'}).click();
 await expect(panel.getByLabel('Select Other fixture',{exact:true})).toBeChecked();
 await panel.getByLabel('Select Other fixture',{exact:true}).uncheck();
 page.once('dialog',d=>d.accept());
 await panel.getByRole('button',{name:'Start selected count (1)',exact:true}).click();
 await expect(panel).toContainText('Targeted session:');
 expect(selections).toEqual([{p_product_ids:[pid]}]);
 await expect(page.getByRole('button',{name:'Mark Unseen = 0',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'Submit Count',exact:true}).click();
 await expect(page.getByText('Some products have not been counted. Enter actual quantities, including explicit zero for physically absent products.',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Uncounted only (1)',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(page.getByLabel('Actual count for Synthetic Bottle A',{exact:true})).toHaveValue('');
 expect(mutations.filter(x=>/approve_stock_count|submit_stock_count|adjust_stock/i.test(x))).toEqual([]);
 expect(errors).toEqual([]);
});

test('synthetic browser: SAKSH opens existing risk count from text and local voice without creating a count',async({page})=>{
 await page.addInitScript(()=>{
  class RiskSpeech{constructor(){this.processLocally=false;this.results=[];window.__riskRecognizer=this;}static async available(){return 'available';}start(){this.onstart?.();}abort(){this.onend?.();}emit(text){const i=this.results.length,item=[{transcript:text}];item.isFinal=true;this.results.push(item);this.onresult?.({resultIndex:i,results:this.results});}}
  Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:RiskSpeech});
 });
 const {mutations,errors,aiRequests}=await setup(page);
 const queries=[];
 await page.route('**/rest/v1/rpc/stock_count_risk_v1',route=>{queries.push(route.request().postDataJSON());return route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify([{product_id:pid,product_name:product.product_name,score:55,previous_variances:1,units_prior:10,units_recent:0,system_stock:12,stock_value:900}])});});
 await send(page,'Which products should I count today?');
 const panel=page.getByLabel('Risk-based stock count',{exact:true});
 await expect(panel.getByLabel('Select Synthetic Bottle A',{exact:true})).toBeChecked();
 await expect(panel.getByRole('button',{name:'Start selected count (1)',exact:true})).toBeEnabled();
 expect(queries).toEqual([{p_limit:20}]);
 await page.getByRole('button',{name:'Return to chat',exact:true}).click();
 await page.getByRole('button',{name:'Speak',exact:true}).click();
 await expect(page.getByText('Listening · live corrections enabled',{exact:true})).toBeVisible();
 await page.evaluate(()=>window.__riskRecognizer.emit('Start counting the top 10 risky products'));
 await expect(panel.getByLabel('Select Synthetic Bottle A',{exact:true})).toBeChecked();
 expect(queries).toEqual([{p_limit:20},{p_limit:20}]);
 await page.getByRole('button',{name:'Return to chat',exact:true}).click();
 await send(page,'टॉप ३० जोखिम वाले प्रोडक्ट दिखाओ');
 await expect(panel.getByLabel('Select Synthetic Bottle A',{exact:true})).toBeChecked();
 expect(queries).toEqual([{p_limit:20},{p_limit:20},{p_limit:30}]);
 await page.getByRole('button',{name:'Return to chat',exact:true}).click();
 await send(page,'पाच जोखमीचे प्रोडक्ट दाखवा');
 await expect(panel.getByLabel('Select Synthetic Bottle A',{exact:true})).toBeChecked();
 expect(queries).toEqual([{p_limit:20},{p_limit:20},{p_limit:30},{p_limit:20}]);
 expect(aiRequests).toHaveLength(0);
 expect(mutations.filter(x=>/create_risk_stock_count|create_stock_count|approve_stock_count|submit_stock_count|adjust_stock/i.test(x))).toEqual([]);
 expect(errors).toEqual([]);
});

test('synthetic browser: compound billing preserves conjunctions in catalogue names',async({page})=>{
 await page.addInitScript(()=>{
  class RecognitionFixture{
   constructor(){this.processLocally=false;this.results=[];window.__conjunctionRecognizer=this;}
   static async available(){return 'available';}
   start(){this.started=true;this.onstart?.();}
   abort(){this.started=false;this.onend?.();}
   emit(text){const index=this.results.length,item=[{transcript:text}];item.isFinal=true;this.results.push(item);this.onresult?.({resultIndex:index,results:this.results});}
  }
  Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:RecognitionFixture});
 });
 const special={...product,id:'10000000-0000-4000-8000-000000000077',product_name:'Synthetic Black and White',sku:'TEST-BW',barcode:'8901234567899'};
 const {mutations,errors,aiRequests}=await setup(page,{catalog:[product,special]});
 await send(page,'return to billing');
 await page.getByRole('button',{name:'Speak',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>!!window.__conjunctionRecognizer?.started)).toBe(true);
 await page.evaluate(()=>window.__conjunctionRecognizer.emit('two Synthetic Black and White'));
 const draft=page.getByLabel('Live billing draft',{exact:true});
 await expect(draft).toContainText('2 × Synthetic Black and White');
 await page.evaluate(()=>window.__conjunctionRecognizer.emit('add one Synthetic Bottle A and no three Synthetic Black and White'));
 await expect(draft).toContainText('3 × Synthetic Black and White');
 await expect(draft).toContainText('1 × Synthetic Bottle A');
 await page.evaluate(()=>window.__conjunctionRecognizer.emit('remove one Synthetic Bottle A and add 999 Synthetic Black and White'));
 await expect(draft).toContainText('3 × Synthetic Black and White');
 await expect(draft).toContainText('1 × Synthetic Bottle A');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeDisabled();
 await draft.getByRole('button',{name:'Keep previous draft',exact:true}).click();
 await expect(draft.getByLabel('Bill row 1 quantity',{exact:true})).toBeEnabled();
 await expect(draft).toContainText('3 × Synthetic Black and White');
 await expect(draft).toContainText('1 × Synthetic Bottle A');
 await draft.getByLabel('Bill row 1 quantity',{exact:true}).fill('2');
 await expect(draft).toContainText('2 × Synthetic Black and White');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeEnabled();
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/complete_sale|adjust_stock|record_expense/i.test(x))).toEqual([]);
});

test('synthetic browser: rejected live bill retains editable quantities and allows one corrected retry',async({page})=>{
 await page.addInitScript(()=>{
  class RecognitionFixture{
   constructor(){this.processLocally=false;this.results=[];window.__retryBillRecognizer=this;}
   static async available(){return 'available';}
   start(){this.started=true;this.onstart?.();}
   abort(){this.started=false;this.onend?.();}
   emit(text){const index=this.results.length,item=[{transcript:text}];item.isFinal=true;this.results.push(item);this.onresult?.({resultIndex:index,results:this.results});}
  }
  Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:RecognitionFixture});
 });
 const {mutations,errors,aiRequests}=await setup(page);
 await send(page,'return to billing');
 await page.getByRole('button',{name:'Speak',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>!!window.__retryBillRecognizer?.started)).toBe(true);
 await page.evaluate(()=>window.__retryBillRecognizer.emit('bill for 13 Synthetic Bottle A'));
 const draft=page.getByLabel('Live billing draft',{exact:true});
 await expect(draft).toContainText('13 × Synthetic Bottle A');
 await draft.getByRole('button',{name:'Add to cart',exact:true}).click();
 await expect(draft).toContainText('Insufficient stock');
 await expect(draft.getByLabel('Bill row 1 quantity',{exact:true})).toHaveValue('13');
 await expect(page.getByRole('button',{name:'Review & add to cart',exact:true})).toHaveCount(0);
 await draft.getByLabel('Bill row 1 quantity',{exact:true}).fill('3');
 await expect(draft).toContainText('3 × Synthetic Bottle A');
 await draft.getByRole('button',{name:'Add to cart',exact:true}).click();
 await expect(page.getByRole('log')).toContainText(/Added to cart|Draft added to the existing cart/);
 await expect(draft).toHaveCount(0);
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/complete_sale|adjust_stock|record_expense/i.test(x))).toEqual([]);
});

test('synthetic browser: cancelled live bill cannot revive from a stale encrypted snapshot',async({page})=>{
 await page.addInitScript(()=>{
  class RecognitionFixture{
   constructor(){this.processLocally=false;this.results=[];window.__cancelBillRecognizer=this;}
   static async available(){return 'available';}
   start(){this.started=true;this.onstart?.();}
   abort(){this.started=false;this.onend?.();}
   emit(text){const index=this.results.length,item=[{transcript:text}];item.isFinal=true;this.results.push(item);this.onresult?.({resultIndex:index,results:this.results});}
  }
  Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:RecognitionFixture});
 });
 const {mutations,errors,aiRequests}=await setup(page);
 await send(page,'return to billing');
 await page.getByRole('button',{name:'Speak',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>!!window.__cancelBillRecognizer?.started)).toBe(true);
 await page.evaluate(()=>window.__cancelBillRecognizer.emit('bill for 4 Synthetic Bottle A'));
 const draft=page.getByLabel('Live billing draft',{exact:true});
 await expect(draft).toContainText('4 × Synthetic Bottle A');
 await expect.poll(async()=> (await savedLocalSheet(page,'billingRecovery'))?.sheet?.rows[0]?.quantity).toBe(4);
 const oldId=(await savedLocalSheet(page,'billingRecovery')).sheet.id;
 const oldRecord=await page.evaluate(async()=>{
  const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('wineshoppos_purchase_drafts_v1');q.onsuccess=()=>resolve(q.result);q.onerror=reject;});
  try{return await new Promise((resolve,reject)=>{const q=db.transaction('purchase_drafts').objectStore('purchase_drafts').getAll();q.onsuccess=()=>resolve(q.result.find(r=>r.id.startsWith('saksh-sheet:')));q.onerror=reject;});}finally{db.close();}
 });
 await page.evaluate(()=>window.__cancelBillRecognizer.emit('cancel draft'));
 await expect(draft).toHaveCount(0);
 await expect.poll(()=>page.evaluate(id=>Object.keys(sessionStorage).filter(k=>k.endsWith(':retired')).some(k=>JSON.parse(sessionStorage.getItem(k)).some(x=>x.id===id)),oldId)).toBe(true);
 await page.evaluate(()=>window.__cancelBillRecognizer.emit('bill for 2 Synthetic Bottle A'));
 await expect(draft).toContainText('2 × Synthetic Bottle A');
 await expect.poll(async()=> (await savedLocalSheet(page,'billingRecovery'))?.sheet?.rows[0]?.quantity).toBe(2);
 expect((await savedLocalSheet(page,'billingRecovery')).sheet.id).not.toBe(oldId);
 await draft.getByRole('button',{name:'Discard draft',exact:true}).click();
 await expect(draft).toHaveCount(0);
 await expect.poll(async()=> (await savedLocalSheet(page,'billingRecovery'))?.sheet||null).toBe(null);
 await page.evaluate(async record=>{
  const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('wineshoppos_purchase_drafts_v1');q.onsuccess=()=>resolve(q.result);q.onerror=reject;});
  try{await new Promise((resolve,reject)=>{const tx=db.transaction('purchase_drafts','readwrite');tx.objectStore('purchase_drafts').put(record);tx.oncomplete=resolve;tx.onerror=reject;});}finally{db.close();}
 },oldRecord);
 await page.reload();
 await expect(page.locator('.saksh-input')).toHaveAttribute('data-purchase-recovery-ready','yes');
 await send(page,'return to billing');
 await expect(draft).toHaveCount(0);
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/complete_sale|adjust_stock|record_expense/i.test(x))).toEqual([]);
});

test('synthetic browser: compact receiving preserves spreadsheet and guides blocked purchase',async({page})=>{
 const {mutations,errors,aiRequests}=await setup(page);
 await send(page,'new purchase');
 await send(page,'supplier: Synthetic Supplier');
 await send(page,'invoice number: COMPACT-REVIEW-1');
 await send(page,'invoice date: 2026-12-21');
 await send(page,'add five cases of Synthetic Bottle A, at 1200 per case');
 await page.getByLabel('Purchase draft sheet',{exact:true}).getByRole('button',{name:'Review receiving',exact:true}).click();
 const table=page.locator('.purchase-receiving-table');
 await expect(table.getByRole('columnheader',{name:'Cases',exact:true})).toBeVisible();
 await expect(table.getByRole('columnheader',{name:'Barcode',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Show full spreadsheet',exact:true}).click();
 await expect(table.getByRole('columnheader',{name:'Barcode',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Show compact view',exact:true}).click();
 await page.getByRole('button',{name:'Fix next required step',exact:true}).click();
 await expect(table.getByRole('columnheader',{name:'Barcode',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Approve & Receive Stock',exact:true})).toBeDisabled();
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/receive_stock|purchase_receive|complete_sale|adjust_stock/i.test(x))).toEqual([]);
});
test('synthetic browser: optional expense reference stays editable and preserves input',async({page})=>{
 const {mutations,errors,aiRequests}=await setup(page);
 await send(page,"let's add an expense");
 const form=page.locator('form.panel').filter({has:page.getByRole('heading',{name:'Record Expense',exact:true})});
 await expect(form.getByLabel('Category',{exact:true})).toBeVisible();
 await expect(form.getByLabel('Reference',{exact:true})).not.toBeVisible();
 await form.getByText('Payment reference (optional)',{exact:true}).click();
 await form.getByLabel('Reference',{exact:true}).fill('SYNTH-REF');
 await form.getByText('Payment reference (optional)',{exact:true}).click();
 await form.getByText('Payment reference (optional)',{exact:true}).click();
 await expect(form.getByLabel('Reference',{exact:true})).toHaveValue('SYNTH-REF');
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/record_expense|void_expense/i.test(x))).toEqual([]);
});

test('synthetic browser: purchase draft optional batch fields expand without losing entered data',async({page})=>{
 const {errors,mutations,aiRequests}=await setup(page);
 await send(page,'new purchase');
 await send(page,'add five cases of Synthetic Bottle A, at 1200 per case');
 const sheet=page.getByLabel('Purchase draft sheet',{exact:true});
 await expect(sheet.getByLabel('Row 1 Cases',{exact:true})).toHaveValue('5');
 await expect(sheet.getByLabel('Row 1 Batch',{exact:true})).toHaveCount(0);
 await sheet.getByRole('button',{name:'Show batch and expiry',exact:true}).click();
 await sheet.getByLabel('Row 1 Batch',{exact:true}).fill('SYN-BATCH');
 await expect(sheet.getByLabel('Row 1 Cases',{exact:true})).toHaveValue('5');
 await expect(sheet.getByLabel('Row 1 Batch',{exact:true})).toHaveValue('SYN-BATCH');
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/receive_stock|purchase_receive|complete_sale|adjust_stock/i.test(x))).toEqual([]);
});


test('synthetic browser: optional concierge settings and safe invalid local asset fallback',async({page})=>{
 test.skip(process.env.E2E_CONCIERGE_PREVIEW!=='true','Only the explicitly enabled DEV release exposes this preview.');
 const {mutations,errors,aiRequests}=await setup(page);
 await expect(page.getByTestId('saksh-concierge')).toHaveCount(0);
 await page.getByRole('button',{name:'Luna settings',exact:true}).click();
 await page.getByText('Wine Concierge (experimental)',{exact:true}).click();
 await page.getByLabel('Local concierge model').setInputFiles({name:'invalid.glb',mimeType:'model/gltf-binary',buffer:Buffer.from('invalid local fixture')});
 await expect(page.getByTestId('saksh-concierge')).toContainText('Preview unavailable');
 await page.getByLabel('Show Wine Concierge on home page').uncheck();
 await expect(page.getByTestId('saksh-concierge')).toHaveCount(0);
 await expect(page.getByLabel('Luna command',{exact:true})).toBeVisible();
 expect(mutations).toEqual([]);expect(aiRequests).toEqual([]);expect(errors).toEqual([]);
});


test('synthetic browser: Luna built-in Black Cat concierge loads automatically on home',async({page})=>{
 test.skip(process.env.E2E_CONCIERGE_PREVIEW!=='true','DEV concierge only.');
 await page.emulateMedia({reducedMotion:'reduce'});
 const asset=page.waitForResponse(r=>r.url()===WEB+'/saksh-assets/concierge-cat-v2.glb'&&r.ok());
 const {mutations,errors,aiRequests}=await setup(page,{autoConcierge:true});
 await asset;
 const view=page.getByTestId('saksh-concierge');
 await expect(view.locator('canvas')).toBeVisible({timeout:30000});
 await expect(view).toContainText('Ready · reduced motion',{timeout:30000});
 await expect(view.locator('[data-avatar="luna-black-cat"]')).toHaveCount(1);
 await expect(page.getByLabel('Luna command',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Luna settings',exact:true}).click();
 await page.getByText('Wine Concierge (experimental)',{exact:true}).click();
 await expect(page.getByLabel('Show Wine Concierge on home page')).toBeChecked();
 await page.getByLabel('Show Wine Concierge on home page').uncheck();
 await expect(view).toHaveCount(0);
 expect(mutations).toEqual([]);expect(aiRequests).toEqual([]);expect(errors).toEqual([]);
});


test('synthetic browser: QA DEV strip never overlaps the normal and Luna mode switch',async({page})=>{
 const {mutations,errors,aiRequests}=await setup(page);
 const badge=page.locator('[data-environment-badge="QA-DEV-V5"]');
 async function check(name){
  const button=page.getByRole('button',{name,exact:true});
  await expect(badge).toBeVisible();await expect(button).toBeVisible();
  expect(await badge.evaluate(e=>getComputedStyle(e).position)).toBe('static');
  const bb=await badge.boundingBox(),tb=await button.boundingBox();
  expect(bb&&tb).toBeTruthy();
  expect(bb.y+bb.height).toBeLessThanOrEqual(tb.y+1);
  await button.click({trial:true});
  return button;
 }
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  await page.setViewportSize(viewport);await page.evaluate(()=>window.scrollTo(0,0));
  await (await check('Normal app')).click();
  await expect(page).toHaveURL(url=>url.hash.startsWith('#/owner'));
  await (await check('Luna AI')).click();
  await expect(page.getByRole('heading',{name:'LUNA',exact:true})).toBeVisible();
 }
 expect(mutations).toEqual([]);expect(aiRequests).toEqual([]);expect(errors).toEqual([]);
});


test('synthetic browser: Luna runway moves across the stage and reaches the fashion stance',async({page})=>{
 test.skip(process.env.E2E_CONCIERGE_PREVIEW!=='true','DEV concierge only.');
 await page.setViewportSize({width:1280,height:800});
 await page.emulateMedia({reducedMotion:'no-preference'});
 const {mutations,errors,aiRequests}=await setup(page,{autoConcierge:true});
 const view=page.getByTestId('saksh-concierge');
 await expect(view.locator('canvas')).toBeVisible({timeout:30000});
 await expect(view.locator('[data-runway-distance]')).toHaveCount(1);
 await expect(page.getByTestId('saksh-ink-background')).toHaveCount(0);
 const progress=view.locator('[data-runway-progress]');
 await expect.poll(async()=>Number(await progress.getAttribute('data-runway-progress')),{timeout:20000}).toBeGreaterThan(.25);
 await expect.poll(async()=>Number(await progress.getAttribute('data-runway-progress')),{timeout:20000}).toBeGreaterThan(.95);
 await expect(view).toContainText('Fashion pose',{timeout:15000});
 expect(Number(await progress.getAttribute('data-runway-remaining'))).toBeLessThan(.01);
 await view.screenshot({path:'test-results/luna-fashion-pose.png'});
 await expect(view).toContainText('Ready',{timeout:30000});
 await view.screenshot({path:'test-results/luna-final-stance.png'});
 await expect(view.locator('[data-avatar="luna-black-cat"]')).toHaveCount(1);
 expect(mutations).toEqual([]);expect(aiRequests).toEqual([]);expect(errors).toEqual([]);
});


test('synthetic browser: login clearly identifies DEV and demo entry',async({page})=>{
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin===WEB&&['GET','HEAD'].includes(req.method()))return route.continue();
  return route.abort();
 });
 await page.goto(WEB+'/?utm_source=chatgpt.com#/saksh');
 await expect(page.getByTestId('login-environment')).toHaveText('QA / DEV · NOT PROD',{timeout:20000});
 await page.goto(WEB+'/#/login?mode=demo');
 await expect(page.getByTestId('login-environment')).toHaveText('QA / DEV · NOT PROD');
 await expect(page.getByText('DEMO LOGIN',{exact:true})).toBeVisible();
 await expect(page.getByText('Sign in to the DEV demo account.',{exact:false})).toBeVisible();
});


test('synthetic browser: compact trial banner dismisses and stays hidden on refresh',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 const end=new Date(Date.now()+36*3600000).toISOString();
 const {mutations,errors,aiRequests}=await setup(page,{saasContext:{allowed:true,mode:'LIVE',plan_code:'PRO',subscription_status:'TRIALING',expires_at:end}});
 const trial=page.getByTestId('trial-banner');await expect(trial).toContainText('2 days left');
 await expect(page.getByRole('dialog',{name:/subscription expires/i})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Normal app',exact:true})).toBeVisible();
 const dismiss=trial.getByRole('button',{name:'Dismiss trial banner'});await expect(dismiss).toBeVisible();const hit=await dismiss.evaluate(el=>{const b=el.getBoundingClientRect();return b.height>=44&&el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))});expect(hit).toBe(true);await dismiss.click();await expect(trial).toHaveCount(0);
 await page.reload();await expect(page.getByLabel('Luna command')).toBeVisible();await expect(trial).toHaveCount(0);
 expect(mutations).toEqual([]);expect(errors).toEqual([]);expect(aiRequests).toEqual([]);
});

test('synthetic browser: mobile normal navigation, stock cards and bill shortcut fit',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 const {mutations,errors,aiRequests}=await setup(page);
 async function fit(locator){await expect(locator).toBeVisible();const box=await locator.boundingBox();expect(box.x).toBeGreaterThanOrEqual(-1);expect(box.x+box.width).toBeLessThanOrEqual(391);}
 await fit(page.getByLabel('Luna command'));await fit(page.getByRole('button',{name:'Normal app',exact:true}));
 await page.getByRole('button',{name:'Normal app',exact:true}).click();
 await page.getByRole('button',{name:'Toggle navigation'}).click();
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Stock',exact:true}).click();
 await fit(page.locator('.wsp-stock-cards').getByRole('article').first());
 await expect(page.locator('.wsp-stock-desktop-table')).toBeHidden();
 await page.getByRole('button',{name:'Toggle navigation'}).click();
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Sell',exact:true}).click();
 await fit(page.getByLabel('Scan barcode or search products'));
 const bill=page.getByRole('button',{name:/^View bill/});await fit(bill);await bill.click();
 await expect(page.locator('.pos-v5h-cart-panel')).toBeVisible();
 expect(mutations).toEqual([]);expect(aiRequests).toEqual([]);expect(errors).toEqual([]);
});

test('synthetic browser: fixed 500 ml bottle size cutoff and typo suggestions use actual catalogue volumes',async({page})=>{
 await page.addInitScript(()=>{
  class RecognitionFixture{
   constructor(){this.processLocally=false;this.results=[];window.__sizeRecognizer=this;}
   static async available(){return 'available';}
   start(){this.started=true;this.onstart?.();}
   abort(){this.started=false;this.onend?.();}
   emit(text){const resultIndex=this.results.length,item=[{transcript:text}];item.isFinal=true;this.results.push(item);this.onresult?.({resultIndex,results:this.results});}
  }
  Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:RecognitionFixture});
 });
 const small={...product,product_name:'Budweiser Magnum Bottle',size_ml:330,sku:'MAGNUM-330',barcode:'8900000000330',selling_price:100,mrp:100};
 const large={...small,id:'10000000-0000-4000-8000-000000000079',size_ml:500,sku:'MAGNUM-500',barcode:'8900000000500',selling_price:180,mrp:180};
 const {mutations,errors,aiRequests}=await setup(page,{catalog:[large,small]});
 await send(page,'return to billing');
 await page.getByRole('button',{name:'Speak',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>!!window.__sizeRecognizer?.started)).toBe(true);
 const draft=page.getByLabel('Live billing draft',{exact:true});
 await page.evaluate(()=>window.__sizeRecognizer.emit('two choti Magnum and one badi Magnum'));
 await expect(draft).toContainText('2 × Budweiser Magnum Bottle');
 await expect(draft).toContainText('1 × Budweiser Magnum Bottle');
 await expect(draft).toContainText('330 ml');
 await expect(draft).toContainText('500 ml');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeEnabled();
 await page.evaluate(()=>window.__sizeRecognizer.emit('no three choti Magnum'));
 await expect(draft.getByLabel('Bill row 1 quantity',{exact:true})).toHaveValue('3');
 await page.evaluate(()=>window.__sizeRecognizer.emit('bill for two Magnum 500ml'));
 await expect(draft).toContainText('500 ml');
 await expect(draft).not.toContainText('330 ml');
 await page.evaluate(()=>window.__sizeRecognizer.emit('bill for two small mganum'));
 const picker=draft.getByLabel('Choose catalogue product for row 1',{exact:true});
 const options=picker.locator('optgroup[label="Possible pronunciation matches — verify"] option');
 await expect(options).toHaveCount(1);
 await expect(options).toContainText('330 ml');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeDisabled();
 await picker.selectOption(small.barcode);
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeEnabled();
 await page.evaluate(()=>window.__sizeRecognizer.emit('bill for two Magnum'));
 await expect(draft).toContainText('500 ml');
 await expect(draft).not.toContainText('330 ml');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeEnabled();
 await page.evaluate(()=>window.__sizeRecognizer.emit('bill for two Magnum 330'));
 await expect(draft).toContainText('330 ml');
 await expect(draft).not.toContainText('500 ml');
 await page.evaluate(()=>window.__sizeRecognizer.emit('bill for two Magnum 500'));
 await expect(draft).toContainText('500 ml');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeEnabled();
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/complete_sale|adjust_stock|record_expense/i.test(x))).toEqual([]);
});

test('synthetic browser: same-name bottle default preserves a separate 500 ml can',async({page})=>{
 await page.addInitScript(()=>{
  class RecognitionFixture{
   constructor(){this.processLocally=false;this.results=[];window.__sizeRecognizer=this;}
   static async available(){return 'available';}
   start(){this.started=true;this.onstart?.();}
   abort(){this.started=false;this.onend?.();}
   emit(text){const resultIndex=this.results.length,item=[{transcript:text}];item.isFinal=true;this.results.push(item);this.onresult?.({resultIndex,results:this.results});}
  }
  Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:RecognitionFixture});
 });
 const small={...product,product_name:'Budweiser Magnum Strong Beer',size_ml:330,sku:'MAGNUM-330',barcode:'8900000000330',selling_price:100,mrp:100};
 const large={...small,id:'10000000-0000-4000-8000-000000000079',size_ml:650,sku:'MAGNUM-650',barcode:'8900000000650',selling_price:180,mrp:180};
 const can={...small,id:'10000000-0000-4000-8000-000000000080',product_name:'Budweiser Magnum Strong Beer Can',size_ml:500,sku:'MAGNUM-CAN',barcode:'8900000000500'};
 const {mutations,errors,aiRequests}=await setup(page,{catalog:[large,small,can]});
 await send(page,'return to billing');
 await page.getByRole('button',{name:'Speak',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>!!window.__sizeRecognizer?.started)).toBe(true);
 const draft=page.getByLabel('Live billing draft',{exact:true});
 await page.evaluate(()=>window.__sizeRecognizer.emit('two Magnum and one Magnum 500 and two lahan Magnum'));
 await expect(draft).toContainText('650 ml');
 await expect(draft).toContainText('330 ml');
 await expect(draft).toContainText('500 ml');
 await expect(draft).toContainText('1 × Budweiser Magnum Strong Beer Can');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeEnabled();
 await page.evaluate(()=>window.__sizeRecognizer.emit('no three Magnum'));
 await expect(draft.getByLabel('Bill row 1 quantity',{exact:true})).toHaveValue('3');
 await expect(draft.getByLabel('Bill row 2 quantity',{exact:true})).toHaveValue('1');
 await expect(draft.getByLabel('Bill row 3 quantity',{exact:true})).toHaveValue('2');
 await page.evaluate(()=>window.__sizeRecognizer.emit('bill for two small mganum'));
 const picker=draft.getByLabel('Choose catalogue product for row 1',{exact:true});
 const options=picker.locator('optgroup[label="Possible pronunciation matches — verify"] option');
 await expect(options).toHaveCount(1);
 await expect(options).toContainText('330 ml');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeDisabled();
 await picker.selectOption(small.barcode);
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeEnabled();
 await page.evaluate(()=>window.__sizeRecognizer.emit('bill for two Magnum 500'));
 await expect(draft).toContainText('500 ml');
 await expect(draft).toContainText('2 × Budweiser Magnum Strong Beer Can');
 await expect(draft).not.toContainText('650 ml');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeEnabled();
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/complete_sale|adjust_stock|record_expense/i.test(x))).toEqual([]);
});


test('synthetic browser: Luna suggestions adapt after normal stock work',async({page})=>{
 const {mutations,errors,aiRequests}=await setup(page);
 await page.getByRole('button',{name:'Normal app',exact:true}).click();
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Stock',exact:true}).click();
 await expect(page).toHaveURL(/#\/inventory(?:\?|$)/);
 await expect(page.getByRole('heading',{name:'Inventory & Product Stock',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Luna AI',exact:true}).click();
 await expect(page).toHaveURL(/#\/saksh$/);
 const countPrompt=page.locator('.saksh-suggestions').getByRole('button',{name:'Start a stock count',exact:true});
 await expect(countPrompt).toBeVisible();
 await page.reload();
 await expect(countPrompt).toBeVisible();
 expect(aiRequests).toEqual([]);expect(mutations).toEqual([]);expect(errors).toEqual([]);
});


test('synthetic browser: original ink home restored for former brewery users with no avatar requests',async({page})=>{
 await page.addInitScript(()=>{if(!sessionStorage.getItem('restored-home-fixture')){localStorage.setItem('luna-home-background-v2','brewery');localStorage.setItem('saksh_concierge_auto_v1','on');sessionStorage.setItem('restored-home-fixture','1');}});
 const media=[];page.on('request',req=>{if(/concierge-cat|luna-brewery|\.glb(?:\?|$)/i.test(req.url()))media.push(req.url());});
 const {mutations,errors,aiRequests}=await setup(page,{autoConcierge:true});
 const ink=page.getByTestId('saksh-ink-background');await expect(ink).toBeVisible();
 await expect(page.getByTestId('luna-brewery-background')).toHaveCount(0);
 await expect(page.getByTestId('saksh-concierge')).toHaveCount(0);
 await page.screenshot({path:'test-results/luna-original-desktop.png'});
 await page.setViewportSize({width:390,height:844});await expect(ink).toBeVisible();
 await expect(page.getByLabel('Luna command',{exact:true})).toBeVisible();await page.screenshot({path:'test-results/luna-original-mobile.png'});
 await page.getByRole('button',{name:'Luna settings',exact:true}).click();
 await expect(page.getByText('Wine Concierge (experimental)',{exact:true})).toHaveCount(0);
 await expect(page.getByLabel('Home background',{exact:true}).locator('option[value="brewery"]')).toHaveCount(0);
 await page.getByLabel('Home background',{exact:true}).selectOption('none');await expect(ink).toHaveCount(0);await page.reload();await expect(ink).toHaveCount(0);
 await page.getByRole('button',{name:'Luna settings',exact:true}).click();await page.getByLabel('Home background',{exact:true}).selectOption('ink');await page.keyboard.press('Escape');await expect(ink).toBeVisible();
 await send(page,'open billing');await expect(ink).toHaveCount(0);
 expect(media).toEqual([]);expect(mutations).toEqual([]);expect(aiRequests).toEqual([]);expect(errors).toEqual([]);
});

test('synthetic browser: local microphone hints, reuse, split speech, wake filtering and language switching',async({page})=>{
 await page.addInitScript(()=>{
   window.__audioFixture={acquisitions:0,stopped:0,recognizers:[],track:null};
   class FixtureTrack extends EventTarget{
     constructor(){super();this.readyState='live';this.kind='audio';this.enabled=true;this.muted=false;this.label='USB fixture mic';}
     getSettings(){return {noiseSuppression:true,autoGainControl:true,echoCancellation:true};}
     stop(){if(this.readyState==='live'){this.readyState='ended';window.__audioFixture.stopped++;}}
     disconnect(){this.readyState='ended';this.dispatchEvent(new Event('ended'));}
   }
   Object.defineProperty(navigator.mediaDevices,'enumerateDevices',{configurable:true,value:async()=>[{kind:'audioinput',deviceId:'usb-fixture',label:'USB fixture mic'}]});
   Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async constraints=>{
     if(constraints.audio.deviceId?.exact!=='usb-fixture')throw Error('Wrong microphone');
     const track=new FixtureTrack();window.__audioFixture.track=track;window.__audioFixture.acquisitions++;
     return {getAudioTracks:()=>[track],getTracks:()=>[track]};
   }});
   class Phrase{constructor(phrase,boost){this.phrase=phrase;this.boost=boost;}}
   class RecognitionFixture{
     constructor(){this.processLocally=false;this.phrases=[];this.results=[];window.__audioFixture.recognizers.push(this);window.__audioRecognizer=this;}
     static async available({processLocally}){if(!processLocally)throw Error('Cloud forbidden');return 'available';}
     start(track){if(!this.processLocally||track!==window.__audioFixture.track)throw Error('Non-local microphone');this.started=true;this.onstart?.();}
     abort(){this.started=false;this.onend?.();}
     finish(){this.started=false;this.onend?.();}
     emit(text){const i=this.results.length,item=[{transcript:text}];item.isFinal=true;this.results.push(item);this.onresult?.({resultIndex:i,results:this.results});}
   }
   Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:RecognitionFixture});
   Object.defineProperty(window,'SpeechRecognitionPhrase',{configurable:true,value:Phrase});
 });
 const {mutations,errors,aiRequests}=await setup(page);
 await page.getByRole('button',{name:'Luna settings',exact:true}).click();
 await page.getByLabel('Enhanced microphone (experimental echo/noise suppression)',{exact:true}).check();
 await page.getByLabel('Noisy counter: require Hey Luna before each spoken command',{exact:true}).check();
 await page.getByText('Microphone diagnostics',{exact:true}).click();
 await page.getByRole('button',{name:'Refresh microphone list',exact:true}).click();
 await page.getByLabel('Microphone device',{exact:true}).selectOption('usb-fixture');
 await page.keyboard.press('Escape');
 await page.getByRole('button',{name:'Speak',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>window.__audioRecognizer?.started)).toBe(true);
 expect(await page.evaluate(()=>window.__audioRecognizer.phrases.some(p=>p.phrase==='Synthetic Bottle A'))).toBe(true);
 await page.evaluate(()=>window.__audioRecognizer.emit('Hey Luna, start billing'));
 await page.evaluate(()=>window.__audioRecognizer.emit('Hey Luna, bill for two'));
 await page.evaluate(()=>window.__audioRecognizer.emit('Synthetic Bottle A'));
 const draft=page.getByLabel('Live billing draft',{exact:true});
 await expect(draft).toContainText('2 × Synthetic Bottle A');
 await page.evaluate(()=>window.__audioRecognizer.emit('no nine Synthetic Bottle A'));
 await expect(draft).toContainText('2 × Synthetic Bottle A');
 await page.evaluate(()=>window.__audioRecognizer.emit('Hey Luna, no three Synthetic Bottle A'));
 await expect(draft).toContainText('3 × Synthetic Bottle A');
 await page.evaluate(()=>window.__audioRecognizer.finish());
 await expect.poll(()=>page.evaluate(()=>window.__audioFixture.recognizers.length)).toBe(2);
 await expect.poll(()=>page.evaluate(()=>window.__audioRecognizer.started)).toBe(true);
 expect(await page.evaluate(()=>window.__audioFixture.acquisitions)).toBe(1);
 await page.getByLabel('Live voice language',{exact:true}).selectOption('hi-IN');
 await expect.poll(()=>page.evaluate(()=>window.__audioRecognizer.lang)).toBe('hi-IN');
 await expect.poll(()=>page.evaluate(()=>window.__audioRecognizer.started)).toBe(true);
 await expect(draft).toContainText('3 × Synthetic Bottle A');
 expect(await page.evaluate(()=>window.__audioFixture.acquisitions)).toBe(2);
 expect(await page.evaluate(()=>window.__audioFixture.stopped)).toBe(1);
 await page.getByRole('button',{name:'Luna settings',exact:true}).click();
 await page.getByText('Microphone diagnostics',{exact:true}).click();
 await expect(page.getByLabel('Microphone health',{exact:true})).toContainText('USB fixture mic · connected');
 await page.evaluate(()=>window.__audioFixture.track.disconnect());
 await expect(page.getByLabel('Microphone health',{exact:true})).toContainText('disconnected');
 await expect(draft).toContainText('3 × Synthetic Bottle A');
 expect(aiRequests).toEqual([]);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/complete_sale|adjust_stock|record_expense/i.test(x))).toEqual([]);
});


test('synthetic browser: named multi-item voice corrections reach reviewed cart with zero AI',async({page})=>{
 await page.addInitScript(()=>{
  class RecognitionFixture{
   constructor(){this.processLocally=false;this.results=[];window.__namedBillRecognizer=this;}
   static async available(){return 'available';}
   start(){this.started=true;this.onstart?.();}
   abort(){this.started=false;this.onend?.();}
   emit(text){const index=this.results.length,item=[{transcript:text}];item.isFinal=true;this.results.push(item);this.onresult?.({resultIndex:index,results:this.results});}
  }
  Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:RecognitionFixture});
 });
 const beta={...product,id:'10000000-0000-4000-8000-000000000078',product_name:'Synthetic Bottle B',sku:'TEST-B',barcode:'8901234567883'};
 const gamma={...product,id:'10000000-0000-4000-8000-000000000079',product_name:'Synthetic Bottle C',sku:'TEST-C',barcode:'8901234567884'};
 const {mutations,errors,aiRequests}=await setup(page,{catalog:[product,beta,gamma]});
 await send(page,'return to billing');
 await page.getByRole('button',{name:'Speak',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>!!window.__namedBillRecognizer?.started)).toBe(true);
 const say=text=>page.evaluate(t=>window.__namedBillRecognizer.emit(t),text);
 const draft=page.getByLabel('Live billing draft',{exact:true});
 // Everyday polite wording, with a sentence that must not add anything.
 await say('put six Synthetic Bottle A in the fridge');
 await say('Please give me two Synthetic Bottle A and three Synthetic Bottle B.');
 await expect(draft).toContainText('2 × Synthetic Bottle A');
 await expect(draft).toContainText('3 × Synthetic Bottle B');
 // Exact acknowledgements and generic price questions do not change or block
 // the reviewed bill. Orders and explicit corrections still follow the reducer.
 await say('okay');
 await expect(page.getByRole('status').filter({hasText:'Conversation ignored. Billing draft unchanged.'})).toBeVisible();
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeEnabled();
 await say('what is the price of this');
 await expect(page.getByRole('status').filter({hasText:'Which product? Say its exact name, or ask for the bill total.'})).toBeVisible();
 await say('what is the price of Synthetic Bottle A');
 await expect(page.getByRole('status').filter({hasText:'Synthetic Bottle A: ₹100.00 each.'})).toBeVisible();
 await say('what is the total');
 await expect(page.getByRole('status').filter({hasText:'Draft total: ₹500.00.'})).toBeVisible();
 await say('is Synthetic Bottle A available');
 await expect(page.getByRole('status').filter({hasText:'Synthetic Bottle A: 12 units in the current stock snapshot.'})).toBeVisible();
 await say('is it available');
 await expect(page.getByRole('status').filter({hasText:'Which product? Say its exact name.'})).toBeVisible();
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeEnabled();
 await expect(draft).toContainText('2 × Synthetic Bottle A');
 await expect(draft).toContainText('3 × Synthetic Bottle B');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeEnabled();
 await say('two Synthetic Bottle A');
 await expect(draft).toContainText('2 × Synthetic Bottle A');
 await expect(draft).toContainText('3 × Synthetic Bottle B');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeDisabled();
 await draft.getByRole('button',{name:'Keep previous draft',exact:true}).click();
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeEnabled();
 await say('add two Synthetic Bottle A');
 await expect(draft).toContainText('4 × Synthetic Bottle A');
 await say('set Synthetic Bottle A to four');
 await expect(draft).toContainText('4 × Synthetic Bottle A');
 await expect(draft).toContainText('3 × Synthetic Bottle B');
 await say('Synthetic Bottle B is not available');
 await expect(draft).toContainText('3 × Synthetic Bottle B');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeDisabled();
 await expect(draft).toContainText(/remove all Synthetic Bottle B/i);
 await say('replace Synthetic Bottle B with Synthetic Bottle C');
 await expect(draft).toContainText('3 × Synthetic Bottle C');
 await expect(draft).not.toContainText('3 × Synthetic Bottle B');
 await expect(draft.getByLabel('Live bill total',{exact:true})).toContainText('₹700.00');
 await say('set Synthetic Bottle A to five and replace Synthetic Bottle C with Unknown');
 await expect(draft).toContainText('4 × Synthetic Bottle A');
 await expect(draft).toContainText('3 × Synthetic Bottle C');
 await expect(draft.getByRole('button',{name:'Add to cart',exact:true})).toBeDisabled();
 await draft.getByRole('button',{name:'Keep previous draft',exact:true}).click();
 await say('remove all Synthetic Bottle C');
 await expect(draft).not.toContainText('3 × Synthetic Bottle C');
 await expect(draft.getByLabel('Live bill total',{exact:true})).toContainText('₹400.00');
 await say('undo that');
 await expect(draft).toContainText('3 × Synthetic Bottle C');
 await say('remove all Synthetic Bottle C');
 await expect(draft.getByLabel('Live bill total',{exact:true})).toContainText('₹400.00');
 await draft.getByRole('button',{name:'Add to cart',exact:true}).click();
 await expect(page.getByRole('log')).toContainText(/Added to cart|Draft added to the existing cart/);
 await expect(draft).toHaveCount(0);
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
 expect(mutations.filter(x=>/complete_sale|adjust_stock|record_expense/i.test(x))).toEqual([]);
});

test('synthetic browser: command microphone start timeout retains draft and ignores late callbacks',async({page})=>{
 await page.addInitScript(()=>{
   const timeout=window.setTimeout.bind(window);
   window.setTimeout=(fn,ms,...args)=>timeout(fn,ms===15000?350:ms,...args);
   window.__commandMicAttempts=[];
   class RecognitionFixture{
     constructor(){this.processLocally=false;this.results=[];window.__commandMicAttempts.push(this);window.__commandMic=this;}
     static async available(){return 'available';}
     start(){this.started=true;if(window.__commandMicAttempts.length!==2)this.onstart?.();}
     abort(){this.started=false;this.onend?.();}
     emit(text){const i=this.results.length,item=[{transcript:text}];item.isFinal=true;this.results.push(item);this.onresult?.({resultIndex:i,results:this.results});}
   }
   Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:RecognitionFixture});
 });
 const {mutations,errors,aiRequests}=await setup(page);
 await page.getByRole('button',{name:'Speak',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>window.__commandMic?.started)).toBe(true);
 await page.evaluate(()=>window.__commandMic.emit('bill for two Synthetic Bottle A'));
 const draft=page.getByLabel('Live billing draft',{exact:true});await expect(draft).toContainText('2 × Synthetic Bottle A');
 await page.getByRole('button',{name:'Stop listening',exact:true}).click();
 await page.getByRole('button',{name:'Speak',exact:true}).click();
 await expect(page.getByText(/Microphone did not start. Your draft is retained/)).toBeVisible();
 await expect(draft).toContainText('2 × Synthetic Bottle A');
 await page.evaluate(()=>{const stale=window.__commandMic;stale.onstart?.();stale.emit('no nine Synthetic Bottle A');});
 await expect(draft).toContainText('2 × Synthetic Bottle A');
 await page.getByRole('button',{name:'Speak',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>window.__commandMicAttempts.length)).toBe(3);
 await expect.poll(()=>page.evaluate(()=>window.__commandMic.started)).toBe(true);
 await page.evaluate(()=>window.__commandMic.emit('no three Synthetic Bottle A'));
 await expect(draft).toContainText('3 × Synthetic Bottle A');
 expect(errors).toEqual([]);expect(aiRequests).toEqual([]);
 expect(mutations.filter(x=>/complete_sale|adjust_stock|record_expense/i.test(x))).toEqual([]);
});
// No browser recognition, and a tone that stands in for speech.
const toneMicrophone=()=>{
  for(const name of ['SpeechRecognition','webkitSpeechRecognition'])Object.defineProperty(window,name,{configurable:true,value:undefined});
  navigator.mediaDevices.getUserMedia=async()=>{
   const context=new AudioContext(),tone=context.createOscillator(),gain=context.createGain(),out=context.createMediaStreamDestination();
   gain.gain.value=0;tone.frequency.value=300;tone.connect(gain).connect(out);tone.start();
   window.__say=ms=>{gain.gain.value=0.3;setTimeout(()=>{gain.gain.value=0;},ms);};
   return out.stream;
  };
};
test('synthetic browser: online hearing needs consent, sends only speech and works without browser recognition',async({page})=>{
 await page.addInitScript(toneMicrophone);
 const {errors,aiRequests}=await setup(page);
 const speech=[];
 let answer={text:'दो सिंथेटिक',confidence:0.9};
 await page.route(url=>url.pathname==='/functions/v1/saksh-dev'&&url.search!=='',async route=>{
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
  const body=route.request().postDataBuffer(),url=new URL(route.request().url());
  speech.push({type:route.request().headers()['content-type'],riff:body?.subarray(0,4).toString(),shop:url.searchParams.get('shop')});
  return route.fulfill({status:answer.status||200,headers:cors,contentType:'application/json',body:JSON.stringify(answer)});
 });
 await send(page,'show billing');
 await expect(page.getByRole('button',{name:'Speak',exact:true})).toBeDisabled();
 const option=page.getByLabel('How Speak hears',{exact:true});
 await page.getByRole('button',{name:'Luna settings',exact:true}).click();
 page.once('dialog',d=>d.dismiss());await option.selectOption('on');await expect(option).toHaveValue('browser');
 page.once('dialog',d=>d.accept());await option.selectOption('on');await expect(option).toHaveValue('on');
 // Waiting for Hey Luna must never send speech online.
 await expect(page.getByRole('button',{name:'Enable Hey Luna (optional local wake word)',exact:true})).toBeDisabled();
 await page.keyboard.press('Escape');
 await page.getByRole('button',{name:'Speak',exact:true}).click();
 await expect(page.getByText('Listening · live corrections enabled',{exact:true})).toBeVisible();
 await page.waitForTimeout(1500);expect(speech).toHaveLength(0);
 answer={text:'Two Synthetic Bottle A.',confidence:0.9};
 await page.evaluate(()=>window.__say(700));
 await expect(page.getByLabel('Live billing draft',{exact:true})).toContainText('2 × Synthetic Bottle A');
 expect(speech).toEqual([{type:'audio/wav',riff:'RIFF',shop}]);
 answer={status:429,error:'Free speech quota used up for now.'};
 // A busy moment is skipped; three refusals in a row stop listening and say why.
 for(let n=2;n<=4;n++){
  await expect(page.getByText('Listening · live corrections enabled',{exact:true})).toBeVisible();
  await page.evaluate(()=>window.__say(700));await expect.poll(()=>speech.length).toBe(n);await page.waitForTimeout(500);
 }
 await expect(page.getByText('Free speech quota used up for now.')).toBeVisible();
 await expect(page.getByLabel('Live billing draft',{exact:true})).toContainText('2 × Synthetic Bottle A');
 await expect(page.getByRole('button',{name:'Speak',exact:true})).toBeVisible();
 expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
});
test('synthetic browser: Speak hears with the free model on this PC, sends nothing out and asks when in doubt',async({page})=>{
 await page.addInitScript(toneMicrophone);
 await page.addInitScript(()=>{
  const Real=window.Worker;window.__pc={started:0,products:[],heard:0,choices:['2 synthetic bottle a']};
  window.Worker=class{
   constructor(url,options){if(!String(url).includes('lunaPcSpeech'))return new Real(url,options);}
   postMessage(m){
    const reply=data=>setTimeout(()=>this.onmessage?.({data}));
    if(m.type==='start'){window.__pc.started++;window.__pc.products=m.products.map(p=>p.name);reply({type:'download',percent:40});setTimeout(()=>reply({type:'ready'}),1500);}
    if(m.type==='sentence'){window.__pc.heard++;reply({type:'text',id:m.id,choices:window.__pc.choices});}
   }
   terminate(){}
  };
 });
 const {errors,aiRequests}=await setup(page);
 const online=[];page.on('request',r=>{if(r.url().includes('/functions/v1/saksh-dev?'))online.push(r.url());});
 await send(page,'show billing');
 await page.getByRole('button',{name:'Luna settings',exact:true}).click();
 await page.getByLabel('How Speak hears',{exact:true}).selectOption('pc');
 await page.keyboard.press('Escape');
 expect(await page.evaluate(()=>window.__pc.started)).toBe(0);
 await page.getByRole('button',{name:'Speak',exact:true}).click();
 await expect(page.getByText('Downloading the free speech model, only this once: 40% of 197 MB. No audio is being recorded.')).toBeVisible();
 await expect(page.getByText('Listening · live corrections enabled',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>window.__pc.products)).toContain('Synthetic Bottle A');
 await page.evaluate(()=>window.__say(700));
 const draft=page.getByLabel('Live billing draft',{exact:true});
 await expect(draft).toContainText('2 × Synthetic Bottle A');
 await page.evaluate(()=>{window.__pc.choices=['make it 9','make it 1'];window.__say(700);});
 await expect(page.getByText('Speech was uncertain. Choose the intended instruction or keep the previous draft.').first()).toBeVisible();
 await expect(draft).toContainText('2 × Synthetic Bottle A');
 // Stopping and speaking again uses the model that is already loaded.
 await page.getByRole('button',{name:'Stop listening',exact:true}).click();
 await page.getByRole('button',{name:'Speak',exact:true}).click();
 await expect(page.getByText('Listening · live corrections enabled',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>[window.__pc.started,window.__pc.heard])).toEqual([1,2]);
 expect(online).toEqual([]);expect(aiRequests).toHaveLength(0);expect(errors).toEqual([]);
});
async function shopAccount(page){
 const state={connected:null,refuse:false,asked:[],sent:[]};
 await page.route(DB+'/rest/v1/rpc/ai_*shop_account',route=>{
  if(route.request().method()==='OPTIONS')return route.fulfill({status:200,headers:cors});
  const clearing=route.request().url().endsWith('ai_set_shop_account');if(clearing)state.connected=null;
  return route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify(clearing?false:state.connected)});
 });
 await page.route(DB+'/functions/v1/saksh-dev',route=>{
  if(route.request().method()!=='POST'||route.request().postDataJSON()?.mode!=='connect_ai')return route.fallback();
  state.sent.push(route.request().postDataJSON());
  if(!state.refuse)state.connected={locked_key:'locked',connected_at:'2026-12-27T10:00:00Z'};
  return route.fulfill({status:state.refuse?400:200,headers:cors,contentType:'application/json',body:JSON.stringify(state.refuse?{error:'OpenRouter did not confirm the approval. Press Connect and try again.'}:{connected:true})});
 });
 await page.route('https://openrouter.ai/**',route=>{
  const ask=new URL(route.request().url()).searchParams;state.asked.push(ask);
  return route.fulfill({status:302,headers:{location:ask.get('callback_url')+'?code=one-time'}});
 });
 return state;
}
test("synthetic browser: the one-time package opens the shop's own free AI approval by itself",async({page})=>{
 const {errors}=await setup(page),account=await shopAccount(page);
 const title=page.getByRole('heading',{name:"This shop's own free AI account",exact:true}),luna=page.getByRole('heading',{name:'LUNA',exact:true});
 const note=page.locator('.wsp-legal-content');
 // The owner can put it off; the app then opens as usual.
 await page.goto(WEB+'/?setup=ai');
 await expect(title).toBeVisible({timeout:20000});
 await expect(note).toContainText('opens in a few seconds');
 await page.screenshot({path:'test-results/luna-ai-setup.png'});
 await page.getByRole('button',{name:'Skip for now',exact:true}).click();
 await expect(luna).toBeVisible();
 expect(new URL(page.url()).search).toBe('');
 // Coming back without an approval, and an approval that OpenRouter then refuses.
 await page.goto(WEB+'/luna-connect.html');
 await expect(note).toContainText('Not connected. OpenRouter did not send the approval.');
 expect([account.asked.length,account.sent.length]).toEqual([0,0]);
 account.refuse=true;
 await page.getByRole('button',{name:'Connect again',exact:true}).click();
 await expect(note).toContainText('Not connected. OpenRouter did not confirm the approval.',{timeout:15000});
 // From the package to "Connected" without pressing anything in the app.
 account.refuse=false;
 await page.goto(WEB+'/?setup=ai');
 await expect(note).toContainText("Connected. Luna now uses this shop's own free AI account",{timeout:20000});
 expect(account.sent[1]).toEqual({selected_shop_id:shop,mode:'connect_ai',code:'one-time',verifier:expect.stringMatching(/^[\w-]{43}$/)});
 const digest=createHash('sha256').update(account.sent[1].verifier).digest('base64url'),ask=account.asked[1];
 expect([ask.get('code_challenge'),ask.get('code_challenge_method'),ask.get('limit'),ask.get('callback_url')]).toEqual([digest,'S256','0.01',WEB+'/luna-connect.html']);
 expect(ask.toString()).not.toContain(account.sent[1].verifier);
 expect(await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}))).not.toContain(account.sent[1].verifier);
 await page.getByRole('button',{name:'Open WineShopPOS',exact:true}).click();
 await expect(luna).toBeVisible();
 // A shop that has its account, or a cashier who signs in first, goes straight to the app.
 await page.goto(WEB+'/?setup=ai');
 await expect(luna).toBeVisible({timeout:20000});
 account.connected=null;
 await page.route(DB+'/rest/v1/rpc/my_profile',route=>route.request().method()==='OPTIONS'?route.fulfill({status:200,headers:cors}):route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify([{...rpc.my_profile[0],role:'CASHIER'}])}));
 await page.goto(WEB+'/luna-connect.html');
 await expect(page).toHaveURL(/#\/pos$/,{timeout:20000});
 await expect(title).toHaveCount(0);
 expect(account.asked).toHaveLength(2);
 expect(errors).toEqual([]);
});
test("synthetic browser: Luna settings show the shop's own free AI account and keep the open bill",async({page})=>{
 const {errors}=await setup(page),account=await shopAccount(page);
 await page.context().route(DB+'/**',route=>route.abort()); // the setup tab; this page keeps its own answers
 await send(page,'prepare bill: 2 x Synthetic Bottle A');
 await expect(page.getByRole('log')).toContainText('2 × Synthetic Bottle A');
 await page.getByRole('button',{name:'Luna settings',exact:true}).click();
 const panel=page.getByLabel('Luna settings panel',{exact:true});
 await panel.getByText("This shop's own free AI account",{exact:true}).click();
 await expect(panel).toContainText('Not connected yet, so Luna uses the free AI that all shops share.');
 const [tab]=await Promise.all([page.waitForEvent('popup'),panel.getByRole('link',{name:'Connect free AI account',exact:true}).click()]);
 expect(tab.url()).toBe(WEB+'/?setup=ai');
 await tab.close();
 account.connected={locked_key:'locked',connected_at:'2026-12-27T10:00:00Z'};
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(panel).toContainText('Connected on 27 Dec 2026');
 page.once('dialog',d=>d.accept());
 await panel.getByRole('button',{name:'Disconnect',exact:true}).click();
 await expect(panel).toContainText('Disconnected. To remove');
 await expect(panel).toContainText('Not connected yet');
 await page.keyboard.press('Escape');
 await expect(page.getByRole('log')).toContainText('2 × Synthetic Bottle A');
 expect(errors).toEqual([]);
});
