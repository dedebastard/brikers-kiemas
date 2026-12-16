// Retro pavers look several years old: the stone keeps its own flat top and edge
// (products.js bevel), but corners are broken off, some badly and some hardly
// at all, with spalls along the edges and chips knocked out of the top. The stones
// are made here, once per product, as RETRO_VARIANTS different stones: a heightfield
// top on a 1 mm grid with straight walls down to the base. meshoptimizer
// (vendor/meshopt_simplifier.js) then simplifies each stone within 0.3 mm,
// with the same lighter levels as the other heavy stones (0.5 mm and 2 mm,
// stone-lod.js), so a yard of Retro stones costs about as much as Urban 6 Modern.
// The laying patterns pick a variant per stone from its seed (pattern-meshes.js).
import {MeshoptSimplifier as S} from './vendor/meshopt_simplifier.js';

export const RETRO_VARIANTS=12;
// How big the worst corner chips get (metres) and how many spalls an edge gets, per product.
export const RETRO_PRODUCTS={
 urban6ModernModel:{chip:.03,depth:.016,edgeChips:2.6},
 barons240Comfort:{chip:.03,depth:.018,edgeChips:2.6},
 dekor160Classic:{chip:.036,depth:.02,edgeChips:3},
 dekor200Modern:{chip:.036,depth:.019,edgeChips:3},
 prizma6Classic:{chip:.032,depth:.018,edgeChips:2.8},
 prizma6Modern:{chip:.032,depth:.016,edgeChips:2.8},
 dekor240Classic:{chip:.038,depth:.02,edgeChips:3},
 bermuda8Classic:{chip:.029,depth:.016,edgeChips:2.7},
 victorian:{chip:.031,depth:.017,edgeChips:2.8},
};
// How battered each variant is (0..1). Shuffled, so a stone's chips do not follow its
// seed's tone (stone-tone.js makes higher seeds lighter).
const SEVERITY=[.55,.12,.9,.3,.7,.2,1,.42,.08,.8,.36,.62];
const TOP=.06,CELL=.001,DETAIL_ERROR=.0003,LOD_ERRORS=[.0005,.002];
const CREASE=Math.cos(38*Math.PI/180);

export function isRetroProduct(id){return Object.hasOwn(RETRO_PRODUCTS,id);}
export function prepareRetroStones(){return S.ready;}

function random(seed){
 let s=seed>>>0;
 return ()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
}
// Smooth value noise in [-1, 1] on a lattice of the given size (metres).
function valueNoise(seed){
 const lattice=(i,j)=>{let h=Math.imul(i+seed*131,374761393)^Math.imul(j-seed*71,668265263);h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/2147483648-1;};
 const smooth=t=>t*t*(3-2*t);
 return (x,z,size)=>{
  const u=x/size,v=z/size,i=Math.floor(u),j=Math.floor(v),fu=smooth(u-i),fv=smooth(v-j);
  const a=lattice(i,j),b=lattice(i+1,j),c=lattice(i,j+1),d=lattice(i+1,j+1);
  return a+(b-a)*fu+(c-a)*fv+(a-b-c+d)*fu*fv;
 };
}

// Counterclockwise in XZ. The origin is the centre of each stone, not
// the centre of its bounding box. Bermuda's pitch already includes a joint.
function footprint(product,gap){
 if(product.shape==='triangle'){
  const a=(product.pitchX-Math.sqrt(3)*gap)/2,r=(product.pitchZ-1.5*gap)/3;
  return [[-a,-r],[a,-r],[0,2*r]];
 }
 if(product.shape==='hex'){
  const a=(product.width-gap)/2,b=(product.depth-gap)/2;
  return [[a,0],[a/2,b],[-a/2,b],[-a,0],[-a/2,-b],[a/2,-b]];
 }
 return null;
}
function edgeFrames(points){
 return points.map(([x,z],i)=>{
  const [u,v]=points[(i+1)%points.length],len=Math.hypot(u-x,v-z);
  const tx=(u-x)/len,tz=(v-z)/len;
  return {x:(x+u)/2,z:(z+v)/2,tx,tz,nx:-tz,nz:tx,length:len/2};
 });
}
const distance=(e,x,z)=>(x-e.x)*e.nx+(z-e.z)*e.nz;
function nearest(edges,x,z){
 let best=edges[0],d=distance(best,x,z);
 for(let i=1;i<edges.length;i++){
  const t=distance(edges[i],x,z);
  if(t<d){best=edges[i];d=t;}
 }
 return best;
}

