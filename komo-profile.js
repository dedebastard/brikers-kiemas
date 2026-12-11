// Six separate solids. Dimensions below are physical sizes in metres; the
// laying generator adds 2 mm joints. The Modern edge is an illustrative 1 mm.
export const KOMO_SIZES_MM=[[420,210,80],[490,210,80],[350,210,80],[490,140,80],[350,140,80],[420,140,80]];
export const KOMO_PHOTO_SIZE=[1758,1646];
const wideBands=[[185,464],[676,953],[1164,1440]],narrowBands=[[479,662],[967,1149],[1456,1638]];
// Clean interiors only: never project a photographed grout line onto a stone.
// The partial first row is excluded. Regions at the right edge supply surface
// pixels, without treating the cropped image edge as a physical paver edge.
export function komoPhotoRegion(index,seed){
 const [w,d]=KOMO_SIZES_MM[index],row=Math.min(2,Math.floor(((seed*7.137)%1)*3));
 const bands=d===210?wideBands:narrowBands,[y0,y1]=bands[row];
 const [x0,x1]=d===210?(w===490?[8,683]:w===350?[698,1175]:[1191,1749]):(w===350?[8,487]:w===420?[502,1077]:[1191-100,1749]);
 // The same pixel/metre scale for every size and colour preserves aggregate size.
 const sx=w*1.29,sy=d*1.29,tx=((seed*13.371)%1),ty=((seed*23.719)%1);
 const x=x0+Math.max(0,x1-x0-sx)*tx,y=y0+Math.max(0,y1-y0-sy)*ty;
 return [x,y,x+sx,y+sy];
}
export function komoStoneBrightness(seed){return .95+.1*((seed*17.173)%1);}
export function komoPhotoUV(index,x,y,z,nx,ny,nz,seed){
 const [wm,dm]=KOMO_SIZES_MM[index],w=wm/1000,d=dm/1000,region=komoPhotoRegion(index,seed);
 let px=x+w/2,pz=z+d/2;
 if(Math.abs(ny)<.5){px=Math.abs(nx)>.5?z+d/2:x+w/2;pz=.06-y;}
 // A stone and all of its cuts share one region, tone and 180-degree rotation.
 if(((seed*37.619)%1)>.5){px=w-px;pz=d-pz;}
 px=Math.max(0,Math.min(w,px));pz=Math.max(0,Math.min(d,pz));
 return [(region[0]+px/w*(region[2]-region[0]))/1758,1-(region[1]+pz/d*(region[3]-region[1]))/1646];
}

function makeProfile(index){
 const [wm,dm,hm]=KOMO_SIZES_MM[index],w=wm/1000,d=dm/1000,h=hm/1000,bevel=.001;
 const body=[[-w/2,-d/2],[-w/2,d/2],[w/2,d/2],[w/2,-d/2]],top=body.map(([x,z])=>[x-Math.sign(x)*bevel,z-Math.sign(z)*bevel]);
 const positions=[],normals=[],point=(p,y)=>[p[0],y,p[1]];
 function triangle(a,b,c,n){
  const u=b.map((v,j)=>v-a[j]),v=c.map((x,j)=>x-a[j]),cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  if(cross.reduce((s,x,j)=>s+x*n[j],0)<0)[b,c]=[c,b];
  for(const p of [a,b,c]){positions.push(...p);normals.push(...n);}
 }
 triangle(point(top[0],.06),point(top[1],.06),point(top[2],.06),[0,1,0]);triangle(point(top[0],.06),point(top[2],.06),point(top[3],.06),[0,1,0]);
 for(let i=0;i<4;i++){
  const j=(i+1)%4,a=body[i],b=body[j],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz),n=[-dz/len,0,dx/len],bn=[n[0]*Math.SQRT1_2,Math.SQRT1_2,n[2]*Math.SQRT1_2];
  const aa=point(a,.059),bb=point(b,.059),at=point(top[i],.06),bt=point(top[j],.06),ab=point(a,.06-h),bc=point(b,.06-h);
  triangle(aa,bb,bt,bn);triangle(aa,bt,at,bn);triangle(ab,bc,bb,n);triangle(ab,bb,aa,n);
 }
 triangle(point(body[0],.06-h),point(body[1],.06-h),point(body[2],.06-h),[0,-1,0]);triangle(point(body[0],.06-h),point(body[2],.06-h),point(body[3],.06-h),[0,-1,0]);
 const profile={positions,normals,bounds:[-w/2,w/2,-d/2,d/2],footprint:body,holes:[],mapUV:(...args)=>komoPhotoUV(index,...args),stoneBrightness:komoStoneBrightness};
 // These meshes have only 20 triangles; preserve exact edges/UVs on house cuts.
 profile.cutProfile=profile;return profile;
}
export const KOMO_PROFILES=KOMO_SIZES_MM.map((_,i)=>makeProfile(i));
