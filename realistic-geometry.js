import * as T from 'three';
import {plainPhotoUV,photoAtlasUV} from './colourmix.js';
import {SimplifyModifier} from './vendor/realism/SimplifyModifier.js';
import {mergeVertices} from './vendor/utils/BufferGeometryUtils.js';

const lodCache=new WeakMap();
function distantTemplate(input){
 if(lodCache.has(input))return lodCache.get(input);
 const base=new T.BufferGeometry();
 for(const key of ['position','normal','uv','color'])if(input.attributes[key])base.setAttribute(key,input.attributes[key]);
 if(input.index)base.setIndex(input.index);
 const merged=mergeVertices(base),remove=Math.max(0,merged.attributes.position.count-192);
 let reduced=remove?new SimplifyModifier().modify(merged,remove):base.clone();
 if(reduced.index){const indexed=reduced;reduced=reduced.toNonIndexed();indexed.dispose();}
 const position=reduced.attributes.position,original=input.attributes.position;
 for(const key of ['colourmixLocalUV','colourmixPiece']){
  const attr=input.attributes[key];if(!attr)continue;
  const array=new Float32Array(position.count*attr.itemSize);
  for(let i=0;i<position.count;i++){
   let nearest=0,best=Infinity;
   for(let j=0;j<original.count;j++){
    const distance=(position.getX(i)-original.getX(j))**2+(position.getY(i)-original.getY(j))**2+(position.getZ(i)-original.getZ(j))**2;
    if(distance<best){best=distance;nearest=j;if(best<1e-14)break;}
   }
   for(let axis=0;axis<attr.itemSize;axis++)array[i*attr.itemSize+axis]=attr.getComponent(nearest,axis);
  }
  reduced.setAttribute(key,new T.BufferAttribute(array,attr.itemSize));
 }
 merged.dispose();base.dispose();lodCache.set(input,reduced);return reduced;
}

// Bake shader-only instance projection into real attributes for traced rays.
export function expandTraceInstances(mesh,{camera=null}={}){
 const input=mesh.geometry,full=input.index?input.toNonIndexed():input;
 let coarse=full;
 const useLOD=camera&&mesh.count>80&&full.attributes.position.count>1200;
 if(useLOD)coarse=distantTemplate(input);
 const detailed=new Set();
 if(useLOD&&camera.position.y<1.5){
  const close=[],matrix=new T.Matrix4(),point=new T.Vector3();
  for(let i=0;i<mesh.count;i++){mesh.getMatrixAt(i,matrix);point.setFromMatrixPosition(matrix).applyMatrix4(mesh.matrixWorld);const d=point.distanceTo(camera.position);if(d<2.2)close.push([d,i]);}
  close.sort((a,b)=>a[0]-b[0]);
  close.slice(0,Math.max(1,Math.floor(350000/(full.attributes.position.count/3)))).forEach(([,i])=>detailed.add(i));
 }
 const total=Array.from({length:mesh.count},(_,i)=>(detailed.has(i)?full:coarse).attributes.position.count).reduce((a,b)=>a+b,0);
 const count=total,positions=new Float32Array(count*3),normals=new Float32Array(count*3),uvs=new Float32Array(count*2),colours=new Float32Array(count*3);
 let offset=0;
 const tile=input.attributes.tactileTile;
 const matrix=new T.Matrix4(),nmat=new T.Matrix3(),point=new T.Vector3(),n=new T.Vector3(),instanceColour=new T.Color();
 const material=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;
 const atlas=material.userData.colourmixAtlasUniform?.value??0,plain=material.userData.plainPhotoUniform?.value??0;
 for(let instance=0;instance<mesh.count;instance++){
  const source=detailed.has(instance)?full:coarse,position=source.attributes.position,normal=source.attributes.normal,local=source.attributes.colourmixLocalUV,piece=source.attributes.colourmixPiece;
  mesh.getMatrixAt(instance,matrix);nmat.getNormalMatrix(matrix);
  if(mesh.instanceColor)mesh.getColorAt(instance,instanceColour);else instanceColour.setRGB(1,1,1);
  for(let i=0;i<position.count;i++){
   const j=offset+i;
   point.fromBufferAttribute(position,i).applyMatrix4(matrix);n.fromBufferAttribute(normal,i).applyNormalMatrix(nmat);
   positions.set(point.toArray(),j*3);normals.set(n.toArray(),j*3);
   let uv=source.attributes.uv?[source.attributes.uv.getX(i),source.attributes.uv.getY(i)]:[point.x,point.z];
   if(tile){
    const seed=tile.getZ(instance),x=point.x-tile.getX(instance),z=point.z-tile.getY(instance),angle=Math.floor(seed*6)*Math.PI/3;
    uv=Math.abs(n.y)<.65?[(-x*n.z+z*n.x)/Math.max(Math.hypot(n.x,n.z),1e-6),point.y]:[x*Math.cos(angle)-z*Math.sin(angle),x*Math.sin(angle)+z*Math.cos(angle)];
    uv=[uv[0]+seed*3.137,uv[1]+((seed*7.719)%1)*3.913];
    const phase=seed+(piece?.getX(i)??0)*.38196601125;
    if(plain>.5)uv=plainPhotoUV(...uv,seed,phase);
    if(atlas>.5&&local)uv=photoAtlasUV(local.getX(i),local.getY(i),phase,atlas>1.5);
   }
   uvs.set(uv,j*2);
   const color=source.attributes.color;
   colours.set([(color?.getX(i)??1)*instanceColour.r,(color?.getY(i)??1)*instanceColour.g,(color?.getZ(i)??1)*instanceColour.b],j*3);
  }
  offset+=position.count;
 }
 if(full!==input)full.dispose();
 const geometry=new T.BufferGeometry();
 for(const [name,array,size] of [['position',positions,3],['normal',normals,3],['uv',uvs,2],['color',colours,3]])geometry.setAttribute(name,new T.BufferAttribute(array,size));
 return geometry;
}