// The top surface of one stone: a function of x, z in its own frame, centred on 0.
function stoneSurface(a,b,product,spec,severity,seed,polygon){
 const rand=random(seed),noise=valueNoise(seed),range=(lo,hi)=>lo+(hi-lo)*rand();
 // The product's own top: flat, with its chamfer (mitred at the corners) if it has one.
 const bevelWidth=product.bevelWidth??.00115,bevelDepth=bevelWidth>0?product.bevelDepth??.0015:0;
 const chips=[];
 // Corners: the most exposed part, so they break first.
 const corners=polygon?polygon.map((first,i)=>({first,second:polygon[(i+1)%polygon.length]}))
  :[{sx:-1,sz:-1},{sx:-1,sz:1},{sx:1,sz:-1},{sx:1,sz:1}];
 for(const corner of corners){
  if(rand()>.5+.7*severity)continue;
  const size=range(.3,1)*(.3+.7*severity);
  chips.push({kind:'corner',...corner,su:Math.min(a*.8,spec.chip*size*range(.6,1.4)),sv:Math.min(b*.8,spec.chip*size*range(.6,1.4)),
   depth:spec.depth*range(.4,1)*(.35+.65*severity),power:range(.9,1.6),curve:range(.45,.85),grain:range(.003,.006)});
 }
 // Spalls along the edges, more on long edges.
 const edges=polygon??[{axis:'z',side:1,length:a},{axis:'z',side:-1,length:a},{axis:'x',side:1,length:b},{axis:'x',side:-1,length:b}];
 const perimeter=polygon?edges.reduce((p,e)=>p+2*e.length,0):4*(a+b);
 const spalls=Math.floor(spec.edgeChips*(.25+1.1*severity)*perimeter/.6+rand());
 for(let k=0;k<spalls;k++){
  let pick=rand()*perimeter/2,edge=edges[0];
  for(const e of edges){if(pick<e.length){edge=e;break;}pick-=e.length;}
  const half=Math.min(edge.length*.5,range(.004,.008+.02*severity));
  const other=edge.axis==='z'?b:a;
  chips.push({kind:'edge',edge,at:range(-edge.length+half*.5,edge.length-half*.5),half,
   inset:Math.min(other*.45,range(.003,.005+.011*severity)),depth:range(.0015,.003+.008*severity),curve:range(.45,.85),grain:range(.003,.006)});
 }
 // Chips knocked out of the top: shallow shells with a sharp rim.
 const pits=Math.floor((.5+2.4*severity)*Math.sqrt(a*b/.0033)+rand());
 for(let k=0;k<pits;k++){
  const r=range(.004,.008+.01*severity),aspect=range(.6,1.4),angle=rand()*Math.PI,ru=r*Math.sqrt(aspect),rv=r/Math.sqrt(aspect);
  // Sample inside the actual outline. Fall back to the centre on small profiles.
  let x=0,z=0;
  for(let trial=0;trial<32;trial++){
   const px=range(-a+ru,a-ru),pz=range(-b+ru,b-ru);
   if(polygon&&distance(nearest(polygon,px,pz),px,pz)<Math.max(ru,rv))continue;
   x=px;z=pz;break;
  }
  chips.push({kind:'pit',x,z,ru,rv,cos:Math.cos(angle),sin:Math.sin(angle),
   depth:range(.0012,.002+.003*severity),curve:range(.4,.8),grain:range(.003,.006)});
 }
 const base=(x,z)=>{const edge=polygon?distance(nearest(polygon,x,z),x,z):Math.min(a-Math.abs(x),b-Math.abs(z));return edge<bevelWidth?TOP-bevelDepth*(1-edge/bevelWidth):TOP;};
 const surface=(x,z)=>{
  let y=base(x,z);
  for(const c of chips){
   let q,depth=c.depth;
   if(c.kind==='corner'){
    const u=polygon?distance(c.first,x,z):a-c.sx*x,v=polygon?distance(c.second,x,z):b-c.sz*z;
    // Even the maximum noise displacement cannot reach a distant corner.
    if(u>1.5*c.su||v>1.5*c.sv)continue;
    q=Math.pow(Math.max(0,u)/c.su,c.power)+Math.pow(Math.max(0,v)/c.sv,c.power);
    q*=1+.22*noise(x,z,.006);
   }else if(c.kind==='edge'){
    const e=c.edge,along=polygon?(x-e.x)*e.tx+(z-e.z)*e.tz:e.axis==='z'?x:z;
    const across=polygon?distance(e,x,z):e.axis==='z'?b-e.side*z:a-e.side*x;
    const t=(along-c.at)/c.half,w=1-t*t;
    if(w<=0)continue;
    q=across/(c.inset*Math.sqrt(w)*(1+.25*noise(x,z,.004)));
    depth*=Math.sqrt(w);
   }else{
    const dx=x-c.x,dz=z-c.z,u=(dx*c.cos+dz*c.sin)/c.ru,v=(dz*c.cos-dx*c.sin)/c.rv;
    if(u*u+v*v>1.7)continue;
    q=Math.hypot(u,v)*(1+.3*noise(x,z,.003));
   }
   if(q>=1)continue;
   // A sharp break line, then a shell-like fracture surface with some grain (less in
   // the small chips of the top, which keeps them light).
   const rough=(c.kind==='pit'?.3:1)*(.0006*noise(x*1.7,z*1.7,c.grain)+.0003*noise(z*2.3,x*2.3,c.grain*.45));
   const fracture=TOP+.0003-depth*Math.pow(1-q,c.curve)+Math.min(1,4*(1-q))*rough;
   if(fracture<y)y=fracture;
  }
  return y;
 };
 surface.base=base;
 // The unchipped surface's normal: straight up, or the chamfer's on the nearest side.
 surface.baseNormal=(x,z)=>{
  if(polygon){
   const e=nearest(polygon,x,z);
   if(distance(e,x,z)>=bevelWidth)return [0,1,0];
   const len=Math.hypot(bevelDepth,bevelWidth);
   return [-e.nx*bevelDepth/len,bevelWidth/len,-e.nz*bevelDepth/len];
  }
  const dx=a-Math.abs(x),dz=b-Math.abs(z);
  if(Math.min(dx,dz)>=bevelWidth)return [0,1,0];
  const slope=bevelDepth/bevelWidth,length=Math.hypot(slope,1);
  return dx<dz?[Math.sign(x)*slope/length,1/length,0]:[0,1/length,Math.sign(z)*slope/length];
 };
 return surface;
}

