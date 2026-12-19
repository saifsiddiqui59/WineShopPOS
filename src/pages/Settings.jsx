import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";
import { useShop } from "../context/ShopContext";
import PageHeader from "../components/ui/PageHeader";
import LoadingState from "../components/ui/LoadingState";
import { loadedCount } from "../lib/adminData.js";

const emptyForm = {
  shopName: "", shopSlug: "", storeAddress: "", storePhone: "", taxRegistrationNumber: "",
  currencyCode: "INR", currencySymbol: "₹", invoicePrefix: "INV", purchasePrefix: "PUR",
  taxEnabled: false, taxPercentage: 0, printerPaperMm: 80, receiptFooter: "",
};

export default function Settings() {
  const { refreshAccess, profile } = useAuth();
  const { products, sales, purchases, createBackup, refreshAll } = useShop();
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [demoConfirmation, setDemoConfirmation] = useState("");
  const [demoResetBusy, setDemoResetBusy] = useState(false);
  const [closingCashRequired, setClosingCashRequired] = useState(true);
  const [shiftPolicyBusy, setShiftPolicyBusy] = useState(false);
  const [purchaseAlertsEnabled, setPurchaseAlertsEnabled] = useState(false);
  const [purchaseAlertBusy, setPurchaseAlertBusy] = useState(false);

  async function load() {
    setLoading(true); setMessage("");
    const { data, error } = await supabase.rpc("get_shop_configuration");
    if (error) setMessage("Unable to load shop settings.");
    else if (data?.[0]) {
      const r = data[0];
      setForm({
        shopName: r.shop_name || "", shopSlug: r.shop_slug || "", storeAddress: r.store_address || "",
        storePhone: r.store_phone || "", taxRegistrationNumber: r.tax_registration_number || "",
        currencyCode: r.currency_code || "INR", currencySymbol: r.currency_symbol || "₹",
        invoicePrefix: r.invoice_prefix || "INV", purchasePrefix: r.purchase_prefix || "PUR",
        taxEnabled: Boolean(r.tax_enabled), taxPercentage: Number(r.tax_percentage || 0),
        printerPaperMm: Number(r.printer_paper_mm || 80), receiptFooter: r.receipt_footer || "",
      });
    }
    setLoading(false);
  }

  async function loadShiftPolicy() {
    const { data, error } = await supabase.rpc("shift_close_policy_v1");
    if (error) {
      setMessage(error.message || "Unable to load shift closing settings.");
      return;
    }
    setClosingCashRequired(data?.shift_closing_cash_required !== false);
  }

  async function loadPurchaseAlertPolicy() {
    const { data, error } = await supabase.rpc("purchase_alert_policy_v1");
    if (error) { setMessage(error.message || "Unable to load Smart Purchase Alerts."); return; }
    setPurchaseAlertsEnabled(Boolean(data?.enabled));
  }

  async function togglePurchaseAlerts() {
    if (purchaseAlertBusy) return;
    const next = !purchaseAlertsEnabled;
    setPurchaseAlertBusy(true);
    const { data, error } = await supabase.rpc("set_smart_purchase_alerts_v1", { p_enabled: next });
    setPurchaseAlertBusy(false);
    if (error) { setMessage(error.message || "Unable to update Smart Purchase Alerts."); return; }
    const enabled = Boolean(data?.enabled);
    setPurchaseAlertsEnabled(enabled);
    setMessage(`Smart Purchase Alerts ${enabled ? "enabled" : "disabled"}.`);
  }

  async function toggleClosingCashCheck() {
    if (shiftPolicyBusy) return;
    const next = !closingCashRequired;
    setShiftPolicyBusy(true);
    const { data, error } = await supabase.rpc("set_shift_close_policy_v1", {
      p_shift_closing_cash_required: next,
    });
    setShiftPolicyBusy(false);

    if (error) {
      setMessage(error.message || "Unable to update Closing Cash Check.");
      return;
    }

    const required = data?.shift_closing_cash_required !== false;
    setClosingCashRequired(required);
    setMessage(`Closing Cash Check ${required ? "enabled" : "disabled"}.`);
  }

  useEffect(() => {
    void load();
    void loadShiftPolicy();
    void loadPurchaseAlertPolicy();
  }, []);

  async function save(event) {
    event.preventDefault(); setBusy(true); setMessage("");
    const { error } = await supabase.rpc("update_shop_configuration", {
      p_shop_name: form.shopName,
      p_store_address: form.storeAddress || null,
      p_store_phone: form.storePhone || null,
      p_tax_registration_number: form.taxRegistrationNumber || null,
      p_currency_code: form.currencyCode,
      p_currency_symbol: form.currencySymbol,
      p_invoice_prefix: form.invoicePrefix,
      p_purchase_prefix: form.purchasePrefix,
      p_tax_enabled: form.taxEnabled,
      p_tax_percentage: Number(form.taxPercentage || 0),
      p_printer_paper_mm: Number(form.printerPaperMm),
      p_receipt_footer: form.receiptFooter || null,
    });
    if (error) setMessage("Unable to save shop settings. Check the values and try again.");
    else {
      setMessage("Shop settings saved successfully.");
      await Promise.all([refreshAccess(), refreshAll()]);
      await load();
    }
    setBusy(false);
  }

  function exportSnapshot() {
    const backup = createBackup();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `wineshoppos-cloud-snapshot-${new Date().toISOString().slice(0,10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function resetDemoData() {
    if (demoConfirmation !== "DELETE DEMO DATA") {
      setMessage('Type DELETE DEMO DATA exactly before resetting test data.');
      return;
    }
    const confirmed = window.confirm(
      "Delete ALL operational demo/test data for this shop? Products, purchases, sales, inventory, suppliers and invoice review records will be removed. Shop/users/settings/email mapping are preserved."
    );
    if (!confirmed) return;

    setDemoResetBusy(true);
    setMessage("");
    const { data, error } = await supabase.rpc("demo_reset_current_shop", {
      p_confirmation: demoConfirmation,
    });
    if (error) {
      setMessage(error.message || "Demo data reset failed.");
    } else {
      setDemoConfirmation("");
      await refreshAll();
      setMessage(`Demo/test data reset completed. ${Object.keys(data?.deleted || {}).length} operational table(s) cleared.`);
    }
    setDemoResetBusy(false);
  }

  if (loading) return <LoadingState label="Loading shop settings..."/>;

  return <div>
    <PageHeader title="Shop Settings" subtitle="Edit the operational identity, invoice numbering, receipt and printer defaults for the current shop."/>
    {message ? <div className="purchase-message">{message}</div> : null}
    <form onSubmit={save}>
      <div className="settings-grid">
        <section className="panel settings-section">
          <div className="settings-section-heading"><div><h3>Shop Identity</h3><p>Customer-facing details used across receipts and operational screens.</p></div></div>
          <div className="settings-fields">
            <label>Shop Name<input required value={form.shopName} onChange={(e)=>setForm({...form,shopName:e.target.value})}/></label>
            <label>Shop Slug<input value={form.shopSlug} disabled/><small>Stable system identifier. It is intentionally read-only.</small></label>
            <label>Phone<input value={form.storePhone} onChange={(e)=>setForm({...form,storePhone:e.target.value})} placeholder="+91 ..."/></label>
            <label>Tax / Registration Number<input value={form.taxRegistrationNumber} onChange={(e)=>setForm({...form,taxRegistrationNumber:e.target.value})}/></label>
            <label className="span-two">Address<textarea value={form.storeAddress} onChange={(e)=>setForm({...form,storeAddress:e.target.value})}/></label>
          </div>
        </section>

        <section className="panel settings-section">
          <div className="settings-section-heading"><div><h3>Billing & Numbering</h3><p>Defaults used by invoices, purchase documents and receipts.</p></div></div>
          <div className="settings-fields">
            <label>Currency Code<input required maxLength="3" value={form.currencyCode} onChange={(e)=>setForm({...form,currencyCode:e.target.value.toUpperCase()})}/></label>
            <label>Currency Symbol<input required maxLength="4" value={form.currencySymbol} onChange={(e)=>setForm({...form,currencySymbol:e.target.value})}/></label>
            <label>Invoice Prefix<input required maxLength="12" value={form.invoicePrefix} onChange={(e)=>setForm({...form,invoicePrefix:e.target.value.toUpperCase()})}/></label>
            <label>Purchase Prefix<input required maxLength="12" value={form.purchasePrefix} onChange={(e)=>setForm({...form,purchasePrefix:e.target.value.toUpperCase()})}/></label>
            <label>Receipt Paper<select value={form.printerPaperMm} onChange={(e)=>setForm({...form,printerPaperMm:Number(e.target.value)})}><option value={80}>80 mm</option><option value={58}>58 mm</option></select></label>
            <label className="span-two">Receipt Footer<textarea value={form.receiptFooter} onChange={(e)=>setForm({...form,receiptFooter:e.target.value})} placeholder="Thank you for your purchase"/></label>
          </div>
        </section>
      </div>

      <section className="panel settings-section" style={{marginTop:16}}>
        <div className="settings-section-heading"><div><h3>Tax Configuration</h3><p>Enable only when the shop's verified accounting/legal configuration requires it.</p></div></div>
        <div className="settings-inline-row">
          <label className="toggle-field"><input type="checkbox" checked={form.taxEnabled} onChange={(e)=>setForm({...form,taxEnabled:e.target.checked})}/><span>Enable configured tax percentage</span></label>
          <label>Tax Percentage<input type="number" min="0" step="0.01" disabled={!form.taxEnabled} value={form.taxPercentage} onChange={(e)=>setForm({...form,taxPercentage:e.target.value})}/></label>
        </div>
        <p className="muted-text">WineShopPOS does not invent state liquor/excise rules. Configure tax only from verified requirements.</p>
      </section>

      <section className="panel settings-section" style={{marginTop:16}}>
        <div className="settings-section-heading">
          <div>
            <h3>Shift Closing</h3>
            <p>Owner setting for whether the cashier must count physical cash before closing a shift.</p>
          </div>
        </div>
        <div className="settings-inline-row">
          <button
            type="button"
            className="secondary-button"
            disabled={shiftPolicyBusy}
            onClick={toggleClosingCashCheck}
          >
            Closing Cash Check: {closingCashRequired ? "ON" : "OFF"}
          </button>
          <div>
            <strong>{closingCashRequired ? "Cash count required" : "Cash count optional"}</strong>
            <p className="muted-text" style={{margin:0}}>
              {closingCashRequired
                ? "Cashier must enter the physical drawer count before requesting close."
                : "Cashier may close without a cash count. Expected Cash is still calculated; Counted Cash stays Not counted."}
            </p>
          </div>
        </div>
      </section>

      <section className="panel settings-section" style={{marginTop:16}}>
        <div className="settings-section-heading"><div><h3>Smart Purchase Alerts</h3><p>Optional owner pop-up when the Purchase Planner says a product must be ordered today.</p></div></div>
        <div className="settings-inline-row">
          <button type="button" className="secondary-button" disabled={purchaseAlertBusy} onClick={togglePurchaseAlerts}>Smart Purchase Alerts: {purchaseAlertsEnabled ? "ON" : "OFF"}</button>
          <div><strong>{purchaseAlertsEnabled ? "Proactive purchase attention enabled" : "Proactive purchase attention disabled"}</strong>
            <p className="muted-text" style={{margin:0}}>Uses the Purchase Planner: each supplier's delivery time (default 4-day supplier delivery time, 2-day safety window, both editable in the planner), festivals, dry days and open POs. Alerts are grouped, owner-only, and remind at most once per hour unless snoozed for 1 or 2 days. Existing purchase orders are checked before an alert is shown.</p>
          </div>
        </div>
      </section>

      {profile?.role === "ADMIN" ? <section className="panel settings-section" style={{marginTop:16,border:"1px solid currentColor"}}> 
        <div className="settings-section-heading"><div><h3>Demo / Test Data Reset</h3><p>ADMIN only. Clears operational test data while preserving shop identity, users, settings, categories and Email sender mapping.</p></div></div>
        <div className="settings-fields">
          <label className="span-two">Type <strong>DELETE DEMO DATA</strong> to enable reset
            <input value={demoConfirmation} onChange={(e)=>setDemoConfirmation(e.target.value)} placeholder="DELETE DEMO DATA"/>
          </label>
        </div>
        <div className="button-row">
          <button type="button" className="secondary-button" onClick={resetDemoData} disabled={demoResetBusy||demoConfirmation!=="DELETE DEMO DATA"}>
            {demoResetBusy ? "Deleting test data..." : "Delete All Demo/Test Operational Data"}
          </button>
        </div>
        <p className="muted-text">This is a destructive testing tool. Posted products, purchases, sales, stock, suppliers and invoice review data are removed together to avoid orphaned inventory. Audit/configuration data are preserved.</p>
      </section> : null}

      <div className="settings-action-bar">
        <div><strong>{loadedCount(products)}</strong> products · <strong>{loadedCount(sales)}</strong> sales loaded · <strong>{loadedCount(purchases)}</strong> purchases loaded</div>
        <div className="button-row"><button type="button" className="secondary-button" onClick={refreshAll}>Refresh Cloud Data</button><button type="button" className="secondary-button" onClick={exportSnapshot}>Export JSON Snapshot</button><button className="primary-button" disabled={busy}>{busy ? "Saving..." : "Save Shop Settings"}</button></div>
      </div>
    </form>
  </div>;
}
