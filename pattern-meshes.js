import {makeProfilePavingData} from './tavr-paving.js';
import {rectangularPlacements} from './pattern-placements.js?v=retro2';
import {profileWithJointClearance} from './paving-joints.js';
import {houseCutProfile} from './house-cut-profile.js';
import {withLevels} from './stone-lod.js';

const meshes=new WeakMap(),variants=new WeakMap(),reliefCuts=new WeakMap(),straightCuts=new WeakMap();
const yTop=.06;
function rectProfile(product,gap,footprint=null){
 let cache=meshes.get(product);
 if(!cache){cache=new Map();meshes.set(product,cache);}
 if(cache.has(gap))return cache.get(gap);
 const {width:w,depth:d,height}=product,a=(w-gap)/2,b=(d-gap)/2;
 const bevel=product.bevelWidth??.00115,shoulder=yTop-(product.bevelDepth??.0015),base=yTop-height;
 const [x0,x1,z0,z1]=footprint??[-a,a,-b,b];
 const cx=(x0+x1)/2,cz=(z0+z1)/2;
 const edge=[[x0,z0],[x0,z1],[x1,z1],[x1,z0]],inner=edge.map(([x,z])=>[x-Math.sign(x-cx)*bevel,z-Math.sign(z-cz)*bevel]);
 const positions=[],normals=[],pt=([x,z],y)=>[x,y,z];
 function tri(a,b,c,n){
  const u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]);
  const cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  if(cross.reduce((s,x,i)=>s+x*n[i],0)<0)[b,c]=[c,b];
  positions.push(...a,...b,...c);normals.push(...n,...n,...n);
 }
 for(let i=0;i<4;i++){
  const j=(i+1)%4,u=edge[i],v=edge[j],len=Math.hypot(v[0]-u[0],v[1]-u[1]);
  const nx=(u[1]-v[1])/len,nz=(v[0]-u[0])/len;
  const at=pt(inner[i],yTop),bt=pt(inner[j],yTop),as=pt(u,shoulder),bs=pt(v,shoulder),ab=pt(u,base),bb=pt(v,base);
  tri([cx,yTop,cz],at,bt,[0,1,0]);
  if(shoulder<yTop){
   const drop=yTop-shoulder,l=Math.hypot(drop,bevel),n=[nx*drop/l,bevel/l,nz*drop/l];
   tri(as,bs,bt,n);tri(as,bt,at,n);
  }
  tri(ab,bb,bs,[nx,0,nz]);tri(ab,bs,as,[nx,0,nz]);
 }
 const profile={positions,normals,bounds:[x0,x1,z0,z1],renderJointWidth:gap,
  mapUV(x,y,z,nx,ny,nz,seed){
   const tile=Math.min(63,Math.floor(seed*64));
   const u=(Math.abs(ny)>.65?x:(-x*nz+z*nx))/w+.5,v=Math.abs(ny)>.65?z/d+.5:(y-base)/height;
   return [(tile%8+.02+Math.max(0,Math.min(1,u))*.96)/8,(Math.floor(tile/8)+.02+Math.max(0,Math.min(1,v))*.96)/8];
  }};
 profile.cutProfile=profile;cache.set(gap,profile);return profile;
}

export function withStraightCut(source,product,jointWidth){
 const sized=profileWithJointClearance(source,product,jointWidth);
 if(!straightCuts.has(sized)){
  straightCuts.set(sized,{...sized,cutProfile:rectProfile(product,jointWidth,sized.bounds)});
 }
 return straightCuts.get(sized);
}

