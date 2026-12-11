import {Vector2,ShapeUtils} from './vendor/three.core.js';
// The supplied detailed meshes are retained for whole stones. Along the house
// perimeter use a simplified surface and omit low spacer ribs below the visible
// shoulder, avoiding millions of hidden vertices on the long narrow paths.
const cache=new WeakMap();
export function houseCutProfile(template,product){
 if(template.cutProfile)return template.cutProfile;
 if(cache.has(template))return cache.get(template);
 if(product?.pattern==='mosaic'&&product.edge==='comfort'){const result=comfortCutProfile(template,product);cache.set(template,result);return result;}
 if(product?.relief){const result=reliefCutProfile(template,product);cache.set(template,result);return result;}
 const positions=[],normals=[],pieces=[];let start=0;
 const sourcePieces=template.pieces||[{vertices:template.positions.length/3,bounds:template.bounds}];
 for(const piece of sourcePieces){
  const end=start+piece.vertices*3,clusters=new Map(),triangles=[];
  for(let i=start;i<end;i+=9){
   if(Math.max(template.positions[i+1],template.positions[i+4],template.positions[i+7])<.055)continue;
   const tri=[];for(let k=i;k<i+9;k+=3){const p=template.positions.slice(k,k+3),n=template.normals.slice(k,k+3),kind=n[1]>.98?0:n[1]>.12?1:2;
    const key=[Math.round(p[0]/(kind===2?.0015:.006)),Math.round(p[1]/.0005),Math.round(p[2]/(kind===2?.0015:.006)),kind].join(',');let c=clusters.get(key);if(!c){c={p:[0,0,0],n:[0,0,0],count:0};clusters.set(key,c);}for(let a=0;a<3;a++){c.p[a]+=p[a];c.n[a]+=n[a];}c.count++;tri.push(key);
   }
   if(new Set(tri).size===3)triangles.push(tri);
  }
  for(const c of clusters.values()){c.p=c.p.map(v=>v/c.count);const len=Math.hypot(...c.n)||1;c.n=c.n.map(v=>v/len);}
  const seen=new Set(),before=positions.length;
  for(const tri of triangles){const key=tri.slice().sort().join('|');if(seen.has(key))continue;seen.add(key);const [a,b,c]=tri.map(k=>clusters.get(k).p),u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]);if(Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])<1e-12)continue;for(const key of tri){const c=clusters.get(key);positions.push(...c.p);normals.push(...c.n);}}
  pieces.push({vertices:(positions.length-before)/3,bounds:piece.bounds});start=end;
 }
 const result={positions,normals,bounds:template.bounds,pieces};cache.set(template,result);return result;
}

function reliefCutProfile(template,product){
 const samples=[];for(let i=0;i<template.positions.length;i+=3)if(template.positions[i+1]>.055&&template.normals[i+1]>.5)samples.push([...template.positions.slice(i,i+3),...template.normals.slice(i,i+3)]);
 const minX=Math.min(...samples.map(p=>p[0])),maxX=Math.max(...samples.map(p=>p[0])),minZ=Math.min(...samples.map(p=>p[2])),maxZ=Math.max(...samples.map(p=>p[2])),bevel=product.bevelWidth||.001;
 const x0=minX+bevel,x1=maxX-bevel,z0=minZ+bevel,z1=maxZ-bevel,cols=14,rows=3,positions=[],normals=[],points=[];
 const sample=(x,z)=>{let best,dist=Infinity;for(const p of samples){const d=(p[0]-x)**2+(p[2]-z)**2;if(d<dist){dist=d;best=p;}}return [x,best[1],z,...best.slice(3)];};
 function tri(a,b,c,keepNormal=false){const u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],len=Math.hypot(...n)||1;for(const p of [a,b,c]){positions.push(...p.slice(0,3));normals.push(...(keepNormal?p.slice(3):n.map(v=>v/len)));}}
 for(let z=0;z<=rows;z++)for(let x=0;x<=cols;x++)points.push(sample(x0+(x1-x0)*x/cols,z0+(z1-z0)*z/rows));
 for(let z=0;z<rows;z++)for(let x=0;x<cols;x++){const a=points[z*(cols+1)+x],b=points[(z+1)*(cols+1)+x],c=points[(z+1)*(cols+1)+x+1],d=points[z*(cols+1)+x+1];tri(a,b,c,true);tri(a,c,d,true);}
 const ring=[];for(let x=0;x<=cols;x++)ring.push(points[x]);for(let z=1;z<=rows;z++)ring.push(points[z*(cols+1)+cols]);for(let x=cols-1;x>=0;x--)ring.push(points[rows*(cols+1)+x]);for(let z=rows-1;z>0;z--)ring.push(points[z*(cols+1)]);
 const outer=p=>[Math.abs(p[0]-x0)<1e-8?minX:Math.abs(p[0]-x1)<1e-8?maxX:p[0],p[1]-bevel,Math.abs(p[2]-z0)<1e-8?minZ:Math.abs(p[2]-z1)<1e-8?maxZ:p[2]];
 for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length],c=outer(a),d=outer(b),aa=[c[0],.06-product.height,c[2]],bb=[d[0],.06-product.height,d[2]];tri(a,b,d);tri(a,d,c);tri(c,d,bb);tri(c,bb,aa);}
 return {positions,normals,bounds:template.bounds};
}

