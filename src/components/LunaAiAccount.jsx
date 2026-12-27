import {useEffect,useState} from "react";
import {connectAccount} from "../lib/lunaAiAccount.mjs";
import {supabase} from "../lib/supabase";

/** Lets the owner connect this shop's own free AI account, so that shops do not share one free limit. */
export default function LunaAiAccount({shopId,askLuna}){
  const [since,setSince]=useState(null),[notice,setNotice]=useState("Checking…"),[busy,setBusy]=useState(false);
  async function refresh(){
    const {data,error}=await supabase.rpc("ai_shop_account",{p_anchor_shop_id:shopId});
    setSince(data?.connected_at||null);
    setNotice(error?"Could not check this shop's AI account. Luna keeps using the shared free AI.":"");
  }
  useEffect(()=>{void refresh();},[shopId]); // eslint-disable-line react-hooks/exhaustive-deps
  async function connect(){
    setNotice("Approve Luna in the tab that opened. Sign in there with the shop's own email.");
    try{
      await connectAccount((code,verifier)=>askLuna({mode:"connect_ai",code,verifier}));
      await refresh();
    }catch(e){if(e.message!=="Started again.")setNotice(e.message);}
  }
  async function disconnect(){
    if(!window.confirm("Disconnect this shop's own AI account? Luna will use the shared free AI again."))return;
    setBusy(true);
    const {error}=await supabase.rpc("ai_set_shop_account",{p_anchor_shop_id:shopId});
    await refresh();
    setNotice(error?"Could not disconnect. Try again.":"Disconnected. To remove Luna's key completely, delete it on openrouter.ai under Settings, Keys.");
    setBusy(false);
  }
  return <details><summary>This shop's own free AI account</summary>
    <p>{since?"Connected on "+new Date(since).toLocaleDateString("en-IN",{dateStyle:"medium"})+". Luna uses this shop's own account first, and the shared free AI when its free questions for the day are used up."
      :"Luna uses the free AI that all shops share. Connect this shop's own OpenRouter account to get its own free questions, about 50 a day. Luna uses free models only."}</p>
    <button type="button" className="secondary-button" disabled={busy} onClick={connect}>{since?"Connect another account":"Connect free AI account"}</button>
    {since&&<button type="button" className="secondary-button" disabled={busy} onClick={disconnect}>Disconnect</button>}
    {notice&&<p role="status">{notice}</p>}
  </details>;
}
