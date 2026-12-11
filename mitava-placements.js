import {stoneSeed} from './pattern-placements.js';
export const MITAVA_WIDTHS=[.210,.170,.130,.090],MITAVA_DEPTH=.159;
const LEAN=.010;

const permutations=[];
for(const a of [0,1,2,3])for(const b of [0,1,2,3])for(const c of [0,1,2,3]){
 const used=new Set([a,b,c]);
 if(used.size===3)permutations.push([a,b,c,[0,1,2,3].find(i=>!used.has(i))]);
}
const paired=[[0,3,1,2],[0,3,2,1],[3,0,1,2],[3,0,2,1],[1,2,0,3],[1,2,3,0],[2,1,0,3],[2,1,3,0]];

export function mitavaPlacements(bounds,joint=.005){
 const groups=Array.from({length:8},()=>[]);
 const course=MITAVA_DEPTH+joint,run=MITAVA_WIDTHS.reduce((a,b)=>a+b,0)+4*joint;
 for(let row=Math.floor(bounds[2]/course)-1;row<=Math.ceil(bounds[3]/course)+1;row++){
  const z=(row+.5)*course;
  if(z+MITAVA_DEPTH/2<=bounds[2]||z-MITAVA_DEPTH/2>=bounds[3])continue;
  // Opposite half-run intervals for neighbouring rows, with variable offsets.
  const phase=run*(.5*((row%2+2)%2)+.4*stoneSeed(row,191));
  for(let block=Math.floor((bounds[0]-phase)/run)-1;block<=Math.ceil((bounds[1]-phase)/run);block++){
   const choices=stoneSeed(block,row+381)<.82?paired:permutations;
   const order=choices[Math.floor(stoneSeed(block,row+761)*choices.length)];
   let left=block*run+phase;
   for(let i=0;i<4;i++){
    const size=order[i],width=MITAVA_WIDTHS[size],x=left+width/2;
    if(x+(width+LEAN)/2>bounds[0]&&x-(width+LEAN)/2<bounds[1])
     groups[2*size+i%2].push({x,z,row,block,seed:stoneSeed(block*4+i,row+1751)});
    left+=width+joint;
   }
  }
 }
 return groups;
}

