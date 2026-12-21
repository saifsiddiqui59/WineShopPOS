export default function SakshWorkspaceSend({onSend,status,disabled=false,saveNote}){
 return <div className="saksh-workspace-send">
  <button type="button" className="secondary-button" disabled={disabled} onClick={onSend}>Send to SAKSH</button>
  <div><small role="status">{status||"Not sent yet"}</small><small>{saveNote||"Sends your current edits as input. Does not execute."}</small></div>
 </div>;
}
