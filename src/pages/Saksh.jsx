import { useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useScanner } from "../context/ScannerContext";
import POS from "./POS";
import OwnerCenter from "./OwnerCenter";
import "./saksh.css";
import {parseBillDraft,formatBillDraft} from "../lib/sakshBillDraft.mjs";
import {voiceFinal} from "../lib/sakshVoice.mjs";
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
  const [voiceMode,setVoiceMode]=useState("off");
  const [interim,setInterim]=useState("");
  const [voiceNotice,setVoiceNotice]=useState("");
  const voiceEpoch=useRef(0);
  const voiceTimer=useRef(null);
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
  function select(id){if(id!==activeRef.current)stopVoice();activeRef.current=id;setActiveId(id);window.speechSynthesis?.cancel();}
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
  useEffect(()=>{
    function onVisibility(){if(document.hidden)stopVoice();}
    document.addEventListener("visibilitychange",onVisibility);
    return()=>{document.removeEventListener("visibilitychange",onVisibility);voiceEpoch.current++;clearTimeout(voiceTimer.current);recognition.current?.abort();recognition.current=null;window.speechSynthesis?.cancel();for(const controller of requests.current.values())controller.abort();requests.current.clear();};
  },[]);
  useEffect(()=>{
    if(!active){
      stopVoice();window.speechSynthesis?.cancel();
      if(cartPending.current&&command?.draftId){
        patch(command.threadId,t=>({turns:t.turns.map(x=>x.id===command.draftId?{...x,draftStatus:"needs_review"}:x)}));
      }
      cartPending.current=null;setCommand(null);
    }
  },[active]);
  async function aiDraft(id,text){
    if(requests.current.has(id)||!session?.access_token||!profile?.shop_id){say(id,"An AI request is already running or sign-in is required.");return;}
    if(requests.current.size>=2){say(id,"Two AI requests are active. Local billing remains available.");return;}
    const controller=new AbortController();requests.current.set(id,controller);patch(id,{pending:true});
    try{
      const r=await fetch(DEV+"/functions/v1/saksh-dev",{method:"POST",signal:controller.signal,headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({mode:"draft",message:text.slice(0,2000),selected_shop_id:profile.shop_id,scope:"SHOP",history:[]})});
      const data=await r.json();if(!r.ok)throw Error(data.error||"AI draft unavailable");
      if(controller.signal.aborted)return;
      if(data.kind==="clarify"){say(id,data.question);return;}
      const rows=data.kind==="draft"&&Array.isArray(data.rows)?parseBillDraft(formatBillDraft(data.rows)):null;
      if(!rows)throw Error("Invalid AI draft");
      draftReply(id,rows);
    }catch(e){if(!controller.signal.aborted)say(id,"AI draft failed: "+e.message+". You can use prepare bill: 2 x exact product name.");}
    finally{if(requests.current.get(id)===controller)requests.current.delete(id);if(!controller.signal.aborted)patch(id,{pending:false});}
  }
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
    const aiPrefix=text.match(/^(?:ai bill|ai draft|ai बिल|एआई बिल)\s*:\s*(.+)$/isu);
    if(aiPrefix){void aiDraft(id,aiPrefix[1]);return;}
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
      else void aiDraft(id,text);
      return;
    }
    say(id,"Correction received as a new user message. No stock, payment or completed transaction has been changed.");
  }
  function stopVoice(){
    voiceEpoch.current++;
    clearTimeout(voiceTimer.current);
    voiceTimer.current=null;
    const r=recognition.current;recognition.current=null;
    try{r?.abort();}catch{}
    setListening(false);setVoiceMode("off");setInterim("");
  }
  async function startVoice(wake=false){
    if(recognition.current||voiceMode==="checking"){stopVoice();return;}
    const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
    const origin=activeRef.current;
    if(!Speech){setVoiceNotice("Speech recognition is unavailable in this browser. Use text commands.");return;}
    const epoch=++voiceEpoch.current;
    const r=new Speech();
    let state=wake?"standby":"push",finished=false;
    setVoiceNotice("");setInterim("");
    if(wake){
      // No cloud fallback for standby microphone. Require browser on-device recognition.
      if(!("processLocally" in r)||typeof Speech.available!=="function"){
        setVoiceNotice("On-device wake listening is not supported by this browser. Push-to-talk remains available.");return;
      }
      setVoiceMode("checking");
      try{
        const available=await Speech.available({langs:[language],processLocally:true});
        if(epoch!==voiceEpoch.current||!visibleRef.current||document.hidden)return;
        if(available!=="available"){setVoiceMode("off");setVoiceNotice("The on-device language pack is not available ("+available+"). Use push-to-talk or install the pack using your browser settings.");return;}
        r.processLocally=true;
      }catch{if(epoch===voiceEpoch.current){setVoiceMode("off");setVoiceNotice("Could not verify on-device recognition. Standby microphone not started.");}return;}
    }
    if(epoch!==voiceEpoch.current||!visibleRef.current||document.hidden)return;
    window.speechSynthesis?.cancel();
    recognition.current=r;
    r.lang=language;r.continuous=wake;r.interimResults=true;r.maxAlternatives=1;
    const valid=()=>recognition.current===r&&epoch===voiceEpoch.current&&visibleRef.current&&!document.hidden&&activeRef.current===origin;
    const timeout=(ms)=>{clearTimeout(voiceTimer.current);voiceTimer.current=setTimeout(()=>{if(valid()){stopVoice();setVoiceNotice("Voice session ended. Enable listening again when ready.");}},ms);};
    r.onstart=()=>{if(!valid())return;setListening(true);setVoiceMode(state);timeout(wake?600000:30000);};
    r.onresult=e=>{
      if(!valid()||finished)return;
      let partial="";
      for(let i=e.resultIndex;i<e.results.length;i++){
        const result=e.results[i],text=result[0]?.transcript||"";
        if(!result.isFinal){if(state!=="standby")partial+=text;continue;}
        const next=voiceFinal(state,text);state=next.state;
        if(state==="awake"){setVoiceMode("awake");setVoiceNotice("I am listening. Say your command.");timeout(20000);}
        if(state==="review"&&next.command){
          finished=true;
          patch(origin,{voiceDraft:next.command});
          setVoiceNotice("Voice captured. Check the transcription and send it when ready.");
          stopVoice();return;
        }
      }
      setInterim(partial.slice(0,500));
    };
    r.onerror=e=>{if(valid()){stopVoice();if(e.error!=="aborted")setVoiceNotice("Speech recognition stopped: "+e.error);}};
    r.onend=()=>{if(recognition.current===r){stopVoice();if(!finished)setVoiceNotice("Listening ended. Enable again to continue.");}};
    try{r.start();}catch{stopVoice();setVoiceNotice("Could not start microphone.");}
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
          <button type="button" className="secondary-button" disabled={thread.pending||!profile?.shop_id} onClick={()=>smoke(thread.id)}>{thread.pending?"AI working…":"Test AI (synthetic)"}</button>
          <select aria-label="Voice language" value={language} disabled={listening||voiceMode==="checking"} onChange={e=>setLanguage(e.target.value)}>{Object.entries(LANGS).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>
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
          <button type="button" className="secondary-button" disabled={!supported} onClick={()=>startVoice(false)}>{listening||voiceMode==="checking"?"Stop listening":"🎙 Speak"}</button>
        </form>
        <div className="saksh-controls">
          <button type="button" className="secondary-button" disabled={!supported} onClick={()=>startVoice(true)}>{voiceMode!=="off"?"Stop microphone":"Enable Hey Saksh (on-device preview)"}</button>
          <span role="status">{({off:"Microphone off",checking:"Checking local language support…",standby:"Standby · waiting for Hey Saksh",awake:"Listening for command",push:"Listening"})[voiceMode]}</span>
        </div>
        {voiceNotice&&<small role="status">{voiceNotice}</small>}
        {interim&&<div aria-live="off" className="saksh-turn">Live transcript: {interim}</div>}
        {typeof thread.voiceDraft==="string"&&<div className="saksh-edit">
          <label>Review voice transcript<textarea rows={2} value={thread.voiceDraft} maxLength={500} onChange={e=>patch(thread.id,{voiceDraft:e.target.value})}/></label>
          <div className="saksh-controls"><button type="button" className="primary-button" disabled={!thread.voiceDraft.trim()} onClick={()=>{const text=thread.voiceDraft;patch(thread.id,{voiceDraft:null});submit(text,thread.id);}}>Send voice command</button><button type="button" className="secondary-button" onClick={()=>patch(thread.id,{voiceDraft:null})}>Discard</button></div>
        </div>}
        <small>All conversations share one counter cart. Standby requires on-device recognition; push-to-talk may use the browser cloud service. Microphone stops on mode or tab switches. No automatic payments. To use Groq for a natural-language bill draft, type “AI bill: 2 bottles of exact product name”. Only the submitted text is sent; do not include customer or payment details. Review every draft before adding.</small>
      </section>
    </div>
    {active&&<div hidden={thread.view!=="billing"}><POS sakshCommand={command} onSakshResult={onCounterResult} onSakshCounterState={onCounterState}/></div>}
    {active&&thread.view==="dashboard"&&<OwnerCenter/>}
  </div>;
}
