import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const up=new T.Vector3(0,1,0);
function opening(mesh) {
  const p=mesh.geometry.attributes.position,index=mesh.geometry.index;
  const vertices=Array.from({length:p.count},(_,i)=>new T.Vector3().fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld));
  let largest=0, normal;
  for(let i=0;i<(index?.count??p.count);i+=3){
    const [a,b,c]=[0,1,2].map(j=>vertices[index?index.getX(i+j):i+j]);
    const n=b.clone().sub(a).cross(c.clone().sub(a));
    if(Math.abs(n.y)<.08*n.length() && n.lengthSq()>largest){largest=n.lengthSq();normal=n.normalize();}
  }
  if(!normal)return null;
  const center=new T.Box3().setFromPoints(vertices).getCenter(new T.Vector3());
  if(normal.dot(new T.Vector3(15.91,3.14,13.08).sub(center))<0)normal.negate();
  const axis=up.clone().cross(normal).normalize();
  const xs=vertices.map(p=>p.dot(axis)),ys=vertices.map(p=>p.y),zs=vertices.map(p=>p.dot(normal));
  const origin=axis.clone().multiplyScalar((Math.min(...xs)+Math.max(...xs))/2)
    .addScaledVector(up,Math.min(...ys)).addScaledVector(normal,Math.max(...zs));
  const frame=new T.Group();
  frame.matrix.makeBasis(axis,up,normal).setPosition(origin).decompose(frame.position,frame.quaternion,frame.scale);
  return {frame,w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys)};
}

// Merge by finish so the grooves and profiles do not add individual draw calls.
function assembly(frame){
  const bins=new Map();
  function piece(g,m,x,y,z){
    g.translate(x,y,z);
    if(!bins.has(m))bins.set(m,[]);
    bins.get(m).push(g);
  }
  function box(m,x,y,z,w,h,d){piece(new T.BoxGeometry(w,h,d),m,x,y,z);}
  function finish(){
    for(const [material,parts] of bins){
      const mesh=new T.Mesh(mergeGeometries(parts),material);
      mesh.castShadow=mesh.receiveShadow=true;frame.add(mesh);
      parts.forEach(g=>g.dispose());
    }
  }
  return {box,piece,finish};
}

function garage({frame,w,h},concrete,root){
  const {box,finish}=assembly(frame);
  const ray=new T.Raycaster(frame.localToWorld(new T.Vector3(0,h+.10,2)),new T.Vector3(0,0,-1).applyQuaternion(frame.quaternion),0,2.2);
  const head=ray.intersectObject(root,true).find(hit=>hit.object.material?.userData.facadePaint);
  const front=head?T.MathUtils.clamp(2-head.distance,0,.9):0;
  const door=front-.35;
  const rubber=new T.MeshStandardMaterial({name:'EPDM seals',color:0x202222,roughness:.94});
  // Anthracite powder coat (about RAL 7016), satin: it reads dark grey in daylight, not black.
  const paint=new T.MeshStandardMaterial({name:'Sectional steel',color:0x363b3f,roughness:.5,metalness:.12});
  for(const sign of [-1,1]){
    box(concrete,sign*(w/2-.022),h/2,front-.175,.044,h,.35);
    box(rubber,sign*(w/2-.054),h/2,door+.01,.027,h,.035);
  }
  box(concrete,0,h-.022,front-.175,w,.044,.35);
  box(rubber,0,h/2,door-.047,w,h,.03);
  const courses=Math.max(4,Math.round(h/.44)),pitch=(h-.073)/courses;
  for(let i=0;i<courses;i++){
    const y=.016+pitch*(i+.5);
    box(paint,0,y,door-.021,w-.12,pitch-.009,.042);
    box(paint,0,y-pitch/2+.010,door+.001,w-.123,.008,.004);
  }
  box(rubber,0,.012,door,w-.08,.024,.045);
  finish();frame.name='Sectional garage door';
}

