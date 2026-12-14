// Lighter meshes for distant whole stones. The heavy stone modules carry `lods`
// (source/simplify-stone-profiles.mjs): the same stone simplified within 0.5 mm and
// 2 mm. The studio has only fixed views, so each stone gets its level once, from its
// distance to the closest camera position any of the views can take (lodViews from
// realistic-app.js). A level is used where its error stays under half a pixel on a
// 1600 px tall image with the 42 degree lens.
const LENS_PIXELS=1600/(2*Math.tan(21*Math.PI/180));
export const LOD_PIXEL_ERROR=.5;

export function lodDistance(error){return error*LENS_PIXELS/LOD_PIXEL_ERROR;}

// Applies a template transform to every level as well, so distant stones get the
// same joint clearance, rotation and cut profile as the detailed ones.
export function withLevels(source,result,transform){
  if(!source.lods||result===source)return result;
  result.lods=source.lods.map(level=>({...transform({...source,positions:level.positions,normals:level.normals,
    lods:undefined,cutProfile:undefined,pieces:source.pieces&&[{...source.pieces[0],vertices:level.positions.length/3}]}),
    lods:undefined,cutProfile:undefined,error:level.error}));
  return result;
}

function segmentDistance(x,y,z,s){
  const dx=s[3]-s[0],dy=s[4]-s[1],dz=s[5]-s[2],length=dx*dx+dy*dy+dz*dz;
  const t=length?Math.max(0,Math.min(1,((x-s[0])*dx+(y-s[1])*dy+(z-s[2])*dz)/length)):0;
  return Math.hypot(x-s[0]-dx*t,y-s[1]-dy*t,z-s[2]-dz*t);
}

// The template for a whole stone at (x, z): the lightest level whose error stays
// sub-pixel from every view, or the detailed template itself.
export function stoneLevel(template,x,z,views){
  if(!template.lods||!views?.length)return template;
  const b=template.bounds,radius=Math.hypot(b[1]-b[0],b[3]-b[2])/2;
  let distance=Infinity;
  for(const segment of views)distance=Math.min(distance,segmentDistance(x+(b[0]+b[1])/2,.05,z+(b[2]+b[3])/2,segment));
  distance-=radius;
  let chosen=template;
  for(const level of template.lods)if(distance>=lodDistance(level.error))chosen=level;
  return chosen;
}
