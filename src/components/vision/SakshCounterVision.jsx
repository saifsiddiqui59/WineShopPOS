import {useEffect,useRef,useState} from "react";
import {useVisionSamples} from "./useVisionSamples";
import {grabCounterFrame} from "../../lib/vision/counterFrame";
import {loadCameraConfig} from "../../lib/vision/cameraConfig";
import {embedImage} from "../../lib/vision/productEmbedder";
import {rankProducts} from "../../lib/vision/productMatch";
import {nextVisionSuggestion,validVisionSamples} from "../../lib/sakshCounterVision.mjs";

export default function SakshCounterVision({shopId,products,onDraft}){
 const {samples,loading,error}=useVisionSamples();
 const [running,setRunning]=useState(false),[result,setResult]=useState(null),[note,setNote]=useState("Place one product in the marked counter area. No camera image is uploaded.");
 const [quantity,setQuantity]=useState("1");
 const generation=useRef(0),busy=useRef(false),timer=useRef(null),mounted=useRef(true);
 const current=useRef({products,samples});current.current={products,samples};
 function stop(message){generation.current++;clearTimeout(timer.current);setRunning(false);if(message)setNote(message);}
 useEffect(()=>{
  mounted.current=true;
  const hide=()=>{if(document.hidden){stop("Camera suggestion stopped because the tab is hidden.");setResult(null);}};
  document.addEventListener("visibilitychange",hide);
  return()=>{mounted.current=false;generation.current++;clearTimeout(timer.current);document.removeEventListener("visibilitychange",hide)};
 },[]);
 function start(){
  if(running||busy.current)return;
  if(document.hidden)return;
  if(!loadCameraConfig(shopId).zone){setNote("Mark the product-only counter area in Camera setup first.");return;}
  if(new Set(samples.filter(s=>!s.shared).map(s=>s.productId)).size<2){setNote("Teach photos of at least two different products before using automatic suggestions.");return;}
  setResult(null);setQuantity("1");setRunning(true);setNote("Reading the counter locally…");
  const ticket=++generation.current,deadline=Date.now()+90000;
  let last=null,attempts=0;
  const valid=()=>mounted.current&&ticket===generation.current&&!document.hidden;
  async function frame(){
   if(!valid())return;
   if(Date.now()>deadline||attempts>=12){stop("No reliable match. Scan the barcode or use the manual product search.");return;}
   const canvas=grabCounterFrame();
   if(!canvas){stop("No live counter frame. Check Camera setup, the relay and the billing camera dock.");return;}
   attempts++;busy.current=true;
   try{
    const {vector}=await embedImage(canvas);
    if(!valid())return;
    const {products:catalog,samples:examples}=current.current;
    const ranked=rankProducts(vector,validVisionSamples(examples,catalog,vector.length),3);
    last=nextVisionSuggestion(last,ranked);
    if(last.ready){
     const p=catalog.find(x=>x.id===last.productId&&x.active);
     if(!p){stop("Catalogue changed. Search for the product manually.");return;}
     setResult({id:p.id,name:p.name,sizeMl:p.sizeMl,barcode:p.barcode});
     stop("Possible match found on two frames. Check product, pack size and quantity.");
     return;
    }
    setNote("Looking for a consistent match ("+attempts+"/12) …");
   }catch(e){if(valid())stop("Local model unavailable. Use barcode or search: "+String(e?.message||"").slice(0,150));}
   finally{busy.current=false;}
   if(valid())timer.current=setTimeout(frame,2500);
  }
  void frame();
 }
 function confirm(){
  const n=Number(quantity),p=products.find(x=>x.id===result?.id&&x.active);
  if(!p||!Number.isSafeInteger(n)||n<1||n>100)return;
  if(products.filter(x=>x.active&&String(x.name||"").trim().toLowerCase()===String(p.name||"").trim().toLowerCase()).length!==1){setNote("Product name is ambiguous. Scan its exact barcode instead.");return;}
  setResult(null);onDraft([{query:p.name,quantity:n}]);setNote("Review the proposed billing draft in SAKSH before adding it to the cart.");
 }
 return <section className="panel no-print" aria-label="Local camera product suggestions">
  <h3>Camera-assisted billing · preview</h3>
  <p>Local single-product matching only. Quantity is entered by you. No automatic charges, checkout or cloud inference.</p>
  {error&&<p role="alert">{error}</p>}
  <div className="saksh-controls">
   <button type="button" className="primary-button" disabled={loading||running} onClick={start}>Look for product</button>
   {running&&<button type="button" className="secondary-button" onClick={()=>stop("Stopped. No bill was changed.")}>Stop</button>}
  </div>
  <p role="status">{note}</p>
  {result&&<div className="panel"><strong>{result.name}</strong><p>{result.sizeMl?result.sizeMl+" ml · ":""}{result.barcode||"Check label"}</p>
    <label>Quantity<input type="number" min="1" max="100" step="1" value={quantity} onChange={e=>setQuantity(e.target.value)}/></label>
    <button type="button" className="primary-button" disabled={!Number.isSafeInteger(Number(quantity))||Number(quantity)<1||Number(quantity)>100} onClick={confirm}>Prepare reviewed bill draft</button>
    <button type="button" className="secondary-button" onClick={()=>setResult(null)}>Discard match</button>
  </div>}
 </section>;
}
