import {buildPavingData} from './paving-build.js?v=retro2';

let triangles;

self.onmessage=async ({data:{triangles:footprint,spec}})=>{
 if(footprint)triangles=footprint;
 try{
  const data=await buildPavingData(triangles,spec);
  const transfer=new Set();
  for(const part of data.finishes??[data]){
   for(const key of ['positions','normals','uvs','colors'])transfer.add(part[key].buffer);
   for(const {template} of part.instanceGroups){
    transfer.add(template.positions.buffer);transfer.add(template.normals.buffer);
   }
  }
  self.postMessage({data},[...transfer]);
 }catch(error){
  self.postMessage({error:error.message});
 }
};
