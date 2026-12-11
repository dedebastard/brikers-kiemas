// Exact planar masks from the supplied house: use the source triangles as a
// non-overlapping union, accelerated with a 2 m spatial index.
const area=p=>Math.abs(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-a[1]*b[0];},0))/2;
function clip2(poly,axis,value,greater){const out=[];for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],ia=greater?a[axis]>=value-1e-9:a[axis]<=value+1e-9,ib=greater?b[axis]>=value-1e-9:b[axis]<=value+1e-9;if(ia)out.push(a);if(ia!==ib){const t=(value-a[axis])/(b[axis]-a[axis]);out.push(a.map((v,k)=>v+(b[k]-v)*t));}}return out;}
function clipRect(p,r){return clip2(clip2(clip2(clip2(p,0,r[0],true),0,r[1],false),1,r[2],true),1,r[3],false);}
const cross=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
const edgeKey=(a,b)=>[a,b].map(p=>p.map(v=>v.toFixed(4)).join(',')).sort().join('|');
export function createHouseSurface(triangles){
 const boxes=triangles.map(t=>[Math.min(...t.map(p=>p[0])),Math.max(...t.map(p=>p[0])),Math.min(...t.map(p=>p[1])),Math.max(...t.map(p=>p[1]))]);
 const bounds=[Math.min(...boxes.map(b=>b[0])),Math.max(...boxes.map(b=>b[1])),Math.min(...boxes.map(b=>b[2])),Math.max(...boxes.map(b=>b[3]))],index=new Map();
 const edgeMap=new Map();triangles.forEach((t,i)=>{const b=boxes[i];for(let z=Math.floor(b[2]/2);z<=Math.floor(b[3]/2);z++)for(let x=Math.floor(b[0]/2);x<=Math.floor(b[1]/2);x++){const k=x+','+z;if(!index.has(k))index.set(k,[]);index.get(k).push(i);}for(let j=0;j<3;j++){const a=t[j],b=t[(j+1)%3],key=edgeKey(a,b);if(edgeMap.has(key))edgeMap.delete(key);else edgeMap.set(key,[a,b]);}});
 const edges=[...edgeMap.values()];
 const edgeBoxes=edges.map(([a,b])=>[Math.min(a[0],b[0]),Math.max(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[1],b[1])]);
 const planes=triangles.map(t=>t.map(([x,z],j)=>{
   const nx=t[(j+1)%3][0]-x, nz=t[(j+1)%3][1]-z;
   return [x,z,nx,nz,-2e-6*Math.hypot(nx,nz)];
 }));
 function containsTri(id,x,z){
   for(const [ax,az,nx,nz,tolerance] of planes[id]){
     if(nx*(z-az)-nz*(x-ax)<tolerance)return false;
   }
   return true;
 }
 const perimeter=triangles.map(t=>t.flatMap((a,j)=>{
  const b=t[(j+1)%3],x=b[0]-a[0],z=b[1]-a[1],len=Math.hypot(x,z);
  return len&&edgeMap.has(edgeKey(a,b))?[{a,x:x/len,z:z/len}]:[];
 }));
 const empty=[];
 const cell=(x,z)=>index.get(x+','+z)||empty;
 function query([x0,x1,z0,z1]){
   const left=Math.floor(x0/2),right=Math.floor(x1/2),bottom=Math.floor(z0/2),top=Math.floor(z1/2);
   let ids=cell(left,bottom);
   if(left!==right||bottom!==top){
     const unique=new Set();
     for(let z=bottom;z<=top;z++)for(let x=left;x<=right;x++)for(const id of cell(x,z))unique.add(id);
     ids=unique;
   }
   const result=[];
   for(const id of ids){
     const b=boxes[id];
     if(b[0]<=x1+2e-6&&b[1]>=x0-2e-6&&b[2]<=z1+2e-6&&b[3]>=z0-2e-6)result.push(id);
   }
   return result;
 }
 const contains=(x,z)=>cell(Math.floor(x/2),Math.floor(z/2)).some(id=>containsTri(id,x,z));
 function fullyCovered([x0,x1,z0,z1],candidates){
   let covered=0;
   for(const id of candidates){
     const corners=(containsTri(id,x0,z0)?1:0)|(containsTri(id,x1,z0)?2:0)|
       (containsTri(id,x1,z1)?4:0)|(containsTri(id,x0,z1)?8:0);
     if(corners===15)return true;
     covered|=corners;
   }
   return covered===15&&!edgeBoxes.some(b=>b[1]>x0+1e-7&&b[0]<x1-1e-7&&b[3]>z0+1e-7&&b[2]<z1-1e-7);
 }
 function classify(r,candidates=query(r)){
   if(fullyCovered(r,candidates))return 2;
   return candidates.some(i=>area(clipRect(triangles[i],r))>1e-12)?1:0;
 }
 return {triangles,edges,perimeter,bounds,contains,classify,query,fullyCovered};
}
// Strict half-planes avoid extending the very acute source triangles.
// Float32 rounding is handled by the metre-based contains tolerance.
function clip3(poly,t){for(let edge=0;edge<3&&poly.length;edge++){const a=t[edge],b=t[(edge+1)%3],out=[];for(let i=0;i<poly.length;i++){const p=poly[i],q=poly[(i+1)%poly.length],dp=cross(a,b,[p[0],p[2]]),dq=cross(a,b,[q[0],q[2]]),ip=dp>=0,iq=dq>=0;if(ip)out.push(p);if(ip!==iq){const f=Math.max(0,Math.min(1,dp/(dp-dq)));out.push(p.map((v,k)=>v+(q[k]-v)*f));}}poly=out;}return poly;}
export function clipPavingToSurface(data,surface,out={positions:[],normals:[],uvs:[],colors:[]},finishOutputs=null,cutBase=null){
 const {positions,normals,uvs,colors,finishIndices}=data;
 const emit=(out,a,b,c)=>{const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];if(Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx)<1e-12)return;for(const p of [a,b,c]){out.positions.push(p[0],p[1],p[2]);out.normals.push(p[3],p[4],p[5]);out.uvs.push(p[6],p[7]);out.colors.push(p[8],p[9],p[10]);}};
 for(let i=0;i<positions.length;i+=9){
  const x0=positions[i],x1=positions[i+3],x2=positions[i+6],z0=positions[i+2],z1=positions[i+5],z2=positions[i+8];
  const r=[Math.min(x0,x1,x2),Math.max(x0,x1,x2),Math.min(z0,z1,z2),Math.max(z0,z1,z2)];
  const candidates=surface.query(r);
  if(!candidates.length)continue;
  const dest=finishOutputs?.[finishIndices?.[i/3]??0]??out;
  const tri=[];
  for(let k=i;k<i+9;k+=3){
    const v=k/3*2;
    tri.push([positions[k],positions[k+1],positions[k+2],normals[k],normals[k+1],normals[k+2],
      uvs[v],uvs[v+1],colors[k],colors[k+1],colors[k+2]]);
  }
  if(surface.fullyCovered(r,candidates)){emit(dest,...tri);continue;}
  for(const id of candidates){
   const poly=clip3(tri,surface.triangles[id]);
   for(let j=1;j+1<poly.length;j++)emit(dest,poly[0],poly[j],poly[j+1]);
   // Close saw cuts at the outside of the paving, never across seams in
   // the triangulated house plan. Use the clipped stone's own finish.
   if(cutBase===null||poly.length<3||!tri.every(p=>p[4]>.25))continue;
   for(const edge of surface.perimeter[id]){
    const {a,x,z}=edge,offset=p=>x*(p[2]-a[1])-z*(p[0]-a[0]);
    for(let j=0;j<poly.length;j++){
     let p=poly[j],q=poly[(j+1)%poly.length];
     if(Math.abs(offset(p))>1e-8||Math.abs(offset(q))>1e-8)continue;
     const d=(q[0]-p[0])*x+(q[2]-p[2])*z;
     if(Math.abs(d)<1e-7)continue;
     const mx=(p[0]+q[0])/2,mz=(p[2]+q[2])/2;
     if(surface.contains(mx+z*.0001,mz-x*.0001))continue;
     if(d<0)[p,q]=[q,p];
     const wall=(v,y)=>[v[0],y,v[2],z,0,-x,v[6],v[7],v[8]*.9,v[9]*.9,v[10]*.9];
     const ap=wall(p,p[1]),bp=wall(q,q[1]),ab=wall(p,cutBase),bb=wall(q,cutBase);
     emit(dest,ap,bp,bb);emit(dest,ap,bb,ab);
    }
   }
  }
 }
 return out;
}