// Subdivide a fan with one shared vertex on each radial seam. Layer r
// has r segments per side. The outermost layer is also the top of the walls.
function polygonGrid(points,edges,height){
 const sides=points.length,n=Math.ceil(2*Math.max(...edges.map(e=>e.length))/CELL);
 const topCount=1+sides*n*(n+1)/2,ring=[],indices=[],corners=[];
 const positions=new Float32Array((topCount+sides*n+1)*3);
 const at=(r,k)=>r===0?0:1+sides*r*(r-1)/2+k%(sides*r);
 positions.set([0,height(0,0),0]);
 for(let r=1;r<=n;r++)for(let i=0;i<sides;i++){
  const [x0,z0]=points[i],[x1,z1]=points[(i+1)%sides];
  for(let j=0;j<r;j++){
   const x=(x0*(r-j)+x1*j)/n,z=(z0*(r-j)+z1*j)/n;
   const a=at(r,i*r+j),b=at(r,i*r+j+1),c=at(r-1,i*(r-1)+j);
   positions.set([x,height(x,z),z],3*a);
   indices.push(a,c,b);
   if(j<r-1)indices.push(b,c,at(r-1,i*(r-1)+j+1));
   if(r===n){if(j===0)corners.push(ring.length);ring.push(a);}
  }
 }
 return {positions,topCount,ring,indices,corners};
}

