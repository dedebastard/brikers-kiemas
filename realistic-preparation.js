import {BufferGeometry,BufferAttribute} from 'three';

export class TracePreparationWorker{
 constructor(){
  this.worker=new Worker(new URL('./realistic-prep.worker.js',import.meta.url),{type:'module'});this.jobs=new Map();this.id=0;
  this.worker.onmessage=({data})=>{
   const job=this.jobs.get(data.id);if(!job)return;this.jobs.delete(data.id);
   if(data.error){job.reject(Error(data.error));return;}
   const geometry=new BufferGeometry();
   for(const [name,array,size] of data.attributes)geometry.setAttribute(name,new BufferAttribute(array,size));
   job.resolve(geometry);
  };
  this.worker.onerror=event=>{for(const job of this.jobs.values())job.reject(Error(event.message||'Nepavyko paruošti geometrijos.'));this.jobs.clear();};
 }
 expand(mesh,camera){
  const id=++this.id,geometry=mesh.geometry;
  const data={id,key:geometry.uuid,count:mesh.count,attributes:Object.entries(geometry.attributes).map(([name,a])=>[name,a.array,a.itemSize,a.isInstancedBufferAttribute===true]),index:geometry.index?.array,
   matrix:mesh.instanceMatrix.array,colours:mesh.instanceColor?.array,world:mesh.matrixWorld.toArray(),camera:camera.position.toArray(),atlas:mesh.material.userData.colourmixAtlasUniform?.value??0,plain:mesh.material.userData.plainPhotoUniform?.value??0};
  return new Promise((resolve,reject)=>{this.jobs.set(id,{resolve,reject});this.worker.postMessage(data);});
 }
 dispose(){this.worker.terminate();for(const job of this.jobs.values())job.reject(Error('Geometrijos ruošimas sustabdytas.'));this.jobs.clear();}
}
