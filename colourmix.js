// Two atlases from the same source, each with 16 photographed 512 px fields.
// At 620 px per metre, 8 px gutters leave almost 800 mm of usable field.
const GRID=4, ATLAS=2048, GUTTER=8, CELL=512, TEXELS_PER_METRE=620;
export const COLOURMIX_DENSITY=TEXELS_PER_METRE;
export const COLOURMIX_GRID=GRID;
export const COLOURMIX_ATLAS_SIZE=ATLAS;
const LIMIT=(CELL/2-GUTTER-.5)/TEXELS_PER_METRE;
const fract=x=>x-Math.floor(x);
// Every Colour stone also gets one of 63 stone types (plain-stone.js: its own
// shade, cast, cement haze and surface grain). The type rides in the texture
// coordinates as whole multiples of PLAIN_STONE_PERIOD metres, so whole and cut
// stones, instanced or not, need no extra vertex data. Projected coordinates
// stay within a few metres of the stone, so surfaces without a type read as 0.
export const PLAIN_STONE_PERIOD=24, PLAIN_STONE_BIAS=8, PLAIN_STONE_COLUMNS=8, PLAIN_STONE_TYPES=64;
export const plainStoneType=phase=>1+Math.floor(fract(phase*61.73+.113)*(PLAIN_STONE_TYPES-1));
// Same metric transform for CPU-built faces and GPU instances. The existing
// projection already rotates and offsets the photo; add independent variation
// in scale and sampling position without changing the geometry or the hue.
export function plainPhotoUV(u,v,seed,phase=seed){
 const scale=.93+.14*fract(phase*133.71+.39),ox=seed*3.137,oy=fract(seed*7.719)*3.913,type=plainStoneType(phase);
 return [(u-ox)*scale+ox+.22*(fract(phase*97.13+.27)-.5)+PLAIN_STONE_PERIOD*(type%PLAIN_STONE_COLUMNS),
         (v-oy)*scale+oy+.22*(fract(phase*71.57+.61)-.5)+PLAIN_STONE_PERIOD*Math.floor(type/PLAIN_STONE_COLUMNS)];
}
const bucket=seed=>Math.min(63,Math.floor(fract(seed)*64));
// Amber fields share the atlas layout. Shift the sample per stone and vary
// scale slightly, in addition to the different crop and rotation of each field.
export function photoAtlasUV(u,v,seed,amberVariation=false){
 if(amberVariation){
  const scale=.91+.18*fract(seed*133.71+.39);
  u=u*scale+.080*(fract(seed*97.13+.27)-.5);
  v=v*scale+.080*(fract(seed*71.57+.61)-.5);
 }
 const b=bucket(seed),cell=b%16,flip=Math.floor(b/16),scale=TEXELS_PER_METRE/ATLAS;
 const clamp=x=>Math.max(-LIMIT,Math.min(LIMIT,x));
 return [(cell%GRID+.5)/GRID+clamp(u)*scale*(flip%2?-1:1),
  (Math.floor(cell/GRID)+.5)/GRID+clamp(v)*scale*(flip>=2?-1:1)];
}
export function metricSurfaceUV(x,y,z,nx,ny,nz,midY){
 return Math.abs(ny)>.65?[x,z]:[(-x*nz+z*nx)/(Math.hypot(nx,nz)||1),y-midY];
}
const cache=new WeakMap();
export function profilePieces(template){
 if(cache.has(template))return cache.get(template);
 let end=0;const pieces=(template.pieces||[{vertices:template.positions.length/3,bounds:template.bounds}]).map((p,index)=>{const b=p.bounds;end+=p.vertices*3;return {end,index,cx:(b[0]+b[1])/2,cz:(b[2]+b[3])/2,width:b[1]-b[0],depth:b[3]-b[2]};});cache.set(template,pieces);return pieces;
}
export function profilePieceAt(pieces,offset){return pieces.find(p=>offset<p.end)||pieces.at(-1);}
export function pieceUV(piece,x,y,z,nx,ny,nz,bottom,height){
 return metricSurfaceUV(x-piece.cx,y,z-piece.cz,nx,ny,nz,bottom+height*.5);
}
export const COLOURMIX_GLSL=`
vec2 plainPhotoUV(vec2 uv,float seed,float phase){
 float scale=.93+.14*fract(phase*133.71+.39);
 vec2 offset=vec2(seed*3.137,fract(seed*7.719)*3.913);
 float type=1.0+floor(fract(phase*61.73+.113)*${PLAIN_STONE_TYPES-1}.0);
 return (uv-offset)*scale+offset+.22*(fract(phase*vec2(97.13,71.57)+vec2(.27,.61))-.5)
   +${PLAIN_STONE_PERIOD}.0*vec2(mod(type,${PLAIN_STONE_COLUMNS}.0),floor(type/${PLAIN_STONE_COLUMNS}.0));
}
vec2 amberMetres(vec2 metres,float seed){
 float scale=.91+.18*fract(seed*133.71+.39);
 return metres*scale+.080*(fract(seed*vec2(97.13,71.57)+vec2(.27,.61))-.5);
}
vec2 photoAtlasUV(vec2 metres,float seed){
 float bucket=min(63.0,floor(fract(seed)*64.0));
 float cell=mod(bucket,16.0),flip=floor(bucket/16.0);
 vec2 signs=vec2(1.0-2.0*mod(flip,2.0),1.0-2.0*step(2.0,flip));
 return (vec2(mod(cell,4.0),floor(cell/4.0))+.5)/4.0
   +clamp(metres,vec2(-${LIMIT}),vec2(${LIMIT}))*signs*(620.0/2048.0);
}
`;
