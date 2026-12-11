// The imported mould has thousands of faces, mostly in features below the
// paving surface. Derive a light closed shell from the measured orientations.
const cache=new WeakMap();
export function compactBermudaProfile(source,product){
 if(cache.has(source))return cache.get(source);
 const positions=[],normals=[],pieces=[];
 for(const [index,piece] of source.pieces.entries()){
  const [lo,hi,back,front]=piece.bounds,mid=(lo+hi)/2;
  const points=index?[[hi,front],[lo,front],[mid,back]]:[[lo,back],[hi,back],[mid,front]];
  const centre=points.reduce(([x,z],p)=>[x+p[0]/3,z+p[1]/3],[0,0]);
  const inset=1-product.bevelWidth*3/(front-back);
  // Clip the sharp tips of the theoretical triangle to match the mould.
  const outer=points.flatMap((p,i)=>[-1,1].map(dir=>{
   const q=points[(i+dir+3)%3];
   const t=.001/Math.hypot(p[0]-q[0],p[1]-q[1]);
   return [p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])];
  }));
  const inner=outer.map(([x,z])=>[centre[0]+(x-centre[0])*inset,centre[1]+(z-centre[1])*inset]);
  const at=([x,z],y)=>[x,y,z],top=.06,shoulder=top-product.bevelDepth,bottom=top-product.height;
  const start=positions.length;
  function tri(a,b,c,outward){
   const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
   const n=[uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx],length=Math.hypot(...n);
   if(length<1e-10)return;
   const flip=n.reduce((sum,v,i)=>sum+v*outward[i],0)<0;
   positions.push(...a,...(flip?c:b),...(flip?b:c));
   for(let i=0;i<3;i++)normals.push(...n.map(v=>v*(flip?-1:1)/length));
  }
  for(let i=0;i<outer.length;i++){
   const j=(i+1)%outer.length,a=at(outer[i],shoulder),b=at(outer[j],shoulder),
    c=at(inner[i],top),d=at(inner[j],top),e=at(outer[i],bottom),f=at(outer[j],bottom);
   const out=[(a[0]+b[0])/2-centre[0],0,(a[2]+b[2])/2-centre[1]];
   tri(at(centre,top),c,d,[0,1,0]);tri(at(centre,bottom),e,f,[0,-1,0]);
   tri(a,b,d,out);tri(a,d,c,out);tri(e,f,b,out);tri(e,b,a,out);
  }
  // Keep the source bounds for the exact same placement and clipping fast path.
  pieces.push({...piece,vertices:(positions.length-start)/3});
 }
 const compact={...source,positions,normals,pieces};
 compact.cutProfile=compact;
 cache.set(source,compact);
 return compact;
}
