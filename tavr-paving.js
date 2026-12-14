import { photoAtlasUV, plainPhotoUV, profilePieces, profilePieceAt, pieceUV } from './colourmix.js';
import { TAVR_PROFILES } from './tavr-profiles.js';
import { profileWithJointClearance } from './paving-joints.js';
import { stoneLightness, stoneTint } from './stone-tone.js';
import { stoneLevel } from './stone-lod.js';

function hash(x,y){let h=Math.imul(x+153,374761393)^Math.imul(y+923,668265263);h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;}
function clip(poly,axis,boundary,greater){
  if(!poly.length)return [];
  const result=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],ia=greater?a[axis]>=boundary-1e-10:a[axis]<=boundary+1e-10,ib=greater?b[axis]>=boundary-1e-10:b[axis]<=boundary+1e-10;
    if(ia)result.push(a);
    if(ia!==ib){const t=(boundary-a[axis])/(b[axis]-a[axis]);result.push(a.map((v,j)=>v+(b[j]-v)*t));}
  }
  return result;
}
function clipRect(poly,r){return clip(clip(clip(clip(poly,0,r[0],true),0,r[1],false),2,r[2],true),2,r[3],false);}
function subtractRect(poly,r){
  if(poly.length<3)return [];
  const xs=poly.map(p=>p[0]),zs=poly.map(p=>p[2]);
  if(Math.max(...xs)<=r[0]||Math.min(...xs)>=r[1]||Math.max(...zs)<=r[2]||Math.min(...zs)>=r[3])return [poly];
  const left=clip(poly,0,r[0],false),right=clip(poly,0,r[1],true),middle=clip(clip(poly,0,r[0],true),0,r[1],false);
  return [left,right,clip(middle,2,r[2],false),clip(middle,2,r[3],true)].filter(p=>p.length>=3);
}
const overlaps=(a,b)=>a[1]>b[0]&&a[0]<b[1]&&a[3]>b[2]&&a[2]<b[3];
const contained=(a,b)=>a[0]>=b[0]&&a[1]<=b[1]&&a[2]>=b[2]&&a[3]<=b[3];

export function makeTavrPavingData(bounds,exclusions,product,options={}){
  return makeProfilePavingData(bounds,exclusions,product,TAVR_PROFILES[product.edge],options);
}

