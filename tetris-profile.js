import {ShapeUtils,Vector2} from './vendor/three.core.js';

// Two 300 x 200 mm L stones, turned 180 degrees, fill a 400 x 200 mm
// module. The arms are 100 mm; body joints are 2 mm, Modern chamfer 1 mm.
const outline=[[-.2,-.1],[.1,-.1],[.1,0],[-.1,0],[-.1,.1],[-.2,.1]];
const inset=(ring,d)=>ring.map((p,i)=>{
 const a=ring[(i+ring.length-1)%ring.length],b=ring[(i+1)%ring.length];
 const u=[p[0]-a[0],p[1]-a[1]],v=[b[0]-p[0],b[1]-p[1]],lu=Math.hypot(...u),lv=Math.hypot(...v);
 return [p[0]-d*(u[1]/lu+v[1]/lv),p[1]+d*(u[0]/lu+v[0]/lv)];
});
const positions=[],normals=[],pieces=[];
function triangle(a,b,c,n){
 const u=b.map((v,i)=>v-a[i]),v=c.map((x,i)=>x-a[i]);
 const cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
 if(cross.reduce((s,x,i)=>s+x*n[i],0)<0)[b,c]=[c,b];
 for(const p of [a,b,c]){positions.push(...p);normals.push(...n);}
}
for(const turn of [1,-1]){
 const before=positions.length,body=inset(outline.map(p=>p.map(v=>v*turn)),.001),top=inset(body,.001);
 const point=(p,y)=>[p[0],y,p[1]];
 for(const ids of ShapeUtils.triangulateShape(top.map(p=>new Vector2(...p)),[]))triangle(...ids.map(i=>point(top[i],.06)),[0,1,0]);
 for(let i=0;i<body.length;i++){
  const j=(i+1)%body.length,a=body[i],b=body[j],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz),side=[dz/len,0,-dx/len],bevel=[side[0]*Math.SQRT1_2,Math.SQRT1_2,side[2]*Math.SQRT1_2];
  const aa=point(a,.059),bb=point(b,.059),at=point(top[i],.06),bt=point(top[j],.06),ab=point(a,-.02),bc=point(b,-.02);
  triangle(aa,bb,bt,bevel);triangle(aa,bt,at,bevel);
  triangle(ab,bc,bb,side);triangle(ab,bb,aa,side);
 }
 for(const ids of ShapeUtils.triangulateShape(body.map(p=>new Vector2(...p)),[]))triangle(...ids.map(i=>point(body[i],-.02)),[0,-1,0]);
 pieces.push({vertices:(positions.length-before)/3,footprint:body,bounds:[Math.min(...body.map(p=>p[0])),Math.max(...body.map(p=>p[0])),Math.min(...body.map(p=>p[1])),Math.max(...body.map(p=>p[1]))]});
}
const interpolate=(v,knots,pixels,size)=>{
 v=Math.max(knots[0],Math.min(knots.at(-1),v));let i=0;while(i<knots.length-2&&v>knots[i+1])i++;
 return (pixels[i]+(pixels[i+1]-pixels[i])*(v-knots[i])/(knots[i+1]-knots[i]))/size;
};
export function tetrisPhotoVariant(seed,piece){return Math.min(3,Math.floor(((seed+piece*.38196601125)%1+1)%1*4));}
export function tetrisPhotoUV(x,y,z,nx,ny,nz,seed,piece){
 // Each L independently samples one of four photographed stones. Rotate the
 // coordinates only by 180 degrees, so photographed joints stay on the mesh edge.
 let px=piece===0?x+.2:.2-x,pz=piece===0?z+.1:.1-z;
 const variant=tetrisPhotoVariant(seed,piece);
 if(variant%2){px=.4-px;pz=.2-pz;}
 if(variant>=2)pz+=.2;
 return [interpolate(px,[0,.1,.3,.4],[0,89,279,367],367),1-interpolate(pz,[0,.1,.2,.3,.4],[0,92,187,280,375],375)];
}
export const TETRIS_L_PROFILE={positions,normals,pieces,bounds:[-.2,.2,-.1,.1],mapUV:tetrisPhotoUV};
