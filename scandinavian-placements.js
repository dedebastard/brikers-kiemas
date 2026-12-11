const hash=(x,z,s=0)=>{let h=Math.imul(x+913+s,374761393)^Math.imul(z+179,668265263);h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;};
const cached=new Map();
// A fixed planning field keeps every paver in place when colours, kerbs or lawn change.
export function scandinavianPlacements(extent=96){
 if(cached.has(extent))return cached.get(extent);
 const min=-extent,max=extent,size=max-min,used=new Uint8Array(size*size),groups=Array.from({length:5},()=>[]),cells=[];
 const idx=(x,z)=>(z-min)*size+x-min;
 const free=(x,z,w,h)=>{if(x<min||z<min||x+w>max||z+h>max)return false;for(let j=z;j<z+h;j++)for(let i=x;i<x+w;i++)if(used[idx(i,j)])return false;return true;};
 const mark=(x,z,w,h)=>{for(let j=z;j<z+h;j++)for(let i=x;i<x+w;i++)used[idx(i,j)]=1;};
 const add=(group,x,z,seed)=>groups[group].push({x:x*.14,z:z*.14,seed});
 for(let z=min;z<max;z++)for(let x=min;x<max;x++)cells.push({x,z,order:hash(x,z,31)});
 cells.sort((a,b)=>a.order-b.order);
 // Each reserved six-cell area becomes two large pavers, with its internal joint
 // offset half a planning cell. This breaks the grid across neighbouring pieces.
 for(const {x,z} of cells){if(hash(x,z,73)>.24)continue;const rotated=hash(x,z,101)>.5,w=rotated?3:2,h=rotated?2:3;if(!free(x,z,w,h))continue;mark(x,z,w,h);
  if(rotated){add(1,x+.75,z+1,hash(x,z,151));add(1,x+2.25,z+1,hash(x,z,181));}
  else{add(0,x+1,z+.75,hash(x,z,151));add(0,x+1,z+2.25,hash(x,z,181));}
 }
 for(const {x,z} of cells){if(!free(x,z,1,1))continue;const horizontal=hash(x,z,211)>.5;let placed=false;
  if(hash(x,z,251)<.82)for(const rotate of [!horizontal,horizontal]){const w=rotate?1:2,h=rotate?2:1;if(free(x,z,w,h)){mark(x,z,w,h);add(rotate?4:3,x+w/2,z+h/2,hash(x,z,283));placed=true;break;}}
  if(!placed){mark(x,z,1,1);add(2,x+.5,z+.5,hash(x,z,307));}
 }
 cached.set(extent,groups);return groups;
}
