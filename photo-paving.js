import {rectangularPlacements,mosaicPlacements,stoneSeed,mod} from './pattern-placements.js';
import {komoPlacements} from './komo-placements.js';
import {mitavaPlacements,MITAVA_WIDTHS,MITAVA_DEPTH} from './mitava-placements.js';
import {scandinavianPlacements} from './scandinavian-placements.js';
import {TACTILE_PROFILE} from './tactile-profile.js';
const rect=(w,d)=>[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]];
// All coordinates are in metres. Each piece receives its own crop of the product finish.
export function visitStones(id,p,pattern,b,visit){
 const j=.003;
 const emit=(x,z,rings,seed,angle=0)=>visit(x,z,rings,seed,angle);
 if(id==='komo8Modern'||id==='mitavaMosaic6Comfort'||id==='scandinavianMosaic6Modern'){
  const komo=id==='komo8Modern',mitava=id==='mitavaMosaic6Comfort';
  const groups=komo?komoPlacements(b,j,pattern.endsWith('vertical')):mitava?mitavaPlacements(b,j):pattern==='mosaic-free'?scandinavianPlacements(96):mosaicPlacements(b,pattern);
  const sizes=[[.28,.21],[.21,.28],[.14,.14],[.28,.14],[.14,.28]];
  groups.forEach((list,i)=>{
   let ring;
   if(komo){const [w,d]=p.componentDimensionsMm[i];ring=rect(w/1000,d/1000);}
   else if(mitava){const w=MITAVA_WIDTHS[i>>1]/2,d=MITAVA_DEPTH/2,l=i%2?.005:0,r=i%2?0:.005;ring=[[-w+l,-d],[-w-l,d],[w-r,d],[w+r,-d]];}
   else ring=rect(sizes[i][0]-j,sizes[i][1]-j);
   for(const t of list)if(t.x>b[0]-.55&&t.x<b[1]+.55&&t.z>b[2]-.55&&t.z<b[3]+.55)emit(t.x,t.z,[ring],t.seed,t.angle||0);
  });return;
 }
 if(!p.pieces&&!['hex','triangle'].includes(p.shape)){
  const rings=[rect(p.width-j,p.depth-j)];
  for(const t of rectangularPlacements(b,p,pattern))emit(t.x,t.z,rings,t.seed,t.angle||0);
  return;
 }
 const hex=p.shape==='hex',triangle=p.shape==='triangle';
 const sx=hex?p.width*.75:(p.pitchX||p.width),sz=p.pitchZ||p.depth;
 const w=p.width/2-j/2,d=p.depth/2-j/2;
 const hexRing=[[w,0],[w/2,d],[-w/2,d],[-w,0],[-w/2,-d],[w/2,-d]];
 for(let row=Math.floor(b[2]/sz)-2;row<=Math.ceil(b[3]/sz)+2;row++){
  const shift=hex?0:mod(row,p.rowPeriod??2)*sx*(p.rowOffset??.5);
  for(let col=Math.floor((b[0]-shift)/sx)-2;col<=Math.ceil((b[1]-shift)/sx)+2;col++){
   const x=col*sx+shift,z=row*sz+(hex?mod(col,2)*sz/2:0),seed=stoneSeed(col,row);
   if(hex)emit(x,z,[hexRing],seed);
   else if(triangle){emit(x,z,[[[-w,-d],[w,-d],[0,d]]],seed);emit(x+sx/2,z,[[[-w,d],[w,d],[0,-d]]],stoneSeed(col+137,row));}
   else p.pieces.forEach((rings,i)=>emit(x,z,rings,(seed+.381966*i)%1));
  }
 }
}

export function makePlan(id,p,pattern,surface,img,width,depth,angle){
 const plan=document.createElement('canvas'),max=1350,ppm=Math.min(560,max/Math.max(width,depth));
 plan.width=Math.max(64,Math.round(width*ppm));plan.height=Math.max(64,Math.round(depth*ppm));
 const g=plan.getContext('2d',{willReadFrequently:true});
 g.fillStyle=p.permeable?'#74805a':'#a19b91';g.fillRect(0,0,plan.width,plan.height);
 const a=angle*Math.PI/180,cs=Math.abs(Math.cos(a)),sn=Math.abs(Math.sin(a)),bx=(cs*width+sn*depth)/2,bz=(sn*width+cs*depth)/2;
 g.translate(plan.width/2,plan.height/2);g.scale(plan.width/width,plan.height/depth);g.rotate(a);
 const grid=surface.grid||1,cw=img.width/grid,ch=img.height/grid;
 visitStones(id,p,pattern,[-bx,bx,-bz,bz],(x,z,rings,seed,turn)=>{
  g.save();g.translate(x,z);if(turn)g.rotate(turn);
  g.beginPath();let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const ring of rings){ring.forEach(([x,z],i)=>{i?g.lineTo(x,z):g.moveTo(x,z);left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,z);bottom=Math.max(bottom,z);});g.closePath();}
  g.clip('evenodd');const w=right-left,d=bottom-top,k=Math.floor(seed*grid*grid);
  const sw=cw*Math.max(.12,Math.min(.88,w/.8)),sh=ch*Math.max(.12,Math.min(.88,d/.8));
  const tx=(k%grid)*cw+(cw-sw)*(.08+.84*(seed*11.7%1)),ty=Math.floor(k/grid)*ch+(ch-sh)*(.08+.84*(seed*19.1%1));
  g.drawImage(img,tx,ty,sw,sh,left,top,w,d);
  if(seed>.5)g.fillStyle='rgba(255,255,255,'+((seed-.5)*.17)+')';else g.fillStyle='rgba(0,0,0,'+((.5-seed)*.19)+')';
  g.fillRect(left,top,w,d);g.strokeStyle=p.edge==='classic'?'#37342ee0':'#36352fb0';g.lineWidth=p.edge==='classic'?.005:.003;g.stroke();
  if(p.tactile)for(const [px,pz] of TACTILE_PROFILE.centres){g.beginPath();g.arc(px,pz,.012,0,Math.PI*2);g.strokeStyle='#56534aab';g.lineWidth=.003;g.stroke();g.beginPath();g.arc(px-.001,pz-.001,.011,3,5.4);g.strokeStyle='#ffffff8a';g.stroke();}
  g.restore();
 });
 return g.getImageData(0,0,plan.width,plan.height);
}