export function makeProfilePavingData(bounds,exclusions,product,sourceTemplate,options={}){
  sourceTemplate=profileWithJointClearance(sourceTemplate,product,options.jointWidth);
  const template=sourceTemplate;
  const atlasPieces=profilePieces(template);let activePiece=atlasPieces[0];
  const instanceFull=options.instanceFull&&(!options.pickFinish||atlasPieces.length===1);
  const placements=[],sx=product.pitchX,sz=product.pitchZ;
  let full=0,cut=0;
  if(options.placements){
    for(const tile of options.placements){
      const {x,z}=tile,b=[template.bounds[0]+x,template.bounds[1]+x,template.bounds[2]+z,template.bounds[3]+z];
      if(options.surface&&options.surface.classify(b)===0)continue;
      if(!overlaps(b,bounds)||exclusions.some(r=>contained(b,r)))continue;
      const holes=exclusions.filter(r=>overlaps(b,r)),clipped=!contained(b,bounds)||holes.length>0;
      placements.push({...tile,holes,clipped});if(clipped)cut++;else full++;
    }
  }else for(let row=Math.floor(bounds[2]/sz)-2;row<=Math.ceil(bounds[3]/sz)+2;row++){
    const period=product.rowPeriod??2,shift=((row%period+period)%period)*sx*(product.rowOffset??.5),z=row*sz;
    for(let col=Math.floor((bounds[0]-shift)/sx)-2;col<=Math.ceil((bounds[1]-shift)/sx)+2;col++){
      if(options.variantCount&&Math.min(options.variantCount-1,Math.floor(hash(col,row)*options.variantCount))!==options.variantIndex)continue;
      const x=col*sx+shift,b=[template.bounds[0]+x,template.bounds[1]+x,template.bounds[2]+z,template.bounds[3]+z];
      if(options.surface&&options.surface.classify(b)===0)continue;
      if(!overlaps(b,bounds)||exclusions.some(r=>contained(b,r)))continue;
      const holes=exclusions.filter(r=>overlaps(b,r)),clipped=!contained(b,bounds)||holes.length>0;
      placements.push({x,z,col,row,seed:hash(col,row),clipped,holes});if(clipped)cut++;else full++;
    }
  }
  // Typed buffers keep the more detailed imported outline affordable in large yards.
  const instances=[];
  let capacity=Math.max(1024,Math.ceil(((instanceFull?0:full)*template.positions.length+cut*2*(template.cutProfile||template).positions.length)/3)),length=0,count=0;
  let positions=new Float32Array(capacity*3),normals=new Float32Array(capacity*3),uvs=new Float32Array(capacity*2),colors=new Float32Array(capacity*3);
  let finishIndices=options.pickFinish?new Uint8Array(capacity):null;
  const grow=()=>{capacity=Math.ceil(capacity*1.5);for(const key of ['positions','normals','uvs','colors']){const old={positions,normals,uvs,colors}[key],next=new Float32Array(capacity*(key==='uvs'?2:3));next.set(old);if(key==='positions')positions=next;else if(key==='normals')normals=next;else if(key==='uvs')uvs=next;else colors=next;}if(finishIndices){const next=new Uint8Array(capacity);next.set(finishIndices);finishIndices=next;}};
  for(const tile of placements){
    const template=tile.clipped?(sourceTemplate.cutProfile||sourceTemplate):stoneLevel(sourceTemplate,tile.x,tile.z,options.lodViews);
    const triangleSide=tile.triangleSide??options.triangleSide;
    const finishes=options.pickFinish&&atlasPieces.map(piece=>tile.finish??
      options.pickFinish(tile.x+piece.cx,tile.z+piece.cz,tile.col,tile.col===undefined?undefined:tile.row,piece.index,triangleSide));
    if(instanceFull&&!tile.clipped){instances.push({x:tile.x,z:tile.z,seed:tile.seed,...(tile.tone===undefined?{}:{tone:tile.tone}),...(finishes?{finish:finishes[0]}:{})});count++;continue;}
    const before=length,angle=Math.floor(tile.seed*6)*Math.PI/3,cos=Math.cos(angle),sin=Math.sin(angle),uOffset=tile.seed*3.137,vOffset=((tile.seed*7.719)%1)*3.913,brightness=stoneLightness(tile.seed),tint=[0,0,0];
    function vertex(x,y,z,nx,ny,nz){
      if(length===capacity)grow();
      const k=length*3,j=length*2;
      positions[k]=x;positions[k+1]=y;positions[k+2]=z;normals[k]=nx;normals[k+1]=ny;normals[k+2]=nz;
      const dx=x-tile.x,dz=z-tile.z,horizontal=Math.hypot(nx,nz)||1;
      uvs[j]=(Math.abs(ny)<.65?(-dx*nz+dz*nx)/horizontal:dx*cos-dz*sin)+uOffset;
      uvs[j+1]=(Math.abs(ny)<.65?y:dx*sin+dz*cos)+vOffset;
      const finish=finishes?.[activePiece.index];
      if(finishIndices)finishIndices[length]=finish.index;
      if(template.mapUV&&!(finish?.worldMaterialUV??options.worldMaterialUV)){const uv=template.mapUV(dx,y,dz,nx,ny,nz,tile.seed,activePiece.index);uvs[j]=uv[0];uvs[j+1]=uv[1];}
      if(finish?.colourmix??options.colourmix){const uv=pieceUV(activePiece,x-tile.x,y,z-tile.z,nx,ny,nz,.06-product.height,product.height);const atlas=photoAtlasUV(...uv,tile.seed+activePiece.index*.38196601125,finish?.amberVariation??options.amberVariation);uvs[j]=atlas[0];uvs[j+1]=atlas[1];}
      else if(finish?.plainPhoto??options.plainPhoto){
        const uv=plainPhotoUV(uvs[j],uvs[j+1],tile.seed,tile.seed+activePiece.index*.38196601125);
        uvs[j]=uv[0];uvs[j+1]=uv[1];
      }
      const stoneBrightness=template.stoneBrightness?template.stoneBrightness(tile.seed,activePiece.index):brightness;
      stoneTint(tile.seed,stoneBrightness*(tile.tone??1),ny<.1?.9:ny<.999?.97:1,tint);colors[k]=tint[0];colors[k+1]=tint[1];colors[k+2]=tint[2];length++;
    }
    function polygon(poly){
      for(let j=1;j<poly.length-1;j++){
        const a=poly[0],b=poly[j],c=poly[j+1],ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
        if(Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx)<1e-12)continue;
        for(const p of [a,b,c])vertex(...p);
      }
    }
    if(!tile.clipped){
      for(let i=0;i<template.positions.length;i+=3){activePiece=profilePieceAt(atlasPieces,i);vertex(template.positions[i]+tile.x,template.positions[i+1],template.positions[i+2]+tile.z,template.normals[i],template.normals[i+1],template.normals[i+2]);}
    }else{
      for(let i=0;i<template.positions.length;i+=9){
        activePiece=profilePieceAt(atlasPieces,i);
        let triangle=[];
        for(let j=0;j<9;j+=3)triangle.push([template.positions[i+j]+tile.x,template.positions[i+j+1],template.positions[i+j+2]+tile.z,template.normals[i+j],template.normals[i+j+1],template.normals[i+j+2]]);
        triangle=clipRect(triangle,bounds);let pieces=triangle.length>=3?[triangle]:[];
        for(const r of tile.holes)pieces=pieces.flatMap(p=>subtractRect(p,r));
        for(const poly of pieces)polygon(poly);
      }
      // Close saw-cut faces at courtyard borders and lawn islands. Each upper
      // surface/plane intersection supplies a section down to the paver base.
      const planes=[
        {axis:0,value:bounds[0],normal:[-1,0,0],limits:bounds},
        {axis:0,value:bounds[1],normal:[1,0,0],limits:bounds},
        {axis:2,value:bounds[2],normal:[0,0,-1],limits:bounds},
        {axis:2,value:bounds[3],normal:[0,0,1],limits:bounds}
      ];
      for(const r of tile.holes)planes.push(
        {axis:0,value:r[0],normal:[1,0,0],limits:[bounds[0],bounds[1],r[2],r[3]]},
        {axis:0,value:r[1],normal:[-1,0,0],limits:[bounds[0],bounds[1],r[2],r[3]]},
        {axis:2,value:r[2],normal:[0,0,1],limits:[r[0],r[1],bounds[2],bounds[3]]},
        {axis:2,value:r[3],normal:[0,0,-1],limits:[r[0],r[1],bounds[2],bounds[3]]}
      );
      for(const plane of planes){
        const offset=plane.axis===0?tile.x:tile.z,lo=template.bounds[plane.axis===0?0:2]+offset,hi=template.bounds[plane.axis===0?1:3]+offset;
        if(plane.value<=lo+1e-9||plane.value>=hi-1e-9)continue;
        const seen=new Set();
        for(let i=0;i<template.positions.length;i+=9){
        activePiece=profilePieceAt(atlasPieces,i);
          if(template.normals[i+1]<1e-6)continue;
          const tri=[];for(let j=0;j<9;j+=3)tri.push([template.positions[i+j]+tile.x,template.positions[i+j+1],template.positions[i+j+2]+tile.z]);
          const intersections=[];
          for(let j=0;j<3;j++){
            const a=tri[j],b=tri[(j+1)%3],da=a[plane.axis]-plane.value,db=b[plane.axis]-plane.value;
            if(Math.abs(da)<1e-10)intersections.push(a);
            if(da*db<0){const t=da/(da-db);intersections.push(a.map((v,k)=>v+(b[k]-v)*t));}
          }
          const unique=[...new Map(intersections.map(p=>[p.map(v=>v.toFixed(9)).join(','),p])).values()];
          if(unique.length!==2)continue;
          const [a,b]=unique,other=plane.axis===0?2:0;
          if(Math.abs(a[other]-b[other])<1e-9)continue;
          const key=unique.map(p=>p.map(v=>v.toFixed(9)).join(',')).sort().join('|');if(seen.has(key))continue;seen.add(key);
          let cap=[[a[0],.06-product.height,a[2],...plane.normal],[b[0],.06-product.height,b[2],...plane.normal],[...b,...plane.normal],[...a,...plane.normal]];
          const ux=b[0]-a[0],uz=b[2]-a[2];if((-uz*plane.normal[0]+ux*plane.normal[2])<0)cap.reverse();
          cap=clipRect(clipRect(cap,plane.limits),bounds);let pieces=cap.length>=3?[cap]:[];
          for(const r of tile.holes)pieces=pieces.flatMap(p=>subtractRect(p,r));
          for(const poly of pieces)polygon(poly);
        }
      }
    }
    if(length>before)count++;
  }
  return {positions:positions.subarray(0,length*3),normals:normals.subarray(0,length*3),uvs:uvs.subarray(0,length*2),colors:colors.subarray(0,length*3),count,instances,finishIndices:finishIndices?.subarray(0,length),template:instanceFull?template:undefined,worldMaterialUV:options.worldMaterialUV};
}
