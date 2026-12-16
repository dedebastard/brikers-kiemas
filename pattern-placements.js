const TAU=Math.PI*2,Q=Math.PI/2,R=Math.PI/4;
export const mod=(n,m)=>(n%m+m)%m;
export function stoneSeed(x,z){
 let h=Math.imul(x+153,374761393)^Math.imul(z+923,668265263);
 h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;
}
const rotate=(x,z,a)=>[x*Math.cos(a)-z*Math.sin(a),x*Math.sin(a)+z*Math.cos(a)];
// Generate the original pattern in its local frame, then turn the whole
// field. Keep row/column IDs and seeds attached to the same stones.
export const unturnBounds=([x0,x1,z0,z1])=>[z0,z1,-x1,-x0];
export const turnPlacement=p=>({...p,x:-p.z,z:p.x,angle:(p.angle??0)+Q});
const edges=([a,b,c,d])=>[[a,c],[a,d],[b,c],[b,d]];
const interval=(min,max,pad=2)=>[Math.floor(min)-pad,Math.ceil(max)+pad];
function range(bounds,map){
 const p=edges(bounds).map(([x,z])=>map(x,z));
 return [interval(Math.min(...p.map(([a])=>a)),Math.max(...p.map(([a])=>a))),interval(Math.min(...p.map(([,b])=>b)),Math.max(...p.map(([,b])=>b)))];
}
function field(bounds,map,emit){
 const [[a,b],[c,d]]=range(bounds,map);
 for(let j=c;j<=d;j++)for(let i=a;i<=b;i++)emit(i,j);
}

export function rectangularPlacements(bounds,product,pattern){
 if(pattern==='vertical-bone'||pattern==='diagonal-bone-vertical'){
  const base=pattern==='vertical-bone'?'herringbone':'diagonal-bone';
  return rectangularPlacements(unturnBounds(bounds),product,base).map(turnPlacement);
 }
 const out=[],w=product.pitchX??product.width,d=product.pitchZ??product.depth;
 const add=(x,z,angle,i,j,extra={})=>{
  // Centres within one stone of the viewport include every boundary cut.
  const m=Math.hypot(w,d)/2+Math.abs(extra.shear||0)*w/2;
  if(x+m<bounds[0]||x-m>bounds[1]||z+m<bounds[2]||z-m>bounds[3])return;
  out.push({x,z,angle,col:i,row:j,seed:stoneSeed(i,j),...extra});
 };
 const lattice=(sx,sz,angle,shift=()=>0)=>{
  field(bounds,(x,z)=>{const [a,b]=rotate(x,z,-angle);return [a/sx,b/sz];},(i,j)=>{
   const [x,z]=rotate((i+shift(j))*sx,j*sz,angle);add(x,z,angle,i,j);
  });
 };
 switch(pattern){
  // A rectangular lattice can also carry staggered hexagons or a pair
  // of independently worn triangles per cell. Keep the CAD cell IDs for
  // regular colour mixes, but use a different seed for each triangle.
  case 'hexagons':
   field(bounds,(x,z)=>[x/(.75*w),z/d],(i,j)=>add(i*.75*w,(j+mod(i,2)/2)*d,0,i,j));
   break;
  case 'triangle-parallel':
   field(bounds,(x,z)=>[x/w,z/d],(i,j)=>{
    const x=(i+mod(j,2)/2)*w,z=j*d;
    add(x,z,0,i,j,{triangleSide:0,seed:stoneSeed(2*i,j)});
    add(x+w/2,z+d/3,Math.PI,i,j,{triangleSide:1,seed:stoneSeed(2*i+1,j)});
   });
   break;
  case 'vertical-grid':lattice(w,d,Q);break;
  case 'diagonal-grid':lattice(w,d,R);break;
  case 'quarter':lattice(w,d,0,j=>mod(j,product.rowPeriod??2)/4);break;
  case 'half':lattice(w,d,0,j=>mod(j,2)/2);break;
  case 'double-rows':lattice(w,d,0,j=>mod(Math.floor(j/2),2)/2);break;
  case 'alternating-rows':
   field(bounds,(x,z)=>[x/w,z/(d+w)],(i,j)=>{
    const x=i*w,z=j*(d+w);
    add(x,z,0,i,j*3);add(x-d/2,z+(d+w)/2,Q,i,j*3+1);add(x+d/2,z+(d+w)/2,Q,i,j*3+2);
   });break;
  case 'bands':
   field(bounds,(x,z)=>[x/w,z/d],(i,j)=>add(i*w,(j+mod(i,2)/2)*d,0,i,j));break;
  case 'basket':
   field(bounds,(x,z)=>[x/w,z/w],(i,j)=>{
    const x=i*w,z=j*w;
    const vertical=mod(i+j,2);
    for(let k=0;k<2;k++){const a=(k-.5)*d;add(x+(vertical?a:0),z+(vertical?0:a),vertical?Q:0,i*2+k,j);}
   });break;
  case 'offset-basket': {
   // The six dominoes in book scheme 07 repeat on (2,2) and (3,-3).
   const module=[[0,0,2,1],[3,0,2,1],[5,0,1,2],[6,0,1,2],[2,1,2,1],[4,1,1,2]];
   field(bounds,(x,z)=>[(x+z)/(4*d),(x-z)/(6*d)],(i,j)=>{
    const x=i*2+j*3,z=i*2-j*3;
    module.forEach(([a,b,sx,sz],k)=>add((x+a+sx/2)*d,(z+b+sz/2)*d,sx===2?0:Q,i*6+k,j));
   });break;
  }
  case 'herringbone':
  case 'diagonal-bone':
  case 'double-bone': {
   const angle=pattern==='diagonal-bone'?R:0,n=pattern==='double-bone'?2:1,D=d*n;
   // The interlocking L pair tiles on (w,w) and (D,-D). This holds for
   // non-integer aspect ratios (e.g. 723 × 363) without stretching stones.
   field(bounds,(x,z)=>{const [a,b]=rotate(x,z,-angle);return [(a+b)/(2*w),(a-b)/(2*D)];},(i,j)=>{
    const x=i*w+j*D,z=i*w-j*D;
    for(let k=0;k<n;k++){
     const a=rotate(x+w/2,z+(k+.5)*d,angle),b=rotate(x+w-(k+.5)*d,z+D+w/2,angle);
     add(...a,angle,i*4+k,j);add(...b,angle+Q,i*4+n+k,j);
    }
   });break;
  }
  default:lattice(w,d,0);
 }
 return out;
}

