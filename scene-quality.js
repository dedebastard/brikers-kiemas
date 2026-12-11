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
 const camera=light.shadow.camera;Object.assign(camera,{left:box.min.x-1,right:box.max.x+1,bottom:box.min.y-1,top:box.max.y+1,near:Math.max(.1,-box.max.z-2),far:Math.max(2,-box.min.z+3)});camera.updateProjectionMatrix();
 light.shadow.bias=detail?-.000025:-.00006;light.shadow.normalBias=detail?.0012:.0035;light.shadow.radius=1.4;light.shadow.needsUpdate=true;
 return bounds;
}
