import * as T from './vendor/three.module.js';
import {expandTraceInstances} from './realistic-geometry-worker.js';
const geometries=new Map();
self.onmessage=({data})=>{
 try{
  let geometry=geometries.get(data.key);
  if(!geometry){
   geometry=new T.BufferGeometry();
   for(const [name,array,size,instanced] of data.attributes)geometry.setAttribute(name,instanced?new T.InstancedBufferAttribute(array,size):new T.BufferAttribute(array,size));
   if(data.index)geometry.setIndex(new T.BufferAttribute(data.index,1));
   geometries.set(data.key,geometry);
   if(geometries.size>12){const key=geometries.keys().next().value;geometries.get(key).dispose();geometries.delete(key);}
  }
  const material=new T.MeshStandardMaterial();material.userData.colourmixAtlasUniform={value:data.atlas};material.userData.plainPhotoUniform={value:data.plain};
  const mesh=new T.InstancedMesh(geometry,material,data.count);mesh.instanceMatrix.array.set(data.matrix);mesh.matrixWorld.fromArray(data.world);
  if(data.colours)mesh.instanceColor=new T.InstancedBufferAttribute(data.colours,3);
  const camera=new T.PerspectiveCamera();camera.position.fromArray(data.camera);
  const baked=expandTraceInstances(mesh,{camera}),attributes=Object.entries(baked.attributes).map(([name,a])=>[name,a.array,a.itemSize]);
  self.postMessage({id:data.id,attributes},attributes.map(([,a])=>a.buffer));baked.dispose();mesh.dispose();material.dispose();
 }catch(error){self.postMessage({id:data.id,error:error.message});}
};
