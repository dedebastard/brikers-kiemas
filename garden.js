import { profilePieces, profilePieceAt, pieceUV } from './colourmix.js';
import * as THREE from 'three';
import {GARDEN_PROFILE} from './garden-profile.js';
import {GARDEN200_PROFILE} from './garden200-profile.js';
import {stoneLightness,stoneTint} from './stone-tone.js';

function inRing(x,z,ring){let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const a=ring[i],b=ring[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;
}return inside;}
export function isGardenOpening(x,z,margin=.008,productId='ekoGarden400'){
  const profile=productId==='garden200Modern'?GARDEN200_PROFILE:GARDEN_PROFILE,pitch=productId==='garden200Modern'?.2:.4;
  const empty=(gx,gz)=>{const lx=gx-Math.round(gx/pitch)*pitch,lz=gz-Math.round(gz/pitch)*pitch;return !inRing(lx,lz,profile.footprint)||profile.holes.some(h=>inRing(lx,lz,h));};
  return [[0,0],[-margin,0],[margin,0],[0,-margin],[0,margin]].every(([dx,dz])=>empty(x+dx,z+dz));
}

// Whole modules share one detailed mesh on the GPU. Only edge cuts are expanded.
export function createGardenInstances(data,material){
  if(data.instanceGroups){const group=new THREE.Group();for(const part of data.instanceGroups){const mesh=createGardenInstances(part,material);if(mesh)group.add(mesh);}return group;}
  const {instances,template}=data;if(!instances?.length)return null;
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(template.positions,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(template.normals,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(template.positions.length/3*2),2));
  const colors=new Float32Array(template.positions.length);
  for(let i=0;i<colors.length;i+=3){const ny=template.normals[i+1],shade=ny<.1?.9:ny<.999?.97:1;colors[i]=colors[i+1]=colors[i+2]=shade;}
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const atlasPieces=profilePieces(template),atlasUV=new Float32Array(template.positions.length/3*2),atlasPiece=new Float32Array(template.positions.length/3);
  const yValues=template.positions.filter((_,i)=>i%3===1),bottom=yValues.reduce((a,b)=>Math.min(a,b),Infinity),top=yValues.reduce((a,b)=>Math.max(a,b),-Infinity);
  for(let i=0;i<template.positions.length;i+=3){const piece=profilePieceAt(atlasPieces,i);atlasUV.set(pieceUV(piece,...template.positions.slice(i,i+3),...template.normals.slice(i,i+3),bottom,top-bottom),i/3*2);atlasPiece[i/3]=piece.index;}
  geometry.setAttribute('colourmixLocalUV',new THREE.Float32BufferAttribute(atlasUV,2));geometry.setAttribute('colourmixPiece',new THREE.Float32BufferAttribute(atlasPiece,1));

  const tileData=new Float32Array(instances.length*3),mesh=new THREE.InstancedMesh(geometry,material,instances.length),matrix=new THREE.Matrix4(),color=new THREE.Color();
  instances.forEach((p,i)=>{mesh.setMatrixAt(i,matrix.makeTranslation(p.x,0,p.z));mesh.setColorAt(i,color.setRGB(...stoneTint(p.seed,stoneLightness(p.seed)*(p.tone??1))));tileData.set([p.x,p.z,p.seed],i*3);});
  geometry.setAttribute('tactileTile',new THREE.InstancedBufferAttribute(tileData,3));
  mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;mesh.computeBoundingSphere();mesh.castShadow=mesh.receiveShadow=true;return mesh;
}
