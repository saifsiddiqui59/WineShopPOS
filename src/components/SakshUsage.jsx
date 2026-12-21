import {useEffect,useState} from "react";
import {quotaPercent} from "../../supabase/functions/saksh-dev/usage.mjs";
import {contextHistory,CONTEXT_MODES} from "../../supabase/functions/saksh-dev/context.mjs";
export default function SakshUsage({usage,context}){
 const [now,setNow]=useState(Date.now);
 useEffect(()=>{setNow(Date.now());if(!usage)return;const timer=setInterval(()=>setNow(Date.now()),30000);return()=>clearInterval(timer);},[usage]);
 const percent=quotaPercent(usage,now),known=percent!==null&&now-usage.observed_at<=86400000;
 const capacity=CONTEXT_MODES.map(mode=>contextHistory(context,mode)).reduce((max,rows)=>Math.max(max,Math.ceil(Math.max(rows.length/6,rows.reduce((sum,row)=>sum+row.content.length,0)/4000)*100)),0);
 const stale=known&&now-usage.observed_at>300000;
 const last=known?new Date(usage.observed_at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"}):null;
 return <details className="saksh-usage">
  <summary aria-label={known?"Groq usage "+percent+" percent":"Groq usage not yet reported"}><span className="saksh-usage-ring" style={{"--usage-angle":(known?percent*3.6:0)+"deg","--usage-color":known&&percent>=90?"var(--ws-warning)":"var(--sk-muted)"}} aria-hidden="true"/><span title={stale?"Last reported usage; may have changed":undefined}>Groq {known?percent+"%"+(stale?"*":""):"—"}</span></summary>
  <div className="saksh-usage-popover">
   <strong>AI usage</strong>
   <div className="saksh-usage-row"><span>Groq daily requests</span><span>{known?percent+"% used":"Not reported"}</span></div>
   <div className="saksh-usage-track"><i style={{width:(known?percent:0)+"%"}}/></div>
   <small>{known?(usage.limit-usage.remaining)+" / "+usage.limit+" used · "+usage.remaining+" remaining":"Updates after the next Groq response. No extra request is sent."}</small>
   {known&&<small>{usage.model} · Last reported {last}{stale?" (* may be stale)":""}. Shared organization quota.</small>}
   {known&&usage.reset_at!==null&&<small>Reported reset: {new Date(usage.reset_at).toLocaleString()}</small>}
   <div className="saksh-usage-row"><span>Saved chat context</span><span>{capacity}%</span></div>
   <div className="saksh-usage-track"><i style={{width:capacity+"%"}}/></div>
   <small>SAKSH history budget (up to 6 messages / 4,000 characters per mode), not the model context window.</small>
  </div>
 </details>;
}
