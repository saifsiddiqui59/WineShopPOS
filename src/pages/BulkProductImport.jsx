import { useEffect, useMemo, useRef, useState } from "react";
import SakshWorkspaceSend from "../components/SakshWorkspaceSend";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useShop } from "../context/ShopContext";
import { useScanner } from "../context/ScannerContext";
import { inferBrandFromProductName, inferCategoryId } from "../lib/productInference";
import {newProductRow,productDraftIssues,pasteProductRows,acknowledgeProductInstruction} from "../lib/sakshProductWorkspace.mjs";
import {undoWorkspace} from "../lib/sakshWorkspace.mjs";
import { OPTIONAL_COLUMNS, COLUMN_KEY, readColumns, inspectBulkRows } from "../lib/bulkProductEntry.js";

const OCR_REVIEW_KEY = "wineshop_ocr_review_state";
const OCR_BULK_CREATED_KEY = "wineshop_ocr_bulk_created_products";

function blankRow(overrides = {}) {
  return {
    barcode: "",
    productName: "",
    brand: "",
    categoryId: "",
    subcategory: "",
    sizeMl: "",
    alcoholPercentage: "",
    purchasePrice: 0,
    mrp: 0,
    sellingPrice: 0,
    minimumStock: 5,
    unitsPerCase: 12,
    ocrLineIndex: null,
    source: "MANUAL",
    ...overrides,
  };
}

function inferSizeMl(item) {
  const direct = Number(item?.sizeMl ?? item?.size_ml ?? item?.bottleSizeMl ?? item?.bottle_size_ml ?? 0);
  if (Number.isInteger(direct) && direct > 0) return direct;

  const text = [item?.description, item?.productName, item?.packSize, item?.packageSize, item?.size, item?.unitText]
    .filter(Boolean)
    .join(" ");
  const matches = [...text.matchAll(/(\d+(?:\.\d+)?)\s*(ml|cl|l)\b/gi)];
  if (!matches.length) return 0;

  const [, rawValue, rawUnit] = matches[matches.length - 1];
  const value = Number(rawValue);
  if (!Number.isFinite(value) || value <= 0) return 0;
  const unit = rawUnit.toLowerCase();
  if (unit === "cl") return Math.round(value * 10);
  if (unit === "l") return Math.round(value * 1000);
  return Math.round(value);
}

function rowsFromOcrReview(categories = []) {
  const raw = sessionStorage.getItem(OCR_REVIEW_KEY);
  if (!raw) return [];

  const state = JSON.parse(raw);
  const items = state?.result?.items || [];
  const resolution = state?.resolution || {};

  return items
    .map((item, index) => {
      const row = resolution[index] || {};
      if (row.productId) return null;

      const productName = String(item?.description || "").trim();
      const mrp = Math.max(0, Number(item?.mrp || 0));
      return blankRow({
        productName,
        brand: String(item?.brand || "").trim() || inferBrandFromProductName(productName),
        categoryId: inferCategoryId(productName, categories),
        sizeMl: inferSizeMl(item),
        alcoholPercentage: item?.alcoholPercentage ?? "",
        purchasePrice: Number(row.purchasePrice || 0),
        mrp,
        sellingPrice: mrp > 0 ? Number((mrp + 15).toFixed(2)) : 0,
        unitsPerCase: Math.max(1, Number(row.unitsPerCase || 12)),
        ocrLineIndex: index,
        source: "OCR",
      });
    })
    .filter((row) => row && row.productName);
}