function windowUnit({frame,w,h},glass){
  const {box,piece,finish}=assembly(frame);
  const alu=new T.MeshStandardMaterial({color:0x32373a,roughness:.36,metalness:.67});
  // userData.interior: inside the closed window box, so little sky light reaches them.
  const lining=new T.MeshStandardMaterial({name:'Window lining',color:0x776d62,roughness:.94});
  const linen=new T.MeshStandardMaterial({name:'Curtain linen',color:0xd3c8b3,roughness:1,side:T.DoubleSide});
  lining.userData.interior=linen.userData.interior=true;
  for(const s of [-1,1])box(alu,s*(w/2-.018),h/2,-.063,.036,h,.13);
  for(const y of [.018,h-.018])box(alu,0,y,-.063,w-.07,.036,.13);
  for(const z of [-.07,-.092])box(glass,0,h/2,z,w-.066,h-.066,.004);
  box(lining,0,h/2,-.65,w*1.12,h*1.08,.035);
  for(const s of [-1,1])box(lining,s*(w/2+.01),h/2,-.35,.024,h,.58);
  for(const y of [.01,h-.01])box(lining,0,y,-.35,w,.024,.60);
  const curtain=new T.PlaneGeometry(w*.68,h*.94,64,1),p=curtain.attributes.position;
  for(let i=0;i<p.count;i++)p.setZ(i,.036*Math.cos(p.getX(i)*54));
  curtain.computeVertexNormals();piece(curtain,linen,-w*.14,h/2,-.39);
  finish();frame.name='Recessed insulating window';
}

function makeMap(size,pixel){
  const data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++)data.set([...pixel(x,y),255],4*(y*size+x));
  const t=new T.DataTexture(data,size,size);
  t.wrapS=t.wrapT=T.RepeatWrapping;t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;t.needsUpdate=true;return t;
}

export function upgradeArchitecture(root) {
  root.updateMatrixWorld(true);
  const candidates=[],seen=new Set();
  let concrete;
  const grain=(x,y)=>{let n=Math.imul(x+3761*y,374761393);n=Math.imul(n^(n>>>13),1274126177);return (n>>>0)/4294967296;};
  const stucco=makeMap(128,(x,y)=>{const v=196+Math.round(57*grain(x,y));return [v,v,v];});stucco.repeat.set(38,38);
  const groove=x=>Math.exp(-((Math.sin(Math.PI*(x+.5)/32)/.16)**2));
  const woodNormal=makeMap(256,(x,y)=>[Math.round(128+104*(groove(x+1)-groove(x-1))+6*(grain(x,y)-.5)),128,248]);
  const woodAO=makeMap(256,(x,y)=>{const v=Math.round(251-104*groove(x)-7*grain(x,y));return [v,v,v];});
  root.traverse(o=>{
    if(!o.isMesh)return;
    const m=o.material;
    if(m.userData.facadePaint){
      if(!concrete||/Concrete/i.test(m.name))concrete=m;
      if(!seen.has(m)){m.roughnessMap=stucco;m.roughness=.91;m.normalScale?.set(.54,.54);seen.add(m);}
    }
    if(/KPAB0K/i.test(m.name)){
      // This GLB's rainscreen advances 0.702 UV per horizontal metre.
      // Eight grooves per repeat at 1.52 repeats/UV give the original 117 mm board pitch.
      woodNormal.repeat.set(1.52,1);woodAO.repeat.copy(woodNormal.repeat);
      m.normalMap=woodNormal;m.normalScale.set(1.15,1.15);m.aoMap=woodAO;m.aoMapIntensity=.85;m.roughness=.8;
    }
    if(/Zinc|Glass_Mirror/i.test(m.name))candidates.push(o);
  });
  const glass=new T.MeshPhysicalMaterial({name:'Low-iron architectural glass',color:0xf1f6f5,ior:1.52,specularIntensity:.95,
    roughness:.05,metalness:0,transmission:.98,thickness:.004,envMapIntensity:1.1});
  const installed=[];
  for(const source of candidates){
    const profile=opening(source);if(!profile)continue;
    if(/Zinc/i.test(source.material.name)&&profile.w>3)garage(profile,concrete,root);
    else if(/Glass_Mirror/i.test(source.material.name)&&profile.h>1.3)windowUnit(profile,glass);
    else continue;
    source.visible=false;root.attach(profile.frame);installed.push(profile.frame);
  }
  return installed;
}
