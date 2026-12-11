import {ShapeUtils,Vector2} from './vendor/three.core.js';

// Twelve-edge tri-hex outline reconstructed from the supplied paving photo.
// The 3:3.5 horizontal pitch and 3:4 vertical pitch form a complete translation
// tiling. Scale the two axes to the user's nominal 250 x 250 mm envelope.
export const POLYGON_FOOTPRINT=[[-.5,-2],[.5,-2],[1,-1],[2,-1],[2.5,0],[2,1],[1,1],[.5,2],[-.5,2],[-1,1],[-.5,0],[-1,-1]].map(([x,z])=>[(x-.75)*.250/3.5,z*.250/4]);
export const POLYGON_PITCH_X=.250*3/3.5;
export const POLYGON_PITCH_Z=.250*3/4;
const cache=new Map();
function inset(ring,d){
 return ring.map((p,i)=>{
  const a=ring[(i+ring.length-1)%ring.length],b=ring[(i+1)%ring.length];
  const u=[p[0]-a[0],p[1]-a[1]],v=[b[0]-p[0],b[1]-p[1]],lu=Math.hypot(...u),lv=Math.hypot(...v);
  const n1=[-u[1]/lu,u[0]/lu],n2=[-v[1]/lv,v[0]/lv],den=1+n1[0]*n2[0]+n1[1]*n2[1];
  return [p[0]+d*(n1[0]+n2[0])/den,p[1]+d*(n1[1]+n2[1])/den];
 });
}
export function makePolygonProfile(joint=.003){
 if(cache.has(joint))return cache.get(joint);
 const positions=[],normals=[],body=inset(POLYGON_FOOTPRINT,joint/2),top=inset(body,.006),point=(p,y)=>[p[0],y,p[1]];
 function triangle(a,b,c,n){
  const u=b.map((v,i)=>v-a[i]),v=c.map((x,i)=>x-a[i]),cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  if(cross.reduce((sum,x,i)=>sum+x*n[i],0)<0)[b,c]=[c,b];
  for(const p of [a,b,c]){positions.push(...p);normals.push(...n);}
 }
 for(const ids of ShapeUtils.triangulateShape(top.map(p=>new Vector2(...p)),[]))triangle(...ids.map(i=>point(top[i],.06)),[0,1,0]);
 const bevelLength=Math.hypot(.006,.00533);
 for(let i=0;i<body.length;i++){
  const j=(i+1)%body.length,a=body[i],b=body[j],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz),side=[dz/len,0,-dx/len];
  const bevel=[side[0]*.00533/bevelLength,.006/bevelLength,side[2]*.00533/bevelLength];
  const aa=point(a,.05467),bb=point(b,.05467),at=point(top[i],.06),bt=point(top[j],.06),ab=point(a,-.02),bc=point(b,-.02);
  triangle(aa,bb,bt,bevel);triangle(aa,bt,at,bevel);
  triangle(ab,bc,bb,side);triangle(ab,bb,aa,side);
 }
 for(const ids of ShapeUtils.triangulateShape(body.map(p=>new Vector2(...p)),[]))triangle(...ids.map(i=>point(body[i],-.02)),[0,-1,0]);
 const bounds=[Math.min(...body.map(p=>p[0])),Math.max(...body.map(p=>p[0])),Math.min(...body.map(p=>p[1])),Math.max(...body.map(p=>p[1]))];
 const profile={positions,normals,footprint:body,topFootprint:top,bounds,renderJointWidth:joint,pieces:[{vertices:positions.length/3,footprint:body,bounds}]};
 profile.cutProfile=profile;cache.set(joint,profile);return profile;
}
// The standalone solid retains full physical dimensions; yard variants inset
// every edge by half the requested joint, including the three concave corners.
export const POLYGON_PROFILE=makePolygonProfile(0);
