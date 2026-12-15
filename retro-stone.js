// Retro pavers look several years old: the stone keeps its own flat top and edge
// (dist/products.js bevel), but corners are broken off, some badly and some hardly
// at all, with spalls along the edges and chips knocked out of the top. The stones
// are made here, once per product, as RETRO_VARIANTS different stones: a heightfield
// top on a 1 mm grid with straight walls down to the base. meshoptimizer
// (dist/vendor/meshopt_simplifier.js) then simplifies each stone within 0.3 mm,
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

// The top surface of one stone: a function of x, z in its own frame, centred on 0.
function stoneSurface(a,b,product,spec,severity,seed){
 const rand=random(seed),noise=valueNoise(seed),range=(lo,hi)=>lo+(hi-lo)*rand();
 // The product's own top: flat, with its chamfer (mitred at the corners) if it has one.
 const bevelWidth=product.bevelWidth||0,bevelDepth=bevelWidth>0?product.bevelDepth||0:0;
 const chips=[];
 // Corners: the most exposed part, so they break first.
 for(const sx of [-1,1])for(const sz of [-1,1]){
  if(rand()>.5+.7*severity)continue;
  const size=range(.3,1)*(.3+.7*severity);
  chips.push({kind:'corner',sx,sz,su:Math.min(a*.8,spec.chip*size*range(.6,1.4)),sv:Math.min(b*.8,spec.chip*size*range(.6,1.4)),
   depth:spec.depth*range(.4,1)*(.35+.65*severity),power:range(.9,1.6),curve:range(.45,.85),grain:range(.003,.006)});
 }
 // Spalls along the edges, more on long edges.
 const edges=[{axis:'z',side:1,length:a},{axis:'z',side:-1,length:a},{axis:'x',side:1,length:b},{axis:'x',side:-1,length:b}];
 const perimeter=4*(a+b),spalls=Math.floor(spec.edgeChips*(.25+1.1*severity)*perimeter/.6+rand());
 for(let k=0;k<spalls;k++){
  let pick=rand()*perimeter/2,edge=edges[0];
  for(const e of edges){if(pick<e.length){edge=e;break;}pick-=e.length;}
  const half=Math.min(edge.length*.5,range(.004,.008+.02*severity));
  const other=edge.axis==='z'?b:a;
  chips.push({kind:'edge',axis:edge.axis,side:edge.side,at:range(-edge.length+half*.5,edge.length-half*.5),half,
   inset:Math.min(other*.45,range(.003,.005+.011*severity)),depth:range(.0015,.003+.008*severity),curve:range(.45,.85),grain:range(.003,.006)});
 }
 // Chips knocked out of the top: shallow shells with a sharp rim.
 const pits=Math.floor((.5+2.4*severity)*Math.sqrt(a*b/.0033)+rand());
 for(let k=0;k<pits;k++){
  const r=range(.004,.008+.01*severity),aspect=range(.6,1.4),angle=rand()*Math.PI,ru=r*Math.sqrt(aspect),rv=r/Math.sqrt(aspect);
  chips.push({kind:'pit',x:range(-a+ru,a-ru),z:range(-b+ru,b-ru),ru,rv,cos:Math.cos(angle),sin:Math.sin(angle),
   depth:range(.0012,.002+.003*severity),curve:range(.4,.8),grain:range(.003,.006)});
 }
 const base=(x,z)=>{const edge=Math.min(a-Math.abs(x),b-Math.abs(z));return edge<bevelWidth?TOP-bevelDepth*(1-edge/bevelWidth):TOP;};
 const surface=(x,z)=>{
  let y=base(x,z);
  for(const c of chips){
   let q,depth=c.depth;
   if(c.kind==='corner'){
    const u=a-c.sx*x,v=b-c.sz*z;
    q=Math.pow(Math.max(0,u)/c.su,c.power)+Math.pow(Math.max(0,v)/c.sv,c.power);
    q*=1+.22*noise(x,z,.006);
   }else if(c.kind==='edge'){
    const along=c.axis==='z'?x:z,across=c.axis==='z'?b-c.side*z:a-c.side*x,t=(along-c.at)/c.half,w=1-t*t;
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
  const dx=a-Math.abs(x),dz=b-Math.abs(z);
  if(Math.min(dx,dz)>=bevelWidth)return [0,1,0];
  const slope=bevelDepth/bevelWidth,length=Math.hypot(slope,1);
  return dx<dz?[Math.sign(x)*slope/length,1/length,0]:[0,1/length,Math.sign(z)*slope/length];
 };
 return surface;
}

function buildStone(product,gap,severity,seed){
 const a=(product.width-gap)/2,b=(product.depth-gap)/2,base=TOP-product.height,spec=RETRO_PRODUCTS[product.id];
 const height=stoneSurface(a,b,product,spec,severity,seed);
 const nx=Math.max(8,Math.round(2*a/CELL)),nz=Math.max(8,Math.round(2*b/CELL)),row=nx+1;
 const gx=i=>-a+2*a*i/nx,gz=j=>-b+2*b*j/nz;
 const topCount=(nx+1)*(nz+1),ring=[];
 for(let i=0;i<nx;i++)ring.push(i);
 for(let j=0;j<nz;j++)ring.push(j*row+nx);
 for(let i=nx;i>0;i--)ring.push(nz*row+i);
 for(let j=nz;j>0;j--)ring.push(j*row);
 const vertexCount=topCount+ring.length+1,positions=new Float32Array(vertexCount*3);
 for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++)positions.set([gx(i),height(gx(i),gz(j)),gz(j)],(j*row+i)*3);
 ring.forEach((v,k)=>positions.set([positions[v*3],base,positions[v*3+2]],(topCount+k)*3));
 positions.set([0,base,0],(vertexCount-1)*3);
 const indices=[],up=(p,q,r)=>{
  const [ax,,az]=positions.subarray(p*3,p*3+3),[bx,,bz]=positions.subarray(q*3,q*3+3),[cx,,cz]=positions.subarray(r*3,r*3+3);
  return (bz-az)*(cx-ax)-(bx-ax)*(cz-az);
 };
 // Top: two triangles per cell, split along alternating diagonals, facing up.
 for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
  const p=j*row+i,q=p+1,r=p+row,s=r+1;
  for(const [u,v,w] of (i+j)&1?[[p,q,s],[p,s,r]]:[[p,q,r],[q,s,r]])indices.push(...(up(u,v,w)>0?[u,v,w]:[u,w,v]));
 }
 // Walls round the ring down to the base, and the base as a fan (dropped later).
 const centre=vertexCount-1;
 for(let k=0;k<ring.length;k++){
  const l=(k+1)%ring.length,t0=ring[k],t1=ring[l],b0=topCount+k,b1=topCount+l;
  const side=[positions[t1*3]-positions[t0*3],positions[t1*3+2]-positions[t0*3+2]],out=[side[1],-side[0]];
  const facing=out[0]*positions[t0*3]+out[1]*positions[t0*3+2]>0;
  indices.push(...(facing?[t0,t1,b0,t1,b1,b0]:[t0,b0,t1,t1,b0,b1]));
  indices.push(...(up(b0,b1,centre)<0?[b0,b1,centre]:[b1,b0,centre]));
 }
 return {a,b,base,positions,height,nx,nz,indices:new Uint32Array(indices)};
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
 const {a,b,base,positions,height}=stone,eps=1e-7,P=[],N=[];
 // The sides a vertex lies on, as bits (a corner lies on two).
 const sidesOf=v=>{const x=positions[v*3],z=positions[v*3+2];return (Math.abs(x-a)<eps?1:0)|(Math.abs(x+a)<eps?2:0)|(Math.abs(z-b)<eps?4:0)|(Math.abs(z+b)<eps?8:0);};
 const SIDE=[[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]];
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
  // Keep the eight box corners, so the stone keeps its exact size at every level.
  const lock=new Uint8Array(stone.positions.length/3),{a,b,base}=stone;
  for(let v=0;v<lock.length;v++){const x=stone.positions[v*3],y=stone.positions[v*3+1],z=stone.positions[v*3+2];if(Math.abs(Math.abs(x)-a)<1e-7&&Math.abs(Math.abs(z)-b)<1e-7&&(Math.abs(y-base)<1e-7||v<(stone.nx+1)*(stone.nz+1)))lock[v]=1;}
  const detailed=simplify(stone,stone.indices,DETAIL_ERROR,lock);
  const levels=[];let previous=detailed;
  for(const error of LOD_ERRORS){previous=simplify(stone,previous,error,lock);levels.push({...unpack(stone,previous),error});}
  const bounds=[-a,a,-b,b];
  const profile={...unpack(stone,detailed),bounds,renderJointWidth:gap,retroSeverity:severity};
  profile.lods=levels.map(level=>({...level,bounds,renderJointWidth:gap}));
  profile.cutProfile=profile;
  return profile;
 });
 made.set(key,profiles);
 return profiles;
}
