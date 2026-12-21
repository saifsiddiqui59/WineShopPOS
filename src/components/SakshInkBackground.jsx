import {useEffect,useRef} from "react";
// Independent, animated magnetic ink field. No third-party code or network requests.
const TAU=Math.PI*2;
export default function SakshInkBackground(){
 const host=useRef(null),canvas=useRef(null);
 useEffect(()=>{
  const el=canvas.current,wrap=host.current,ctx=el?.getContext("2d");
  if(!el||!wrap||!ctx)return;
  const reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
  let raf=0,last=-1000,w=1,h=1,ratio=1,stopped=false,dark=false;
  let pointer={x:.5,y:.5},target={x:.5,y:.5};
  function pool(cx,cy,scale,t,phase){
   const layers=30,steps=112;
   for(let layer=layers;layer>=0;layer--){
    const u=layer/layers,r=scale*(.12+.92*u);
    ctx.beginPath();
    for(let i=0;i<=steps;i++){
     const a=TAU*i/steps,twist=a+.38*Math.sin(u*4+t*.48+phase);
     const body=.92+.18*Math.sin(3*twist+t*.55+phase)+.11*Math.cos(5*twist-t*.43+u*4);
     const peaks=(.05+.13*u)*Math.pow(.5+.5*Math.cos(13*twist+2.7*u-t*.65+phase),4);
     const ripple=.025*Math.sin(25*twist+t*.6+u*8);
     const radius=r*(body+peaks+ripple);
     const x=cx+Math.cos(a)*radius*1.27,y=cy+Math.sin(a)*radius*.88;
     if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    }
    ctx.closePath();
    if(layer===30||layer===23||layer===15||layer===7){
     const k=[30,23,15,7].indexOf(layer);
     ctx.fillStyle=dark?["rgba(95,89,123,.23)","rgba(43,40,60,.55)","rgba(24,24,35,.65)","rgba(13,14,21,.72)"][k]:["rgba(150,143,177,.18)","rgba(138,133,161,.22)","rgba(123,118,151,.23)","rgba(105,101,135,.25)"][k];
     ctx.fill();
    }
    ctx.strokeStyle=dark?(layer%3===0?"rgba(214,209,233,.48)":"rgba(146,145,182,.29)"):(layer%3===0?"rgba(83,76,117,.36)":"rgba(126,120,155,.22)");
    ctx.lineWidth=layer%3===0?1.1:.7;ctx.stroke();
   }
  }
  function draw(t){
   ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);
   pointer.x+=(target.x-pointer.x)*.065;pointer.y+=(target.y-pointer.y)*.065;
   const s=Math.min(w,h)*.66;
   pool(w*(.02+.06*Math.sin(t*.24))+(pointer.x-.5)*w*.16,h*(.75+.06*Math.cos(t*.29))+(pointer.y-.5)*h*.12,s,t,1.4);
   pool(w*(.98+.055*Math.cos(t*.21))+(pointer.x-.5)*w*.16,h*(.24+.075*Math.sin(t*.23))+(pointer.y-.5)*h*.12,s*.92,t,4.1);
  }
  function resize(){
   const b=wrap.getBoundingClientRect();w=Math.max(1,b.width);h=Math.max(1,b.height);
   ratio=Math.min(window.devicePixelRatio||1,1.25,1200/Math.max(w,h));
   el.width=Math.max(1,Math.round(w*ratio));el.height=Math.max(1,Math.round(h*ratio));
   dark=document.documentElement.dataset.theme==="dark";draw(0);
  }
  function tick(now){
   if(stopped||document.hidden||reduced.matches)return;
   if(now-last>=1000/24){last=now;draw(now*.001);}
   raf=requestAnimationFrame(tick);
  }
  function updateMotion(){
   cancelAnimationFrame(raf);raf=0;
   if(document.hidden)return;
   if(reduced.matches){draw(0);return;}
   raf=requestAnimationFrame(tick);
  }
  const move=e=>{const b=wrap.getBoundingClientRect();target={x:Math.max(0,Math.min(1,(e.clientX-b.left)/w)),y:Math.max(0,Math.min(1,(e.clientY-b.top)/h))};};
  const leave=()=>{target={x:.5,y:.5};};
  const parent=wrap.parentElement;
  const observer=new ResizeObserver(resize);observer.observe(wrap);
  const theme=new MutationObserver(()=>{dark=document.documentElement.dataset.theme==="dark";if(reduced.matches)draw(0);});
  theme.observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});
  parent?.addEventListener("pointermove",move,{passive:true});parent?.addEventListener("pointerleave",leave);
  reduced.addEventListener?.("change",updateMotion);document.addEventListener("visibilitychange",updateMotion);
  resize();updateMotion();
  return()=>{stopped=true;cancelAnimationFrame(raf);observer.disconnect();theme.disconnect();parent?.removeEventListener("pointermove",move);parent?.removeEventListener("pointerleave",leave);reduced.removeEventListener?.("change",updateMotion);document.removeEventListener("visibilitychange",updateMotion);};
 },[]);
 return <div ref={host} className="saksh-ink-background" aria-hidden="true" data-testid="saksh-ink-background"><canvas ref={canvas} className="saksh-ink-field"/></div>;
}
