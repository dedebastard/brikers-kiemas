import { DEKOR240_PROFILE, DEKOR240_COMFORT_PROFILE } from './dekor240-profile.js';
import { photoAtlasUV, metricSurfaceUV, plainPhotoUV } from './colourmix.js';
import { makePolygonProfile } from './polygon-profile.js';
import { TETRIS_L_PROFILE } from './tetris-profile.js';
import { TETRIS_T_PROFILE } from './tetris-t-profile.js';
import { NOSTAL_PROFILE } from './nostal-profile.js';
import { NOSTAL120_PROFILE } from './nostal120-profile.js';
import { makeScandinavianPavingData } from './scandinavian-paving.js';
import { makeMitavaPavingData } from './mitava-paving.js';
import { URBAN6_MODERN_PROFILE } from './urban6-modern-profile.js';
import { BERMUDA_PROFILE } from './bermuda-profile.js';
import { BARONS360_PROFILE } from './barons360-profile.js';
import { PRODUCTS } from './products.js';
import { makeTavrPavingData, makeProfilePavingData } from './tavr-paving.js';
import { GARDEN_PROFILE } from './garden-profile.js';
import { GARDEN200_PROFILE } from './garden200-profile.js';
import { makeKomoPavingData } from './komo-paving.js';
import { patternsFor } from './laying-patterns.js';
import { profileWithJointClearance } from './paving-joints.js';
import { compactBermudaProfile } from './bermuda-render-profile.js';
import { makeRectPattern, mergePatternParts, withStraightCut } from './pattern-meshes.js?v=retro2';
import { stoneTint } from './stone-tone.js';
import { isRetroProduct, prepareRetroStones, retroProfiles } from './retro-stone.js?v=retro2';
const profileLoaders={
  luna360:()=>import('./luna-profiles.js').then(m=>m.LUNA_PROFILES),
  scandinavianMosaic6Modern:()=>import('./scandinavian-profile.js').then(m=>m.SCANDINAVIAN_PROFILES),
};
const preparedProfiles=new Map(),pendingProfiles=new Map();
export function preparePavingProduct(id,options){
  // Retro stones are made on first use (retro-stone.js); its simplifier loads first.
  if(options?.retro&&isRetroProduct(id))return prepareRetroStones();
  if(!Object.hasOwn(profileLoaders,id)||preparedProfiles.has(id))return;
  if(!pendingProfiles.has(id))pendingProfiles.set(id,profileLoaders[id]()
    .then(profiles=>{preparedProfiles.set(id,profiles);}).finally(()=>pendingProfiles.delete(id)));
  return pendingProfiles.get(id);
}
function profilesFor(id){
  const profiles=preparedProfiles.get(id);
  if(!profiles)throw new Error('Neįkeltas gaminio modelis: '+id);
  return profiles;
}
const bermudaHalf=BERMUDA_PROFILE.positions.length/6;
BERMUDA_PROFILE.pieces=[0,1].map(piece=>{let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;for(let i=piece*bermudaHalf*3;i<(piece+1)*bermudaHalf*3;i+=3){minX=Math.min(minX,BERMUDA_PROFILE.positions[i]);maxX=Math.max(maxX,BERMUDA_PROFILE.positions[i]);minZ=Math.min(minZ,BERMUDA_PROFILE.positions[i+2]);maxZ=Math.max(maxZ,BERMUDA_PROFILE.positions[i+2]);}return {vertices:bermudaHalf,bounds:[minX,maxX,minZ,maxZ]};});
const bermudaHalves=new WeakMap();
function bermudaColourProfiles(source){
  if(!bermudaHalves.has(source)){
    let start=0;
    bermudaHalves.set(source,source.pieces.map(piece=>{
      const end=start+piece.vertices*3;
      const profile={positions:source.positions.slice(start,end),normals:source.normals.slice(start,end),bounds:piece.bounds};
      start=end;
      if(source.cutProfile===source)profile.cutProfile=profile;
      return profile;
    }));
  }
  return bermudaHalves.get(source);
}
// Dimensions are metres. PRODUCTS defines nominal module, body thickness and joints.
// Installed top level stays fixed to the calibrated house render.
export function clip(poly, axis, boundary, greater) {
  const result=[];
  if(!poly.length)return result;
  for(let i=0;i<poly.length;i++) {
    const a=poly[i],b=poly[(i+1)%poly.length];
    const insideA=greater?a[axis]>=boundary-1e-9:a[axis]<=boundary+1e-9;
    const insideB=greater?b[axis]>=boundary-1e-9:b[axis]<=boundary+1e-9;
    if(insideA)result.push(a);
    if(insideA!==insideB) {
      const t=(boundary-a[axis])/(b[axis]-a[axis]);
      result.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);
    }
  }
  return result;
}