// The 256 px mineral normal noise averages out in raster mipmaps but reads as
// grain under path tracing, so traced copies drop it.
// Yard surfaces may switch to the mineral normal later, so they always get a copy.
let traceMaterials=new Map(),nextTraceMaterials=null;
function stripTraceNormal(copy,material){copy.copy(material);if(material.normalMap?.userData.skipInTrace)copy.normalMap=null;return copy;}
function traceMaterial(material){
 if(Array.isArray(material))return material.map(traceMaterial);
 if(!material?.isMeshStandardMaterial||!('stoneZone' in material.userData)&&!material.normalMap?.userData.skipInTrace)return material;
 let copy=nextTraceMaterials?.get(material)??traceMaterials.get(material);
 try{copy??=material.clone();stripTraceNormal(copy,material);}catch(error){console.warn('Realistinis vaizdas:',error);return material;}
 (nextTraceMaterials??traceMaterials).set(material,copy);return copy;
}
// Call before re-uploading materials so colour and surface edits reach the traced copies.
export function syncTraceMaterials(){traceMaterials.forEach((copy,material)=>stripTraceNormal(copy,material));}

export function captureTraceScene(scene,camera=null,prepareInstance=null){
 scene.updateMatrixWorld(true);nextTraceMaterials=new Map();
 const traced=new T.Scene(),owned=[];
 traced.background=scene.background;traced.environment=scene.userData.traceEnvironment??scene.environment;
 traced.backgroundIntensity=scene.backgroundIntensity;traced.environmentIntensity=scene.environmentIntensity;
 traced.backgroundRotation.copy(scene.backgroundRotation);traced.environmentRotation.copy(scene.environmentRotation);
 scene.traverseVisible(object=>{
  if(object.isLight){const light=object.clone();if(object.userData.trace){light.color.copy(object.userData.trace.color);light.intensity=object.userData.trace.intensity;}light.position.setFromMatrixPosition(object.matrixWorld);if(object.target){light.target=new T.Object3D();light.target.position.setFromMatrixPosition(object.target.matrixWorld);traced.add(light.target);}traced.add(light);}
  if(!object.isMesh)return;
  const geometry=object.isInstancedMesh?(prepareInstance?prepareInstance(object):expandTraceInstances(object,{camera})):object.geometry;
  if(!geometry)return;
  if(object.isInstancedMesh)owned.push(geometry);
  const mesh=new T.Mesh(geometry,traceMaterial(object.material));mesh.name=object.name;mesh.matrixAutoUpdate=false;mesh.matrix.copy(object.matrixWorld);mesh.matrixWorld.copy(object.matrixWorld);traced.add(mesh);
 });
 // Keep only the copies this capture uses, so replaced paving materials are released.
 traceMaterials=nextTraceMaterials;nextTraceMaterials=null;
 return {scene:traced,dispose(){owned.forEach(g=>g.dispose());}};
}

export async function captureTraceSceneAsync(scene,camera,worker){
 const jobs=[],owned=[];
 const capture=captureTraceScene(scene,camera,mesh=>{
  const world=mesh.matrixWorld.clone(),material=traceMaterial(mesh.material);
  jobs.push(worker.expand(mesh,camera).then(geometry=>{
   owned.push(geometry);const object=new T.Mesh(geometry,material);object.matrixAutoUpdate=false;object.matrix.copy(world);object.matrixWorld.copy(world);capture.scene.add(object);
  }));
  return null;
 });
 await Promise.all(jobs);
 const dispose=capture.dispose;capture.dispose=()=>{dispose();owned.forEach(g=>g.dispose());};return capture;
}

export function makeMineralNormal(){
 const size=256,data=new Uint8Array(size*size*4);let seed=371;
 const noise=new Float32Array(size*size);
 for(let i=0;i<noise.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;noise[i]=seed/4294967296;}
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const height=(dx,dy)=>noise[((y+dy+size)%size)*size+(x+dx+size)%size];
  const n=new T.Vector3((height(-1,0)-height(1,0))*.3,(height(0,-1)-height(0,1))*.3,1).normalize(),i=(y*size+x)*4;
  data.set([Math.round((n.x*.5+.5)*255),Math.round((n.y*.5+.5)*255),Math.round((n.z*.5+.5)*255),255],i);
 }
 const texture=new T.DataTexture(data,size,size,T.RGBAFormat);texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.repeat.set(52,52);texture.generateMipmaps=true;texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter;texture.userData.skipInTrace=true;texture.needsUpdate=true;return texture;
}

export function tuneRealHouse(root,normal){
 const seen=new Set(),glass=new Map();
 root.traverse(o=>{
  if(!o.isMesh)return;
  const adjust=m=>{
   if(/Glass_Mirror/i.test(m.name)){
    if(!glass.has(m))glass.set(m,new T.MeshPhysicalMaterial({name:m.name+' physical',color:'#f5faf7',roughness:.055,metalness:0,transmission:.94,ior:1.5,thickness:.012,transparent:false,side:T.DoubleSide,envMapIntensity:1}));
    return glass.get(m);
   }
   if(seen.has(m))return m;seen.add(m);
   if(m.userData.facadePaint&&!m.normalMap){m.normalMap=normal;m.normalScale.set(.35,.35);m.roughness=.83;}
   if(/Thermal Redwood|Matte Stack/.test(m.name)){m.roughness=.69;m.metalness=0;}
   return m;
  };
  o.material=Array.isArray(o.material)?o.material.map(adjust):adjust(o.material);
 });
}
