import { QUADRO } from './quadro-profile.js';
import { photoAtlasUV } from './colourmix.js';
// A 2 mm joint between 998 mm bodies. The last body in each run is cut to length.
// Both heights share 140 mm embedment: exposed tops are 80 / 160 mm above datum.
export function makeQuadroData(rect,key,runs=null,{colourmix=false,signature=false}={}){
 const p=QUADRO[key];if(!p)throw new Error('Unknown QUADRO model');
 const positions=[],normals=[],uvs=[],colors=[];let count=0;
 const w=p.depth,joint=.002;
 function run(x,z,length,angle){
  const c=Math.cos(angle),s=Math.sin(angle);
  for(let start=joint/2;start<length-joint;start+=p.width+joint){
   const len=Math.min(p.width,length-start-joint/2);if(len<.001)continue;count++;
   // Cut all faces against the end plane, preserving source bevel dimensions.
   const cut=-p.width/2+len, intersections=[];
   function emit(tri,n){
    for(const v of tri){const xx=v[0]+p.width/2+start,zz=v[2],yy=v[1]-(p.embedment??.14);
     positions.push(x+c*xx-s*zz,yy,z+s*xx+c*zz);normals.push(c*n[0]-s*n[2],n[1],s*n[0]+c*n[2]);
     if(colourmix){
      // Keep each full or cut kerb in one photographic cell. The long
      // axis fits the usable 780 mm strip without clamping at the ends.
      const u=Math.abs(n[0])>.65?v[2]:v[0]*Math.min(1,.78/p.width);
      const t=n[1]>.5?v[2]:v[1]-p.height/2;
      uvs.push(...photoAtlasUV(u,t,count*.61803398875));
     }else if(signature){
      // A new crop per length. Cut ends need the depth axis, as X is constant.
      const u=Math.abs(n[0])>.65?v[2]:v[0];
      uvs.push(u+count*.137,(n[1]>.5?v[2]:v[1])+count*.071);
     }else uvs.push(v[0]+p.width/2,n[1]>.5?v[2]+w/2:v[1]);
     const shade=(n[1]<.1?.94:1)*( .98+(count%5)*.006);colors.push(shade,shade,shade);
    }
   }
   for(let i=0;i<p.positions.length;i+=9){
    const tri=[p.positions.slice(i,i+3),p.positions.slice(i+3,i+6),p.positions.slice(i+6,i+9)],n=p.normals.slice(i,i+3),out=[];
    for(let a=0;a<3;a++){const v=tri[a],b=tri[(a+1)%3],inside=v[0]<=cut+1e-8,insideB=b[0]<=cut+1e-8;if(inside)out.push(v);
     if(inside!==insideB){const t=(cut-v[0])/(b[0]-v[0]),q=v.map((x,k)=>x+t*(b[k]-x));out.push(q);intersections.push(q);}}
    for(let j=1;j+1<out.length;j++)emit([out[0],out[j],out[j+1]],n);
   }
   if(len<p.width-1e-7&&intersections.length){
    const unique=[...new Map(intersections.map(v=>[v.map(x=>x.toFixed(6)).join(','),v])).values()];
    const center=[cut,unique.reduce((a,v)=>a+v[1],0)/unique.length,unique.reduce((a,v)=>a+v[2],0)/unique.length];
    unique.sort((a,b)=>Math.atan2(a[2]-center[2],a[1]-center[1])-Math.atan2(b[2]-center[2],b[1]-center[1]));
    for(let i=0;i<unique.length;i++)emit([center,unique[i],unique[(i+1)%unique.length]],[1,0,0]);
   }
  }
 }
 if(runs){for(const [x,z,length,angle] of runs)run(x,z,length,angle);return {positions,normals,uvs,colors,count};}
 const [x0,x1,z0,z1]=rect;
 run(x0,z0+w/2,x1-x0,0);run(x1,z1-w/2,x1-x0,Math.PI);
 run(x0+w/2,z1-w-joint,z1-z0-2*w-2*joint,-Math.PI/2);
 run(x1-w/2,z0+w+joint,z1-z0-2*w-2*joint,Math.PI/2);
 return {positions,normals,uvs,colors,count};
}
