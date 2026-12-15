// Retro pavers look several years old: corners broken off, some badly and some
// hardly at all, edges worn round and the top a little battered and uneven. The
// stones are made here, once per product, as RETRO_VARIANTS different stones: a
// heightfield top on a 1 mm grid (rounded edges, conchoidal corner and edge chips,
// a few dents, a slight tilt) with straight walls down to the base. meshoptimizer
// (dist/vendor/meshopt_simplifier.js) then simplifies each stone within 0.2 mm,
// with the same lighter levels as the other heavy stones (0.5 mm and 2 mm,
// stone-lod.js), so a yard of Retro stones costs about as much as Urban 6 Modern.
// The laying patterns pick a variant per stone from its seed (pattern-meshes.js).
import {MeshoptSimplifier as S} from './vendor/meshopt_simplifier.js';

export const RETRO_VARIANTS=12;
// Edge rounding radius and how big the worst chips get, per product (metres).
export const RETRO_PRODUCTS={
 urban6ModernModel:{radius:.0028,chip:.03,depth:.016,edgeChips:2.6},
 barons240Comfort:{radius:.0035,chip:.03,depth:.018,edgeChips:2.6},
 dekor160Classic:{radius:.005,chip:.036,depth:.02,edgeChips:3},
};
// How battered each variant is (0..1). Shuffled, so a stone's chips do not follow its
// seed's tone (stone-tone.js makes higher seeds lighter).
const SEVERITY=[.55,.12,.9,.3,.7,.2,1,.42,.08,.8,.36,.62];
const TOP=.06,CELL=.001,DETAIL_ERROR=.0002,LOD_ERRORS=[.0005,.002];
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
function stoneSurface(a,b,spec,severity,seed){
 const rand=random(seed),noise=valueNoise(seed),range=(lo,hi)=>lo+(hi-lo)*rand();
 const top=TOP-range(0,.0012)*severity,tiltX=range(-1,1)*.003*severity,tiltZ=range(-1,1)*.003*severity;
 const radius=spec.radius*(.85+.5*severity);
 const chips=[];
 // Corners: the most exposed part, so they break first.
 for(const sx of [-1,1])for(const sz of [-1,1]){
  if(rand()>.3+.75*severity)continue;
  const size=range(.3,1)*(.25+.75*severity);
  chips.push({kind:'corner',sx,sz,su:Math.min(a*.8,spec.chip*size*range(.6,1.4)),sv:Math.min(b*.8,spec.chip*size*range(.6,1.4)),
   depth:spec.depth*range(.4,1)*(.35+.65*severity),power:range(.9,1.6),curve:range(.45,.85),grain:range(.003,.006)});
 }
 // Spalls along the edges, more on long edges.
 const edges=[{axis:'z',side:1,length:a},{axis:'z',side:-1,length:a},{axis:'x',side:1,length:b},{axis:'x',side:-1,length:b}];
 const perimeter=4*(a+b),spalls=Math.floor(spec.edgeChips*severity*perimeter/.6+rand());
 for(let k=0;k<spalls;k++){
  let pick=rand()*perimeter/2,edge=edges[0];
  for(const e of edges){if(pick<e.length){edge=e;break;}pick-=e.length;}
  const half=Math.min(edge.length*.5,range(.004,.008+.02*severity));
  const other=edge.axis==='z'?b:a;
  chips.push({kind:'edge',axis:edge.axis,side:edge.side,at:range(-edge.length+half*.5,edge.length-half*.5),half,
   inset:Math.min(other*.45,range(.003,.005+.011*severity)),depth:range(.0015,.003+.008*severity),curve:range(.45,.85),grain:range(.003,.006)});
 }
 // Small knocks on the top.
 const dents=[];
 for(let k=Math.floor(range(0,3.5)*severity);k>0;k--)dents.push({x:range(-a+.008,a-.008),z:range(-b+.008,b-.008),r:range(.002,.005),depth:range(.0003,.0008)});
 const roundness=(x,z)=>radius*(1+.35*noise(x+(z>0?.3:.7),z,.03));
 return (x,z)=>{
  // Worn, rounded edges: a quarter circle of varying radius into each side.
  const r=roundness(x,z),px=Math.max(0,r-(a-Math.abs(x))),pz=Math.max(0,r-(b-Math.abs(z))),rho=Math.hypot(px,pz);
  let y=top+tiltX*x+tiltZ*z-(rho<=r?r-Math.sqrt(r*r-rho*rho):r+(rho-r)*2.5);
  for(const d of dents){const q=((x-d.x)**2+(z-d.z)**2)/(d.r*d.r);if(q<1)y-=d.depth*(1-q)*(1-q);}
  for(const c of chips){
   let q,depth,grain=c.grain;
   if(c.kind==='corner'){
    const u=a-c.sx*x,v=b-c.sz*z;
    q=Math.pow(Math.max(0,u)/c.su,c.power)+Math.pow(Math.max(0,v)/c.sv,c.power);
    q*=1+.22*noise(x,z,.006);
    depth=c.depth;
   }else{
    const along=c.axis==='z'?x:z,across=c.axis==='z'?b-c.side*z:a-c.side*x,t=(along-c.at)/c.half,w=1-t*t;
    if(w<=0)continue;
    q=across/(c.inset*Math.sqrt(w)*(1+.25*noise(x,z,.004)));
    depth=c.depth*Math.sqrt(w);
   }
   if(q>=1)continue;
   // A sharp break line, then a shell-like fracture surface with some grain.
   const rough=.0006*noise(x*1.7,z*1.7,grain)+.0003*noise(z*2.3,x*2.3,grain*.45);
   const fracture=TOP+.0003-depth*Math.pow(1-q,c.curve)+Math.min(1,4*(1-q))*rough;
   if(fracture<y)y=fracture;
  }
  return y;
 };
}