function comfortCutProfile(template,product){
 const result={positions:[],normals:[],bounds:template.bounds,pieces:[]};let start=0;
 const distance=(p,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dz);};
 function simplify(points){if(points.length<3)return points;let max=0,at=0;for(let i=1;i<points.length-1;i++){const d=distance(points[i],points[0],points.at(-1));if(d>max){max=d;at=i;}}return max>.0007?[...simplify(points.slice(0,at+1)).slice(0,-1),...simplify(points.slice(at))]:[points[0],points.at(-1)];}
 for(const piece of template.pieces||[{vertices:template.positions.length/3,bounds:template.bounds}]){
  const end=start+piece.vertices*3,edges=new Map();
  for(let i=start;i<end;i+=9){if(template.normals[i+1]>-.9)continue;const tri=[];for(let j=0;j<9;j+=3)tri.push([template.positions[i+j],template.positions[i+j+2]]);for(let j=0;j<3;j++){const a=tri[j],b=tri[(j+1)%3],ka=a.map(v=>v.toFixed(6)).join(','),kb=b.map(v=>v.toFixed(6)).join(','),key=[ka,kb].sort().join('|');if(edges.has(key))edges.delete(key);else edges.set(key,{a,b,ka,kb});}}
  if(edges.size<3)return template;
  const remaining=[...edges.values()],first=remaining.shift(),ring=[first.a,first.b];let last=first.kb;
  while(remaining.length){const at=remaining.findIndex(e=>e.ka===last||e.kb===last);if(at<0)break;const e=remaining.splice(at,1)[0],forward=e.ka===last;ring.push(forward?e.b:e.a);last=forward?e.kb:e.ka;if(last===first.ka)break;}
  if(Math.hypot(ring[0][0]-ring.at(-1)[0],ring[0][1]-ring.at(-1)[1])<1e-5)ring.pop();
  const half=Math.floor(ring.length/2),outline=[...simplify(ring.slice(0,half+1)).slice(0,-1),...simplify([...ring.slice(half),ring[0]]).slice(0,-1)];
  const signed=outline.reduce((a,p,i)=>{const q=outline[(i+1)%outline.length];return a+p[0]*q[1]-q[0]*p[1];},0);if(signed>0)outline.reverse();
  const before=result.positions.length,emit=(tri,n)=>{for(const p of tri){result.positions.push(...p);result.normals.push(...n);}};
  for(const tri of ShapeUtils.triangulateShape(outline.map(p=>new Vector2(...p)),[]))emit(tri.map(i=>[outline[i][0],.06,outline[i][1]]),[0,1,0]);
  for(let i=0;i<outline.length;i++){const a=outline[i],b=outline[(i+1)%outline.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]),n=[(b[1]-a[1])/len,0,-(b[0]-a[0])/len],aa=[a[0],.06-product.height,a[1]],bb=[b[0],.06-product.height,b[1]],at=[a[0],.06,a[1]],bt=[b[0],.06,b[1]];emit([aa,at,bt],n);emit([aa,bt,bb],n);}
  result.pieces.push({vertices:(result.positions.length-before)/3,bounds:piece.bounds});start=end;
 }
 return result;
}
