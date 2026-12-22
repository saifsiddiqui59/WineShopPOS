import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { useScanner } from "../context/ScannerContext";
import { useShop } from "../context/ShopContext";

import {planCountImport} from "../lib/sakshCountWorkspace.mjs";

export default function StockCount({sakshImport=null,sakshRiskLimit=null}={}) {
  const { lastScan, successBeep, errorBeep } = useScanner();
  const { products, getStock, refreshAll } = useShop();

  const [counts, setCounts] = useState([]);
  const [items, setItems] = useState([]);
  const [activeId, setActiveId] = useState("");
  const [message, setMessage] = useState("");
  const [finder, setFinder] = useState("");
  const [uncountedOnly,setUncountedOnly]=useState(false);
  const [countAction,setCountAction]=useState("");
  const [riskRows,setRiskRows]=useState([]);
  const [riskSelected,setRiskSelected]=useState([]);
  const [riskMessage,setRiskMessage]=useState("");
  const [riskBusy,setRiskBusy]=useState(false);
  const riskLock=useRef(false);
  const riskLimit=Number.isInteger(sakshRiskLimit)&&sakshRiskLimit>=1&&sakshRiskLimit<=50?sakshRiskLimit:10;
  async function loadRisk(){
    if(riskLock.current)return;
    riskLock.current=true;setRiskBusy(true);
    try {
      const {data,error}=await supabase.rpc("stock_count_risk_v1",{p_limit:Math.max(20,riskLimit)});
      if(error)throw error;
      setRiskRows(data||[]);setRiskSelected((data||[]).slice(0,riskLimit).map(r=>r.product_id));
      setRiskMessage(data?.length?"Ranked from recorded stock value, approved count differences and recent sales activity.":"No elevated signals found.");
    }catch(e){setRiskRows([]);setRiskSelected([]);setRiskMessage("Risk ranking unavailable: "+e.message);}
    finally{riskLock.current=false;setRiskBusy(false);}
  }
  async function startRiskCount(){
    if(riskLock.current||!riskSelected.length||counts.some(c=>["OPEN","SUBMITTED"].includes(c.status)))return;
    if(!window.confirm("Start a physical count of "+riskSelected.length+" selected products only? Count each selected product explicitly. Other inventory will not be included."))return;
    riskLock.current=true;setRiskBusy(true);
    try{
      const {data,error}=await supabase.rpc("create_risk_stock_count_v1",{p_product_ids:riskSelected});
      if(error)throw error;
      setActiveId(data);await loadCounts();await loadItems(data);
      setMessage("Targeted count started. Count every selected item; submit and approve through the existing workflow.");
    }catch(e){setRiskMessage("Count not confirmed: "+e.message+" Refresh sessions before retrying.");await loadCounts();}
    finally{riskLock.current=false;setRiskBusy(false);}
  }

  useEffect(()=>{if(sakshRiskLimit!==null)void loadRisk();},[sakshRiskLimit]);

  const finderRef = useRef(null);
  const lastHandledScanIdRef = useRef(sakshImport||sakshRiskLimit!==null?lastScan?.id||"":"");
  const importLock=useRef(false);
  const [importBusy,setImportBusy]=useState(false);
  const [importDone,setImportDone]=useState(false);

  const activeProducts = useMemo(
    () => products.filter((product) => product.active),
    [products],
  );

  async function loadCounts() {
    const { data, error } = await supabase
      .from("stock_counts")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(30);

    if (error) {
      setMessage(error.message);
      return;
    }

    const rows = data || [];
    setCounts(rows);

    const current = rows.find((row) =>
      ["OPEN", "SUBMITTED"].includes(row.status),
    );

    if (current && !activeId) setActiveId(current.id);
  }

  async function loadItems(id) {
    if (!id) {
      setItems([]);
      return;
    }

    const { data, error } = await supabase
      .from("stock_count_items")
      .select("*")
      .eq("stock_count_id", id)
      .order("product_id");

    if (error) setMessage(error.message);
    else setItems(data || []);
  }

  useEffect(() => {
    void loadCounts();
  }, []);

  useEffect(() => {
    void loadItems(activeId);
  }, [activeId]);

  const active = counts.find((count) => count.id === activeId);
  const activeStatus = active?.status || "";
  const targeted=String(active?.notes||"").startsWith("Risk-priority count:");

  const itemByProductId = useMemo(
    () => Object.fromEntries(items.map((item) => [item.product_id, item])),
    [items],
  );

  const countableProducts = useMemo(
    () =>
      activeId
        ? activeProducts.filter((product) => Boolean(itemByProductId[product.id]))
        : activeProducts,
    [activeId, activeProducts, itemByProductId],
  );

  const searchResults = useMemo(() => {
    const query = finder.trim().toLowerCase();
    if (!query) return [];

    return countableProducts
      .map((product) => {
        const barcode = String(product.barcode || "").toLowerCase();
        const sku = String(product.sku || "").toLowerCase();

        const searchableFields = [
          product.name,
          product.brand,
          product.sku,
          product.barcode,
          product.category,
          product.subcategory,
          product.size,
          product.sizeMl ? `${product.sizeMl}` : "",
        ]
          .filter(Boolean)
          .map((value) => String(value).toLowerCase());

        let score = 0;
        if (barcode && barcode === query) score = 100;
        else if (sku && sku === query) score = 95;
        else if (String(product.name || "").toLowerCase() === query) score = 90;
        else if (searchableFields.some((value) => value.startsWith(query))) score = 70;
        else if (searchableFields.some((value) => value.includes(query))) score = 50;

        return { product, score };
      })
      .filter((row) => row.score > 0)
      .sort(
        (left, right) =>
          right.score - left.score ||
          String(left.product.name).localeCompare(String(right.product.name)),
      )
      .slice(0, 8)
      .map((row) => row.product);
  }, [finder, countableProducts]);

  const importPlan=sakshImport&&activeStatus==="OPEN"?planCountImport(sakshImport,items,products):null;
  async function transferDraft(){
    if(!sakshImport||importLock.current||importDone||activeStatus!=="OPEN"||!activeId)return;
    if(!importPlan?.ok)return;
    if(!window.confirm("Transfer these reviewed quantities into the selected OPEN count session? Use only while other counters are stopped. Existing differing counts will not be overwritten intentionally. Inventory will not be adjusted."))return;
    importLock.current=true;setImportBusy(true);let applied=0;
    const target=activeId;
    try{
      const read=async()=>{const [session,rows]=await Promise.all([supabase.from("stock_counts").select("id,status").eq("id",target).maybeSingle(),supabase.from("stock_count_items").select("*").eq("stock_count_id",target)]);if(session.error||rows.error||session.data?.status!=="OPEN")throw Error("Selected count is unavailable or no longer open.");return rows.data||[];};
      const initial=planCountImport(sakshImport,await read(),products);if(!initial.ok)throw Error(initial.reason);
      for(const row of initial.pending){
        const current=planCountImport({...sakshImport,rows:[row]},await read(),products);if(!current.ok)throw Error(current.reason);if(!current.pending.length)continue;
        const {error}=await supabase.rpc("set_stock_count_quantity",{p_stock_count_id:target,p_product_id:row.productId,p_quantity:row.quantity});if(error)throw Error("Count save not confirmed. Check session before retrying.");applied++;
      }
      const verified=planCountImport(sakshImport,await read(),products);if(!verified.ok||verified.pending.length)throw Error("Final verification incomplete. Check the official session.");
      setImportDone(true);setMessage("Reviewed counts transferred. Inventory unchanged. Submit and approve separately when the full count is complete.");
    }catch(e){setMessage("Transfer stopped after "+applied+" confirmed write(s). "+e.message+" Refresh and review existing counts; do not blindly retry.");}finally{try{await loadItems(target);await loadCounts();}finally{importLock.current=false;setImportBusy(false);}}
  }
  async function createCount() {
    if(importLock.current)return;
    const { data, error } = await supabase.rpc("create_stock_count", {
      p_notes: "Physical stock count",
    });

    setMessage(
      error
        ? error.message
        : "Stock count started. Scan each physical bottle or use search as fallback.",
    );

    if (!error) {
      setActiveId(data);
      await loadCounts();
      await loadItems(data);
      requestAnimationFrame(() => finderRef.current?.focus());
    }
  }

  async function incrementProduct(product) {
    if(importLock.current)return;
    if (!activeId || activeStatus !== "OPEN") {
      errorBeep();
      setMessage("Start or select an OPEN stock count before counting products.");
      return;
    }

    const item = itemByProductId[product.id];
    if (!item) {
      errorBeep();
      setMessage(
        "This product was not in the count snapshot. Start a new count if Product Master changed.",
      );
      return;
    }

    if (product.barcode) {
      const { data, error } = await supabase.rpc("stock_count_scan", {
        p_stock_count_id: activeId,
        p_barcode: product.barcode,
      });

      if (error) {
        errorBeep();
        setMessage(
          error.message === "PRODUCT_NOT_IN_COUNT_SNAPSHOT"
            ? "Product is not part of this stock-count snapshot."
            : error.message,
        );
        return;
      }

      successBeep();
      setMessage(
        `${data?.[0]?.product_name || product.name}: counted ${data?.[0]?.counted_quantity}`,
      );
    } else {
      const next = Number(item.counted_quantity ?? 0) + 1;
      const { error } = await supabase.rpc("set_stock_count_quantity", {
        p_stock_count_id: activeId,
        p_product_id: product.id,
        p_quantity: next,
      });

      if (error) {
        errorBeep();
        setMessage(error.message);
        return;
      }

      successBeep();
      setMessage(`${product.name}: counted ${next}`);
    }

    setFinder("");
    await loadItems(activeId);
    requestAnimationFrame(() => finderRef.current?.focus());
  }

  useEffect(() => {
    const scanId = lastScan?.id || "";
    if (!scanId) return;

    if (lastHandledScanIdRef.current === scanId) return;
    lastHandledScanIdRef.current = scanId;
    if(importLock.current)return;

    if (!activeId || activeStatus !== "OPEN") {
      errorBeep();
      setMessage("Start or select an OPEN stock count before scanning physical stock.");
      return;
    }

    void (async () => {
      const { data, error } = await supabase.rpc("stock_count_scan", {
        p_stock_count_id: activeId,
        p_barcode: lastScan.barcode,
      });

      if (error) {
        errorBeep();
        setMessage(
          error.message === "PRODUCT_NOT_IN_COUNT_SNAPSHOT"
            ? "Product is not part of this stock-count snapshot."
            : error.message,
        );
        return;
      }

      successBeep();
      setFinder("");
      setMessage(
        `${data?.[0]?.product_name || lastScan.barcode}: counted ${data?.[0]?.counted_quantity}`,
      );

      await loadItems(activeId);
      requestAnimationFrame(() => finderRef.current?.focus());
    })();
  }, [
    lastScan?.id,
    lastScan?.barcode,
    activeId,
    activeStatus,
    successBeep,
    errorBeep,
  ]);

  function handleFinderKeyDown(event) {
    if (event.key !== "Enter") return;
    event.preventDefault();

    const query = finder.trim().toLowerCase();
    if (!query) return;

    const exact = countableProducts.find(
      (product) =>
        String(product.barcode || "").toLowerCase() === query ||
        String(product.sku || "").toLowerCase() === query,
    );

    if (exact) {
      void incrementProduct(exact);
      return;
    }

    if (searchResults.length === 1) {
      void incrementProduct(searchResults[0]);
      return;
    }

    setMessage(
      searchResults.length
        ? "Select the correct product from the search results."
        : "No matching product found.",
    );
  }

  async function setQuantity(item, quantity) {
    if(importLock.current)return;
    const numeric = Number(quantity);
    if (!Number.isInteger(numeric) || numeric < 0) {
      setMessage("Physical count must be a whole number zero or greater.");
      return;
    }

    const { error } = await supabase.rpc("set_stock_count_quantity", {
      p_stock_count_id: activeId,
      p_product_id: item.product_id,
      p_quantity: numeric,
    });

    if (error) setMessage(error.message);
    else await loadItems(activeId);
  }

  async function markUnseenZero() {
    if(importLock.current||targeted)return;
    if (
      !window.confirm(
        "Mark every NOT COUNTED product as physical quantity ZERO? Use only after the physical walk/count is complete.",
      )
    ) {
      return;
    }

    const { data, error } = await supabase.rpc("mark_unseen_stock_count_zero", {
      p_stock_count_id: activeId,
    });

    setMessage(
      error
        ? error.message
        : `${data} previously unseen SKU(s) explicitly marked as physical zero.`,
    );

    if (!error) await loadItems(activeId);
  }

  async function submitCount() {
    if(importLock.current)return;
    if(items.some(item=>item.counted_quantity==null)){setMessage("Some products have not been counted. Enter actual quantities, including explicit zero for physically absent products.");showUncounted();return;}
    const { error } = await supabase.rpc("submit_stock_count", {
      p_stock_count_id: activeId,
    });

    setMessage(error ? "Submission not confirmed. Refresh the count session and review its status before repeating. "+error.message : "Count submitted for approval.");
    setCountAction(error?"refresh":"");
    if (!error) await loadCounts();
  }

  async function approveCount() {
    if(importLock.current)return;
    if (
      !window.confirm(
        "Approve discrepancies and replace system stock with the physical counted stock?",
      )
    ) {
      return;
    }

    const { error } = await supabase.rpc("approve_stock_count", {
      p_stock_count_id: activeId,
    });

    setMessage(
      error
        ? "Approval not confirmed. Check the session status and inventory before repeating. "+error.message
        : "Stock count approved; inventory adjusted and audited.",
    );

    setCountAction(error?"refresh":"");
    if (!error) {
      await Promise.all([loadCounts(), refreshAll()]);
      await loadItems(activeId);
    }
  }

  const baselineItems = useMemo(
    () =>
      activeProducts.map((product) => ({
        id: `baseline-${product.id}`,
        product_id: product.id,
        expected_quantity: getStock(product.id),
        counted_quantity: null,
        first_scanned_at: null,
      })),
    [activeProducts, getStock],
  );

  const visibleItems = activeId ? items : baselineItems;
  const displayedItems=uncountedOnly&&activeStatus==="OPEN"?visibleItems.filter(item=>item.counted_quantity==null):visibleItems;
  function showUncounted(){setUncountedOnly(true);requestAnimationFrame(()=>{const node=document.querySelector(".stock-count-page [data-uncounted=\"true\"] input");node?.scrollIntoView({block:"center"});node?.focus({preventScroll:true});});}

  const summary = useMemo(
    () =>
      visibleItems.reduce(
        (state, item) => {
          state.total += 1;
          if (item.counted_quantity == null) state.unseen += 1;
          else if (item.counted_quantity === item.expected_quantity) state.match += 1;
          else if (item.counted_quantity < item.expected_quantity) state.short += 1;
          else state.excess += 1;
          return state;
        },
        { total: 0, unseen: 0, match: 0, short: 0, excess: 0 },
      ),
    [visibleItems],
  );

  return (
    <div className="stock-count-page">
      <div className="page-heading">
        <div>
          <h2>Physical Stock Count</h2>
          <p>
            Scan every physical bottle like POS. Search by barcode, SKU, name,
            brand, category, subcategory or size only when scanning is not available.
          </p>
        </div>

        {!counts.some((count) =>
          ["OPEN", "SUBMITTED"].includes(count.status),
        ) ? (
          <button className="primary-button" onClick={createCount}>
            Start Stock Count
          </button>
        ) : null}
      </div>

      {message ? <div className="purchase-message" role="status">{message}{countAction==="refresh"&&<div className="button-row"><button type="button" className="secondary-button" disabled={importBusy} onClick={async()=>{await loadCounts();await loadItems(activeId);await refreshAll();}}>Refresh session and inventory</button></div>}</div> : null}
      {sakshImport&&<section className="panel" aria-label="Reviewed stock count transfer"><h3>Transfer reviewed SAKSH counts</h3><p>{sakshImport.rows.length} product(s) · Revision {sakshImport.revision}. Only empty count entries are filled; identical counts are skipped. No stock adjustment.</p><p>{importDone?"Transfer verified.":activeStatus!=="OPEN"?"Start or select an OPEN count session first.":importPlan?.ok?importPlan.pending.length+" new counts; "+importPlan.unchanged+" already match.":importPlan?.reason}</p><button type="button" className="primary-button" disabled={importBusy||importDone||!importPlan?.ok} onClick={transferDraft}>{importBusy?"Transferring…":"Confirm transfer to count session"}</button></section>}

      <section className="panel" aria-label="Risk-based stock count">
        <h3>Count high-risk products first</h3>
        <p>Risk signals are suggestions for physical verification, not proof of loss. Unselected stock is never included in a targeted session.</p>
        <button type="button" className="secondary-button" disabled={riskBusy||importBusy} onClick={loadRisk}>{riskBusy?"Working…":"Find products to verify"}</button>
        {riskMessage&&<p role="status">{riskMessage}</p>}
        {riskRows.length>0&&<><div className="data-table-wrapper"><table className="data-table"><thead><tr><th>Select</th><th>Product</th><th>Risk score</th><th>Reason</th></tr></thead><tbody>{riskRows.map(r=><tr key={r.product_id}><td><input type="checkbox" aria-label={"Select "+r.product_name} checked={riskSelected.includes(r.product_id)} disabled={riskBusy} onChange={e=>setRiskSelected(old=>e.target.checked?[...old,r.product_id]:old.filter(id=>id!==r.product_id))}/></td><td>{r.product_name}</td><td>{r.score}</td><td>{Number(r.previous_variances)>0? r.previous_variances+" previous discrepancies · ":""}{Number(r.units_prior)>=8&&Number(r.units_recent)===0&&r.system_stock>0?"Recent sales inactivity · ":""}Stock at purchase cost ₹{Number(r.stock_value).toLocaleString("en-IN")}</td></tr>)}</tbody></table></div>
        <button type="button" className="primary-button" disabled={riskBusy||importBusy||!riskSelected.length||counts.some(c=>["OPEN","SUBMITTED"].includes(c.status))} onClick={startRiskCount}>Start selected count ({riskSelected.length})</button></>}
        {targeted&&<p role="status"><strong>Targeted session:</strong> count each selected SKU, including explicit zero if physically absent. Other products are not in this session.</p>}
      </section>

      <div className="stats-grid">
        <div className="stat-card"><span>SKUs</span><strong>{summary.total}</strong></div>
        <div className="stat-card"><span>Matched</span><strong>{summary.match}</strong></div>
        <div className="stat-card"><span>Short</span><strong>{summary.short}</strong></div>
        <div className="stat-card"><span>Excess</span><strong>{summary.excess}</strong></div>
        <div className="stat-card"><span>Unseen</span><strong>{summary.unseen}</strong></div>
      </div>

      <section className="panel stock-count-scan-panel" style={{ marginTop: 16 }}>
        <div className="stock-count-scan-header">
          <div>
            <strong>Scan / Search Physical Stock</strong>
            <div className="muted-text">
              Scanner = primary. Search/manual quantity = fallback.
            </div>
          </div>
          <span className={activeStatus === "OPEN" ? "positive" : "muted-text"}>
            {activeStatus === "OPEN" ? "SCANNER READY" : "START AN OPEN COUNT"}
          </span>
        </div>

        <input
          ref={finderRef}
          className="pos-v5h-search-input"
          value={finder}
          disabled={importBusy||activeStatus !== "OPEN"}
          onChange={(event) => setFinder(event.target.value)}
          onKeyDown={handleFinderKeyDown}
          placeholder={
            activeStatus === "OPEN"
              ? "Scan barcode, or search product / SKU / brand / category / size..."
              : "Start Stock Count to enable scan/search"
          }
          autoComplete="off"
          aria-label="Scan barcode or search physical stock"
        />

        {finder.trim() && activeStatus === "OPEN" ? (
          <div className="stock-count-search-results">
            {searchResults.length ? (
              searchResults.map((product) => {
                const item = itemByProductId[product.id];
                return (
                  <button
                    type="button"
                    className="stock-count-search-result"
                    key={product.id}
                    onClick={() => void incrementProduct(product)}
                  >
                    <span>
                      <strong>{product.name}</strong>
                      <small>
                        {[
                          product.brand,
                          product.sku,
                          product.barcode,
                          product.category,
                          product.subcategory,
                          product.size,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </span>
                    <span>
                      System {item?.expected_quantity ?? getStock(product.id)}
                      {" · "}
                      Counted {item?.counted_quantity ?? "—"}
                      {" · "}
                      <strong>Count +1</strong>
                    </span>
                  </button>
                );
              })
            ) : (
              <div className="muted-text">No matching count-snapshot product.</div>
            )}
          </div>
        ) : null}
      </section>

      <div className="panel stock-count-session-panel" style={{ marginTop: 16 }}>
        <label>
          Count Session
          <select
            value={activeId}
            disabled={importBusy}
            onChange={(event) => {if(!importLock.current){setActiveId(event.target.value);setImportDone(false);}}}
          >
            <option value="">Current inventory baseline</option>
            {counts.map((count) => (
              <option key={count.id} value={count.id}>
                {count.count_number} · {count.status}
              </option>
            ))}
          </select>
        </label>

        {active ? (
          <div className="button-row" style={{ marginTop: 10 }}>
            {activeStatus === "OPEN" ? (
              <>
                <button className="secondary-button" disabled={targeted||importBusy} onClick={markUnseenZero}>
                  Mark Unseen = 0
                </button>
                <button className="primary-button" onClick={submitCount}>
                  Submit Count
                </button>
              </>
            ) : null}
            {activeStatus === "SUBMITTED" ? (
              <button className="primary-button" onClick={approveCount}>
                Approve & Adjust Inventory
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <section className="panel" style={{ marginTop: 16 }}>
        {activeStatus==="OPEN"&&<div className="button-row" style={{marginBottom:12}}>
          <button type="button" className="secondary-button" aria-pressed={!uncountedOnly} onClick={()=>setUncountedOnly(false)}>All products</button>
          <button type="button" className="secondary-button" aria-pressed={uncountedOnly} onClick={showUncounted}>Uncounted only ({summary.unseen})</button>
          <small>{summary.unseen?"Enter the actual quantity for each uncounted product. Zero means physically absent.":"Every loaded product has a count. Review differences before submitting."}</small>
        </div>}
        {!activeId ? (
          <div className="stock-count-guidance">
            <strong>No physical count session is open.</strong>
            <span>
              This is system stock only. Start Stock Count before physical counting.
            </span>
          </div>
        ) : null}

        <div className="data-table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>System</th>
                <th>Counted</th>
                <th>Count Status</th>
                <th>Difference</th>
              </tr>
            </thead>
            <tbody>
              {displayedItems.map((item) => {
                const product = products.find(
                  (row) => row.id === item.product_id,
                );
                const difference =
                  item.counted_quantity == null
                    ? null
                    : item.counted_quantity - item.expected_quantity;

                let countStatus = "NOT COUNTED";
                if (item.counted_quantity != null && item.first_scanned_at) {
                  countStatus = "COUNTED";
                } else if (item.counted_quantity === 0) {
                  countStatus = "MARKED ZERO";
                }

                return (
                  <tr key={item.id} data-uncounted={item.counted_quantity==null?"true":"false"}>
                    <td>{product?.name || item.product_id.slice(0, 8)}</td>
                    <td>{item.expected_quantity}</td>
                    <td>
                      {activeId ? (
                        <input
                          aria-label={"Actual count for "+(product?.name||item.product_id.slice(0,8))}
                          type="number"
                          min="0"
                          step="1"
                          value={item.counted_quantity ?? ""}
                          placeholder="unseen"
                          disabled={importBusy||activeStatus !== "OPEN"}
                          onChange={(event) => {
                            if (event.target.value !== "") {
                              void setQuantity(item, event.target.value);
                            }
                          }}
                        />
                      ) : (
                        <span className="muted-text">Not started</span>
                      )}
                    </td>
                    <td>{activeId ? countStatus : "BASELINE"}</td>
                    <td
                      className={
                        difference < 0
                          ? "negative"
                          : difference > 0
                            ? "positive"
                            : ""
                      }
                    >
                      {difference == null ? "—" : difference}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
