import {useEffect,useState} from "react";
import {supabase} from "../lib/supabase";

/** Shows whether this shop has its own free AI account. The one-time Windows package sets it up (LunaAiSetup.jsx). */
export default function LunaAiAccount({shopId}){
  const [since,setSince]=useState(null),[notice,setNotice]=useState("Checking…"),[busy,setBusy]=useState(false);
  async function refresh(){
    const {data,error}=await supabase.rpc("ai_shop_account",{p_anchor_shop_id:shopId});
    setSince(data?.connected_at||null);
    setNotice(error?"Could not check this shop's AI account. Luna keeps using the shared free AI.":"");
  }
  useEffect(()=>{
    void refresh();
    window.addEventListener("focus",refresh); // back from the setup tab
    return()=>window.removeEventListener("focus",refresh);
  },[shopId]); // eslint-disable-line react-hooks/exhaustive-deps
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
      :"Not connected yet, so Luna uses the free AI that all shops share. The one-time Windows package sets up this shop's own account, with about 50 free questions a day. If the app is already installed, connect it here."}</p>
    {since?<button type="button" className="secondary-button" disabled={busy} onClick={disconnect}>Disconnect</button>
      :<a className="secondary-button" href="./?setup=ai" target="_blank" rel="noopener">Connect free AI account</a>}
    {notice&&<p role="status">{notice}</p>}
  </details>;
}
