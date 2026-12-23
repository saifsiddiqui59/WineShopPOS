import {useEffect,useRef,useState} from "react";
import * as THREE from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {createFashionPose} from "../lib/sakshFashionPose.mjs";
import {addBlackCatEars} from "../lib/lunaBlackCat.mjs";
import {SAKSH_CONCIERGE_ASSET} from "../lib/sakshConcierge.mjs";

function dispose(root){const all=new Set();root?.traverse(o=>{if(o.geometry)all.add(o.geometry);if(o.skeleton)all.add(o.skeleton);for(const m of (Array.isArray(o.material)?o.material:[o.material]))if(m){all.add(m);Object.values(m).forEach(v=>{if(v?.isTexture)all.add(v)});}});for(const a of all)a.dispose?.();}
function validate(buffer){
  if(buffer.byteLength<20)throw Error("Invalid GLB");
  const v=new DataView(buffer),n=v.getUint32(12,true);
  if(v.getUint32(0,true)!==0x46546c67||v.getUint32(4,true)!==2||v.getUint32(8,true)!==buffer.byteLength||v.getUint32(16,true)!==0x4e4f534a||n>buffer.byteLength-20)throw Error("Invalid GLB");
  const j=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,n)));
  if([...(j.buffers||[]),...(j.images||[])].some(x=>x.uri&&!x.uri.startsWith("data:")))throw Error("Use self-contained GLB");
  if(j.extensionsRequired?.includes("KHR_draco_mesh_compression"))throw Error("Use the exported uncompressed concierge GLB");
}
export default function SakshConciergePreview({file,autoLoad=false,onUnavailable=null}){
  const host=useRef(null);const [status,setStatus]=useState("Loading");
  useEffect(()=>{
    let dead=false,renderer,root,mixer,observer,raf=0,visible=!document.hidden,action,scene,camera,finished,idx=0,steps=[],last=0,transition=null,stage,shadow,modelHeight=1,walkElapsed=0,walkTotal=1;
    const WALK_REPEATS=3,WALK_SPEED=.82;
    // Ara's model_walk covers 1.4916 leg lengths per recorded cycle (in-place export).
    let travel=1.9;
    const media=window.matchMedia("(prefers-reduced-motion: reduce)");
    const mount=host.current;if(!mount)return;
    const abort=new AbortController();let loadTimer=0;const fail=()=>{if(dead)return;cancel();setStatus("Preview unavailable");if(autoLoad&&!file)onUnavailable?.(true);};delete mount.dataset.avatar;delete mount.dataset.runwayProgress;setStatus("Loading");
    const cancel=()=>{if(raf)cancelAnimationFrame(raf);raf=0;};
    if(autoLoad&&!file&&onUnavailable)loadTimer=window.setTimeout(()=>{abort.abort();fail();},15000);
    function placeWalk(p){if(!stage)return;const f=THREE.MathUtils.clamp(p,0,1);stage.position.set(0,0,-travel*(1-f));stage.rotation.y=0;mount.dataset.runwayProgress=f.toFixed(3);mount.dataset.runwayRemaining=(-stage.position.z).toFixed(3);}
    function draw(){if(renderer&&root&&visible)renderer.render(scene,camera);}
    function tick(now){raf=0;if(dead||!visible||media.matches||!action)return;const dt=last?Math.min(.12,(now-last)/1000):0;last=now;if(idx===0){walkElapsed+=dt;placeWalk(walkElapsed/walkTotal);}mixer.update(dt);if(transition){transition.left-=dt;if(transition.left<=0){transition.old.stop();transition=null;}}draw();if(action)raf=requestAnimationFrame(tick);}
    function start(){if(!dead&&visible&&!media.matches&&action&&!raf){last=0;raf=requestAnimationFrame(tick);}}
    function choose(i){if(dead)return;if(i>=steps.length){action=null;cancel();setStatus("Ready");return;}idx=i;const old=action;action=mixer.clipAction(steps[i]);action.reset().setEffectiveWeight(1).setEffectiveTimeScale(i===0?WALK_SPEED:1).setLoop(i===0?THREE.LoopRepeat:THREE.LoopOnce,i===0?WALK_REPEATS:1);action.clampWhenFinished=true;if(i===0){walkElapsed=0;walkTotal=steps[0].duration*WALK_REPEATS/WALK_SPEED;placeWalk(0);}else placeWalk(1);action.play();if(old&&old!==action){if(transition)transition.old.stop();old.fadeOut(.65);action.fadeIn(.65);transition={old,left:.65};}setStatus(["Entrance","Fashion pose"][i]||"Ready");start();}
    function visibility(){visible=!document.hidden;if(!visible)cancel();else{draw();start();}}
    function motion(){if(media.matches){cancel();placeWalk(1);mixer?.stopAllAction();action=null;transition=null;if(mixer&&steps.length){const a=mixer.clipAction(steps.at(-1));a.play();a.paused=true;mixer.update(0);}draw();setStatus("Ready · reduced motion");}else if(root){mixer.stopAllAction();action=null;transition=null;choose(0);}}
    document.addEventListener("visibilitychange",visibility);media.addEventListener("change",motion);
    (async()=>{try{
      let data;
      if(file){if(!file.name.toLowerCase().endsWith(".glb")||file.size>30*1024*1024)throw Error("Choose the exported GLB under 30 MiB");data=await file.arrayBuffer();}
      else if(autoLoad){const res=await fetch(SAKSH_CONCIERGE_ASSET,{credentials:"omit",redirect:"error",signal:abort.signal});if(!res.ok||Number(res.headers.get("content-length"))>30*1024*1024)throw Error("Built-in model unavailable");data=await res.arrayBuffer();}
      else throw Error("No model selected");
      if(dead)return;if(data.byteLength>30*1024*1024)throw Error("Model too large");validate(data);
      const manager=new THREE.LoadingManager();manager.setURLModifier(url=>{if(url.startsWith("blob:")||url.startsWith("data:"))return url;throw Error("External model resource blocked");});
      const gltf=await new GLTFLoader(manager).parseAsync(data,"");if(dead){dispose(gltf.scene);return;}root=gltf.scene;
      const clip=rx=>gltf.animations.find(a=>rx.test(a.name));const idle=clip(/^idle$/i),walk=clip(/model.walk|catwalk/i),turn=clip(/full.turn|360/i),wave=clip(/wave/i);
      if(!idle||!walk||!turn||!wave)throw Error("Expected concierge idle, walk, turn and wave clips");
      const pose=createFashionPose(root,idle).clip;
      if(autoLoad&&!file){addBlackCatEars(root);mount.dataset.avatar="luna-black-cat";}
      // End the sequence in a deliberately held fashion pose, rather than a rigid neutral frame.
      const heldTracks=pose.tracks.map(t=>{const v=Array.from(t.createInterpolant().evaluate(1.5));return new t.constructor(t.name,[0,3],[...v,...v]);});
      const held=new THREE.AnimationClip("Final fashion stance",3,heldTracks);
      steps=[walk,held];
      renderer=new THREE.WebGLRenderer({alpha:true,antialias:true});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,window.matchMedia("(max-width:620px)").matches?1:1.25));renderer.setClearColor(0,0);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;mount.appendChild(renderer.domElement);renderer.domElement.addEventListener("webglcontextlost",e=>{e.preventDefault();fail();},{once:true});
      scene=new THREE.Scene();stage=new THREE.Group();stage.add(root);scene.add(stage);
      scene.add(new THREE.HemisphereLight(0xfff4e8,0x594451,2.0));const key=new THREE.DirectionalLight(0xffe9d7,2.8);key.position.set(3,5,4);scene.add(key);
      const fill=new THREE.DirectionalLight(0xf2e5ff,.85);fill.position.set(-4,2,3);scene.add(fill);
      const rim=new THREE.DirectionalLight(0xf5c989,2.4);rim.position.set(-2,4,-3);scene.add(rim);
      camera=new THREE.PerspectiveCamera(35,1,.01,100);const box=new THREE.Box3().setFromObject(root),center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3());modelHeight=size.y;
      let hips;root.traverse(n=>{if(n.isBone&&n.name.replace(/[^a-z0-9]/gi,"").toLowerCase().replace(/^mixamorig/,"")==="hips")hips=n;});
      const legLength=hips?hips.getWorldPosition(new THREE.Vector3()).y-box.min.y:modelHeight*.48;
      travel=THREE.MathUtils.clamp(legLength*1.4916*WALK_REPEATS,modelHeight*1.4,modelHeight*2.4);
      mount.dataset.runwayDistance=travel.toFixed(3);
      const shadowCanvas=document.createElement("canvas");shadowCanvas.width=shadowCanvas.height=64;const ctx=shadowCanvas.getContext("2d");if(ctx){const grad=ctx.createRadialGradient(32,32,0,32,32,32);grad.addColorStop(0,"rgba(0,0,0,0.32)");grad.addColorStop(1,"rgba(0,0,0,0)");ctx.fillStyle=grad;ctx.fillRect(0,0,64,64);shadow=new THREE.Mesh(new THREE.PlaneGeometry(size.y*.55,size.y*.40),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(shadowCanvas),transparent:true,depthWrite:false}));shadow.rotation.x=-Math.PI/2;shadow.position.set(center.x,box.min.y-.006,center.z);stage.add(shadow);}
      // Subtle perspective markers remain fixed while Luna approaches the camera.
      const floor=new THREE.Group();const railMat=new THREE.MeshBasicMaterial({color:0xb98e58,transparent:true,opacity:.22,depthWrite:false});
      for(const sign of [-1,1]){const rail=new THREE.Mesh(new THREE.BoxGeometry(modelHeight*.009,.002,travel+modelHeight*.42),railMat);rail.position.set(center.x+sign*modelHeight*.37,box.min.y-.009,center.z-travel*.5);floor.add(rail);}
      scene.add(floor);
      const resize=()=>{if(dead)return;const w=Math.max(1,mount.clientWidth),h=Math.max(1,mount.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;const distance=Math.max(.5,Math.max(size.y*1.15,size.x*1.8/Math.max(.25,w/h))*.5/Math.tan(THREE.MathUtils.degToRad(17.5)));camera.position.set(center.x,center.y+distance*.06,center.z+distance);camera.lookAt(center);camera.updateProjectionMatrix();draw();};observer=new ResizeObserver(resize);observer.observe(mount);
      mixer=new THREE.AnimationMixer(root);finished=e=>{if(e.action===action){const expected=action;queueMicrotask(()=>{if(!dead&&action===expected)choose(idx+1);});}};mixer.addEventListener("finished",finished);resize();if(loadTimer)clearTimeout(loadTimer);if(media.matches)motion();else choose(0);
    }catch(e){if(!dead){if(loadTimer)clearTimeout(loadTimer);fail();console.warn("SAKSH concierge preview:",e.message);}}})();
    return()=>{dead=true;if(loadTimer)clearTimeout(loadTimer);abort.abort();cancel();document.removeEventListener("visibilitychange",visibility);media.removeEventListener("change",motion);observer?.disconnect();if(finished)mixer?.removeEventListener("finished",finished);mixer?.stopAllAction();if(root)mixer?.uncacheRoot(root);dispose(scene||stage||root);renderer?.dispose();renderer?.domElement.remove();};
  },[file,autoLoad,onUnavailable]);
  return <div data-testid="saksh-concierge" className="no-print" style={{alignSelf:"center",width:"min(440px,100%)",flex:"0 0 auto",textAlign:"center",color:"var(--sk-text)",pointerEvents:"none"}}><div ref={host} data-preview-status={status} style={{height:status==="Preview unavailable"?0:"clamp(145px,42vh,380px)",width:"100%",background:"radial-gradient(ellipse at 50% 85%,#a27c5135,transparent 55%),radial-gradient(ellipse at 50% 38%,#76546742,transparent 70%)",overflow:"hidden"}}/><small>Luna · {autoLoad&&!file?"Black Cat":"Wine Concierge"} · {status}</small></div>;
}