export default function BulkProductImport({sakshDraft=null,sakshActive=true,sakshVoiceBusy=false,onSakshChange=null,onSakshStatus=null,onSakshNew=null,onSakshReceive=null,onSakshSend=null,sakshSendStatus="",sakshSent=false}={}) {
  const { categories, products, refreshAll } = useShop();
  const { lastScan, successBeep } = useScanner();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const barcodeTargetRow = useRef(null);

  const [localRows, setLocalRows] = useState([blankRow()]);
  const rows=sakshDraft?sakshDraft.rows:localRows;
  const setRows=updater=>sakshDraft?onSakshChange?.(updater):setLocalRows(updater);
  const [paste,setPaste]=useState("");
  const [pasteOpen,setPasteOpen]=useState(false);
  const submitLock=useRef(false);
  const editable=!sakshDraft||(sakshActive&&sakshDraft.status==="editing");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [results, setResults] = useState([]);
  const [visibleColumns, setVisibleColumns] = useState(() => sakshDraft?OPTIONAL_COLUMNS.map(([key])=>key):readColumns(window.localStorage));
  const [freshProducts, setFreshProducts] = useState(null);
  const rowChecks = useMemo(() => inspectBulkRows(rows, freshProducts ?? (Array.isArray(products) ? products : [])), [rows, freshProducts, products]);
  const checkByIndex = new Map(rowChecks.map(check => [check.index, check]));
  const show = key => visibleColumns.includes(key);
  useEffect(() => { try { window.localStorage.setItem(COLUMN_KEY, JSON.stringify(visibleColumns)); } catch { /* optional */ } }, [visibleColumns]);

  const fromOcr = !sakshDraft&&params.get("ocr") === "1";

  const activeCategories = useMemo(
    () => (categories || []).filter((item) => item.active !== false),
    [categories],
  );

  useEffect(() => {
    if (!editable || !lastScan?.barcode || barcodeTargetRow.current == null) return;
    const rowIndex = Number(barcodeTargetRow.current);
    setRows((current) =>
      current.map((row, index) =>
        index === rowIndex ? { ...row, barcode: lastScan.barcode } : row,
      ),
    );
    setMessage(`Barcode ${lastScan.barcode} scanned into row ${rowIndex + 1}.`);
    successBeep();
  }, [lastScan?.id]);

  useEffect(() => {
    if (!fromOcr) return;

    try {
      const ocrRows = rowsFromOcrReview(activeCategories);
      if (ocrRows.length) {
        setRows(ocrRows);
        setMessage(
          `${ocrRows.length} unmatched OCR product line(s) loaded. Review Product Master fields, then bulk-create them.`,
        );
      } else {
        setRows([]);
        setMessage(
          "No unmatched OCR product lines were found. Return to Invoice OCR and review the invoice.",
        );
      }
    } catch (error) {
      setRows([]);
      setMessage(error?.message || "Unable to load the Invoice OCR review.");
    }
  }, [fromOcr, activeCategories]);

  function updateRow(index, field, value) {
    setRows((current) =>
      current.map((row, rowIndex) => {
        if (rowIndex !== index) return row;
        if (!sakshDraft && field === "mrp") {
          const previousMrp = Number(row.mrp || 0);
          const previousDefault = previousMrp > 0 ? Number((previousMrp + 15).toFixed(2)) : 0;
          const currentSelling = Number(row.sellingPrice || 0);
          const nextMrp = Number(value || 0);
          const canApplyDefault =
            currentSelling === 0 ||
            Math.abs(currentSelling - previousDefault) < 0.001;
          return {
            ...row,
            mrp: value,
            sellingPrice:
              canApplyDefault && Number.isFinite(nextMrp) && nextMrp > 0
                ? Number((nextMrp + 15).toFixed(2))
                : row.sellingPrice,
          };
        }
        return { ...row, [field]: value };
      }),
    );
  }

  function addRow() {
    setRows((current) => current.length>=200&&sakshDraft?current:[...current, sakshDraft?newProductRow(crypto.randomUUID()):blankRow()]);
  }

  function removeRow(index) {
    setRows((current) => current.filter((_, rowIndex) => rowIndex !== index));
  }

  const issues=sakshDraft?productDraftIssues(sakshDraft,freshProducts??products??[],activeCategories):[];
  async function createProducts() {
    if(submitLock.current||!editable||sakshDraft&&(sakshVoiceBusy||issues.length))return;
    if(sakshDraft&&!window.confirm("Create the reviewed new catalogue products? No inventory will be increased."))return;
    submitLock.current=true;let attempted=false;
    if(sakshDraft)onSakshStatus?.("saving");
    setBusy(true);
    setMessage("");
    setResults([]);

    try {
      const { data: latest, error: latestError } = await supabase.rpc("get_products");
      if (latestError || !Array.isArray(latest)) throw new Error("Cannot verify existing Product Master. No products were created; retry when connected.");
      setFreshProducts(latest);
      const checked = inspectBulkRows(rows, latest);
      if (!checked.length) throw new Error("Enter at least one product row.");
      const blocked = checked.filter(check => check.kind !== "NEW");
      if (blocked.length) throw new Error("Existing or repeated product(s) in row(s) " + blocked.map(check => check.index + 1).join(", ") + ". Review or remove these rows; use Receive Stock for existing products. No products were created.");
      const submittedRows = checked.map(check => check.row);
      const payload = submittedRows.map((row) => ({
        barcode: String(row.barcode || "").trim() || null,
        product_name: String(row.productName || "").trim(),
        brand: String(row.brand || "").trim() || null,
        category_id: row.categoryId || null,
        subcategory: String(row.subcategory || "").trim() || null,
        size_ml: Number(row.sizeMl),
        alcohol_percentage:
          row.alcoholPercentage === "" ? null : Number(row.alcoholPercentage),
        purchase_price: Number(row.purchasePrice || 0),
        mrp: Number(row.mrp || 0),
        selling_price: Number(row.sellingPrice || 0),
        minimum_stock: Number(row.minimumStock || 0),
        units_per_case: Number(row.unitsPerCase || 1),
      }));

      const invalid = payload.findIndex(
        (row) =>
          !row.product_name ||
          !Number.isInteger(row.size_ml) ||
          row.size_ml <= 0 ||
          !Number.isInteger(row.units_per_case) ||
          row.units_per_case <= 0,
      );

      if (invalid >= 0) {
        throw new Error(
          `Row ${checked[invalid].index + 1}: Product Name, Size and Units / Case are required.`,
        );
      }

      if(sakshDraft){const freshIssues=productDraftIssues(sakshDraft,latest,activeCategories);if(freshIssues.length)throw new Error(freshIssues.join(" "));}
      attempted=true;
      const { data, error } = await supabase.rpc("bulk_create_products", {
        p_items: payload,
      });
      if (error) throw error;

      const output = Array.isArray(data) ? data : [];
      setResults(output.map(item => ({...item, row: (checked[Number(item.row) - 1]?.index ?? (Number(item.row) - 1)) + 1})));

      const success = output.filter((item) => item.status === "SUCCESS");
      const failed = output.filter((item) => item.status === "ERROR");

      const { data: verifiedProducts, error: verifyError } =
        await supabase.rpc("get_products");
      if (verifyError) {
        throw new Error(
          `Products may have been created, but Product Master verification failed: ${verifyError.message}. Do not bulk-create again.`,
        );
      }

      const verifiedIds = new Set(
        (verifiedProducts || []).map((product) => product.id),
      );
      const missingCreated = success.filter(
        (item) => !item.product_id || !verifiedIds.has(item.product_id),
      );

      if (missingCreated.length) {
        throw new Error(
          `${missingCreated.length} created product response(s) could not be verified in Product Master. Do not bulk-create again; refresh and review.`,
        );
      }

      const ocrCreated = success
        .map((item) => {
          const sourceRow = submittedRows[Number(item.row) - 1];
          if (!sourceRow || sourceRow.ocrLineIndex == null) return null;
          return {
            lineIndex: sourceRow.ocrLineIndex,
            productId: item.product_id,
            sku: item.sku,
            productName: sourceRow.productName,
          };
        })
        .filter(Boolean);

      if (ocrCreated.length) {
        sessionStorage.setItem(
          OCR_BULK_CREATED_KEY,
          JSON.stringify(ocrCreated),
        );
      }

      const refreshResult = await refreshAll();
      if (!refreshResult?.ok) {
        setMessage(
          `${success.length} product(s) were created and verified, but the screen refresh failed. Do not bulk-create again. Refresh the page and return to Invoice OCR.`,
        );
        return;
      }

      setMessage(
        `${success.length} product(s) created and verified in Product Master; ${failed.length} row(s) need review. Inventory was not increased.`,
      );

      if (fromOcr && failed.length === 0 && ocrCreated.length) {
        navigate("/purchasing/ocr");
      }
    } catch (error) {
      setMessage(error?.message || String(error));
    } finally {
      submitLock.current=false;
      if(sakshDraft)onSakshStatus?.(attempted?"submitted":"editing");
      setBusy(false);
    }
  }

  return (
    <div aria-label={sakshDraft?"Product entry sheet":undefined}>
      <div className="page-heading">
        <div>
          <h2>{sakshDraft?"Add products":"Bulk Product Import"}</h2>
          <p>
            Manual / Invoice OCR catalogue onboarding. Barcode is optional here
            only; SKU is generated automatically.
          </p>
        </div>
        <div className="button-row">
          {fromOcr ? (
            <button
              type="button"
              className="secondary-button"
              onClick={() => navigate("/purchasing/ocr")}
            >
              Back to Invoice OCR
            </button>
          ) : null}
          <button type="button" className="secondary-button" onClick={addRow} disabled={!editable||busy||Boolean(sakshDraft&&rows.length>=200)}>
            + Add Row
          </button>
          {sakshDraft&&<><button type="button" className="secondary-button" disabled={!editable||!sakshDraft.undo.length||busy} onClick={()=>onSakshChange?.(null,"undo")}>Undo</button><button type="button" className="secondary-button" disabled={!editable||busy} onClick={()=>setPasteOpen(v=>!v)}>Paste Excel rows</button>{sakshDraft.status==="submitted"&&<button type="button" className="secondary-button" onClick={onSakshNew}>New product draft</button>}</>}
        </div>
      </div>
      {sakshDraft&&<><p role="status">{sakshDraft.notice} · Revision {sakshDraft.revision}</p>{sakshDraft.unresolved&&editable&&<button type="button" className="secondary-button" disabled={sakshVoiceBusy} onClick={()=>onSakshChange?.(null,"acknowledge")}>I checked the unclear instruction</button>}{sakshDraft.status==="submitted"&&<p>Submission attempted. Review Product Master and results before creating any further rows. Do not repeat uncertain submissions.</p>}{pasteOpen&&editable&&<div className="panel"><label>Paste tab-separated columns: Name, Size ml, Units/case, Purchase price, MRP, Selling price, Barcode, Brand, Category, ABV (last four optional)<textarea aria-label="Paste product rows" rows={4} value={paste} onChange={e=>setPaste(e.target.value)}/></label><button type="button" className="secondary-button" disabled={busy} onClick={()=>{const imported=pasteProductRows(paste,activeCategories,()=>crypto.randomUUID());if(!imported||rows.filter(r=>r.productName||r.barcode||r.sizeMl).length+imported.length>200){setMessage("Invalid paste or row limit exceeded. No changes made.");return;}setRows(old=>[...old.filter(r=>inspectBulkRows([r],[]).length),...imported]);setPaste("");setPasteOpen(false);}}>Import rows</button></div>}</>}

      {message ? <div className="purchase-message">{message}</div> : null}

      <section className="panel">
        <fieldset disabled={!editable||busy} style={{border:0,padding:0,minWidth:0,margin:0}}>
        <p className="muted-text">
          Product creation does not receive stock. Physical quantity is posted
          only through Receive Stock after invoice review. OCR rows also suggest Brand from the first product-name word, MRP from the invoice MRP column when detected, and Category when a matching active category can be inferred. Review suggestions before creating.
        </p>

        <div className="button-row" style={{marginBottom:12,alignItems:"center"}}>
          <details>
            <summary style={{cursor:"pointer"}}>Select columns ({visibleColumns.length}/{OPTIONAL_COLUMNS.length} optional)</summary>
            <div className="button-row" style={{flexWrap:"wrap",padding:"8px 0"}}>
              {OPTIONAL_COLUMNS.map(([key,label]) => <label key={key} style={{display:"inline-flex",gap:6,alignItems:"center"}}>
                <input type="checkbox" checked={show(key)} onChange={event=>setVisibleColumns(current=>event.target.checked?[...current,key]:current.filter(value=>value!==key))}/>{label}
              </label>)}
              <button type="button" className="secondary-button" onClick={()=>setVisibleColumns([])}>Essential columns</button>
              <button type="button" className="secondary-button" onClick={()=>setVisibleColumns(OPTIONAL_COLUMNS.map(([key])=>key))}>Show all</button>
            </div>
          </details>
          {sakshDraft?<button type="button" className="secondary-button" onClick={onSakshReceive}>Receive Stock (existing products)</button>:<Link className="secondary-button" to="/purchasing/receive">Receive Stock (existing products)</Link>}
        </div>
        <p className="muted-text">Barcode and product identity are checked against Product Master before creation. Existing products are never recreated or stocked from this page. Blank rows are ignored.</p>
        <div className="data-table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>#</th>
                {show("source") ? <th>Source</th> : null}
                <th>Barcode optional</th>
                <th>Product Name *</th>
                {show("brand") ? <th>Brand</th> : null}
                {show("category") ? <th>Category</th> : null}
                <th>Size ml *</th>
                {show("abv") ? <th>ABV %</th> : null}
                {show("purchase") ? <th>Purchase</th> : null}
                {show("mrp") ? <th>MRP</th> : null}
                {show("selling") ? <th>Selling</th> : null}
                {show("minimum") ? <th>Min Stock</th> : null}
                <th>Units / Case *</th>
                <th>Product Check</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={row.id||`${row.source}-${row.ocrLineIndex ?? index}-${index}`}>
                  <td>{sakshDraft?<button type="button" className="secondary-button" aria-label={"Select product row "+(index+1)} aria-pressed={sakshDraft.selected===row.id} onClick={()=>onSakshChange?.(row.id,"select")}>{index+1}</button>:index+1}</td>
                  {show("source") ? <td>{row.source}</td> : null}
                  <td>
                    <input
                      aria-label={"Product row "+(index+1)+" Barcode"} value={row.barcode}
                      placeholder="Scan or type"
                      data-scanner-capture="barcode"
                      onFocus={() => {
                        barcodeTargetRow.current = index;
                      }}
                      onBlur={() => {
                        if (barcodeTargetRow.current === index) {
                          barcodeTargetRow.current = null;
                        }
                      }}
                      onChange={(event) =>
                        updateRow(index, "barcode", event.target.value)
                      }
                    />
                  </td>
                  <td>
                    <input
                      aria-label={"Product row "+(index+1)+" Product name"} value={row.productName}
                      onChange={(event) =>
                        updateRow(index, "productName", event.target.value)
                      }
                    />
                  </td>
                  {show("brand") ? <td>
                    <input
                      aria-label={"Product row "+(index+1)+" Brand"} value={row.brand}
                      onChange={(event) =>
                        updateRow(index, "brand", event.target.value)
                      }
                    />
                  </td> : null}
                  {show("category") ? <td>
                    <select
                      aria-label={"Product row "+(index+1)+" Category"} value={row.categoryId}
                      onChange={(event) =>
                        updateRow(index, "categoryId", event.target.value)
                      }
                    >
                      <option value="">Uncategorized</option>
                      {activeCategories.map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                    </select>
                  </td> : null}
                  <td>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      aria-label={"Product row "+(index+1)+" Size ml"} value={row.sizeMl}
                      onChange={(event) =>
                        updateRow(index, "sizeMl", event.target.value)
                      }
                    />
                  </td>
                  {show("abv") ? <td>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      aria-label={"Product row "+(index+1)+" ABV"} value={row.alcoholPercentage}
                      onChange={(event) =>
                        updateRow(index, "alcoholPercentage", event.target.value)
                      }
                    />
                  </td> : null}
                  {show("purchase") ? <td>
                    <input
                      type="number"
                      min="0"
                      step="0.000001"
                      aria-label={"Product row "+(index+1)+" Purchase price"} value={row.purchasePrice}
                      onChange={(event) =>
                        updateRow(index, "purchasePrice", event.target.value)
                      }
                    />
                  </td> : null}
                  {show("mrp") ? <td>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      aria-label={"Product row "+(index+1)+" MRP"} value={row.mrp}
                      onChange={(event) =>
                        updateRow(index, "mrp", event.target.value)
                      }
                    />
                  </td> : null}
                  {show("selling") ? <td>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      aria-label={"Product row "+(index+1)+" Selling price"} value={row.sellingPrice}
                      onChange={(event) =>
                        updateRow(index, "sellingPrice", event.target.value)
                      }
                    />
                  </td> : null}
                  {show("minimum") ? <td>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      aria-label={"Product row "+(index+1)+" Minimum stock"} value={row.minimumStock}
                      onChange={(event) =>
                        updateRow(index, "minimumStock", event.target.value)
                      }
                    />
                  </td> : null}
                  <td>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      aria-label={"Product row "+(index+1)+" Units per case"} value={row.unitsPerCase}
                      onChange={(event) =>
                        updateRow(index, "unitsPerCase", event.target.value)
                      }
                    />
                  </td>
                  <td>
                    {checkByIndex.get(index)?.kind === "EXISTING" || checkByIndex.get(index)?.kind === "CONFLICT" ? <>
                      <strong>{checkByIndex.get(index).kind === "CONFLICT" ? "Conflicting matches" : "Existing product"}</strong>
                      {checkByIndex.get(index).matches.map(product => <div key={product.id}><Link to={`/products/${product.id}/edit`}>{product.product_name || product.name} · {product.size_ml ?? product.sizeMl} ml{product.active === false ? " (inactive)" : ""}</Link></div>)}
                      <small>Review existing barcode or receive stock separately.</small>
                    </> : checkByIndex.get(index)?.kind === "REPEATED" ? <strong>Repeated row {checkByIndex.get(index).previous + 1}</strong> : checkByIndex.has(index) ? "New — verify on save" : "—"}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => removeRow(index)}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="button-row" style={{ marginTop: 16 }}>
          {sakshDraft&&<SakshWorkspaceSend status={sakshSendStatus} disabled={!editable||busy||sakshVoiceBusy||sakshSent||!rowChecks.length} onSend={onSakshSend} saveNote="Send edits as input. Draft stays in this conversation; creation is separate."/>}
          <button
            type="button"
            className="primary-button"
            onClick={createProducts}
            disabled={busy || !rowChecks.length || Boolean(sakshDraft&&(issues.length||sakshVoiceBusy||!editable))}
          >
            {busy
              ? "Creating..."
              : `Check & Create ${rowChecks.length} Product${rowChecks.length === 1 ? "" : "s"}`}
          </button>
        </div>

        </fieldset>
        {sakshDraft&&issues.length>0&&editable&&<details open><summary>{issues.length} required checks</summary><p>{issues.slice(0,10).join(" · ")}{issues.length>10?" · and "+(issues.length-10)+" more":""}</p></details>}
        {results.length ? (
          <div style={{ marginTop: 16 }}>
            <h3>Bulk Import Result</h3>
            <ul>
              {results.map((item, index) => (
                <li key={`${item.row}-${index}`}>
                  Row {item.row}: {item.status}
                  {item.sku ? ` — ${item.sku}` : ""}
                  {item.message ? ` — ${item.message}` : ""}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>
    </div>
  );
}
