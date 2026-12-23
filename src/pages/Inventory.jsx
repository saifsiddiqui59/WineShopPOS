import SortableTable from "../components/ui/SortableTable";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useShop } from "../context/ShopContext";
import { useScanner } from "../context/ScannerContext";
import ProductThumb from "../components/ui/ProductThumb";

const money = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

export default function Inventory() {
  const { products, getStock, adjustStock, loadingData } = useShop();
  const { lastScan, successBeep } = useScanner();
  const [selectedId, setSelectedId] = useState("");
  const [quantityChange, setQuantityChange] = useState(-1);
  const [adjustmentType, setAdjustmentType] = useState("STOCK_CORRECTION");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const handledPhoneScanId = useRef("");
  const [params] = useSearchParams();
  const requestedProductId = params.get("product") || "";
  const handledRequestedProduct = useRef("");

  useEffect(() => {
    if (!requestedProductId || handledRequestedProduct.current === requestedProductId) return;
    const product = products.find((p) => p.id === requestedProductId && p.active);
    if (!product) return;
    handledRequestedProduct.current = requestedProductId;
    setSelectedId(product.id);
    setSearch(product.barcode || product.name || "");
    setQuantityChange("");
  }, [requestedProductId, products]);

  useEffect(() => {
    if (!lastScan?.id || lastScan.source !== "PHONE_REMOTE") return;
    if (handledPhoneScanId.current === lastScan.id) return;
    const barcode = String(lastScan.barcode || "").trim();
    if (!barcode) return;
    handledPhoneScanId.current = lastScan.id;
    setSearch(barcode);
    successBeep();
  }, [lastScan?.id]);

  const active = products.filter((p) => p.active);
  const filteredActive = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return products.filter((product) => product.active);
    return products.filter((product) =>
      product.active &&
      [product.name, product.brand, product.barcode, product.sku]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query)),
    );
  }, [products, search]);
  const inventoryValue = useMemo(
    () => active.reduce((sum, p) => sum + getStock(p.id) * p.purchasePrice, 0),
    [active, getStock]
  );

  async function submit(event) {
    event.preventDefault();
    setMessage("");

    const result = await adjustStock({
      productId: selectedId,
      adjustmentType,
      quantityChange: Number(quantityChange),
      reason,
    });

    setMessage(result.message);
    if (result.ok) setReason("");
  }

  return (
    <div>
      <div className="page-heading">
        <div><h2>Inventory & Product Stock</h2><p>Product Master defines the SKU; Inventory holds live quantity · value {money.format(inventoryValue)}</p></div><Link className="secondary-button" to="/products">Open Product Master</Link>
      </div>

      <div className="settings-grid inventory-stock-layout">
        <section className="panel">
          <h3>Current Stock</h3>
          <input
            className="inventory-search-input"
            data-scanner-capture="barcode"
            autoComplete="off"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search or scan product, brand, barcode or SKU"
            style={{ width: "100%", maxWidth: 560, marginBottom: 6 }}
          />
          <small className="muted-text" style={{ display: "block", marginBottom: 12 }}>
            Paired phone scans automatically search Inventory. USB/Bluetooth works when this field is focused.
          </small>
          <div className="wsp-stock-cards" aria-label="Current stock cards">
            {!loadingData&&filteredActive.map(p=>{const stock=getStock(p.id);return <article key={p.id} className="wsp-stock-card">
              <div className="wsp-stock-card-head"><ProductThumb product={p} size="sm"/><strong>{p.name}</strong><span className="wsp-stock-count">{stock} in stock</span></div>
              <div className="wsp-stock-card-meta"><span>{p.category||"Uncategorized"}</span><span>{p.barcode||"No barcode"}</span></div>
              <div className="wsp-stock-card-meta"><span>Cost {money.format(Number(p.purchasePrice||0))}</span><span>Alert at {p.minimumStock}</span><span>{stock<=p.minimumStock?"LOW STOCK":"IN STOCK"}</span></div>
              <Link className="secondary-button" to={`/products/${p.id}/edit`}>Edit Product</Link>
            </article>})}
          </div>
          <div className="data-table-wrapper wsp-stock-desktop-table">
            {loadingData ? <p>Loading...</p> : (
              <SortableTable className="data-table" resizeKey="inventory-current-stock-v1">
                <thead><tr><th>Product</th><th>Barcode</th><th>Category</th><th>Stock</th><th>Low-stock alert at</th><th>Purchase Cost</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>
                  {filteredActive.map((p) => {
                    const stock = getStock(p.id);
                    return (
                      <tr key={p.id}>
                        <td><div className="product-cell-with-image"><ProductThumb product={p} size="sm"/><span>{p.name}</span></div></td>
                        <td>{p.barcode || "Missing barcode"}</td>
                        <td>{p.category || "—"}</td>
                        <td><strong>{stock}</strong></td>
                        <td>{p.minimumStock}</td>
                        <td>{money.format(Number(p.purchasePrice || 0))}</td>
                        <td>{stock <= p.minimumStock ? "LOW STOCK" : "IN STOCK"}</td>
                        <td><Link className="secondary-button" to={`/products/${p.id}/edit`}>Edit Product</Link></td>
                      </tr>
                    );
                  })}
                </tbody>
              </SortableTable>
            )}
          </div>
        </section>

        <form className="panel" onSubmit={submit}>
          <h3>Stock Adjustment</h3>
          <p>Only for damage, breakage, missing stock or a physical-count correction. New bottles from a supplier must come in through <Link to="/purchasing/receive">Receive purchase</Link>. Use a negative number to remove bottles.</p>

          <div className="settings-fields">
            <label>Product
              <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} required>
                <option value="">Select product</option>
                {active.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>

            <label>Type
              <select value={adjustmentType} onChange={(e) => setAdjustmentType(e.target.value)}>
                <option value="STOCK_CORRECTION">Stock Correction</option>
                <option value="DAMAGE">Damage</option>
                <option value="BROKEN">Broken</option>
                <option value="MISSING">Missing</option>
                <option value="CUSTOMER_RETURN">Customer Return</option>
                <option value="SUPPLIER_RETURN">Supplier Return</option>
              </select>
            </label>

            <label>Quantity Change
              <input
                type="number"
                value={quantityChange}
                onChange={(e) => setQuantityChange(e.target.value)}
                required
              />
            </label>

            <label>Reason
              <input value={reason} onChange={(e) => setReason(e.target.value)} required />
            </label>
          </div>

          {message && <div className="purchase-message" style={{ marginTop: 12 }}>{message}</div>}
          <br/>
          <button className="primary-button">Apply Adjustment</button>
        </form>
      </div>
    </div>
  );
}
