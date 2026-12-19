import SortableTable from "../components/ui/SortableTable";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { useShop } from "../context/ShopContext";
import PageHeader from "../components/ui/PageHeader";
import EmptyState from "../components/ui/EmptyState";
import LoadingState from "../components/ui/LoadingState";
import StatusBadge from "../components/ui/StatusBadge";
import { formatDateIN } from "../lib/dateFormat";
import { HorizontalBarChartCard, LineChartCard } from "../components/charts/BusinessCharts";

const money=new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",minimumFractionDigits:2,maximumFractionDigits:2});

function matchesTableFilter(row,query){
  if(!query)return true;
  return Object.values(row||{}).some((value)=>String(value??"").toLowerCase().includes(query));
}

export default function PurchaseIntelligence(){
  const{products}=useShop();
  const[productId,setProductId]=useState("");
  const[comparison,setComparison]=useState([]);
  const[suppliers,setSuppliers]=useState([]);
  const[scores,setScores]=useState([]);
  const[coach,setCoach]=useState([]);
  const[history,setHistory]=useState([]);
  const[loading,setLoading]=useState(false);
  const[message,setMessage]=useState("");
  const[tableFilter,setTableFilter]=useState("");
  const selected=useMemo(()=>products.find((p)=>p.id===productId),[products,productId]);
  const filterQuery=tableFilter.trim().toLowerCase();
  const filteredComparison=useMemo(()=>comparison.filter((r)=>matchesTableFilter(r,filterQuery)),[comparison,filterQuery]);
  const filteredHistory=useMemo(()=>history.filter((r)=>matchesTableFilter(r,filterQuery)),[history,filterQuery]);
  const filteredScores=useMemo(()=>scores.filter((r)=>matchesTableFilter(r,filterQuery)),[scores,filterQuery]);
  const filteredCoach=useMemo(()=>coach.filter((r)=>matchesTableFilter(r,filterQuery)),[coach,filterQuery]);
  const filteredSuppliers=useMemo(()=>suppliers.filter((r)=>matchesTableFilter(r,filterQuery)),[suppliers,filterQuery]);

  async function loadSupplierIntelligence(){
    const[a,b,c]=await Promise.all([
      supabase.rpc("supplier_intelligence",{p_days:180}),
      supabase.rpc("supplier_performance_scores",{p_days:180}),
      supabase.rpc("purchase_coach_v2",{p_days:30})
    ]);
    if(a.error||b.error||c.error)setMessage("Unable to load all purchase intelligence.");
    else setMessage("");
    if(!a.error)setSuppliers(a.data||[]);
    if(!b.error)setScores(b.data||[]);
    if(!c.error)setCoach(c.data||[]);
  }
  useEffect(()=>{void loadSupplierIntelligence()},[]);

  async function inspectProduct(id){
    setProductId(id);setComparison([]);setHistory([]);setMessage("");
    if(!id)return;
    setLoading(true);
    const[compare,price]=await Promise.all([
      supabase.rpc("supplier_price_comparison_v2",{p_product_id:id,p_days:180}),
      supabase.rpc("purchase_price_history_v2",{p_product_id:id,p_limit:24})
    ]);
    if(compare.error||price.error)setMessage("Unable to load landed-cost intelligence for this product.");
    else{setComparison(compare.data||[]);setHistory(price.data||[])}
    setLoading(false);
  }

  const latest=history[0],previous=history[1];
  const latestLanded=latest?Number(latest.landed_unit_cost??latest.purchase_price):null;
  const previousLanded=previous?Number(previous.landed_unit_cost??previous.purchase_price):null;
  const landedDiff=latestLanded!==null&&previousLanded!==null?latestLanded-previousLanded:null;
  const pct=previousLanded>0?landedDiff/previousLanded*100:null;
  const marginPct=selected?.price>0&&latestLanded!==null?(selected.price-latestLanded)/selected.price*100:null;
  const priceTrend=useMemo(()=>history.slice().reverse().map((r)=>({label:r.invoice_date||"Purchase",value:Number(r.landed_unit_cost??r.purchase_price??0)})),[history]);
  const supplierChart=useMemo(()=>comparison.slice().sort((a,b)=>Number(a.avg_landed_cost||0)-Number(b.avg_landed_cost||0)).map((r)=>({label:r.supplier_name||"Supplier",value:Number(r.avg_landed_cost||0)})),[comparison]);

  return <div>
    <PageHeader title="Smart Purchase Intelligence" subtitle="Supplier score, landed-cost trends, return-adjusted demand, overbuy warnings and reorder coaching." tier="PRO"/>
    {message?<div className="purchase-message">{message}</div>:null}

    <section className="panel intelligence-filter" style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(240px,1fr))",gap:12}}>
      <label>Analyze Product<select value={productId} onChange={(e)=>inspectProduct(e.target.value)}><option value="">Select product</option>{products.filter((p)=>p.active).map((p)=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>Filter Tables<input type="search" value={tableFilter} onChange={(e)=>setTableFilter(e.target.value)} placeholder="Supplier, product, action, amount..." aria-label="Filter Purchase Intelligence tables"/></label>
    </section>

    {loading?<LoadingState label="Analyzing landed-cost history..."/>:null}

    {selected&&!loading?<>
      <div className="metric-grid four" style={{marginTop:16}}>
        <div className="metric-card"><span>Current Selling Price</span><strong>{money.format(selected.price)}</strong></div>
        <div className="metric-card"><span>Latest Landed Cost</span><strong>{latestLanded===null?"No history":money.format(latestLanded)}</strong><small>{latest?`Invoice purchase price ${money.format(latest.purchase_price||0)}`:"FIFO/profitability uses landed cost"}</small></div>
        <div className="metric-card"><span>Landed Cost Change</span><strong>{landedDiff===null?"-":`${landedDiff>=0?"+":""}${money.format(landedDiff)}${pct===null?"":` (${pct.toFixed(2)}%)`}`}</strong></div>
        <div className="metric-card"><span>Estimated Gross Margin</span><strong>{marginPct===null?"-":`${marginPct.toFixed(2)}%`}</strong><small>Based on latest landed unit cost</small></div>
      </div>
      <div className="dashboard-chart-grid" style={{marginTop:16}}>
        <LineChartCard title="Landed Cost Trend" subtitle="Historical landed unit cost for the selected SKU" data={priceTrend} formatValue={(v)=>money.format(v)}/>
        <HorizontalBarChartCard title="Supplier Average Landed Cost" subtitle="Lower bars indicate more competitive historical landed cost" data={supplierChart} formatValue={(v)=>money.format(v)}/>
      </div>
      <div className="settings-grid" style={{marginTop:16}}>
        <section className="panel"><h3>Supplier Price Comparison</h3>{comparison.length===0?<EmptyState title="No supplier history yet" message="Receive this product from suppliers to build comparison history."/>:<div className="data-table-wrapper"><SortableTable className="data-table" showSerial><thead><tr><th>Supplier</th><th>Purchases</th><th>Units</th><th>Avg Invoice</th><th>Avg Landed</th><th>Min Landed</th><th>Max Landed</th><th>Last Landed</th></tr></thead><tbody>{filteredComparison.map((r)=><tr key={r.supplier_id}><td>{r.supplier_name||"Supplier"}</td><td>{r.purchase_count}</td><td>{r.total_units}</td><td>{money.format(r.avg_price||0)}</td><td>{money.format(r.avg_landed_cost||0)}</td><td>{money.format(r.min_landed_cost||0)}</td><td>{money.format(r.max_landed_cost||0)}</td><td>{money.format(r.last_landed_cost||0)}</td></tr>)}</tbody></SortableTable></div>}</section>
        <section className="panel"><h3>Recent Cost History</h3>{history.length===0?<EmptyState title="No cost history" message="Purchase receipts will populate this timeline."/>:<div className="data-table-wrapper"><SortableTable className="data-table" showSerial><thead><tr><th>Date</th><th>Supplier</th><th>Invoice Price</th><th>Landed Cost</th></tr></thead><tbody>{filteredHistory.slice(0,10).map((r,i)=><tr key={`${r.invoice_date||i}-${r.invoice_date}`}><td>{formatDateIN(r.invoice_date)}</td><td>{r.supplier_name||"-"}</td><td>{money.format(r.purchase_price||0)}</td><td>{money.format(r.landed_unit_cost??r.purchase_price??0)}</td></tr>)}</tbody></SortableTable></div>}</section>
      </div>
    </>:null}

    <section className="panel" style={{marginTop:16}}>
      <h3>Supplier Performance Score · Last 180 Days</h3>
      {scores.length===0?<EmptyState title="No supplier score yet" message="Purchases and purchase orders will build the score."/>:<div className="data-table-wrapper"><SortableTable className="data-table sticky" showSerial><thead><tr><th>Supplier</th><th>Score</th><th>Fill</th><th>On Time</th><th>Returns</th><th>Price Variation</th><th>Spend</th><th>Outstanding</th></tr></thead><tbody>{filteredScores.map((r)=><tr key={r.supplier_id}><td>{r.supplier_name}</td><td><strong>{Number(r.score).toFixed(1)}/100</strong></td><td>{Number(r.fill_rate).toFixed(1)}%</td><td>{Number(r.on_time_rate).toFixed(1)}%</td><td>{Number(r.return_rate).toFixed(1)}%</td><td>{Number(r.price_variation).toFixed(1)}%</td><td>{money.format(r.total_spend)}</td><td>{money.format(r.outstanding)}</td></tr>)}</tbody></SortableTable></div>}
    </section>

    <section className="panel" style={{marginTop:16}}>
      <h3>Purchase Coach</h3>
      <p className="muted-text">Reorder rows come from the Purchase Planner (festivals, dry days, delivery time, open POs). Also flags no-movement, overstock and margin risk from recent landed supplier cost.</p>
      {coach.length===0?<EmptyState title="No purchase action needed" message="No configured reorder/overbuy/margin condition is currently triggered."/>:<div className="data-table-wrapper"><SortableTable className="data-table sticky" showSerial><thead><tr><th>Priority</th><th>Product</th><th>Action</th><th>Stock</th><th>Net 30d Sales</th><th>Days Cover</th><th>Recommended Qty</th><th>Best Supplier</th><th>Recent Landed Cost</th><th>Margin</th><th>Why</th></tr></thead><tbody>{filteredCoach.map((r)=><tr key={`${r.product_id}-${r.recommendation_type}`}><td><span style={{display:"none"}}>{r.priority}</span><StatusBadge status={r.priority}/></td><td>{r.product_name}</td><td>{r.recommendation_type.replaceAll("_"," ")}</td><td>{r.current_stock}</td><td>{r.units_sold}</td><td>{r.days_cover??"-"}</td><td>{r.recommended_quantity}</td><td>{r.best_supplier_name||"-"}</td><td>{r.best_recent_cost==null?"-":money.format(r.best_recent_cost)}</td><td>{r.estimated_margin_percent==null?"-":`${Number(r.estimated_margin_percent).toFixed(1)}%`}</td><td>{r.message}</td></tr>)}</tbody></SortableTable></div>}
    </section>

    <section className="panel" style={{marginTop:16}}>
      <h3>Supplier Intelligence · Last 180 Days</h3>
      {suppliers.length===0?<EmptyState title="No supplier activity yet" message="Purchases and supplier payments will build reliability and price history."/>:<div className="data-table-wrapper"><SortableTable className="data-table" showSerial><thead><tr><th>Supplier</th><th>Purchases</th><th>Purchase Total</th><th>Returns</th><th>Outstanding</th><th>Ordered</th><th>Received</th><th>Variance</th></tr></thead><tbody>{filteredSuppliers.map((r)=><tr key={r.supplier_id}><td>{r.supplier_name}</td><td>{r.purchase_count}</td><td>{money.format(r.purchase_total)}</td><td>{money.format(r.return_total)}</td><td>{money.format(r.outstanding)}</td><td>{r.po_ordered}</td><td>{r.po_received}</td><td>{r.receive_variance}</td></tr>)}</tbody></SortableTable></div>}
    </section>
  </div>
}