export function orientTemplate(source,angle=0,shear=0){
 if(!angle&&!shear)return source;
 let cache=variants.get(source);if(!cache){cache=new Map();variants.set(source,cache);}
 const key=angle+':'+shear.toFixed(8);if(cache.has(key))return cache.get(key);
 const c=Math.cos(angle),s=Math.sin(angle),pos=Array.from(source.positions),norm=Array.from(source.normals);
 const bounds=[Infinity,-Infinity,Infinity,-Infinity];
 for(let i=0;i<pos.length;i+=3){
  const x=pos[i],z=pos[i+2]+shear*x,a=x*c-z*s,b=x*s+z*c;
  pos[i]=a;pos[i+2]=b;
  bounds[0]=Math.min(bounds[0],a);bounds[1]=Math.max(bounds[1],a);bounds[2]=Math.min(bounds[2],b);bounds[3]=Math.max(bounds[3],b);
  const nx=norm[i]-shear*norm[i+2],nz=norm[i+2],len=Math.hypot(nx,norm[i+1],nz)||1;
  norm[i]=(nx*c-nz*s)/len;norm[i+1]/=len;norm[i+2]=(nx*s+nz*c)/len;
 }
 const t={...source,positions:pos,normals:norm,bounds};
 // The rotated recipes use a single stone per template. Its UVs stay local.
 t.pieces=undefined;
 if(source.mapUV)t.mapUV=(x,y,z,nx,ny,nz,seed,piece)=>{
  const lx=x*c+z*s,lnz=-nx*s+nz*c;
  return source.mapUV(lx,y,-x*s+z*c-shear*lx,nx*c+nz*s+shear*lnz,ny,lnz,seed,piece);
 };
 withLevels(source,t,level=>orientTemplate(level,angle,shear));
 cache.set(key,t);
 if(source.cutProfile)t.cutProfile=source.cutProfile===source?t:orientTemplate(source.cutProfile,angle,shear);
 return t;
}

export function mergePatternParts(parts){
 const data={count:parts.reduce((n,p)=>n+p.count,0),instanceGroups:parts};
 // The house consumes the parts directly. Standalone callers still get arrays.
 for(const key of ['positions','normals','uvs','colors']){
  const size=parts.reduce((n,p)=>n+p[key].length,0),a=new Float32Array(size);
  let off=0;for(const p of parts){a.set(p[key],off);off+=p[key].length;}data[key]=a;
 }
 return data;
}

function lay(bounds,exclusions,product,options,placements,profiles){
 const groups=new Map();
 for(const stone of placements){
  const i=profiles.length===1?0:Math.min(profiles.length-1,Math.floor(stone.seed*profiles.length));
  const key=i+':'+stone.angle+':'+(stone.shear||0).toFixed(8);
  if(!groups.has(key))groups.set(key,{i,angle:stone.angle,shear:stone.shear,placements:[]});
  groups.get(key).placements.push(stone);
 }
 const parts=[...groups.values()].map(g=>{
  const source=profiles[g.i],sized=profileWithJointClearance(source,product,options.jointWidth);
  let local=sized;
  if(options.allowStraightCuts&&product.straightCuts&&options.worldMaterialUV){
   // The saw-cut pieces have a straight cross section. Retain the supplied
   // sculpted profile for every whole stone and the matching bevel on the cut.
   local=withStraightCut(source,product,options.jointWidth);
  }else if(product.relief&&(g.angle||g.shear)&&!sized.cutProfile){
   // The relief cut mesh uses local rectangular bounds. Rotate it with the
   // stone so narrow diagonal pavers keep their footprint at the perimeter.
   if(!reliefCuts.has(sized))reliefCuts.set(sized,{...sized,cutProfile:houseCutProfile(sized,product)});
   local=reliefCuts.get(sized);
  }
  const template=orientTemplate(local,g.angle,g.shear);
  return makeProfilePavingData(bounds,exclusions,product,template,{...options,jointWidth:undefined,placements:g.placements});
 });
 return mergePatternParts(parts);
}

export function makeRectPattern(bounds,exclusions,product,options,sourceProfiles){
 const gap=Math.max(product.joint,options.jointWidth||0);
 const profiles=sourceProfiles??[rectProfile(product,gap)];
 const placements=rectangularPlacements(bounds,product,options.pattern);
 const instanceFull=options.pickFinish?options.allowFinishInstances:!options.atlas||options.colourmix;
 return lay(bounds,exclusions,product,{...options,instanceFull,worldMaterialUV:options.worldMaterialUV||(!options.atlas&&!options.colourmix)},placements,profiles);
}
