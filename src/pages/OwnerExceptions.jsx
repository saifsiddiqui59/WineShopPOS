import SortableTable from "../components/ui/SortableTable";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import PageHeader from "../components/ui/PageHeader";
import EmptyState from "../components/ui/EmptyState";
import { lossGuide, severityRank } from "../lib/lossGuide";

const money=new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0});

export default function OwnerExceptions(){
  const[rows,setRows]=useState([]);
  const[resolved,setResolved]=useState([]);
  const[days,setDays]=useState(30);
  const[msg,setMsg]=useState("");
  const[busy,setBusy]=useState(false);
  const[loaded,setLoaded]=useState(false);

  async function load(){
    setBusy(true);
    const[a,b]=await Promise.all([
      supabase.rpc("loss_control_exceptions_v3",{p_days:Number(days)}),
      supabase.rpc("loss_control_resolved_activity_v1",{p_days:Number(days)}),
    ]);
    if(a.error||b.error){
      setMsg("Unable to load all Loss & Exceptions activity.");
    }else{
      setRows(a.data||[]);
      setResolved(b.data||[]);
      setMsg("");
      setLoaded(true);
    }
    setBusy(false);
  }

  // Reload whenever the lookback changes (it used to need a separate Refresh press).
  useEffect(()=>{load()},[days]);

  const highCount=useMemo(()=>rows.filter(r=>r.severity==="HIGH").length,[rows]);

  const sorted=useMemo(()=>[...rows].sort((a,b)=>severityRank(a.severity)-severityRank(b.severity)||new Date(b.event_time)-new Date(a.event_time)),[rows]);
  const openAmount=useMemo(()=>rows.reduce((t,r)=>t+Math.abs(Number(r.amount)||0),0),[rows]);

  return <div className="loss-page">
    <PageHeader title="Loss & Exceptions" subtitle="Things that may mean lost money or stock, with what to check next." tier="PRO"/>

    <div className="loss-toolbar">
      <div className="segmented-control" role="group" aria-label="Look back">
        {[7,30,90].map(d=><button key={d} type="button" className={Number(days)===d?"is-active":""} aria-pressed={Number(days)===d} onClick={()=>setDays(d)}>{d} days</button>)}
      </div>
      <button type="button" className="secondary-button" onClick={load} disabled={busy}>{busy?"Refreshing…":"Refresh"}</button>
    </div>

    {msg?<div className="purchase-message error" role="status">{msg}</div>:null}

    {/* Never claim "All clear" before the data has actually loaded. */}
    {!loaded?<div className="loss-status" role="status"><strong>{msg?"Could not check":"Checking…"}</strong><span>{msg?"Press Refresh to try again.":`Looking at the last ${days} days.`}</span></div>:
    <div className={`loss-status ${rows.length?(highCount?"is-high":"is-open"):"is-clear"}`}>
      {rows.length
        ?<><strong>{rows.length} to review{highCount?` · ${highCount} high`:""}</strong><span>About {money.format(openAmount)} involved in the last {days} days</span></>
        :<><strong>All clear</strong><span>Nothing needs review in the last {days} days.</span></>}
    </div>}

    {sorted.length?<section className="loss-list" aria-label="Needs review">
      {sorted.map((r,i)=>{const g=lossGuide(r.exception_type);const sev=String(r.severity||"").toLowerCase();return <article key={`${r.entity_id}-${r.exception_type}-${i}`} className={`loss-card sev-${sev}`}>
        <header><span className={`priority ${sev}`}>{r.severity}</span><h3>{g.title}</h3><span className="loss-amount">{money.format(r.amount||0)}</span></header>
        <p className="loss-summary">{r.summary}</p>
        <p className="loss-when">{new Date(r.event_time).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"})}</p>
        <div className="loss-guide"><p><b>What it means:</b> {g.what}</p><p><b>What to do:</b> {g.next}</p></div>
        <Link className="primary-button loss-open" to={r.action_path||"/owner"}>Open and review</Link>
      </article>})}
    </section>:null}

    <details className="panel loss-resolved">
      <summary><strong>Resolved / audited activity</strong> <span className="muted-text">· {resolved.length} in the last {days} days · history only, not current loss</span></summary>
      {resolved.length===0
        ?<p className="muted-text">No audited corrections in this period.</p>
        :<div className="data-table-wrapper">
          <SortableTable className="data-table" resizeKey="owner-loss-resolved-v1">
            <thead><tr><th>Type</th><th>When</th><th>Summary</th><th>Qty change</th><th>Source</th></tr></thead>
            <tbody>{resolved.map((r,i)=><tr key={`${r.entity_id}-${i}`}>
              <td>{String(r.activity_type||"").replaceAll("_"," ")}</td>
              <td>{new Date(r.event_time).toLocaleString("en-IN")}</td>
              <td>{r.summary}</td>
              <td><strong>{Number(r.quantity_change||0)>0?"+":""}{r.quantity_change||0}</strong></td>
              <td><Link to={r.action_path||"/owner"}>View</Link></td>
            </tr>)}</tbody>
          </SortableTable>
        </div>}
    </details>
  </div>
}
