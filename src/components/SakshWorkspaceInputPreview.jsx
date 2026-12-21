export default function SakshWorkspaceInputPreview({workspace}){
 if(!workspace)return null;
 return <details className="saksh-workspace-input-preview"><summary>View sent sheet ({workspace.rows.length} rows)</summary>
 {workspace.header.filter(([,v])=>v).map(([k,v])=><div key={k}><strong>{k}: </strong>{v}</div>)}
 <div className="saksh-sheet-scroll"><table className="data-table"><thead><tr><th>#</th>{workspace.columns.map(c=><th key={c.key}>{c.label}</th>)}</tr></thead><tbody>{workspace.rows.map((r,i)=><tr key={r.rowId}><td>{i+1}</td>{workspace.columns.map(c=><td key={c.key}>{r.values[c.key]||"—"}</td>)}</tr>)}</tbody></table></div>
 <small>Read-only snapshot of revision {workspace.revision}. Edit the active sheet to send a new revision.</small>
 </details>;
}