export function clipRect(poly, r) {
  let p=clip(poly,0,r[0],true);p=clip(p,0,r[1],false);p=clip(p,1,r[2],true);return clip(p,1,r[3],false);
}

function area(poly) {return Math.abs(poly.reduce((sum,p,i)=>{const q=poly[(i+1)%poly.length];return sum+p[0]*q[1]-q[0]*p[1];},0)/2);}

export function subtractRect(poly,r) {
  if(poly.length<3)return [];
  const cut=clipRect(poly,r);
  if(cut.length<3||area(cut)<1e-10)return [poly];
  const result=[];
  const left=clip(poly,0,r[0],false),right=clip(poly,0,r[1],true);
  let middle=clip(clip(poly,0,r[0],true),0,r[1],false);
  const below=clip(middle,1,r[2],false),above=clip(middle,1,r[3],true);
  for(const p of [left,right,below,above])if(p.length>=3&&area(p)>1e-10)result.push(p);
  return result;
}

function hash(x,y) {
  let h=Math.imul(x+153,374761393)^Math.imul(y+923,668265263);
  h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;
}

// Metre-based projection preserves the manufacturer's material scale. Vertical
// faces use height as V rather than collapsing all their points onto the top.
export function projectSurfaceUV(x,y,z,nx,ny,nz,cx=0,cz=0,seed=0) {
  let u,v;
  if(Math.abs(ny)<.65) {
    const horizontal=Math.hypot(nx,nz)||1;
    u=(-(x-cx)*nz+(z-cz)*nx)/horizontal;v=y;
  } else {
    const angle=Math.floor(seed*6)*Math.PI/3,cos=Math.cos(angle),sin=Math.sin(angle);
    u=(x-cx)*cos-(z-cz)*sin;v=(x-cx)*sin+(z-cz)*cos;
  }
  return [u+seed*3.137,v+((seed*7.719)%1)*3.913];
}

