import { COLOURMIX_GLSL, plainPhotoUV } from './colourmix.js';
import * as THREE from 'three';
import { TACTILE_PROFILE } from './tactile-profile.js';
import { projectSurfaceUV } from './paving.js';
import { stoneTint } from './stone-tone.js';

const hash=(x,y)=>{let h=Math.imul(x+153,374761393)^Math.imul(y+923,668265263);h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;};
const overlaps=(a,b)=>a[1]>b[0]&&a[0]<b[1]&&a[3]>b[2]&&a[2]<b[3];
const contained=(a,b)=>a[0]>=b[0]&&a[1]<=b[1]&&a[2]>=b[2]&&a[3]<=b[3];
function clip(poly,axis,value,greater){
  const out=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],ia=greater?a[axis]>=value-1e-10:a[axis]<=value+1e-10,ib=greater?b[axis]>=value-1e-10:b[axis]<=value+1e-10;
    if(ia)out.push(a);
    if(ia!==ib){const t=(value-a[axis])/(b[axis]-a[axis]);out.push(a.map((v,j)=>v+(b[j]-v)*t));}
  }
  return out;
}
const clipRect=(poly,r)=>clip(clip(clip(clip(poly,0,r[0],true),0,r[1],false),2,r[2],true),2,r[3],false);
function subtractRect(poly,r){
  if(poly.length<3)return [];
  const xs=poly.map(p=>p[0]),zs=poly.map(p=>p[2]);
  if(Math.max(...xs)<=r[0]||Math.min(...xs)>=r[1]||Math.max(...zs)<=r[2]||Math.min(...zs)>=r[3])return [poly];
  const middle=clip(clip(poly,0,r[0],true),0,r[1],false);
  return [clip(poly,0,r[0],false),clip(poly,0,r[1],true),clip(middle,2,r[2],false),clip(middle,2,r[3],true)].filter(p=>p.length>=3);
}
const faceCross=(a,b,c)=>{
  const u=b.map((v,i)=>v-a[i]),v=c.map((x,i)=>x-a[i]);
  return [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
};

export function makeTactileDome(){
  const {rings,segments}=TACTILE_PROFILE,positions=[],normals=[];
  const normalAt=i=>{
    const a=rings[Math.max(0,i-1)],b=i===rings.length-1?[0,rings[i][1]]:rings[i+1];
    const nr=b[1]-a[1],ny=a[0]-b[0],len=Math.hypot(nr,ny);return [nr/len,ny/len];
  };
  const point=(i,j)=>{const angle=j/segments*Math.PI*2,[r,h]=rings[i],[nr,ny]=normalAt(i);return [r*Math.cos(angle),h,r*Math.sin(angle),nr*Math.cos(angle),ny,nr*Math.sin(angle)];};
  function triangle(a,b,c){
    const cross=faceCross(a,b,c),normal=[0,1,2].map(i=>a[i+3]+b[i+3]+c[i+3]);
    if(cross.reduce((sum,v,i)=>sum+v*normal[i],0)<0)[b,c]=[c,b];
    for(const p of [a,b,c]){positions.push(...p.slice(0,3));normals.push(...p.slice(3));}
  }
  for(let i=0;i<rings.length-1;i++)for(let j=0;j<segments;j++){
    const a=point(i,j),b=point(i,j+1),c=point(i+1,j),d=point(i+1,j+1);triangle(a,b,d);triangle(a,d,c);
  }
  const last=rings.length-1;
  for(let j=0;j<segments;j++)triangle([0,rings[last][1],0,0,1,0],[...point(last,j).slice(0,3),0,1,0],[...point(last,j+1).slice(0,3),0,1,0]);
  return {positions,normals};
}

export function makeTactileReliefData(bounds,exclusions,product,options={}){
  const template=makeTactileDome(),instances=[],clipped={positions:[],normals:[],uvs:[],colors:[]};
  const {centres,rings,baseY}=TACTILE_PROFILE,radius=rings[0][0];
  let clippedCount=0;
  for(let col=Math.floor(bounds[0]/product.width)-1;col<=Math.ceil(bounds[1]/product.width)+1;col++){
    for(let row=Math.floor(bounds[2]/product.depth)-1;row<=Math.ceil(bounds[3]/product.depth)+1;row++){
      const cx=col*product.width,cz=row*product.depth,seed=hash(col,row),tint=stoneTint(seed);
      if(options.acceptTile&&!options.acceptTile(cx,cz,col,row))continue;
      for(const [dx,dz] of centres){
        const x=cx+dx,z=cz+dz,box=[x-radius,x+radius,z-radius,z+radius];
        if(options.surface&&options.surface.classify(box)!==2)continue;
        if(!overlaps(box,bounds)||exclusions.some(r=>contained(box,r)))continue;
        const holes=exclusions.filter(r=>overlaps(box,r));
        if(contained(box,bounds)&&!holes.length){instances.push({x,z,cx,cz,seed,tint});continue;}
        const before=clipped.positions.length;
        function emit(poly){
          for(let i=1;i<poly.length-1;i++){
            const a=poly[0],b=poly[i],c=poly[i+1];if(Math.hypot(...faceCross(a,b,c))<1e-12)continue;
            for(const p of [a,b,c]){
              const length=Math.hypot(...p.slice(3)),n=p.slice(3).map(v=>v/length);
              clipped.positions.push(...p.slice(0,3));clipped.normals.push(...n);
              const uv=projectSurfaceUV(...p.slice(0,3),...n,cx,cz,seed);
              clipped.uvs.push(...(options.plainPhoto?plainPhotoUV(...uv,seed):uv));
              clipped.colors.push(...tint);
            }
          }
        }
        function trim(poly){let pieces=[clipRect(poly,bounds)];for(const r of holes)pieces=pieces.flatMap(p=>subtractRect(p,r));for(const piece of pieces)emit(piece);}
        const planes=[
          {axis:0,value:bounds[0],normal:[-1,0,0],limits:bounds},{axis:0,value:bounds[1],normal:[1,0,0],limits:bounds},
          {axis:2,value:bounds[2],normal:[0,0,-1],limits:bounds},{axis:2,value:bounds[3],normal:[0,0,1],limits:bounds}
        ];
        for(const r of holes)planes.push(
          {axis:0,value:r[0],normal:[1,0,0],limits:[bounds[0],bounds[1],r[2],r[3]]},{axis:0,value:r[1],normal:[-1,0,0],limits:[bounds[0],bounds[1],r[2],r[3]]},
          {axis:2,value:r[2],normal:[0,0,1],limits:[r[0],r[1],bounds[2],bounds[3]]},{axis:2,value:r[3],normal:[0,0,-1],limits:[r[0],r[1],bounds[2],bounds[3]]}
        );
        for(let i=0;i<template.positions.length;i+=9){
          const tri=[];for(let j=0;j<9;j+=3)tri.push([x+template.positions[i+j],baseY+template.positions[i+j+1],z+template.positions[i+j+2],...template.normals.slice(i+j,i+j+3)]);
          trim(tri);
          // Close the relief wherever a slab is sawn at the yard or lawn edge.
          for(const plane of planes){
            const points=[];
            for(let j=0;j<3;j++){
              const a=tri[j],b=tri[(j+1)%3],da=a[plane.axis]-plane.value,db=b[plane.axis]-plane.value;
              if(Math.abs(da)<1e-10)points.push(a.slice(0,3));
              if(da*db<0){const t=da/(da-db);points.push(a.slice(0,3).map((v,k)=>v+(b[k]-v)*t));}
            }
            const unique=[...new Map(points.map(p=>[p.map(v=>v.toFixed(9)).join(','),p])).values()];if(unique.length!==2)continue;
            const [a,b]=unique;if(Math.hypot(a[0]-b[0],a[2]-b[2])<1e-10)continue;
            const cap=[[a[0],baseY,a[2],...plane.normal],[b[0],baseY,b[2],...plane.normal],[...b,...plane.normal],[...a,...plane.normal]];
            if((-(b[2]-a[2])*plane.normal[0]+(b[0]-a[0])*plane.normal[2])<0)cap.reverse();
            trim(clipRect(cap,plane.limits));
          }
        }
        if(clipped.positions.length>before)clippedCount++;
      }
    }
  }
  return {template,instances,clipped,clippedCount};
}

// The ordinary slab and its instanced dots use the same material, texture scale,
// tile seed and colour. Colour changes therefore update both immediately.
export function enableTactileUV(material, preview=false){
  material.userData.colourmixAtlasUniform ||= {value:0};
  material.userData.plainPhotoUniform ||= {value:0};
  material.onBeforeCompile=shader=>{
    shader.uniforms.plainPhotoEnabled=material.userData.plainPhotoUniform;
    shader.uniforms.colourmixAtlasEnabled=material.userData.colourmixAtlasUniform;
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nuniform float colourmixAtlasEnabled;\nuniform float plainPhotoEnabled;\n'+COLOURMIX_GLSL+'\n#ifdef USE_INSTANCING\nattribute vec3 tactileTile;\nattribute vec2 colourmixLocalUV;\nattribute float colourmixPiece;\n#endif');
    shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
      #ifdef USE_INSTANCING
        vec2 tactilePoint=(instanceMatrix*vec4(position,1.0)).xz-tactileTile.xy;
        float tactileAngle=floor(tactileTile.z*6.0)*1.0471975512;
        float tc=cos(tactileAngle),ts=sin(tactileAngle);
        vec2 tactileUV=vec2(tactilePoint.x*tc-tactilePoint.y*ts,tactilePoint.x*ts+tactilePoint.y*tc)+vec2(tactileTile.z*3.137,mod(tactileTile.z*7.719,1.0)*3.913);
        if(abs(normal.y)<0.65){
          tactileUV=vec2((-tactilePoint.x*normal.z+tactilePoint.y*normal.x)/max(length(normal.xz),0.000001),(instanceMatrix*vec4(position,1.0)).y)+vec2(tactileTile.z*3.137,mod(tactileTile.z*7.719,1.0)*3.913);
        }
        if(plainPhotoEnabled>.5) tactileUV=plainPhotoUV(tactileUV,tactileTile.z,tactileTile.z+colourmixPiece*.38196601125);
        // plain-stone.js reads the stone type from these coordinates.
        #define TACTILE_UV tactileUV
        #ifdef USE_MAP
          vMapUv=(mapTransform*vec3(tactileUV,1.0)).xy;
          if(colourmixAtlasEnabled>.5){
            float surfaceSeed=tactileTile.z+colourmixPiece*.38196601125;
            vec2 metres=colourmixAtlasEnabled>1.5?amberMetres(colourmixLocalUV,surfaceSeed):colourmixLocalUV;
            vMapUv=photoAtlasUV(metres,surfaceSeed);
            #ifdef USE_NORMALMAP
              vNormalMapUv=vMapUv;
            #endif
          }
        #endif
        #ifdef USE_BUMPMAP
          vBumpMapUv=(bumpMapTransform*vec3(tactileUV,1.0)).xy;
        #endif
      #endif
      ${preview?`#ifdef USE_MAP
        if(colourmixAtlasEnabled>.5){
          vMapUv=photoAtlasUV(position.xz,.43);
          #ifdef USE_NORMALMAP
            vNormalMapUv=vMapUv;
          #endif
        }
      #endif`:''}`);
  };
  material.customProgramCacheKey=()=>preview?'colourmix-photo-preview':'tactile-colourmix-photo';
}

export function createTactileRelief(bounds,exclusions,product,material,options={}){
  const {template,instances,clipped}=makeTactileReliefData(bounds,exclusions,product,options),group=new THREE.Group();
  if(instances.length){
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(template.positions,3));
    geometry.setAttribute('normal',new THREE.Float32BufferAttribute(template.normals,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(template.positions.length/3*2),2));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(template.positions.length).fill(1),3));
    const tileData=new Float32Array(instances.length*3),mesh=new THREE.InstancedMesh(geometry,material,instances.length),matrix=new THREE.Matrix4(),color=new THREE.Color();
    instances.forEach((p,i)=>{
      mesh.setMatrixAt(i,matrix.makeTranslation(p.x,TACTILE_PROFILE.baseY,p.z));mesh.setColorAt(i,color.setRGB(...p.tint));
      tileData.set([p.cx,p.cz,p.seed],i*3);
    });
    geometry.setAttribute('tactileTile',new THREE.InstancedBufferAttribute(tileData,3));
    mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;mesh.computeBoundingSphere();
    mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
  }
  if(clipped.positions.length){
    const geometry=new THREE.BufferGeometry();
    for(const [name,key,size] of [['position','positions',3],['normal','normals',3],['uv','uvs',2],['color','colors',3]])geometry.setAttribute(name,new THREE.Float32BufferAttribute(clipped[key],size));
    geometry.computeBoundingSphere();const mesh=new THREE.Mesh(geometry,material);mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
  }
  return group;
}
