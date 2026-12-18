import * as THREE from 'three';

// Keep the detailed scene, but adapt the cost of drawing it to the display.
export const SCENE_QUALITY=Object.freeze({maxRatio:2,pixels:4200000,shadow:4096,mobileShadow:2048});
export function scenePixelRatio(width,height,dpr,{compact=false,detail=false}={}){
 const {maxRatio,pixels}=SCENE_QUALITY;
 const cap=compact?(detail?1.75:1.5):maxRatio;
 return Math.min(Math.max(dpr||1,1),cap,Math.sqrt(pixels/Math.max(1,width*height)));
}
export function fitHouseShadows(light,mode){
 const detail=mode==='detail'||mode==='kerb',bounds=detail?[5,18,-.2,8.2,-5,11]:[-16.5,19.5,-.2,8.2,-16.5,11];
 light.updateMatrixWorld(true);light.target.updateMatrixWorld(true);light.shadow.updateMatrices(light);
 const box=new THREE.Box3();for(const x of bounds.slice(0,2))for(const y of bounds.slice(2,4))for(const z of bounds.slice(4,6))box.expandByPoint(new THREE.Vector3(x,y,z).applyMatrix4(light.shadow.camera.matrixWorldInverse));
 // Keep the off-camera tree crowns in the depth range of the close view
 // without spreading the shadow texels over a wider area of the kerb.
 const camera=light.shadow.camera,nearPadding=detail?9:2;
 Object.assign(camera,{left:box.min.x-1,right:box.max.x+1,bottom:box.min.y-1,top:box.max.y+1,
   near:Math.max(.1,-box.max.z-nearPadding),far:Math.max(2,-box.min.z+3)});
 camera.updateProjectionMatrix();
 light.shadow.bias=detail?-.000025:-.00006;light.shadow.normalBias=detail?.0012:.0035;light.shadow.radius=1.4;light.shadow.needsUpdate=true;
 return bounds;
}

// Frame the drive alongside the planted island and crosswalk. Keep the camera
// almost vertical, looking along the kerb. Limit the footprint to the modelled yard.
export function overheadView(aspect){
  const fov=42;
  const portrait=1-THREE.MathUtils.smoothstep(aspect,.55,1.35);
  // Keep the cross path in frame as we move closer. Very tall phones
  // need a little extra width to show the drive and the flower bed together.
  const narrow=1-THREE.MathUtils.smoothstep(aspect,.4,.52);
  const span=Math.min(7.25+.8*portrait+.6*narrow,12.25/aspect);
  const height=span/(2*Math.tan(THREE.MathUtils.degToRad(fov/2)));
  const x=7.87+1.13*portrait+THREE.MathUtils.smoothstep(aspect,1.3,1.65);
  const target=new THREE.Vector3(x,.06,Math.min(4.2,.46*span+.48));
  const offset=new THREE.Vector3(.012,1,.123).multiplyScalar(height);
  return {target,offset,fov};
}

// Fallback 3D yard. Wide screens show the house in three-quarter view with the drive
// filling the lower half. Tall screens (tablets, phones, narrow windows) turn toward
// the garage drive, so the garage stays whole and the paving stays close; very
// narrow ones step back a little. Shapes in between blend the two views.
export const WIDE_VIEW={position:[15.45,3.2,12.42],target:[8.9,1.33,.65]};
export const TALL_VIEW={position:[15.8,3.1,14.37],target:[10.55,1.22,.77]};
// Wider screens see further right, past the house's back corner to the lawn behind the
// garage. They turn the camera left (about the vertical) until the first ground points of
// that lawn (measured from phone to ultra-wide shapes) lie just outside the right edge.
// Turned so, the widest ones would show the open far end of the kerbside bed in the
// bottom-left corner; there the lens narrows until that end lies outside too.
const RIGHT_LAWN=[[12.6,-15.2],[12.9,-14.2],[13,-13.4],[12.8,-13]],BED_END=[[4.79,10.07],[8.8,10.07]];
export function perspectiveView(aspect){
  const blend=THREE.MathUtils.smoothstep(aspect,.72,1.3);
  const target=new THREE.Vector3(...TALL_VIEW.target).lerp(new THREE.Vector3(...WIDE_VIEW.target),blend);
  // Tilt down for ultra-wide displays so the near corner of the comparison
  // area stays visible. Keep the eye on the same segment used for stone LOD.
  target.y-=THREE.MathUtils.clamp(aspect-1.8,0,1.5);
  const offset=new THREE.Vector3(...TALL_VIEW.position).lerp(new THREE.Vector3(...WIDE_VIEW.position),blend).sub(target);
  offset.multiplyScalar(aspect<.72?Math.pow(.72/aspect,.75):1);
  const position=target.clone().add(offset),up=new THREE.Vector3(0,1,0);
  const probe=new THREE.PerspectiveCamera(42,aspect,.025,250),point=new THREE.Vector3(),margin=.012;
  const lawn=RIGHT_LAWN.map(([x,z])=>new THREE.Vector3(x,.06,z));
  const [[x0,z0],[x1,z1]]=BED_END,bedEnd=Array.from({length:65},(_,i)=>new THREE.Vector3(x0+(x1-x0)*i/64,0,z0+(z1-z0)*i/64));
  const look=(fov,yaw)=>{
    probe.fov=fov;probe.updateProjectionMatrix();probe.position.copy(position);
    probe.lookAt(target.clone().sub(position).applyAxisAngle(up,yaw).add(position));probe.updateMatrixWorld();
  };
  const lawnShows=(fov,yaw)=>{look(fov,yaw);return lawn.some(p=>point.copy(p).project(probe).x<1+margin);};
  // The smallest left turn that hides the lawn (none if it is out of view already).
  const turn=fov=>{
    if(!lawnShows(fov,0))return 0;
    let low=0,high=.6;
    for(let i=0;i<20;i++){const mid=(low+high)/2;if(lawnShows(fov,mid))low=mid;else high=mid;}
    return high;
  };
  const bedShows=fov=>{look(fov,turn(fov));
    return bedEnd.some(p=>{point.copy(p).project(probe);return point.x>-1-margin&&point.y>-1-margin;});};
  let fov=50;
  if(bedShows(fov)){
    let low=aspect>1.8?18:30,high=fov;
    for(let i=0;i<16;i++){const mid=(low+high)/2;if(bedShows(mid))high=mid;else low=mid;}
    fov=low;
  }
  const yaw=turn(fov);
  target.sub(position).applyAxisAngle(up,yaw).add(position);
  return {target,offset:position.sub(target),fov};
}
