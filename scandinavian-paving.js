import {makeProfilePavingData} from './tavr-paving.js';
import {mosaicPlacements} from './pattern-placements.js';
import {scandinavianPlacements} from './scandinavian-placements.js';
export {scandinavianPlacements};
export function makeScandinavianPavingData(bounds,exclusions,product,options,profiles){
 const groups=options.pattern?.startsWith('mosaic-')&&options.pattern!=='mosaic-free'
  ?mosaicPlacements(bounds,options.pattern):scandinavianPlacements(options.fieldExtent||96);
 const parts=profiles.map((template,i)=>makeProfilePavingData(bounds,exclusions,product,template,{...options,placements:groups[i]}));
 const data={count:parts.reduce((n,p)=>n+p.count,0),instanceGroups:parts};
 for(const key of ['positions','normals','uvs','colors']){const array=new Float32Array(parts.reduce((n,p)=>n+p[key].length,0));let offset=0;for(const part of parts){array.set(part[key],offset);offset+=part[key].length;}data[key]=array;}
 return data;
}
