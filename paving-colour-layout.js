import {stoneSeed} from './pattern-placements.js';

const mod=(value,base)=>((value%base)+base)%base;

// The selector runs once per stone. Cuts, bevels and relief share its finish.
export function makeFinishPicker(layout,finishes,product){
  const n=finishes.length;
  return (x,z,col,row,piece=0,triangleSide)=>{
    let i;
    if(layout==='mixed')i=Math.floor(stoneSeed(Math.round(x*1000)+1417,Math.round(z*1000)-3061)*n);
    else {
      const c=col??Math.floor(x/(product.width*.51)+.001),r=row??Math.floor(z/(product.depth*.51)+.001);
      i=triangleSide===undefined?mod(c+r+piece,n):mod(2*(c+r)+triangleSide,n);
    }
    return finishes[i];
  };
}
