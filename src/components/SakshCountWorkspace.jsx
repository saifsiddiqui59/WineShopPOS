import {useState} from "react";
import SakshWorkspaceSend from "./SakshWorkspaceSend";
import {chooseCountProduct,editCountQuantity,countIssues,countImportPayload} from "../lib/sakshCountWorkspace.mjs";
import {reviseWorkspace,undoWorkspace,MAX_ROWS} from "../lib/sakshWorkspace.mjs";
export default function SakshCountWorkspace({draft,products,onChange,onSend,sendStatus,sent,onOpenCount,voiceBusy,catalogueUnavailable}){
 const [selected,setSelected]=useState("");
 const issues=countIssues(draft,products);
 return <section className="panel saksh-purchase-sheet" aria-label="Physical count draft sheet">
 <h2>Physical stock count draft</h2><small>Local draft · Revision {draft.revision} · No inventory changes</small>
 <p role="status">{draft.notice}</p>{draft.unresolved&&<button type="button" className="secondary-button" onClick={()=>onChange(d=>reviseWorkspace(d,{unresolved:false}))}>I verified the draft</button>}
 <div className="saksh-sheet-actions"><label>Choose product<select aria-label="Count product" value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Select exact product</option>{products.filter(p=>p.active===true).map(p=><option key={p.id} value={p.id}>{p.name} {p.barcode?"("+p.barcode+")":""}</option>)}</select></label>
 <button type="button" className="secondary-button" disabled={!selected||draft.rows.length>=MAX_ROWS||catalogueUnavailable} onClick={()=>{const id=crypto.randomUUID();onChange(d=>chooseCountProduct(d,selected,products,id));setSelected("");}}>Add count row</button>
 <button type="button" className="secondary-button" disabled={!draft.undo.length} onClick={()=>onChange(undoWorkspace)}>Undo</button></div>
 <p className="muted-text">Type count: 5 x exact product name to enter a quantity, or edit cells. Blank means not counted; zero must be entered explicitly.</p>
 <div className="data-table-wrapper"><table className="data-table"><thead><tr><th>Product</th><th>Actual physical units</th><th></th></tr></thead><tbody>{draft.rows.map((r,i)=><tr key={r.id}><td>{r.name}</td><td><input aria-label={"Count row "+(i+1)+" quantity"} type="number" min={0} max={1000000} step={1} value={r.quantity} onChange={e=>{const v=e.target.value;onChange(d=>editCountQuantity(d,r.id,v));}}/></td><td><button type="button" className="secondary-button" aria-label={"Remove count row "+(i+1)} onClick={()=>onChange(d=>reviseWorkspace(d,{rows:d.rows.filter(x=>x.id!==r.id)}))}>Remove</button></td></tr>)}</tbody></table></div>
 {issues.length>0&&<p className="muted-text">{issues.slice(0,8).join(" · ")}{issues.length>8?" · Additional checks remain.":""}</p>}
 <SakshWorkspaceSend status={sendStatus} disabled={sent||!draft.rows.length||voiceBusy} onSend={onSend} saveNote="Sends only the local counts for review; no stock count session is created."/>
 <button type="button" className="primary-button" disabled={voiceBusy||catalogueUnavailable||issues.length>0} onClick={()=>{const payload=countImportPayload(draft,products);if(payload)onOpenCount(payload);}}>Review transfer to stock count</button>
 <small>Scan barcodes to add one physical unit locally. Review transfer in an existing open count session; inventory adjustment remains separate.</small>
 </section>;
}