function rectGrid(a,b,height){
 const nx=Math.max(8,Math.round(2*a/CELL)),nz=Math.max(8,Math.round(2*b/CELL)),row=nx+1;
 const gx=i=>-a+2*a*i/nx,gz=j=>-b+2*b*j/nz;
 const topCount=(nx+1)*(nz+1),ring=[],corners=[0,nx,nx+nz,2*nx+nz];
 for(let i=0;i<nx;i++)ring.push(i);
 for(let j=0;j<nz;j++)ring.push(j*row+nx);
 for(let i=nx;i>0;i--)ring.push(nz*row+i);
 for(let j=nz;j>0;j--)ring.push(j*row);
 const positions=new Float32Array((topCount+ring.length+1)*3),indices=[];
 for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++)positions.set([gx(i),height(gx(i),gz(j)),gz(j)],(j*row+i)*3);
 // Top: two triangles per cell, split along alternating diagonals, facing up.
 for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
  const p=j*row+i,q=p+1,r=p+row,s=r+1;
  if((i+j)&1)indices.push(p,s,q,p,r,s);
  else indices.push(p,r,q,q,r,s);
 }
 return {positions,topCount,ring,indices,corners};
}

function buildStone(product,gap,severity,seed){
 const points=footprint(product,gap),edges=points&&edgeFrames(points);
 const a=points?Math.max(...points.map(p=>p[0])):(product.width-gap)/2;
 const b=points?Math.max(...points.map(p=>p[1])):(product.depth-gap)/2;
 const bounds=[-a,a,points?Math.min(...points.map(p=>p[1])):-b,b];
 const base=TOP-product.height,spec=RETRO_PRODUCTS[product.id];
 const height=stoneSurface(a,b,product,spec,severity,seed,edges);
 const {positions,topCount,ring,indices,corners}=points?polygonGrid(points,edges,height):rectGrid(a,b,height);
 const vertexCount=positions.length/3,lock=new Uint8Array(vertexCount);
 for(const k of corners)lock[ring[k]]=lock[topCount+k]=1;
 ring.forEach((v,k)=>positions.set([positions[v*3],base,positions[v*3+2]],(topCount+k)*3));
 positions.set([0,base,0],(vertexCount-1)*3);
 // Walls round the ring down to the base, and the base as a fan (dropped later).
 const centre=vertexCount-1;
 for(let k=0;k<ring.length;k++){
  const l=(k+1)%ring.length,t0=ring[k],t1=ring[l],b0=topCount+k,b1=topCount+l;
  indices.push(t0,t1,b0,t1,b1,b0,b0,b1,centre);
 }
 return {a,b,base,positions,height,edges,bounds,lock,indices:new Uint32Array(indices)};
}

// The surface normal at x, z, from the surface itself, so every level shades the chips alike.
function surfaceNormal(height,x,z){
 const h=.00015,dx=(height(x+h,z)-height(x-h,z))/(2*h),dz=(height(x,z+h)-height(x,z-h))/(2*h),length=Math.hypot(dx,1,dz);
 return [-dx/length,1/length,-dz/length];
}

