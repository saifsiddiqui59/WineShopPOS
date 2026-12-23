import {useEffect,useRef,useState} from "react";
import {LUNA_CINEMATIC_ASSET as asset,shouldPlayEntrance} from "../lib/lunaCinematic.mjs";
let played=false;
export default function LunaCinematicPreview(){
 const videoRef=useRef(null);
 const [reduce,setReduce]=useState(()=>window.matchMedia("(prefers-reduced-motion: reduce)").matches);
 const [ended,setEnded]=useState(played);
 const [failed,setFailed]=useState(false);
 const [posterFailed,setPosterFailed]=useState(false);
 const [visible,setVisible]=useState(()=>!document.hidden);
 useEffect(()=>{const query=window.matchMedia("(prefers-reduced-motion: reduce)");const update=()=>setReduce(query.matches);const visibility=()=>setVisible(!document.hidden);query.addEventListener("change",update);document.addEventListener("visibilitychange",visibility);return()=>{query.removeEventListener("change",update);document.removeEventListener("visibilitychange",visibility);};},[]);
 const play=shouldPlayEntrance({reducedMotion:reduce,alreadyPlayed:ended||failed,visible});
 useEffect(()=>{const v=videoRef.current;if(!v||!play)return;let alive=true;v.muted=true;v.play().catch(()=>{if(alive)setFailed(true)});return()=>{alive=false;v.pause();};},[play]);
 if(posterFailed&&(ended||failed||!play))return null;
 return <div data-testid="luna-cinematic" aria-hidden="true" style={{alignSelf:"center",width:"min(440px,100%)",height:"clamp(130px,34dvh,340px)",pointerEvents:"none",flex:"0 0 auto",overflow:"hidden"}}>
 {play?<video ref={videoRef} muted playsInline preload="metadata" poster={asset.poster} onPlaying={()=>{played=true;}} onEnded={()=>setEnded(true)} onError={()=>setFailed(true)} style={{width:"100%",height:"100%",objectFit:"contain"}}>
 <source src={asset.webm} type="video/webm"/><source src={asset.mp4} type="video/mp4"/>
 </video>:<img src={asset.poster} alt="" onError={()=>setPosterFailed(true)} style={{width:"100%",height:"100%",objectFit:"contain"}}/>}
 </div>;
}
