import {createHouseSurface} from './house-surface.js';
import {preparePavingProduct} from './paving.js?v=retro2';
import {makeTestHousePaving} from './yard-paving.js?v=retro2';
import {makeFinishPicker} from './paving-colour-layout.js';
import {PRODUCTS} from './products.js';

const houseSurfaces=new WeakMap();

export async function buildPavingData(triangles,{product,options,layout,finishes}){
 await preparePavingProduct(product,options);
 let surface=houseSurfaces.get(triangles);
 if(!surface){
  surface=createHouseSurface(triangles);
  houseSurfaces.set(triangles,surface);
 }
 if(finishes.length>1)options={...options,
  pickFinish:makeFinishPicker(layout,finishes,PRODUCTS[product]),finishCount:finishes.length};
 const data=makeTestHousePaving({surface},[],product,{...options,reuseWholeStones:true,allowStraightCuts:true});
 // Only the renderer's mesh attributes cross the worker boundary. Cutter
 // functions and full cut templates remain in the worker.
 const templates=new Map();
 for(const part of data.finishes??[data])for(const group of part.instanceGroups){
  const source=group.template;
  if(!templates.has(source)){
   const {positions,normals,bounds,pieces}=source;
   templates.set(source,{positions:Float32Array.from(positions),normals:Float32Array.from(normals),bounds,pieces});
  }
  group.template=templates.get(source);
 }
 return data;
}