const mosaic=[
 // x, z, nominal width and depth, in 70 mm units.
 [9,4,[[0,0,2,2],[2,0,4,2],[0,2,4,2],[4,2,2,2],[6,0,3,4]]],
 [15,8,[[0,0,2,2],[2,0,2,2],[4,0,4,2],[8,0,3,4],[11,0,4,3],[0,2,2,4],[2,2,4,2],[6,2,2,2],
  [2,4,2,2],[4,4,3,4],[7,4,2,2],[9,4,2,2],[11,3,4,2],[11,5,4,3],[0,6,4,2],[7,6,4,2]]],
];
const mosaicIndex={'mosaic-strip':0,'mosaic-rectangle':1};
const profileIndex={'4x3':0,'3x4':1,'2x2':2,'4x2':3,'2x4':4};
export function mosaicPlacements(bounds,pattern){
 const index=mosaicIndex[pattern], [w,d,pieces]=mosaic[index], u=.07, groups=Array.from({length:5},()=>[]);
 field(bounds,(x,z)=>[x/(w*u),z/(d*u)],(i,j)=>{
  const phase=mod(j,2)*(index===0?3:4);
  pieces.forEach(([x,z,a,b],k)=>{
   const cx=(i*w+phase+x+a/2)*u,cz=(j*d+z+b/2)*u;
   if(cx+a*u/2<bounds[0]||cx-a*u/2>bounds[1]||cz+b*u/2<bounds[2]||cz-b*u/2>bounds[3])return;
   groups[profileIndex[a+'x'+b]].push({x:cx,z:cz,seed:stoneSeed(i*pieces.length+k,j)});
  });
 });
 return groups;
}
