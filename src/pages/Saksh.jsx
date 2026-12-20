import { useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useScanner } from "../context/ScannerContext";
import POS from "./POS";
import OwnerCenter from "./OwnerCenter";
import "./saksh.css";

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
export default function Saksh() {
  const {session,profile}=useAuth();
  const {lastScan}=useScanner();
  const [mode,setMode]=useState("billing");
  const [command,setCommand]=useState(null);
  const [input,setInput]=useState("");
  const [turns,setTurns]=useState([]);
  const [language,setLanguage]=useState("en-IN");
  const [listening,setListening]=useState(false);
  const [speechEnabled,setSpeechEnabled]=useState(false);
  const [testing,setTesting]=useState(false);
  const [connection,setConnection]=useState("Checking backend…");
  const recognition=useRef(null);
  const commandSeq=useRef(0);
  const lastScanId=useRef(lastScan?.id);
  const supported=Boolean(window.SpeechRecognition||window.webkitSpeechRecognition);
  const say=(message)=> {
    setTurns(previous=>[...previous,{role:"Saksh",message}].slice(-30));
    if(speechEnabled&&window.speechSynthesis&&!recognition.current){
      const utterance=new SpeechSynthesisUtterance(message);
      utterance.lang=language;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
    }
  };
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
    setMode("billing");
  },[lastScan?.id]);
  useEffect(()=>()=>{recognition.current?.abort();window.speechSynthesis?.cancel();},[]);
  function submit(raw){
    const text=tidy(raw);if(!text)return;
    setInput("");
    setTurns(previous=>[...previous,{role:"You",message:text}].slice(-30));
    const next=parseSakshCommand(text);
    if(next.type==="dashboard"){setMode("dashboard");say("Opening the existing owner dashboard.");return;}
    if(next.type==="billing"){setMode("billing");say("Billing workspace ready. Scan a product or say its exact catalogue name.");return;}
    if(next.type==="review"){setMode("billing");say("Review the cart and payment in the billing panel, then use its existing confirmation or print control.");return;}
    if(["search","add","payment"].includes(next.type)){setMode("billing");setCommand({...next,id:++commandSeq.current});return;}
    say("This preview supports dashboard, billing, search, add one exact product, and cash, UPI or card selection. Full AI business commands are not enabled yet.");
  }
  function listen(){
    if(recognition.current){recognition.current.stop();return;}
    const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!Speech){say("Speech recognition is unavailable in this browser. Use text commands.");return;}
    window.speechSynthesis?.cancel();
    const r=new Speech();recognition.current=r;
    r.lang=language;r.continuous=false;r.interimResults=false;r.maxAlternatives=1;
    r.onstart=()=>setListening(true);
    r.onresult=e=>{const text=e.results?.[0]?.[0]?.transcript;if(text)submit(text);};
    r.onerror=e=>{if(e.error!=="aborted")say("Speech recognition unavailable: "+e.error);};
    r.onend=()=>{if(recognition.current===r)recognition.current=null;setListening(false);};
    try{r.start();}catch{recognition.current=null;setListening(false);say("Could not start microphone.");}
  }
  async function smoke(){
    if(testing||!session?.access_token||!profile?.shop_id)return;
    setTesting(true);
    try{
      const res=await fetch(DEV+"/functions/v1/saksh-dev",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({mode:"smoke",selected_shop_id:profile.shop_id})});
      const result=await res.json();
      if(!res.ok)throw Error(result.error||"Synthetic test failed");
      say("Synthetic AI test: "+result.answer);
    }catch(e){say("Synthetic AI test failed: "+e.message);}
    finally{setTesting(false);}
  }
  if(String(import.meta.env.VITE_SUPABASE_URL||"").replace(/\/$/,"")!==DEV)return null;
  return <div className="saksh-workspace">
    <header className="saksh-header"><div><div className="saksh-kicker">DEV · INTELLIGENT SHOP OPERATOR</div><h1>SAKSH</h1><p>One workspace for your existing shop engine.</p></div><div className="saksh-connection" role="status">{connection}<br/>USB scanner events supported</div></header>
    <section className="saksh-console no-print" aria-label="Saksh commands">
      <div className="saksh-controls">
        <button type="button" className={mode==="billing"?"primary-button":"secondary-button"} onClick={()=>setMode("billing")}>Billing</button>
        <button type="button" className={mode==="dashboard"?"primary-button":"secondary-button"} onClick={()=>setMode("dashboard")}>Dashboard</button>
        <button type="button" className="secondary-button" disabled={testing||!profile?.shop_id} onClick={smoke}>{testing?"Testing Groq…":"Test AI (synthetic)"}</button>
        <select aria-label="Voice language" value={language} disabled={listening} onChange={e=>setLanguage(e.target.value)}>{Object.entries(LANGS).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>
        <label><input type="checkbox" checked={speechEnabled} onChange={e=>{setSpeechEnabled(e.target.checked);if(!e.target.checked)window.speechSynthesis?.cancel();}}/> Spoken replies</label>
      </div>
      <div className="saksh-log" role="log" aria-live="polite">{turns.length?turns.map((t,i)=><div key={i}><strong>{t.role}</strong> · {t.message}</div>):<p>Scan a product, or say “start billing”, “show dashboard”, “search Kingfisher”, or “cash”.</p>}</div>
      <form className="saksh-input" onSubmit={e=>{e.preventDefault();submit(input);}}>
        <input value={input} onChange={e=>setInput(e.target.value)} maxLength={500} aria-label="Saksh command" placeholder="Type a command…"/>
        <button type="submit" className="primary-button" disabled={!input.trim()}>Send</button>
        <button type="button" className="secondary-button" disabled={!supported} onClick={listen}>{listening?"Stop listening":"🎙 Speak"}</button>
      </form>
      <small>Push-to-talk preview. Browser speech recognition may use its provider’s cloud service. No background recording or automatic payment. Wake word and streaming voice are pending.</small>
    </section>
    <div hidden={mode!=="billing"}><POS sakshCommand={command} onSakshResult={say}/></div>
    {mode==="dashboard"&&<OwnerCenter/>}
  </div>;
}