function buildStone(product,gap,severity,seed){
 const a=(product.width-gap)/2,b=(product.depth-gap)/2,base=TOP-product.height,spec=RETRO_PRODUCTS[product.id];
 const height=stoneSurface(a,b,spec,severity,seed);
 const nx=Math.max(8,Math.round(2*a/CELL)),nz=Math.max(8,Math.round(2*b/CELL)),row=nx+1;
 const gx=i=>-a+2*a*i/nx,gz=j=>-b+2*b*j/nz;
 const topCount=(nx+1)*(nz+1),ring=[];
 for(let i=0;i<nx;i++)ring.push(i);
 for(let j=0;j<nz;j++)ring.push(j*row+nx);
 for(let i=nx;i>0;i--)ring.push(nz*row+i);
 for(let j=nz;j>0;j--)ring.push(j*row);
 const vertexCount=topCount+ring.length+1,positions=new Float32Array(vertexCount*3),heights=new Float32Array(topCount);
 for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
  const v=j*row+i,y=height(gx(i),gz(j));heights[v]=y;positions.set([gx(i),y,gz(j)],v*3);
 }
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
 return {a,b,base,positions,heights,nx,nz,indices:new Uint32Array(indices)};
}

// Surface normals from the 1 mm heightfield, so every level shades the chips alike.
function topNormal(stone,x,z){
 const {a,b,heights,nx,nz}=stone,fx=(x+a)/(2*a)*nx,fz=(z+b)/(2*b)*nz;
 const i=Math.max(1,Math.min(nx-1,Math.round(fx))),j=Math.max(1,Math.min(nz-1,Math.round(fz))),row=nx+1;
 const dx=(heights[j*row+i+1]-heights[j*row+i-1])/(4*a/nx),dz=(heights[(j+1)*row+i]-heights[(j-1)*row+i])/(4*b/nz);
 const length=Math.hypot(dx,1,dz);
 return [-dx/length,1/length,-dz/length];
}

// Non-indexed triangles with normals, as the other stone modules have them. Walls
// get their flat side normal; tops take the heightfield normal unless the triangle
// turns away from it by more than the crease angle (sharp break lines stay sharp).
function unpack(stone,indices){
 const {a,b,base,positions}=stone,eps=1e-7,P=[],N=[];
 const sideOf=v=>{const x=positions[v*3],z=positions[v*3+2];return Math.abs(x-a)<eps?0:Math.abs(x+a)<eps?1:Math.abs(z-b)<eps?2:Math.abs(z+b)<eps?3:-1;};
 const SIDE=[[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]];
 for(let t=0;t<indices.length;t+=3){
  const tri=[indices[t],indices[t+1],indices[t+2]],p=tri.map(v=>[positions[v*3],positions[v*3+1],positions[v*3+2]]);
  if(p.every(q=>Math.abs(q[1]-base)<eps))continue;
  const sides=tri.map(sideOf);
  const u=p[1].map((v,k)=>v-p[0][k]),w=p[2].map((v,k)=>v-p[0][k]),f=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],fl=Math.hypot(...f);
  if(fl<1e-12)continue;
  const face=f.map(v=>v/fl),wall=sides[0]>=0&&sides[0]===sides[1]&&sides[1]===sides[2];
  for(const q of p){
   P.push(...q);
   if(wall){N.push(...SIDE[sides[0]]);continue;}
   const n=topNormal(stone,q[0],q[2]);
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
