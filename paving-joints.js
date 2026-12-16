// Presentation clearance for the courtyard. Source CAD meshes and downloadable
// product models retain their measured dimensions and original edge profiles.
import {withLevels} from './stone-lod.js';
export const PAVING_JOINT_WIDTH=.005;
export const JOINT_FILL_COLOR='#b6ad9a';
export const JOINT_FILL_LEVEL=.058;
// The calibrated top is at 60 mm. Leave more of a deep chamfer or a broken
// edge exposed. Open grass joints are handled separately by the landscape.
export function jointFillLevel(product,retro=false){
 // Nostal's crown and Luna's textured face dip below their nominal bevel.
 const recess=product.domed ? .0045 : product.relief ? .0035 : 0;
 return Math.min(JOINT_FILL_LEVEL,.06-Math.max(recess,retro ? .0036 : 0,(product.bevelDepth||0)*.8));
}

// One texel per millimetre. Mix fine grains with small, uneven patches of
// mineral dust. Use the same height field for colour and bump, with mipmaps
// to avoid sparkling grains in the wide view.
export function jointSandPixels(size){
 let seed=9421;
 const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 const data=new Uint8Array(size*size*4);
 for(let z=0;z<size;z++)for(let x=0;x<size;x++){
  const u=x*2*Math.PI/size,v=z*2*Math.PI/size;
  const streak=Math.sin(u*7+Math.sin(v*9))*Math.cos(v*5-u*3);
  const grain=random(),warm=random()*10;
  const value=117+112*grain+23*streak+(random()<.07?-54:0);
  const i=4*(z*size+x);
  data[i]=Math.min(255,value+warm);data[i+1]=value;data[i+2]=value-warm;data[i+3]=255;
 }
 return data;
}
const cache=new WeakMap();
const ringArea=r=>r.reduce((s,a,i)=>{const b=r[(i+1)%r.length];return s+a[0]*b[1]-b[0]*a[1];},0)/2;
function insetRing(r,d){
 const sign=ringArea(r)>0?1:-1;
 return r.map((p,i)=>{
  const a=r[(i+r.length-1)%r.length],b=r[(i+1)%r.length],u=[p[0]-a[0],p[1]-a[1]],v=[b[0]-p[0],b[1]-p[1]],lu=Math.hypot(...u),lv=Math.hypot(...v);
  const n1=[-u[1]/lu*sign,u[0]/lu*sign],n2=[-v[1]/lv*sign,v[0]/lv*sign],den=Math.max(.2,1+n1[0]*n2[0]+n1[1]*n2[1]);
  let dx=d*(n1[0]+n2[0])/den,dz=d*(n1[1]+n2[1])/den,len=Math.hypot(dx,dz);if(len>d*3){dx*=d*3/len;dz*=d*3/len;}
  return [p[0]+dx,p[1]+dz];
 });
}
function nearBoundary(x,z,ring,inset,cornerOnly){
 if(cornerOnly){let best=0,dist=Infinity;ring.forEach((p,i)=>{const d=(p[0]-x)**2+(p[1]-z)**2;if(d<dist){best=i;dist=d;}});return [x+inset[best][0]-ring[best][0],z+inset[best][1]-ring[best][1]];}
 let distance=Infinity,dx=0,dz=0;
 ring.forEach((a,i)=>{const j=(i+1)%ring.length,b=ring[j],ex=b[0]-a[0],ez=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*ex+(z-a[1])*ez)/(ex*ex+ez*ez||1))),qx=a[0]+ex*t,qz=a[1]+ez*t,dist=Math.hypot(qx-x,qz-z);if(dist<distance){distance=dist;dx=(inset[i][0]-a[0])*(1-t)+(inset[j][0]-b[0])*t;dz=(inset[i][1]-a[1])*(1-t)+(inset[j][1]-b[1])*t;}});
 const weight=Math.max(0,1-distance/.012);return [x+dx*weight,z+dz*weight];
}
export function profileWithJointClearance(source,product,width){
 if(!width||source.renderJointWidth>=width||product.permeable||product.pattern==='linear-mosaic')return source;
 const extra=Math.max(0,width-(product.joint??.002));if(extra<1e-9)return source;
 let variants=cache.get(source);if(!variants){variants=new Map();cache.set(source,variants);}
 const key=[width,extra,product.shape].join(':');if(variants.has(key))return variants.get(key);
 const positions=Array.from(source.positions),normals=Array.from(source.normals),pieces=[];
 const originals=source.pieces||[{vertices:positions.length/3,bounds:source.bounds,footprint:source.footprint}];let start=0;
 for(const piece of originals){
  const end=start+piece.vertices*3,b=piece.bounds,w=b[1]-b[0],d=b[3]-b[2],cx=(b[0]+b[1])/2,cz=(b[2]+b[3])/2;
  let sx=Math.max(.8,1-extra/w),sz=Math.max(.8,1-extra/d),originX=cx,originZ=cz;
  const ring=piece.footprint,outline=ring?.length?insetRing(ring,extra/2):null,interlocking=product.shape?.startsWith('tetris-')||product.shape==='tavr';
  if(product.shape==='triangle'){
   originX=originZ=0;for(let i=start;i<end;i+=3){originX+=positions[i]/piece.vertices;originZ+=positions[i+2]/piece.vertices;}sx=sz=Math.min(sx,sz);
  }
  const bounds=[Infinity,-Infinity,Infinity,-Infinity];
  for(let i=start;i<end;i+=3){
   const x=positions[i],z=positions[i+2];
   if(interlocking&&outline){[positions[i],positions[i+2]]=nearBoundary(x,z,ring,outline,product.shape.startsWith('tetris-'));}
   else{positions[i]=originX+(x-originX)*sx;positions[i+2]=originZ+(z-originZ)*sz;const nx=normals[i]/sx,ny=normals[i+1],nz=normals[i+2]/sz,length=Math.hypot(nx,ny,nz)||1;normals[i]=nx/length;normals[i+1]=ny/length;normals[i+2]=nz/length;}
   bounds[0]=Math.min(bounds[0],positions[i]);bounds[1]=Math.max(bounds[1],positions[i]);bounds[2]=Math.min(bounds[2],positions[i+2]);bounds[3]=Math.max(bounds[3],positions[i+2]);
  }
  pieces.push({...piece,bounds,...(outline&&interlocking?{footprint:outline}:{})});start=end;
 }
 const result={...source,positions,normals,pieces,bounds:[Math.min(...pieces.map(p=>p.bounds[0])),Math.max(...pieces.map(p=>p.bounds[1])),Math.min(...pieces.map(p=>p.bounds[2])),Math.max(...pieces.map(p=>p.bounds[3]))],renderJointWidth:width};
 withLevels(source,result,level=>profileWithJointClearance(level,product,width));
 variants.set(key,result);
 if(source.cutProfile)result.cutProfile=source.cutProfile===source?result:profileWithJointClearance(source.cutProfile,product,width);
 return result;
}