// Non-indexed triangles with normals, as the other stone modules have them. Walls
// get their flat side normal. A top triangle whose middle is not chipped gets the
// stone's own flat (or chamfer) normal, so long simplified triangles that reach a
// chip's rim do not streak the top. In a chip a vertex takes the surface normal a
// little way inside its triangle, so each chip keeps its own shading up to the break
// line, unless the triangle turns away from it by more than the crease angle.
function unpack(stone,indices){
 const {a,b,base,positions,height,edges}=stone,eps=1e-7,P=[],N=[];
 // The sides a vertex lies on, as bits (a corner lies on two).
 const sidesOf=v=>{
  const x=positions[v*3],z=positions[v*3+2];
  if(edges)return edges.reduce((bits,e,i)=>Math.abs(distance(e,x,z))<eps?bits|(1<<i):bits,0);
  return (Math.abs(x-a)<eps?1:0)|(Math.abs(x+a)<eps?2:0)|(Math.abs(z-b)<eps?4:0)|(Math.abs(z+b)<eps?8:0);};
 const SIDE=edges?edges.map(e=>[-e.nx,0,-e.nz]):[[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]];
 for(let t=0;t<indices.length;t+=3){
  const tri=[indices[t],indices[t+1],indices[t+2]],p=tri.map(v=>[positions[v*3],positions[v*3+1],positions[v*3+2]]);
  if(p.every(q=>Math.abs(q[1]-base)<eps))continue;
  const common=sidesOf(tri[0])&sidesOf(tri[1])&sidesOf(tri[2]),side=common?Math.log2(common&-common):-1;
  const u=p[1].map((v,k)=>v-p[0][k]),w=p[2].map((v,k)=>v-p[0][k]),f=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],fl=Math.hypot(...f);
  if(fl<1e-12)continue;
  const face=f.map(v=>v/fl),wall=side>=0;
  const cx=(p[0][0]+p[1][0]+p[2][0])/3,cz=(p[0][2]+p[1][2]+p[2][2])/3;
  const whole=!wall&&face[1]>.5&&height(cx,cz)>=height.base(cx,cz)-1e-9,own=whole&&height.baseNormal(cx,cz);
  for(const q of p){
   P.push(...q);
   if(wall){N.push(...SIDE[side]);continue;}
   if(own){N.push(...own);continue;}
   const dx=cx-q[0],dz=cz-q[2],d=Math.hypot(dx,dz),t=d>0?Math.min(.0008,.3*d)/d:0;
   const n=surfaceNormal(height,q[0]+dx*t,q[2]+dz*t);
   N.push(...(n[0]*face[0]+n[1]*face[1]+n[2]*face[2]>CREASE?n:face));
  }
 }
 return {positions:new Float32Array(P),normals:new Float32Array(N)};
}

function simplify(stone,source,error,lock){
 return S.simplifyWithAttributes(source,stone.positions,3,new Float32Array(stone.positions.length),3,[0,0,0],lock,0,error,['ErrorAbsolute'])[0];
}

const made=new Map();
// The Retro stones of a product for the given joint, detailed first with `lods`.
// Call (and await) prepareRetroStones() once before the first call.
export function retroProfiles(productId,product,gap){
 const key=productId+':'+gap;
 if(made.has(key))return made.get(key);
 const profiles=SEVERITY.map((severity,variant)=>{
  const stone=buildStone({...product,id:productId},gap,severity,0x5eed+variant*7919+productId.length*104729);
  // Lock the upper and lower corners of the actual footprint at every level.
  const {lock,bounds}=stone;
  const detailed=simplify(stone,stone.indices,DETAIL_ERROR,lock);
  const levels=[];let previous=detailed;
  for(const error of LOD_ERRORS){previous=simplify(stone,previous,error,lock);levels.push({...unpack(stone,previous),error});}
  const profile={...unpack(stone,detailed),bounds,renderJointWidth:gap,retroSeverity:severity};
  profile.lods=levels.map(level=>({...level,bounds,renderJointWidth:gap}));
  profile.cutProfile=profile;
  return profile;
 });
 made.set(key,profiles);
 return profiles;
}
