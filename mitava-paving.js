import {makeProfilePavingData} from './tavr-paving.js';
import {mergePatternParts} from './pattern-meshes.js';

// Each width is the midpoint of the two catalogue dimensions. The 10 mm
// difference is represented by one gently slanted edge, as in the reference.
import {mitavaPlacements,MITAVA_WIDTHS,MITAVA_DEPTH} from './mitava-placements.js';
export {mitavaPlacements,MITAVA_WIDTHS,MITAVA_DEPTH};
const LEAN=.010,templateCache=new Map();
// Both pavers at a slanted joint share exactly the same slope. Their other
// edges are straight. Only the corners are eased; the Comfort top stays flat.
function template(width,slantLeft,height,joint){
 const w=width/2,d=MITAVA_DEPTH/2,s=LEAN/2;
 const left=slantLeft?s:0,right=slantLeft?0:s;
 const corners=[[-w+left,-d],[-w-left,d],[w-right,d],[w+right,-d]];
 const ease=.0015;
 const toward=(a,b)=>{const t=ease/Math.hypot(b[0]-a[0],b[1]-a[1]);return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];};
 const ring=corners.flatMap((b,i)=>{
  const a=toward(b,corners[(i+3)%4]),c=toward(b,corners[(i+1)%4]);
  return [a,[(a[0]+2*b[0]+c[0])/4,(a[1]+2*b[1]+c[1])/4],c];
 });
 const positions=[],normals=[],top=.06,bottom=top-height;
 const pt=([x,z],y)=>[x,y,z];
 function triangle(a,b,c,n){positions.push(...a,...b,...c);normals.push(...n,...n,...n);}
 for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length];
  const at=pt(a,top),bt=pt(b,top),ab=pt(a,bottom),bb=pt(b,bottom);
  const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz),side=[-dz/len,0,dx/len];
  triangle([0,top,0],at,bt,[0,1,0]);triangle([0,bottom,0],bb,ab,[0,-1,0]);
  triangle(ab,bt,at,side);triangle(ab,bb,bt,side);
 }
 const xs=ring.map(p=>p[0]),zs=ring.map(p=>p[1]);
 const t={positions,normals,bounds:[Math.min(...xs),Math.max(...xs),Math.min(...zs),Math.max(...zs)],renderJointWidth:joint};
 t.cutProfile=t;
 return t;
}
export function makeMitavaPavingData(bounds,exclusions,product,options){
 const joint=Math.max(product.joint,options.jointWidth||0),key=joint+':'+product.height;
 if(!templateCache.has(key))templateCache.set(key,MITAVA_WIDTHS.flatMap(w=>[false,true].map(left=>template(w,left,product.height,joint))));
 const groups=mitavaPlacements(bounds,joint);
 return mergePatternParts(templateCache.get(key).map((profile,i)=>
  makeProfilePavingData(bounds,exclusions,product,profile,{...options,placements:groups[i]})
 ));
}
