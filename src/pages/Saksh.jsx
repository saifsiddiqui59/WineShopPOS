import { useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useScanner } from "../context/ScannerContext";
import POS from "./POS";
import OwnerCenter from "./OwnerCenter";
import "./saksh.css";
import {parseBillDraft,formatBillDraft} from "../lib/sakshBillDraft.mjs";
import {makeThread,patchThread,appendTurn,addCorrection,MAX_THREADS} from "../lib/sakshThreads.mjs";

const DEV = "https://juhcypzoacauzmtzqnwd.supabase.co";
const LANGS = {"en-IN":"English","hi-IN":"हिन्दी","mr-IN":"मराठी"};
const tidy = value => String(value||"").trim().replace(/[।.!?]+$/u,"").trim();
export function parseSakshCommand(raw) {
  const text=tidy(raw).replace(/^hey\s+saksh[,! ]*/i,"").trim();
  if(/^(?:show (?:the )?dashboard|dashboard|डैशबोर्ड दिखाओ|डॅशबोर्ड दाखवा)$/iu.test(text))return {type:"dashboard"};
  if(/^(?:start billing|open billing|billing|new bill|बिल बनाओ|बिलिंग शुरू करो|बिल सुरू करा)$/iu.test(text))return {type:"billing"};
  const search=text.match(/^(?:search(?: for)?|find)\s+(.+)$/iu);
  if(search)return {type:"search",query:search[1]};
  const add=text.match(/^add\s+(?:one\s+|1\s+)?(.+)$/iu);
  if(add)return {type:"add",query:add[1]};
  if(/^(?:cash|cash payment|payment cash|नकद|रोख)$/iu.test(text))return {type:"payment",method:"CASH"};
  if(/^(?:upi|upi payment|payment upi|यूपीआई)$/iu.test(text))return {type:"payment",method:"UPI"};
  if(/^(?:card|card payment|payment card|कार्ड)$/iu.test(text))return {type:"payment",method:"CARD"};
  if(/^(?:complete (?:sale|bill)|confirm payment|finish bill|print bill|print receipt|बिल पूरा करो|बिल पूर्ण करा)$/iu.test(text))return {type:"review"};
  return {type:"unknown"};
}
export default function Saksh({active=true,onCounterState=null}){
  const {session,profile}=useAuth();
  if(String(import.meta.env.VITE_SUPABASE_URL||"").replace(/\/$/,"")!==DEV||profile?.role!=="ADMIN")return null;
  return <SakshWorkspace key={session?.user?.id+":"+profile?.shop_id} active={active} onCounterState={onCounterState}/>;
}
function SakshWorkspace({active,onCounterState}){
  const {session,profile}=useAuth();
  const {lastScan}=useScanner();
  const [threads,setThreads]=useState(()=>[makeThread(crypto.randomUUID(),"Counter")]);
  const [activeId,setActiveId]=useState(()=>threads[0].id);
  const activeRef=useRef(activeId);
  const visibleRef=useRef(active);
  visibleRef.current=active;
  const thread=threads.find(t=>t.id===activeId)||threads[0];
  const [command,setCommand]=useState(null);
  const [language,setLanguage]=useState("en-IN");
  const [listening,setListening]=useState(false);
  const [speechEnabled,setSpeechEnabled]=useState(false);
  const [connection,setConnection]=useState("Checking backend…");
  const recognition=useRef(null);
  const requests=useRef(new Map());
  const cartPending=useRef(null);
  const lastScanId=useRef(lastScan?.id);
  const voiceSettings=useRef({language,speechEnabled});
  voiceSettings.current={language,speechEnabled};
  const supported=Boolean(window.SpeechRecognition||window.webkitSpeechRecognition);
  const patch=(id,value)=>setThreads(old=>patchThread(old,id,value));
  const append=(id,role,message,extra={})=>setThreads(old=>appendTurn(old,id,{id:crypto.randomUUID(),role,message,...extra}));
  function say(id,message){
    append(id,"Saksh",message);
    const config=voiceSettings.current;
    if(visibleRef.current&&activeRef.current===id&&config.speechEnabled&&window.speechSynthesis&&!recognition.current){
      const utterance=new SpeechSynthesisUtterance(message);
      utterance.lang=config.language;
      window.speechSynthesis.cancel();window.speechSynthesis.speak(utterance);
    }
  }
  function select(id){activeRef.current=id;setActiveId(id);window.speechSynthesis?.cancel();}
  function newConversation(){
    if(threads.length>=MAX_THREADS)return;
    const next=makeThread(crypto.randomUUID());
    setThreads(old=>old.length<MAX_THREADS?[...old,next]:old);
    select(next.id);
  }
  useEffect(()=>{
    const controller=new AbortController();
    fetch(DEV+"/functions/v1/saksh-dev",{signal:controller.signal}).then(r=>r.ok?r.json():Promise.reject()).then(data=>{
      setConnection(data.configured?"Groq secret configured · test mode":"Groq secret missing");
    }).catch(()=>{if(!controller.signal.aborted)setConnection("Backend status unavailable");});
    return()=>controller.abort();
  },[]);
  useEffect(()=>{
    if(!lastScan?.id||lastScanId.current===lastScan.id)return;
    lastScanId.current=lastScan.id;
    if(visibleRef.current)patch(activeRef.current,{view:"billing"});
  },[lastScan?.id]);
  useEffect(()=>()=>{recognition.current?.abort();window.speechSynthesis?.cancel();for(const controller of requests.current.values())controller.abort();requests.current.clear();},[]);
  useEffect(()=>{
    if(!active){
      recognition.current?.abort();window.speechSynthesis?.cancel();
      if(cartPending.current&&command?.draftId){
        patch(command.threadId,t=>({turns:t.turns.map(x=>x.id===command.draftId?{...x,draftStatus:"needs_review"}:x)}));
      }
      cartPending.current=null;setCommand(null);
    }
  },[active]);
  function draftReply(id,rows){
    append(id,"Saksh",formatBillDraft(rows),{kind:"billDraft",rows,draftStatus:"ready"});
    patch(id,{view:"billing"});
  }
  function submit(raw,id=activeRef.current){
    if(!visibleRef.current)return;
    const text=tidy(raw);if(!text)return;
    patch(id,{draft:""});
    append(id,"You",text);
    if(/^(?:prepare|draft)\s+(?:a\s+)?bill\s*:/i.test(text)){
      const rows=parseBillDraft(text);
      if(rows)draftReply(id,rows);
      else say(id,"Use quantity x exact product name, separated by semicolons. Example: prepare bill: 2 x Product A; 1 x Product B.");
      return;
    }
    const next=parseSakshCommand(text);
    if(next.type==="dashboard"){patch(id,{view:"dashboard"});say(id,"Opening the existing owner dashboard.");return;}
    if(next.type==="billing"){patch(id,{view:"billing"});say(id,"Billing workspace ready. Scan a product or say its exact catalogue name.");return;}
    if(next.type==="review"){patch(id,{view:"billing"});say(id,"Review the shared cart and payment, then use the existing confirmation or print control.");return;}
    if(["search","add","payment"].includes(next.type)){
      if(cartPending.current){say(id,"Another counter command is being processed. Try again after it finishes.");return;}
      const event={...next,id:crypto.randomUUID(),threadId:id};
      cartPending.current=event.id;
      patch(id,{view:"billing"});setCommand(event);return;
    }
    say(id,"Full AI business commands are not enabled yet. Try dashboard, billing, search, add one exact product, or cash, UPI or card.");
  }
  function applyDraft(id,turn){
    if(!visibleRef.current||cartPending.current||turn.draftStatus!=="ready")return;
    const event={type:"draft",rows:turn.rows,id:crypto.randomUUID(),threadId:id,draftId:turn.id};
    cartPending.current=event.id;
    patch(id,t=>({view:"billing",turns:t.turns.map(x=>x.id===turn.id?{...x,draftStatus:"applying"}:x)}));
    setCommand(event);
  }
  function onCounterResult(message,ok=false){
    if(!command||cartPending.current!==command.id)return;
    cartPending.current=null;
    if(command.draftId)patch(command.threadId,t=>({turns:t.turns.map(x=>x.id===command.draftId?{...x,draftStatus:ok?"applied":"ready"}:x)}));
    say(command.threadId,message);setCommand(null);
  }
  function correctReply(id,edit){
    if(!edit)return;
    const original=threads.find(t=>t.id===id)?.turns.find(t=>t.id===edit.id&&t.role==="Saksh");
    const text=String(edit.text||"").trim();
    if(!original||!text||text===original.message||text.length>4000)return;
    setThreads(old=>addCorrection(old,id,edit.id,text,crypto.randomUUID()));
    if(original.kind==="billDraft"&&original.draftStatus==="ready"){
      patch(id,t=>({turns:t.turns.map(x=>x.id===original.id?{...x,draftStatus:"superseded"}:x)}));
      const rows=parseBillDraft(text);
      if(rows)draftReply(id,rows);
      else say(id,"Correction saved. The old draft is superseded. To make a new draft, use quantity x exact product name on each line.");
      return;
    }
    say(id,"Correction received as a new user message. No stock, payment or completed transaction has been changed.");
  }
  function listen(){
    if(recognition.current){recognition.current.stop();return;}
    const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
    const origin=activeRef.current;
    if(!Speech){say(origin,"Speech recognition is unavailable in this browser. Use text commands.");return;}
    window.speechSynthesis?.cancel();
    const r=new Speech();recognition.current=r;
    r.lang=language;r.continuous=false;r.interimResults=false;r.maxAlternatives=1;
    r.onstart=()=>setListening(true);
    r.onresult=e=>{const text=e.results?.[0]?.[0]?.transcript;if(text)submit(text,origin);};
    r.onerror=e=>{if(e.error!=="aborted")say(origin,"Speech recognition unavailable: "+e.error);};
    r.onend=()=>{if(recognition.current===r)recognition.current=null;setListening(false);};
    try{r.start();}catch{recognition.current=null;setListening(false);say(origin,"Could not start microphone.");}
  }
  async function smoke(id){
    if(requests.current.has(id)||!session?.access_token||!profile?.shop_id)return;
    if(requests.current.size>=2){say(id,"Two AI tests are already in progress. Use another local task or retry after one completes.");return;}
    const controller=new AbortController();requests.current.set(id,controller);
    patch(id,{pending:true});
    append(id,"You","Run synthetic Groq connectivity test");
    try{
      const res=await fetch(DEV+"/functions/v1/saksh-dev",{method:"POST",signal:controller.signal,headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({mode:"smoke",selected_shop_id:profile.shop_id})});
      const result=await res.json();
      if(!res.ok)throw Error(result.error||"Synthetic test failed");
      if(!controller.signal.aborted)say(id,"Synthetic AI test: "+result.answer);
    }catch(e){if(!controller.signal.aborted)say(id,"Synthetic AI test failed: "+e.message);}
    finally{if(requests.current.get(id)===controller)requests.current.delete(id);if(!controller.signal.aborted)patch(id,{pending:false});}
  }
  return <div className="saksh-workspace">
    <header className="saksh-header"><div><div className="saksh-kicker">DEV · INTELLIGENT SHOP OPERATOR</div><h1>SAKSH</h1><p>One shop engine. Independent work conversations.</p></div><div className="saksh-connection" role="status">{connection}<br/>USB scanner events supported</div></header>
    <div className="saksh-conversation-shell">
      <aside className="saksh-conversations no-print" aria-label="Conversations">
        <button type="button" className="primary-button" onClick={newConversation} disabled={threads.length>=MAX_THREADS}>+ New conversation</button>
        <div className="saksh-thread-list">{threads.map(t=><button key={t.id} type="button" className={"saksh-thread"+(t.id===thread.id?" selected":"")} aria-pressed={t.id===thread.id} onClick={()=>select(t.id)}><span>{t.title}</span>{t.pending&&<small role="status">Working…</small>}</button>)}</div>
        <small>{threads.length}/{MAX_THREADS} conversations · Retained during mode switches</small>
      </aside>
      <section className="saksh-console no-print" aria-label="Saksh commands">
        <div className="saksh-controls">
          <button type="button" className={thread.view==="billing"?"primary-button":"secondary-button"} onClick={()=>patch(thread.id,{view:"billing"})}>Billing</button>
          <button type="button" className={thread.view==="dashboard"?"primary-button":"secondary-button"} onClick={()=>patch(thread.id,{view:"dashboard"})}>Dashboard</button>
          <button type="button" className="secondary-button" disabled={thread.pending||!profile?.shop_id} onClick={()=>smoke(thread.id)}>{thread.pending?"Testing Groq…":"Test AI (synthetic)"}</button>
          <select aria-label="Voice language" value={language} disabled={listening} onChange={e=>setLanguage(e.target.value)}>{Object.entries(LANGS).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>
          <label><input type="checkbox" checked={speechEnabled} onChange={e=>{setSpeechEnabled(e.target.checked);if(!e.target.checked)window.speechSynthesis?.cancel();}}/> Spoken replies</label>
        </div>
        <div className="saksh-log" role="log" aria-live="polite">
          {thread.turns.length?thread.turns.map(t=><article className={"saksh-turn "+(t.role==="You"?"saksh-user":"saksh-assistant")} key={t.id}>
            <div className="saksh-turn-label">{t.role}{t.kind==="correction"?" · Corrected reply":""}</div>
            {t.role==="Saksh"?<button type="button" className="saksh-reply-edit" aria-label="Edit Saksh reply" onClick={()=>patch(thread.id,{edit:{id:t.id,text:t.message}})}>{t.message}<small>✎ Click to correct</small></button>:<div className="saksh-turn-text">{t.message}</div>}
            {t.kind==="billDraft"&&<div className="saksh-controls">
              <small>{({ready:"Draft · catalogue validation on apply",applying:"Checking cart…",applied:"Added to cart",superseded:"Replaced by correction",needs_review:"Interrupted · review the existing cart before creating another draft"})[t.draftStatus]}</small>
              {t.draftStatus==="ready"&&<button type="button" className="primary-button" disabled={Boolean(cartPending.current)||Boolean(thread.edit)} onClick={()=>applyDraft(thread.id,t)}>Review & add to cart</button>}
            </div>}
            {thread.edit?.id===t.id&&<form className="saksh-edit" onSubmit={e=>{e.preventDefault();correctReply(thread.id,thread.edit);}}>
              <label>Correct Saksh’s reply<textarea value={thread.edit.text} maxLength={4000} rows={4} onChange={e=>patch(thread.id,{edit:{id:t.id,text:e.target.value}})}/></label>
              <div className="saksh-controls"><button type="submit" className="primary-button" disabled={!thread.edit.text.trim()||thread.edit.text.trim()===t.message}>OK · Send as my reply</button><button type="button" className="secondary-button" onClick={()=>patch(thread.id,{edit:null})}>Cancel</button></div>
            </form>}
          </article>):<p>Scan a product or start a separate task. Try “show dashboard”, “search Kingfisher”, “cash”, or “prepare bill: 2 x Product A; 1 x Product B”.</p>}
          {thread.pending&&<p role="status">Saksh is working on this conversation. You can switch to another.</p>}
        </div>
        <form className="saksh-input" onSubmit={e=>{e.preventDefault();submit(thread.draft,thread.id);}}>
          <input value={thread.draft} onChange={e=>patch(thread.id,{draft:e.target.value})} maxLength={500} aria-label="Saksh command" placeholder="Type a command…"/>
          <button type="submit" className="primary-button" disabled={!thread.draft.trim()}>Send</button>
          <button type="button" className="secondary-button" disabled={!supported} onClick={listen}>{listening?"Stop listening":"🎙 Speak"}</button>
        </form>
        <small>All conversations share one counter cart. Push-to-talk preview; browser recognition may use its cloud service. No automatic payments.</small>
      </section>
    </div>
    {active&&<div hidden={thread.view!=="billing"}><POS sakshCommand={command} onSakshResult={onCounterResult} onSakshCounterState={onCounterState}/></div>}
    {active&&thread.view==="dashboard"&&<OwnerCenter/>}
  </div>;
}
