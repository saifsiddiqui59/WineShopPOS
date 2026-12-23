import {lazy,Suspense,useEffect,useState} from "react";
const Live=lazy(()=>import("./SakshConciergePreview"));
const ROOT="/saksh-assets/luna-brewery-entrance-v1";
function RenderedEntrance(){
 const [reduced,setReduced]=useState(()=>window.matchMedia("(prefers-reduced-motion: reduce)").matches);
 const [failed,setFailed]=useState(false),[ended,setEnded]=useState(false);
 useEffect(()=>{const m=window.matchMedia("(prefers-reduced-motion: reduce)");const fn=()=>setReduced(m.matches);m.addEventListener("change",fn);return()=>m.removeEventListener("change",fn);},[]);
 return <div className="luna-video" data-testid="luna-video-fallback" aria-label="Luna animated entrance">
 {reduced||failed||ended?<img src={ROOT+".jpg"} alt="Luna in the brewery"/>:<video muted autoPlay playsInline preload="auto" poster={ROOT+".jpg"} onError={()=>setFailed(true)} onEnded={()=>setEnded(true)}><source src={ROOT+".mp4"} type="video/mp4"/></video>}
 </div>;
}
export default function LunaHomeCharacter({file,autoLoad=false,brewery=false}){
 const [mobile,setMobile]=useState(()=>window.matchMedia("(max-width:620px)").matches);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{const m=window.matchMedia("(max-width:620px)");const fn=()=>setMobile(m.matches);m.addEventListener("change",fn);return()=>m.removeEventListener("change",fn);},[]);
 if(!file&&autoLoad&&brewery&&(mobile||failed))return <RenderedEntrance/>;
 return <Suspense fallback={null}><Live file={file} autoLoad={autoLoad} onUnavailable={autoLoad&&!file&&brewery?setFailed:null}/></Suspense>;
}
