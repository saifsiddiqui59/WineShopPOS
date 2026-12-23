import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {BVHLoader} from "three/addons/loaders/BVHLoader.js";
const mount=document.querySelector("#stage"),scene=new T.Scene(),g=await new GLTFLoader().loadAsync("/candidate/flapper.glb"),src=await new BVHLoader().loadAsync("/candidate/runway.bvh");
const root=g.scene;scene.add(root);root.traverse(n=>{if(!n.isMesh)return;const materials=Array.isArray(n.material)?n.material:[n.material];const names=(n.name+" "+materials.map(m=>m.name).join(" ")).toLowerCase();if(/cigarette|holder|(^|[^a-z])prop([^a-z]|$)/.test(names)){n.visible=false;return;}for(const m of materials){if(/^(top|fringe|ribbon|hat|dress)(\b|_)/i.test(m.name)){m.color.set(/fringe/i.test(m.name)?0x9b526a:0x62283e);m.roughness=.6;}}});
const norm=s=>s.toLowerCase().replace(/^mixamorig:?/,"").replace(/[^a-z0-9]/g,"");
const aliases={hips:["hips","pelvis","root"],spine:["spine","spine01","lowerback"],spine1:["spine1","spine02","chest"],spine2:["spine2","spine03","upperchest"],neck:["neck","neck1","neck01"],head:["head"],leftshoulder:["leftshoulder","lclavicle","leftcollar","claviclel"],leftarm:["leftarm","leftupperarm","lupperarm","larm","upperarml"],leftforearm:["leftforearm","leftlowerarm","lelbow","lforearm","lowerarml"],lefthand:["lefthand","lwrist","lhand","handl"],rightshoulder:["rightshoulder","rclavicle","rightcollar","clavicler"],rightarm:["rightarm","rightupperarm","rupperarm","rarm","upperarmr"],rightforearm:["rightforearm","rightlowerarm","relbow","rforearm","lowerarmr"],righthand:["righthand","rwrist","rhand","handr"],leftupleg:["leftupleg","leftthigh","lefthip","lhip","lthigh","thighl"],leftleg:["leftleg","leftshin","leftknee","lknee","lshin","calfl"],leftfoot:["leftfoot","leftankle","lankle","lfoot","footl"],lefttoebase:["lefttoebase","lefttoe","ltoe","balll"],rightupleg:["rightupleg","rightthigh","righthip","rhip","rthigh","thighr"],rightleg:["rightleg","rightshin","rightknee","rknee","rshin","calfr"],rightfoot:["rightfoot","rightankle","rankle","rfoot","footr"],righttoebase:["righttoebase","righttoe","rtoe","ballr"]};
const sourceRoot=src.skeleton.bones[0];sourceRoot.updateMatrixWorld(true);root.updateMatrixWorld(true);
const byName=new Map(src.skeleton.bones.map(b=>[norm(b.name),b]));
const sourceRest=new Map(src.skeleton.bones.map(b=>[b,b.getWorldQuaternion(new T.Quaternion())]));
const targetBones=[];root.traverse(n=>{if(n.isBone)targetBones.push(n)});
const mapping=targetBones.flatMap(b=>{const key=norm(b.name),source=(aliases[key]||[key]).map(n=>byName.get(n)).find(Boolean);return source?[{b,source,rest:b.getWorldQuaternion(new T.Quaternion()),local:b.quaternion.clone()}]:[]});
const required=["hips","leftarm","rightarm","leftupleg","rightupleg","leftleg","rightleg","leftfoot","rightfoot"];
if(required.some(k=>!mapping.some(m=>norm(m.b.name)===k)))throw Error("Unmapped essential bones: "+JSON.stringify({source:[...byName.keys()],target:targetBones.map(b=>b.name),mapped:mapping.map(m=>m.b.name)}));
// Source BVH rest axes can point down while the target's arms start in a T-pose.
// Align the target bind segment to the source bind segment before applying motion.
const children={hips:"spine",spine:"spine1",spine1:"spine2",spine2:"neck",neck:"head",leftshoulder:"leftarm",leftarm:"leftforearm",leftforearm:"lefthand",rightshoulder:"rightarm",rightarm:"rightforearm",rightforearm:"righthand",leftupleg:"leftleg",leftleg:"leftfoot",leftfoot:"lefttoebase",rightupleg:"rightleg",rightleg:"rightfoot",rightfoot:"righttoebase"};
const keyMap=new Map(mapping.map(m=>[norm(m.b.name),m]));
for(const m of mapping){const child=keyMap.get(children[norm(m.b.name)]);m.align=new T.Quaternion();if(child){const sv=child.source.getWorldPosition(new T.Vector3()).sub(m.source.getWorldPosition(new T.Vector3()));const tv=child.b.getWorldPosition(new T.Vector3()).sub(m.b.getWorldPosition(new T.Vector3()));if(sv.lengthSq()>1e-9&&tv.lengthSq()>1e-9)m.align.setFromUnitVectors(tv.normalize(),sv.normalize());}}
const box=new T.Box3().setFromObject(root),size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());root.position.set(-center.x,-box.min.y,-center.z);root.updateMatrixWorld(true);
const camera=new T.PerspectiveCamera(32,mount.clientWidth/mount.clientHeight,.01,100);camera.position.set(.08,1.05,4.05);camera.lookAt(0,.86,0);
const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});renderer.setSize(mount.clientWidth,mount.clientHeight);renderer.setClearColor(0x17111b);renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;mount.appendChild(renderer.domElement);
scene.add(new T.HemisphereLight(0xffe7d8,0x624d69,2.1));for(const [color,power,x,y,z] of [[0xffe2c1,3,3,5,4],[0xf1d8ff,1,-4,2,3],[0xdfb06b,2,-2,3,-3]]){const l=new T.DirectionalLight(color,power);l.position.set(x,y,z);scene.add(l);}
const floor=new T.Mesh(new T.PlaneGeometry(10,10),new T.MeshStandardMaterial({color:0x2b202d,roughness:.9}));floor.rotation.x=-Math.PI/2;floor.position.y=-.015;scene.add(floor);
const mixer=new T.AnimationMixer(sourceRoot),action=mixer.clipAction(src.clip);action.play();mixer.setTime(0);const sourceStart=sourceRoot.position.clone();
const duration=src.clip.duration,loops=1,total=duration*loops;const sourceHip=sourceRoot;const hips=mapping.find(m=>norm(m.b.name)==="hips").b;const baseHip=hips.position.clone();
const leg=sourceRoot.position.y||100,scale=baseHip.y/leg;
mixer.setTime(duration-1/48);const endSource=sourceRoot.position.clone();const travel=endSource.clone().sub(sourceStart).multiply(scale);mixer.setTime(0);
if(Math.abs(travel.z)<.3)throw Error("Expected true forward root motion: "+travel.toArray());
const orientation=travel.z<0?Math.PI:0;root.rotation.y=orientation;root.updateMatrixWorld(true);
const heading=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),orientation);
let time=0,prev=performance.now();
function frame(now){time=Math.min(total,time+Math.min(.08,(now-prev)/1000));prev=now;const f=Math.min(duration-1/48,time%duration);mixer.setTime(time>=total?duration-1/48:f);sourceRoot.updateMatrixWorld(true);
 for(const m of mapping){const world=m.source.getWorldQuaternion(new T.Quaternion()).multiply(sourceRest.get(m.source).clone().invert()).multiply(m.align).multiply(m.rest).premultiply(heading);const parent=m.b.parent?.getWorldQuaternion(new T.Quaternion())||new T.Quaternion();m.b.quaternion.copy(parent.invert().multiply(world));m.b.updateMatrixWorld(true);}
 hips.position.y=baseHip.y+(sourceHip.position.y-sourceStart.y)*scale;
 root.position.z=-center.z+(sourceHip.position.z-sourceStart.z)*scale*Math.cos(orientation)-Math.abs(travel.z);root.updateMatrixWorld(true);renderer.render(scene,camera);document.body.dataset.progress=String(time/total);requestAnimationFrame(frame);}
 window.previewInfo={source:src.clip.name,duration,sourceBones:src.skeleton.bones.map(b=>b.name),mapped:mapping.map(m=>m.b.name),height:size.y,travel:travel.toArray(),visibleMeshes:[]};root.traverse(n=>{if(n.isMesh&&n.visible)window.previewInfo.visibleMeshes.push({name:n.name,materials:(Array.isArray(n.material)?n.material:[n.material]).map(m=>m.name)});});document.body.dataset.ready="yes";requestAnimationFrame(frame);
