import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";
import PageHeader from "../components/ui/PageHeader";
import { purchaseSummaryLines, telegramShareLink } from "../lib/purchasePlan";
import { Link } from "react-router-dom";

const money=new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",minimumFractionDigits:2,maximumFractionDigits:2});

export default function OwnerWhatsApp(){
  const{profile}=useAuth();
  const[s,setS]=useState({});
  const[msg,setMsg]=useState("");
  const[busy,setBusy]=useState(false);
  const[plan,setPlan]=useState(null);

  async function load(){
    setBusy(true);
    const[{data,error},pp]=await Promise.all([
      supabase.rpc("owner_center_summary",{}),
      supabase.rpc("predictive_purchase_plan_v1",{p_horizon_days:60}),
    ]);
    if(error)setMsg("Unable to generate summary.");
    else{setS(data||{});setMsg("");}
    setPlan(pp.error?null:pp.data||null);
    setBusy(false);
  }
  useEffect(()=>{void load()},[]);

  const text=useMemo(()=>[
    "WineShopPOS — Business Summary",
    `Shop: ${profile?.shop_name||"Current Shop"}`,
    `Period: ${s.from||""} to ${s.to||""}`,
    `Net Revenue: ${money.format(s.revenue||0)}`,
    `Bills: ${s.bills||0}`,
    `Invoice Discounts: ${money.format(s.discounts||0)}`,
    `Approved Returns: ${money.format(s.returns||0)}`,
    `FIFO COGS: ${money.format(s.cogs||0)}`,
    `Gross Profit: ${money.format(s.gross_profit||0)}`,
    `Expenses: ${money.format(s.expenses||0)}`,
    `Operating Profit: ${money.format(s.operating_profit||0)}`,
    `Current FIFO Inventory Cost: ${money.format(s.inventory_cost||0)}`,
    `Cash Variance: ${money.format(s.cash_variance||0)}`,
    `Low Stock SKUs: ${s.low_stock_count||0}`,
    ...(plan?["","Purchasing",...purchaseSummaryLines(plan)]:[]),
    "Note: Net Revenue and profit already reflect invoice discounts and approved returns.",
  ].join("\n"),[s,profile,plan]);

  function share(){window.open(`https://wa.me/?text=${encodeURIComponent(text)}`,"_blank","noopener,noreferrer")}
  async function copy(){try{await navigator.clipboard.writeText(text);setMsg("Summary copied.");}catch{setMsg("Copy is unavailable in this browser. Use the preview text or Share with Owner.");}}

  return <div>
    <PageHeader title="Owner WhatsApp Summary" subtitle="Generate a reconciled owner summary. Nothing is sent automatically." tier="PLUS"/>
    <div className="panel filter-bar"><button className="secondary-button" onClick={load} disabled={busy}>{busy?"Refreshing...":"Refresh Summary"}</button><button className="secondary-button" onClick={copy}>Copy Summary</button></div>
    {msg?<div className="purchase-message">{msg}</div>:null}
    <div className="settings-grid" style={{marginTop:16}}>
      <section className="panel"><h3>Preview</h3><pre className="share-preview">{text}</pre><button className="primary-button" onClick={share}>Share with Owner</button> <button className="secondary-button" onClick={()=>window.open(telegramShareLink(text),"_blank","noopener,noreferrer")}>Share on Telegram</button></section>
      <section className="panel"><h3>Privacy & Sending</h3><p>WineShopPOS does not call a WhatsApp API, does not send background alerts and does not schedule messages.</p><p>Your device opens WhatsApp or WhatsApp Web with this text. The user chooses the recipient and manually sends it.</p><p>Want summaries automatically? <Link to="/owner/telegram">Telegram Alerts</Link> sends shift and purchase summaries to the owner's Telegram for free.</p></section>
    </div>
  </div>
}
