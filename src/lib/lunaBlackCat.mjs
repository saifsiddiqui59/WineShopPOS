import * as THREE from "three";

// Feline headpiece is attached to the animated head bone in world-space units.
export function addBlackCatEars(model) {
  model.updateMatrixWorld(true);
  let head;
  model.traverse(n=>{
    if(n.isBone&&n.name.replace(/[^a-z0-9]/gi,"").toLowerCase().replace(/^mixamorig/,"")==="head")head=n;
  });
  if(!head)throw Error("Missing Head bone");
  const box=new THREE.Box3().setFromObject(model);
  const h=box.getSize(new THREE.Vector3()).y;
  if(!Number.isFinite(h)||h<=0)throw Error("Invalid body size");
  const center=head.getWorldPosition(new THREE.Vector3());
  const group=new THREE.Group();group.name="LunaCatEarHeadpiece";
  group.position.set(center.x,box.max.y-h*.033,center.z);
  const leather=new THREE.MeshStandardMaterial({color:0x16131c,roughness:.36,metalness:.08});
  const inner=new THREE.MeshStandardMaterial({color:0x452e46,roughness:.65,side:THREE.DoubleSide});
  function shape(small){
    const s=new THREE.Shape();
    if(small){s.moveTo(-.020,.002);s.quadraticCurveTo(-.019,.034,-.016,.063);s.quadraticCurveTo(.004,.052,.023,.001);s.quadraticCurveTo(0,-.004,-.020,.002);}
    else{s.moveTo(-.032,-.006);s.quadraticCurveTo(-.031,.038,-.022,.084);s.quadraticCurveTo(.008,.066,.035,-.006);s.quadraticCurveTo(0,-.016,-.032,-.006);}
    return s;
  }
  for(const sign of [-1,1]){
    const ear=new THREE.Group();ear.position.set(sign*h*.039,0,0);ear.rotation.z=sign*-.18;ear.scale.set(sign*h,h,h);
    const shell=new THREE.Mesh(new THREE.ExtrudeGeometry(shape(false),{depth:.011,bevelEnabled:true,bevelSize:.004,bevelThickness:.003,bevelSegments:2,curveSegments:12}),leather);
    const inset=new THREE.Mesh(new THREE.ShapeGeometry(shape(true),12),inner);inset.position.z=.016;
    ear.add(shell,inset);group.add(ear);
  }
  group.updateMatrixWorld(true);head.attach(group);model.updateMatrixWorld(true);
  model.traverse(n=>{if(n.isMesh)for(const mat of Array.isArray(n.material)?n.material:[n.material]){
    if(mat&&/techwear jacket|techwear pants|sportsuit|sportsuit01|gloves|boot shafts|straps/i.test((mat.name||"")+" "+(n.name||""))){
      mat.roughness=.29;mat.metalness=.08;mat.needsUpdate=true;
    }
  }});
  return group;
}
