import * as THREE from 'three';

// Retain the existing Ara rig and idle posture; solve only one arm to a waist-side target.
// This clip is a procedural fashion-pose candidate, not motion capture.
export function createFashionPose(model,idle){
  const find=name=>{
    let match;
    model.traverse(n=>{if(n.isBone&&n.name.replace(/[^a-z0-9]/gi,'').toLowerCase().replace(/^mixamorig/,'')===name.toLowerCase())match=n});
    if(!match)throw Error('Fashion pose missing bone: '+name);
    return match;
  };
  const bones={hip:find('Hips'),upper:find('RightArm'),lower:find('RightForeArm'),hand:find('RightHand'),left:find('LeftArm')};
  const original=new Map();model.traverse(n=>{original.set(n,{p:n.position.clone(),q:n.quaternion.clone(),s:n.scale.clone()})});
  const mixer=new THREE.AnimationMixer(model);
  const base=mixer.clipAction(idle);base.play();mixer.setTime(0);model.updateMatrixWorld(true);
  const wp=n=>n.getWorldPosition(new THREE.Vector3());
  const initial=[bones.upper,bones.lower].map(n=>n.quaternion.clone());
  let solved, evidence;
  try{
    const shoulder=wp(bones.upper),elbow=wp(bones.lower),wrist=wp(bones.hand),hip=wp(bones.hip);
    const right=shoulder.clone().sub(wp(bones.left)).normalize();
    const up=shoulder.clone().add(wp(bones.left)).multiplyScalar(.5).sub(hip);
    up.addScaledVector(right,-up.dot(right)).normalize();
    const forward=up.clone().cross(right).normalize();
    const width=shoulder.distanceTo(wp(bones.left)),a=shoulder.distanceTo(elbow),b=elbow.distanceTo(wrist);
    // Wrist sits slightly outside the waist; elbow points out and a little behind.
    const desired=hip.clone().addScaledVector(right,width*.55).addScaledVector(up,width*.12).addScaledVector(forward,width*.08);
    const axis=desired.clone().sub(shoulder);const reach=THREE.MathUtils.clamp(axis.length(),Math.abs(a-b)+.001,(a+b)*.97);axis.normalize();
    const target=shoulder.clone().addScaledVector(axis,reach);
    const pole=right.clone().addScaledVector(forward,-.24);pole.addScaledVector(axis,-pole.dot(axis)).normalize();
    const along=(a*a-b*b+reach*reach)/(2*reach),height=Math.sqrt(Math.max(0,a*a-along*along));
    const elbowTarget=shoulder.clone().addScaledVector(axis,along).addScaledVector(pole,height);
    function aim(joint,child,point){
      const from=wp(child).sub(wp(joint)).normalize(),to=point.clone().sub(wp(joint)).normalize();
      const swing=new THREE.Quaternion().setFromUnitVectors(from,to);
      const world=joint.getWorldQuaternion(new THREE.Quaternion()).premultiply(swing);
      joint.quaternion.copy(joint.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world)).normalize();
      model.updateMatrixWorld(true);
    }
    aim(bones.upper,bones.lower,elbowTarget);aim(bones.lower,bones.hand,target);
    solved=[bones.upper,bones.lower].map(n=>n.quaternion.clone());
    evidence={wristError:wp(bones.hand).distanceTo(target),armLength:a+b,wristTravel:wrist.distanceTo(wp(bones.hand)),elbowOutward:wp(bones.lower).clone().sub(shoulder).dot(right),reach};
    if(!Object.values(evidence).every(Number.isFinite)||evidence.wristError>evidence.armLength*.03||evidence.wristTravel<evidence.armLength*.08)throw Error('Fashion pose IK validation failed: '+JSON.stringify(evidence));
  }finally{
    mixer.stopAllAction();mixer.uncacheRoot(model);
    original.forEach((v,n)=>{n.position.copy(v.p);n.quaternion.copy(v.q);n.scale.copy(v.s)});model.updateMatrixWorld(true);
  }
  const times=[0,.85,3.5,4.2], replacements=new Map();
  // A subtle head tilt during the held pose adds attitude without disturbing foot placement.
  let head;model.traverse(n=>{if(n.isBone&&n.name.replace(/[^a-z0-9]/gi,'').toLowerCase().replace(/^mixamorig/,'')==='head')head=n;});
  if(head){const track=idle.tracks.find(t=>{const b=THREE.PropertyBinding.parseTrackName(t.name);return b.nodeName===head.name&&b.propertyName==='quaternion'});if(track){const q=new THREE.Quaternion().fromArray(track.createInterpolant().evaluate(0));const axis=new THREE.Vector3(0,0,1).applyQuaternion(head.parent.getWorldQuaternion(new THREE.Quaternion()).invert());const tilt=new THREE.Quaternion().setFromAxisAngle(axis,-.12).multiply(q);replacements.set(head.name,[...q.toArray(),...tilt.toArray(),...tilt.toArray(),...q.toArray()]);}}
  [bones.upper,bones.lower].forEach((n,i)=>{
    if(initial[i].dot(solved[i])<0)solved[i].set(-solved[i].x,-solved[i].y,-solved[i].z,-solved[i].w);
    replacements.set(n.name,[...initial[i].toArray(),...solved[i].toArray(),...solved[i].toArray(),...initial[i].toArray()]);
  });
  const seen=new Set();
  const tracks=idle.tracks.map(t=>{
    const binding=THREE.PropertyBinding.parseTrackName(t.name);
    if(binding.propertyName==='quaternion'&&replacements.has(binding.nodeName)){
      seen.add(binding.nodeName);return new THREE.QuaternionKeyframeTrack(t.name,times,replacements.get(binding.nodeName));
    }
    const value=Array.from(t.createInterpolant().evaluate(0));
    return new t.constructor(t.name,[0,4.2],[...value,...value]);
  });
  for(const [name,values] of replacements)if(!seen.has(name))tracks.push(new THREE.QuaternionKeyframeTrack(name+'.quaternion',times,values));
  return {clip:new THREE.AnimationClip('Fashion pose (hand at waist)',4.2,tracks),evidence};
}
