import {KOMO_SIZES_MM} from './komo-profile.js';
import {turnPlacement,unturnBounds} from './pattern-placements.js';
const hash=(x,z,s=0)=>{let h=Math.imul(x+137+s,374761393)^Math.imul(z+419,668265263);h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;};
const permutations=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
export const KOMO_JOINT=.002,KOMO_BLOCK=1.26+3*KOMO_JOINT,KOMO_ROW_PAIR=.35+2*KOMO_JOINT;

// Balanced, non-periodic length permutations in straight 210/140 mm courses.
// World-coordinate seeds keep every stone fixed through colour/layout changes.
export function komoPlacements(bounds,joint=KOMO_JOINT,vertical=false){
 if(vertical)return komoPlacements(unturnBounds(bounds),joint).map(group=>group.map(turnPlacement));
 const blockPitch=1.26+3*joint,rowPitch=.35+2*joint;
 const groups=Array.from({length:6},()=>[]);
 for(let pair=Math.floor(bounds[2]/rowPitch)-1;pair<=Math.ceil(bounds[3]/rowPitch)+1;pair++)for(let band=0;band<2;band++){
  const row=pair*2+band,depth=band?.14:.21,z=pair*rowPitch+(band?.21+joint:0)+depth/2;
  // Alternate half-cell seam lattices so neighbouring courses cannot form
  // aligned four-way joints. Each course also has its own larger offset.
  const phase=Math.floor(hash(row,0,17)*18)*.07+band*.035;
  for(let block=Math.floor((bounds[0]-phase)/blockPitch)-1;block<=Math.ceil((bounds[1]-phase)/blockPitch)+1;block++){
   const order=permutations[Math.floor(hash(block,row,43)*permutations.length)];let start=block*blockPitch+phase;
   for(const orderIndex of order){
    const index=band?[5,3,4][orderIndex]:orderIndex,width=KOMO_SIZES_MM[index][0]/1000;
    groups[index].push({x:start+width/2,z,seed:hash(block*3+orderIndex,row,89),row,block});start+=width+joint;
   }
  }
 }
 return groups;
}
