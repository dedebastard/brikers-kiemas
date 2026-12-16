import { houseCutProfile } from './house-cut-profile.js';
import {clipPavingToSurface} from './house-surface.js';
import {makePavingData} from './paving.js?v=retro2';
import {makeProfilePavingData} from './tavr-paving.js';
import {PRODUCTS} from './products.js';
import {stoneLevel} from './stone-lod.js';
export function makeTestHousePaving(house,exclusions,productId,options={}){
 const {surface}=house,product=PRODUCTS[productId],bounds=surface.bounds;
 const cutBase=productId==='osaka600Modern' ? .06-product.height : null;
 const data=makePavingData(bounds,exclusions,productId,{...options,surface,fieldExtent:160});
 class Buffer{constructor(){this.array=new Float32Array(4096);this.length=0;}push(...values){if(this.length+values.length>this.array.length){const next=new Float32Array(this.array.length*2);next.set(this.array);this.array=next;}this.array.set(values,this.length);this.length+=values.length;}finish(){return this.array.subarray(0,this.length);}}
 const output=()=>({positions:new Buffer(),normals:new Buffer(),uvs:new Buffer(),colors:new Buffer(),instanceGroups:[],count:data.count});
 const finishes=options.pickFinish?Array.from({length:options.finishCount},output):null;
 const out=finishes?.[0]??output(),outputs=finishes??[out];
 function part(p){if(p.instanceGroups){for(const child of p.instanceGroups)part(child);return;}
  clipPavingToSurface(p,surface,out,finishes,cutBase);
  if(!p.instances?.length)return;
  const kept=outputs.map(()=>[]),cut=[],b=p.template.bounds;
  for(const tile of p.instances){const box=[b[0]+tile.x,b[1]+tile.x,b[2]+tile.z,b[3]+tile.z],kind=surface.classify(box);if(kind===2)kept[tile.finish?.index??0].push(tile);else if(kind===1)cut.push(tile);}
  kept.forEach((instances,i)=>{
   // Distant whole stones share lighter meshes (stone-lod.js).
   const levels=new Map();
   for(const tile of instances){const template=stoneLevel(p.template,tile.x,tile.z,options.lodViews);if(!levels.has(template))levels.set(template,[]);levels.get(template).push(tile);}
   for(const [template,list] of levels)outputs[i].instanceGroups.push({instances:list,template});
  });
  if(cut.length){
   // Keep the projection chosen by the pattern builder. Otherwise narrow
   // edge pieces can fall back to the template's legacy atlas coordinates.
   const expanded=makeProfilePavingData(bounds,exclusions,product,houseCutProfile(p.template,product),{
    ...options,worldMaterialUV:p.worldMaterialUV??options.worldMaterialUV,jointWidth:undefined,instanceFull:false,placements:cut
   });
   clipPavingToSurface(expanded,surface,out,finishes,cutBase);
  }
 }
 part(data);for(const output of outputs)for(const key of ['positions','normals','uvs','colors'])output[key]=output[key].finish();
 return finishes?{finishes,count:data.count}:out;
}
