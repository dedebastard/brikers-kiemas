import {KOMO_PROFILES} from './komo-profile.js';
import {makeProfilePavingData} from './tavr-paving.js';
import {orientTemplate} from './pattern-meshes.js';
import {komoPlacements,KOMO_JOINT,KOMO_BLOCK,KOMO_ROW_PAIR} from './komo-placements.js';
export {komoPlacements,KOMO_JOINT,KOMO_BLOCK,KOMO_ROW_PAIR};
export function makeKomoPavingData(bounds,exclusions,product,options={}){
 const vertical=options.pattern==='mixed-rows-vertical';
 const groups=komoPlacements(bounds,Math.max(KOMO_JOINT,options.jointWidth||0),vertical);
 const parts=KOMO_PROFILES.map((template,i)=>makeProfilePavingData(bounds,exclusions,product,
  vertical?orientTemplate(template,Math.PI/2):template,{...options,instanceFull:false,placements:groups[i]}));
 const data={count:parts.reduce((sum,p)=>sum+p.count,0),...(options.pickFinish?{instanceGroups:parts}:{})};
 for(const key of ['positions','normals','uvs','colors']){const array=new Float32Array(parts.reduce((sum,p)=>sum+p[key].length,0));let offset=0;for(const part of parts){array.set(part[key],offset);offset+=part[key].length;}data[key]=array;}
 return data;
}
