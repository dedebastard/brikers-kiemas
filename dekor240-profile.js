// Supplied 240 × 160 × 80 mm product. The Classic chamfer is illustrative,
// matching the existing 6 × 5.33 mm Classic presentation (no CAD was supplied).
export const DEKOR240_SIZE_MM=[240,160,80];
export const DEKOR240_PHOTO_SIZE=[2048,1365];
const regions=[[20,18,1004,666],[1053,18,2028,666],[20,712,1004,1346],[1053,712,2028,1346]];
export function dekor240PhotoRegion(seed){
 const r=regions[Math.min(3,Math.floor(seed*4))],w=930,h=620;
 const x=r[0]+(r[2]-r[0]-w)*((seed*13.371)%1),y=r[1]+(r[3]-r[1]-h)*((seed*23.719)%1);
 return [x,y,x+w,y+h];
}
export function dekor240StoneBrightness(seed){return .95+.1*((seed*17.173)%1);}
export function dekor240PhotoUV(x,y,z,nx,ny,nz,seed){
 const r=dekor240PhotoRegion(seed);let u=x/.240+.5,v=z/.160+.5;
 if(Math.abs(ny)<.5){u=(Math.abs(nx)>.5?z/.160:x/.240)+.5;v=(.06-y)/.160;}
 if(((seed*37.619)%1)>.5){u=1-u;v=1-v;}
 u=Math.max(0,Math.min(1,u));v=Math.max(0,Math.min(1,v));
 return [(r[0]+u*(r[2]-r[0]))/2048,1-(r[1]+v*(r[3]-r[1]))/1365];
}
export function makeDekor240Profile(joint=0,edge='classic'){
 const w=.240-joint,d=.160-joint,h=.080,bevel=edge==='comfort'?0:.006,topY=.06,shoulder=topY-(edge==='comfort'?0:.00533);
 const body=[[-w/2,-d/2],[-w/2,d/2],[w/2,d/2],[w/2,-d/2]],top=body.map(([x,z])=>[x-Math.sign(x)*bevel,z-Math.sign(z)*bevel]);
 const positions=[],normals=[],point=(p,y)=>[p[0],y,p[1]];
 function triangle(a,b,c,n){
  const u=b.map((v,j)=>v-a[j]),v=c.map((x,j)=>x-a[j]),cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  if(cross.reduce((s,x,j)=>s+x*n[j],0)<0)[b,c]=[c,b];
  for(const p of [a,b,c]){positions.push(...p);normals.push(...n);}
 }
 triangle(point(top[0],topY),point(top[1],topY),point(top[2],topY),[0,1,0]);triangle(point(top[0],topY),point(top[2],topY),point(top[3],topY),[0,1,0]);
 for(let i=0;i<4;i++){
  const j=(i+1)%4,a=body[i],b=body[j],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz),n=[-dz/len,0,dx/len],bl=Math.hypot(bevel,topY-shoulder)||1,bn=[n[0]*(topY-shoulder)/bl,bevel/bl,n[2]*(topY-shoulder)/bl];
  const aa=point(a,shoulder),bb=point(b,shoulder),at=point(top[i],topY),bt=point(top[j],topY),ab=point(a,topY-h),bc=point(b,topY-h);
  if(bevel){triangle(aa,bb,bt,bn);triangle(aa,bt,at,bn);}
  triangle(ab,bc,bb,n);triangle(ab,bb,aa,n);
 }
 triangle(point(body[0],topY-h),point(body[1],topY-h),point(body[2],topY-h),[0,-1,0]);triangle(point(body[0],topY-h),point(body[2],topY-h),point(body[3],topY-h),[0,-1,0]);
 const profile={positions,normals,bounds:[-w/2,w/2,-d/2,d/2],footprint:body,holes:[],mapUV:dekor240PhotoUV,stoneBrightness:dekor240StoneBrightness};
 profile.cutProfile=profile;return profile;
}
// Nominal laying modules include the factory's default 2 mm clearance. The
// courtyard's shared joint transform widens this to 5 mm without changing Y.
export const DEKOR240_PROFILE=makeDekor240Profile(.002);
export const DEKOR240_COMFORT_PROFILE=makeDekor240Profile(.002,'comfort');