export function makePavingData(bounds, exclusions=[], productId='victorian', options={}) {
  const positions=[],normals=[],uvs=[],colors=[];
  const product=PRODUCTS[productId] || PRODUCTS.victorian;
  if(product===PRODUCTS.komo8Modern)return makeKomoPavingData(bounds,exclusions,product,options);
  const patterns=patternsFor(productId);
  // Retro: every stone is one of the worn, chipped variants, in any laying pattern.
  if(options.retro&&isRetroProduct(productId)){
    const pattern=patterns.includes(options.pattern)?options.pattern:patterns[0];
    return makeRectPattern(bounds,exclusions,product,{...options,pattern},
      retroProfiles(productId,product,Math.max(product.joint,options.jointWidth||0)));
  }
  if(patterns.includes(options.pattern)&&options.pattern!==patterns[0]){
    if(product===PRODUCTS.scandinavianMosaic6Modern)return makeScandinavianPavingData(bounds,exclusions,product,options,profilesFor(productId));
    if(product.shape==='rect'||product.shape==='square'){
      const originals={
        dekor240Comfort:[DEKOR240_COMFORT_PROFILE],dekor240Classic:[DEKOR240_PROFILE],
        nostal6Classic:[NOSTAL_PROFILE],nostal120Classic:[NOSTAL120_PROFILE],
        urban6ModernModel:[URBAN6_MODERN_PROFILE],barons360Comfort:[BARONS360_PROFILE]
      };
      return makeRectPattern(bounds,exclusions,product,options,productId==='luna360'?profilesFor(productId):originals[productId]);
    }
  }
  if(product===PRODUCTS.polygon8Classic)return makeProfilePavingData(bounds,exclusions,product,makePolygonProfile(Math.max(product.joint,options.jointWidth||0)),{...options,instanceFull:false});
  if(product===PRODUCTS.dekor240Comfort)return makeProfilePavingData(bounds,exclusions,product,DEKOR240_COMFORT_PROFILE,{...options,instanceFull:false});
  if(product===PRODUCTS.dekor240Classic)return makeProfilePavingData(bounds,exclusions,product,DEKOR240_PROFILE,{...options,instanceFull:false});
  if(product===PRODUCTS.tetrisLModern)return makeProfilePavingData(bounds,exclusions,product,TETRIS_L_PROFILE,{...options,instanceFull:false});
  if(product===PRODUCTS.tetrisTModern)return makeProfilePavingData(bounds,exclusions,product,TETRIS_T_PROFILE,{...options,instanceFull:false});
  if(product===PRODUCTS.nostal6Classic)return makeProfilePavingData(bounds,exclusions,product,NOSTAL_PROFILE,options);
  if(product===PRODUCTS.nostal120Classic)return makeProfilePavingData(bounds,exclusions,product,NOSTAL120_PROFILE,options);
  if(product===PRODUCTS.scandinavianMosaic6Modern)return makeScandinavianPavingData(bounds,exclusions,product,options,profilesFor(productId));
  if(product===PRODUCTS.mitavaMosaic6Comfort)return makeMitavaPavingData(bounds,exclusions,product,options);
  if(product===PRODUCTS.luna360){
    const profiles=profilesFor(productId);
    const parts=profiles.map((template,variantIndex)=>makeProfilePavingData(bounds,exclusions,product,template,{...options,variantCount:profiles.length,variantIndex}));
    const data={count:parts.reduce((n,p)=>n+p.count,0),instanceGroups:parts};
    for(const key of ['positions','normals','uvs','colors']){const array=new Float32Array(parts.reduce((n,p)=>n+p[key].length,0));let offset=0;for(const part of parts){array.set(part[key],offset);offset+=part[key].length;}data[key]=array;}
    return data;
  }
  if(product.shape==='tavr')return makeTavrPavingData(bounds,exclusions,product,options);
  if(product===PRODUCTS.urban6ModernModel||product===PRODUCTS.barons360Comfort){
    const source=product===PRODUCTS.urban6ModernModel?URBAN6_MODERN_PROFILE:BARONS360_PROFILE;
    if(options.allowStraightCuts&&options.worldMaterialUV&&options.instanceFull){
      return makeProfilePavingData(bounds,exclusions,product,withStraightCut(source,product,options.jointWidth),
        {...options,jointWidth:undefined});
    }
    return makeProfilePavingData(bounds,exclusions,product,source,options);
  }
  if(product===PRODUCTS.bermuda8Classic){
    const sized=profileWithJointClearance(BERMUDA_PROFILE,product,options.jointWidth);
    const template=options.compactBermuda?compactBermudaProfile(sized,product):sized;
    const geometryOptions={...options,jointWidth:undefined};
    if(options.pickFinish)return mergePatternParts(
      bermudaColourProfiles(template).map((part,triangleSide)=>
        makeProfilePavingData(bounds,exclusions,product,part,{...geometryOptions,triangleSide}))
    );
    return makeProfilePavingData(bounds,exclusions,product,template,geometryOptions);
  }
  if(product===PRODUCTS.garden200Modern)return makeProfilePavingData(bounds,exclusions,product,GARDEN200_PROFILE,options);
  if(product.permeable)return makeProfilePavingData(bounds,exclusions,product,GARDEN_PROFILE,options);
  // Generic rectangles have identical whole stones even in a colour mix.
  // Reuse their mesh and expand only the cuts at the yard's boundary.
  if(options.reuseWholeStones&&product.shape!=='hex'&&(!options.atlas||options.colourmix)&&(!options.pickFinish||options.allowFinishInstances)){
    const quarter=product.pattern==='quarter-stretcher';
    const recipe=quarter?'quarter':product.pattern==='stretcher'?'half':'rows';
    return makeRectPattern(bounds,exclusions,quarter?{...product,rowPeriod:4}:product,{...options,pattern:recipe});
  }
  const {width,depth}=product,joint=Math.max(product.joint,options.jointWidth||0);
  // Keep the installed top level fixed to the calibrated render. Thickness extends below it.
  const top=.06,shoulder=top-(product.bevelDepth??.0015),bottom=top-product.height;
  const xRadius=(width-joint)/2,zRadius=(depth-joint)/2;
  let count=0,finish;
  const finishIndices=options.pickFinish?[]:null;
  function vertex(x,y,z,nx,ny,nz,cx,cz,seed,shade) {
    positions.push(x,y,z);normals.push(nx,ny,nz);
    if(finishIndices)finishIndices.push(finish.index);
    if(finish?.colourmix??options.colourmix) {
      const uv=metricSurfaceUV(x-cx,y,z-cz,nx,ny,nz,(top+bottom)*.5);
      uvs.push(...photoAtlasUV(...uv,seed,finish?.amberVariation??options.amberVariation));
    } else if(finish?.atlas??options.atlas) {
      const tile=Math.min(63,Math.floor(seed*64)),col=tile%8,row=Math.floor(tile/8);
      let u,v;
      if(Math.abs(ny)>.65){u=(x-cx)/width+.5;v=(z-cz)/depth+.5;}
      else{u=(-(x-cx)*nz+(z-cz)*nx)/width+.5;v=(y-bottom)/product.height;}
      uvs.push((col+.02+u*.96)/8,(row+.02+v*.96)/8);
    } else {
      const uv=projectSurfaceUV(x,y,z,nx,ny,nz,cx,cz,seed);
      uvs.push(...((finish?.plainPhoto??options.plainPhoto)?plainPhotoUV(...uv,seed):uv));
    }
    const tint=stoneTint(seed,undefined,shade);colors.push(tint[0],tint[1],tint[2]);
  }
  function polygon(poly,cx,cz,seed) {
    if(poly.length<3||area(poly)<1e-9)return;
    const center=poly.reduce((p,q)=>[p[0]+q[0]/poly.length,p[1]+q[1]/poly.length],[0,0]);
    const inner=poly.map(p=>{
      const dx=center[0]-p[0],dz=center[1]-p[1],len=Math.hypot(dx,dz);
      if(product.bevelWidth!==undefined) return [p[0]+Math.sign(dx)*Math.min(product.bevelWidth,Math.abs(dx)*.45),p[1]+Math.sign(dz)*Math.min(product.bevelWidth,Math.abs(dz)*.45)];
      const bevel=Math.min(.00115,len*.16);return[p[0]+dx/len*bevel,p[1]+dz/len*bevel];
    });
    // Clockwise XZ footprint has upward-facing top triangles.
    const signed=poly.reduce((s,p,i)=>{const q=poly[(i+1)%poly.length];return s+p[0]*q[1]-q[0]*p[1];},0);
    if(signed>0){poly=[...poly].reverse();inner.reverse();}
    for(let i=0;i<poly.length;i++) {
      const next=(i+1)%poly.length,a=poly[i],b=poly[next],c=inner[i],d=inner[next];
      const put=(p,y,n,shade=1)=>vertex(p[0],y,p[1],...n,cx,cz,seed,shade);
      put(center,top,[0,1,0]);put(c,top,[0,1,0]);put(d,top,[0,1,0]);
      const ex=b[0]-a[0],ez=b[1]-a[1],len=Math.hypot(ex,ez);
      if(len<1e-9)continue;
      const nx=-ez/len,nz=ex/len;
      if(shoulder<top) {
        const bevelLength=Math.hypot(product.bevelWidth??.0015,top-shoulder);
        const horizontal=(top-shoulder)/bevelLength,vertical=(product.bevelWidth??.0015)/bevelLength;
        const bevelN=[nx*horizontal,vertical,nz*horizontal];
        put(a,shoulder,bevelN,.97);put(b,shoulder,bevelN,.97);put(d,top,bevelN,.97);
        put(a,shoulder,bevelN,.97);put(d,top,bevelN,.97);put(c,top,bevelN,.97);
      }
      const sideN=[nx,0,nz];
      put(a,bottom,sideN,.9);put(b,bottom,sideN,.9);put(b,shoulder,sideN,.9);
      put(a,bottom,sideN,.9);put(b,shoulder,sideN,.9);put(a,shoulder,sideN,.9);
    }
    count++;
  }
  const spacingX=product.shape!=='hex'?width:width*.75;
  const firstCol=Math.floor(bounds[0]/spacingX)-2,lastCol=Math.ceil(bounds[1]/spacingX)+2;
  for(let col=firstCol;col<=lastCol;col++) {
    const baseX=col*spacingX,shift=product.shape!=='hex'?0:(col&1)*depth*.5;
    for(let row=Math.floor((bounds[2]-shift)/depth)-1;row<=Math.ceil((bounds[3]-shift)/depth)+1;row++) {
      const cz=row*depth+shift,cx=baseX+(product.pattern==='quarter-stretcher'?((row%4+4)%4)*width*.25:product.pattern==='stretcher'?(row&1)*width*.5:0);
      if(options.surface&&options.surface.classify([cx-xRadius,cx+xRadius,cz-zRadius,cz+zRadius])===0)continue;
      let poly=product.shape!=='hex'
        ? [[cx-xRadius,cz-zRadius],[cx+xRadius,cz-zRadius],[cx+xRadius,cz+zRadius],[cx-xRadius,cz+zRadius]]
        : [[cx+xRadius,cz],[cx+xRadius/2,cz-zRadius],[cx-xRadius/2,cz-zRadius],[cx-xRadius,cz],[cx-xRadius/2,cz+zRadius],[cx+xRadius/2,cz+zRadius]];
      poly=clipRect(poly,bounds);
      if(poly.length<3)continue;
      let pieces=[poly];
      for(const r of exclusions)pieces=pieces.flatMap(p=>subtractRect(p,r));
      const seed=hash(col,row);
      finish=options.pickFinish?.(cx,cz,col,row);
      for(const p of pieces)polygon(p,cx,cz,seed);
    }
  }
  return {positions,normals,uvs,colors,count,finishIndices};
}
