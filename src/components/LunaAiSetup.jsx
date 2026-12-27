import {useEffect,useRef,useState} from "react";
import {Outlet} from "react-router-dom";
import {useAuth} from "../context/AuthContext";
import {sakshAvailable} from "../lib/sakshMode";
import {supabase} from "../lib/supabase";
import {approvalAnswer,approvalUrl,endSetup,setupWanted} from "../lib/lunaAiAccount.mjs";

const READING_TIME=6000;

/** First-time step after the one-time Windows package: the owner's approval page for the shop's own free AI account opens by itself. */
export default function LunaAiSetup(){
  const {profile}=useAuth(),shop=profile?.shop_id;
  const [wanted,setWanted]=useState(()=>sakshAvailable&&setupWanted());
  const [step,setStep]=useState("checking"),[problem,setProblem]=useState("");
  const timer=useRef();
  const run=wanted&&profile?.role==="ADMIN"&&Boolean(shop);
  function finish(){clearTimeout(timer.current);endSetup();setWanted(false);}
  async function start(){
    try{
      const answer=approvalAnswer();
      if(answer){
        setStep("connecting");
        if(!answer.code)throw Error("OpenRouter did not send the approval.");
        const {error}=await supabase.functions.invoke("saksh-dev",{body:{mode:"connect_ai",selected_shop_id:shop,code:answer.code,verifier:answer.verifier}});
        if(error)throw Error((await error.context?.json?.().catch(()=>null))?.error||"Luna's server did not answer.");
        return setStep("done");
      }
      const {data,error}=await supabase.rpc("ai_shop_account",{p_anchor_shop_id:shop});
      if(error||data?.connected_at)return finish(); // never keep a shop out of the app because of this step
      const url=await approvalUrl();
      setStep("opening");
      timer.current=setTimeout(()=>location.assign(url),READING_TIME);
    }catch(e){setProblem(e.message);setStep("failed");}
  }
  useEffect(()=>{
    if(!run)return;
    timer.current=setTimeout(start,0);
    return()=>clearTimeout(timer.current);
  },[run]); // eslint-disable-line react-hooks/exhaustive-deps

  if(!run)return <Outlet/>;
  if(step==="checking")return <div className="wsp-legal-loading">Checking this shop's free AI account…</div>;
  return <div className="wsp-legal-screen"><section className="wsp-legal-card">
    <div className="wsp-legal-kicker">ONE-TIME SHOP SETUP</div>
    <h1>This shop's own free AI account</h1>
    <div className="wsp-legal-content" role="status">
      {step==="opening"&&<><p>OpenRouter, the free AI service Luna uses, opens in a few seconds.</p><p>Sign in there with <strong>the shop's own email</strong>, or create a free account, and approve Luna. You do this only once. Luna uses free models only.</p></>}
      {step==="connecting"&&<p>Connecting this shop…</p>}
      {step==="done"&&<p>Connected. Luna now uses this shop's own free AI account on all its PCs and phones.</p>}
      {step==="failed"&&<><p>Not connected. {problem}</p><p>Luna works in the meantime with the free AI that all shops share.</p></>}
    </div>
    <div className="button-row">
      {step==="done"&&<button type="button" className="primary-button" onClick={finish}>Open WineShopPOS</button>}
      {step==="failed"&&<button type="button" className="primary-button" onClick={start}>Connect again</button>}
      {(step==="opening"||step==="failed")&&<button type="button" className="secondary-button" onClick={finish}>Skip for now</button>}
    </div>
  </section></div>;
}
