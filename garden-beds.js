import * as T from 'three';
import {cheapBladeShadow} from './planting.js';

// Flower beds around the yard: lavender, catmint, salvia, coneflowers, ornamental grasses
// and box balls, as in a planted show garden. Every plant is built here from a few hundred
// thin triangles (no textures) and drawn instanced, a few variants per kind, so the whole
// planting costs about as much as a small part of the lawn. The studio has only fixed views,
// so beds lie where the general view sees them and the plants stay low wherever they would
// hide paving from it.

function generator(seed){
  return ()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
}
function hash(x,z,seed){
  const s=Math.sin(x*127.1+z*311.7+seed*74.7)*43758.5453;return s-Math.floor(s);
}
// Smooth value noise, 0..1, about one bump per metre at scale 1.
function noise(x,z,seed=0){
  const ix=Math.floor(x),iz=Math.floor(z),fx=x-ix,fz=z-iz,ux=fx*fx*(3-2*fx),uz=fz*fz*(3-2*fz);
  const a=hash(ix,iz,seed),b=hash(ix+1,iz,seed),c=hash(ix,iz+1,seed),d=hash(ix+1,iz+1,seed);
  return a+(b-a)*ux+(c-a)*uz+(a-b-c+d)*ux*uz;
}

// One plant's triangles. Colours hold albedo times a baked occlusion (the inside and the
// base of a clump get little light), and normals lean outwards from a centre, so a clump
// shades like a rounded mass instead of a heap of flat cards.
class PlantBuilder{
  constructor(){this.position=[];this.normal=[];this.color=[];}
  triangle(a,b,c,ca,cb,cc,centre,bend=.6){
    const e1=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],e2=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
    let face=[e1[1]*e2[2]-e1[2]*e2[1],e1[2]*e2[0]-e1[0]*e2[2],e1[0]*e2[1]-e1[1]*e2[0]];
    const length=Math.hypot(...face)||1;face=face.map(v=>v/length);
    for(const [p,col] of [[a,ca],[b,cb],[c,cc]]){
      let out=[p[0]-centre[0],(p[1]-centre[1])*.7+.25,p[2]-centre[2]];
      const l=Math.hypot(...out)||1;out=out.map(v=>v/l);
      // The face normal turned to the outside, blended with the outward direction.
      const sign=face[0]*out[0]+face[1]*out[1]+face[2]*out[2]<0?-1:1;
      const n=face.map((v,i)=>v*sign*(1-bend)+out[i]*bend),nl=Math.hypot(...n)||1;
      this.position.push(...p);this.normal.push(...n.map(v=>v/nl));this.color.push(...col);
    }
  }
  // A strip along points with widths across (horizontal unless a side is given); a zero
  // width at the end makes the last piece a single triangle.
  ribbon(points,widths,colors,centre,side=null,bend=.6){
    const sides=points.map((p,i)=>{
      if(side)return side;
      const q=points[Math.min(i+1,points.length-1)],o=points[Math.max(i-1,0)];
      const d=[q[0]-o[0],q[2]-o[2]],l=Math.hypot(...d)||1;return [-d[1]/l,0,d[0]/l];
    });
    const edge=(i,s)=>points[i].map((v,k)=>v+s*sides[i][k]*widths[i]/2);
    for(let i=0;i+1<points.length;i++){
      const a=edge(i,-1),b=edge(i,1),c=edge(i+1,-1),d=edge(i+1,1);
      this.triangle(a,b,d,colors[i],colors[i],colors[i+1],centre,bend);
      if(widths[i+1]>0)this.triangle(a,d,c,colors[i],colors[i+1],colors[i+1],centre,bend);
    }
  }
  // A thin spindle from a to b with three sides; radii at evenly spaced rings, ends pointed.
  spindle(a,b,radii,colors,centre,turn=0,bend=.5){
    const axis=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],l=Math.hypot(...axis),d=axis.map(v=>v/l);
    const helper=Math.abs(d[1])<.9?[0,1,0]:[1,0,0];
    let u=[d[1]*helper[2]-d[2]*helper[1],d[2]*helper[0]-d[0]*helper[2],d[0]*helper[1]-d[1]*helper[0]];
    const ul=Math.hypot(...u);u=u.map(v=>v/ul);
    const w=[d[1]*u[2]-d[2]*u[1],d[2]*u[0]-d[0]*u[2],d[0]*u[1]-d[1]*u[0]];
    const ring=(i,k)=>{
      const t=i/(radii.length-1),angle=turn+k*2.0944+i*.5,r=radii[i];
      return [0,1,2].map(j=>a[j]+axis[j]*t+r*(Math.cos(angle)*u[j]+Math.sin(angle)*w[j]));
    };
    for(let i=0;i+1<radii.length;i++)for(let k=0;k<3;k++){
      const p0=ring(i,k),p1=ring(i,k+1),q0=ring(i+1,k),q1=ring(i+1,k+1);
      if(radii[i]>0)this.triangle(p0,p1,q1,colors[i],colors[i],colors[i+1],centre,bend);
      if(radii[i+1]>0)this.triangle(p0,q1,q0,colors[i],colors[i+1],colors[i+1],centre,bend);
    }
  }
  geometry(){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.position,3));
    g.setAttribute('normal',new T.Float32BufferAttribute(this.normal,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.color,3));
    g.computeBoundingSphere();return g;
  }
}

const scale=(c,f)=>c.map(v=>v*f);
const mixColor=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
// Light lost in the lower and inner part of a clump.
const shade=(y,height,r=0,radius=1)=>(.42+.58*Math.min(1,Math.max(0,y/height))**.8)*(.8+.2*Math.min(1,r/radius));

// A leaf or grass blade rising from base along an azimuth, bending over by droop.
function bladePoints(base,azimuth,elevation,length,droop,segments){
  const ca=Math.cos(azimuth),sa=Math.sin(azimuth),points=[];
  for(let i=0;i<=segments;i++){
    const s=i/segments,h=length*(s*Math.cos(elevation)+.5*droop*s*s),v=length*(s*Math.sin(elevation)-.6*droop*s*s);
    points.push([base[0]+ca*h,base[1]+v,base[2]+sa*h]);
  }
  return points;
}

// Lavender, catmint and salvia share a build: a mound of narrow grey-green leaves and
// thin stems that end in flower spikes.
function spikePlant(random,o){
  const plant=new PlantBuilder(),centre=[0,o.height*.25,0];
  for(let i=0;i<o.leaves;i++){
    const r=o.radius*.35*Math.sqrt(random()),a=random()*Math.PI*2,base=[r*Math.cos(a),.01+random()*.04,r*Math.sin(a)];
    const elevation=.35+random()*1.0,length=o.leafLength*(.7+.6*random());
    const points=bladePoints(base,a+(random()-.5)*.8,elevation,length,.3,2);
    const colour=o.leaf.map(v=>v*(.8+.4*random()));
    plant.ribbon(points,[o.leafWidth,o.leafWidth*.8,0],points.map(p=>scale(colour,shade(p[1],o.height*.5,Math.hypot(p[0],p[2]),o.radius*.7))),centre,null,.65);
  }
  for(let i=0;i<o.spikes;i++){
    const r=o.radius*.45*Math.sqrt(random()),a=random()*Math.PI*2;
    const base=[r*.5*Math.cos(a),o.height*.15,r*.5*Math.sin(a)];
    const lean=o.lean*(.25+.75*r/(o.radius*.45))*(.6+.6*random()),top=o.height*(.78+.24*random());
    const tip=[base[0]+Math.cos(a)*Math.sin(lean)*top,top,base[2]+Math.sin(a)*Math.sin(lean)*top];
    const d=[tip[0]-base[0],tip[1]-base[1],tip[2]-base[2]],l=Math.hypot(...d),u=d.map(v=>v/l);
    const spike=o.spikeLength*(.75+.5*random()),start=tip.map((v,k)=>v-u[k]*spike);
    const stem=scale(o.stem,.8+.3*random());
    plant.ribbon([base,start],[o.stemWidth,o.stemWidth*.6],[scale(stem,.55),stem],centre,null,.4);
    const flower=mixColor(o.flower,o.flowerLight,random()*.5);
    plant.spindle(start,tip.map((v,k)=>v+u[k]*.005),[0,o.spikeWidth*.8,o.spikeWidth,o.spikeWidth*.7,0],
      [scale(flower,.6),scale(flower,.85),flower,mixColor(flower,o.flowerLight,.6),o.flowerLight],centre,random()*6,.45);
  }
  return plant.geometry();
}

const LAVENDER={height:.6,radius:.36,leaves:150,leafLength:.2,leafWidth:.013,spikes:64,lean:.42,spikeLength:.075,spikeWidth:.0095,stemWidth:.0035,
  leaf:[.16,.20,.13],stem:[.12,.15,.08],flower:[.15,.085,.40],flowerLight:[.30,.21,.62]};
const CATMINT={height:.4,radius:.4,leaves:150,leafLength:.13,leafWidth:.016,spikes:52,lean:.75,spikeLength:.07,spikeWidth:.008,stemWidth:.003,
  leaf:[.10,.15,.075],stem:[.10,.14,.07],flower:[.22,.22,.55],flowerLight:[.38,.38,.72]};
const SALVIA={height:.48,radius:.24,leaves:60,leafLength:.13,leafWidth:.026,spikes:30,lean:.22,spikeLength:.13,spikeWidth:.0085,stemWidth:.004,
  leaf:[.045,.085,.03],stem:[.06,.06,.08],flower:[.07,.03,.28],flowerLight:[.17,.08,.45]};

// Coneflower: a rosette of dark leaves and stems with drooping pink petals around an
// orange-brown cone.
function coneflower(random,{petal=[.52,.11,.24],petalLight=[.72,.24,.40],height=.78}={}){
  const plant=new PlantBuilder(),centre=[0,.15,0],leaf=[.035,.07,.022];
  for(let i=0;i<8;i++){
    const a=i*.785+random()*.5,points=bladePoints([0,.01,0],a,.5+random()*.4,.18+.08*random(),.4,3);
    plant.ribbon(points,[.012,.034,.024,0],points.map(p=>scale(leaf,shade(p[1],.2,Math.hypot(p[0],p[2]),.2))),centre,null,.55);
  }
  const heads=5+Math.floor(random()*4);
  for(let i=0;i<heads;i++){
    const a=random()*Math.PI*2,lean=.08+random()*.28,top=height*(.72+.3*random());
    const tip=[Math.cos(a)*Math.sin(lean)*top,top,Math.sin(a)*Math.sin(lean)*top];
    const mid=[tip[0]*.45,top*.5,tip[2]*.45];
    plant.ribbon([[0,.02,0],mid,tip],[.006,.005,.004],[scale(leaf,.6),scale(leaf,1.1),scale(leaf,1.2)],centre,null,.3);
    // One leaf part way up the stem.
    const leafBase=[mid[0],mid[1]*.8,mid[2]],leafPoints=bladePoints(leafBase,a+1.6+random(),.3,.1,.3,2);
    plant.ribbon(leafPoints,[.01,.018,0],leafPoints.map(()=>scale(leaf,1.1)),centre,null,.5);
    // The cone and the petals around it, facing up and a little out.
    const cone=[.17,.055,.012],coneTop=[.26,.10,.02],turn=random()*6;
    const ring=Array.from({length:5},(_,k)=>{const b=turn+k*1.2566;return [tip[0]+.013*Math.cos(b),tip[1],tip[2]+.013*Math.sin(b)];});
    const apex=[tip[0],tip[1]+.022,tip[2]];
    for(let k=0;k<5;k++)plant.triangle(ring[k],ring[(k+1)%5],apex,cone,cone,coneTop,tip,.3);
    const tint=mixColor(petal,petalLight,random()*.5),petals=11+Math.floor(random()*3);
    for(let k=0;k<petals;k++){
      const b=turn+k*Math.PI*2/petals+random()*.2,cb=Math.cos(b),sb=Math.sin(b),droop=.25+random()*.3;
      const points=[.011,.03,.05].map((r,j)=>[tip[0]+cb*r,tip[1]-.004-droop*(r-.011)*(j?1.2:0),tip[2]+sb*r]);
      plant.ribbon(points,[.007,.012,.006],[scale(tint,.75),tint,mixColor(tint,petalLight,.5)],tip,null,.35);
    }
  }
  return plant.geometry();
}

// Hardy geranium: a low mound of broad lobed leaves with small violet-blue flowers, to
// fill the ground between the taller plants.
function geranium(random,{flower=[.20,.17,.55],flowerLight=[.36,.32,.72]}={}){
  const plant=new PlantBuilder(),centre=[0,.08,0],leaf=[.05,.10,.03];
  for(let i=0;i<70;i++){
    const r=.12*Math.sqrt(random()),a=random()*Math.PI*2,base=[r*Math.cos(a),.01,r*Math.sin(a)];
    const points=bladePoints(base,a,.5+random()*.7,.12+.08*random(),.5,2);
    const colour=leaf.map(v=>v*(.8+.45*random()));
    plant.ribbon(points,[.006,.055,.0],points.map(p=>scale(colour,shade(p[1],.18,Math.hypot(p[0],p[2]),.2))),centre,null,.7);
  }
  for(let i=0;i<26;i++){
    const r=.2*Math.sqrt(random()),a=random()*Math.PI*2,y=.13+.08*random()*(1-r/.2);
    const c=[r*Math.cos(a),y,r*Math.sin(a)],tint=mixColor(flower,flowerLight,random()*.6),turn=random()*6;
    const rim=Array.from({length:5},(_,k)=>{const b=turn+k*1.2566;return [c[0]+.016*Math.cos(b),c[1]+.004*Math.sin(3*b),c[2]+.016*Math.sin(b)];});
    for(let k=0;k<5;k++)plant.triangle(c,rim[k],rim[(k+1)%5],scale(tint,.8),tint,tint,[c[0],c[1]-.1,c[2]],.6);
  }
  return plant.geometry();
}

// Ornamental grasses: arching leaves and upright (feather reed grass) or arching
// (fountain grass) flower stems with soft plumes.
function grass(random,o){
  const plant=new PlantBuilder(),centre=[0,o.height*.2,0];
  for(let i=0;i<o.blades;i++){
    const r=.06*Math.sqrt(random()),a=random()*Math.PI*2,base=[r*Math.cos(a),0,r*Math.sin(a)];
    const elevation=o.elevation[0]+random()*(o.elevation[1]-o.elevation[0]),length=o.leafLength*(.7+.5*random());
    const points=bladePoints(base,a,elevation,length,o.droop*(.7+.6*random()),4);
    const colour=mixColor(o.leaf,o.leafDry,random()*.6);
    plant.ribbon(points,[o.leafWidth,o.leafWidth*.9,o.leafWidth*.7,o.leafWidth*.4,0],
      points.map((p,j)=>scale(mixColor(colour,o.leafDry,j/8),shade(p[1],o.leafLength*.6,Math.hypot(p[0],p[2]),o.leafLength*.4))),centre,null,.55);
  }
  for(let i=0;i<o.plumes;i++){
    const a=random()*Math.PI*2,r=.05*Math.sqrt(random()),base=[r*Math.cos(a),.02,r*Math.sin(a)];
    const elevation=o.plumeElevation[0]+random()*(o.plumeElevation[1]-o.plumeElevation[0]);
    const points=bladePoints(base,a,elevation,o.plumeHeight*(.85+.25*random()),o.plumeDroop,3);
    const tip=points[3],before=points[2],d=tip.map((v,k)=>v-before[k]),l=Math.hypot(...d),u=d.map(v=>v/l);
    const start=tip.map((v,k)=>v-u[k]*o.plumeLength);
    plant.ribbon([...points.slice(0,3),start],[.004,.0035,.003,.0025],points.map(()=>o.stem),centre,null,.35);
    const tint=mixColor(o.plume,o.plumeLight,random()*.6);
    plant.spindle(start,tip.map((v,k)=>v+u[k]*.01),[0,o.plumeWidth*.8,o.plumeWidth,o.plumeWidth*.75,0],
      [scale(tint,.7),tint,tint,mixColor(tint,o.plumeLight,.5),o.plumeLight],centre,random()*6,.4);
  }
  return plant.geometry();
}
const FEATHER_REED={height:1.25,blades:46,leafLength:.62,leafWidth:.011,elevation:[1.05,1.45],droop:.35,leaf:[.07,.12,.035],leafDry:[.22,.21,.07],
  plumes:30,plumeHeight:1.22,plumeElevation:[1.42,1.55],plumeDroop:.02,plumeLength:.24,plumeWidth:.011,stem:[.24,.21,.09],plume:[.36,.27,.12],plumeLight:[.55,.44,.22]};
const FOUNTAIN={height:.6,blades:80,leafLength:.48,leafWidth:.008,elevation:[.75,1.35],droop:.95,leaf:[.07,.12,.035],leafDry:[.17,.19,.07],
  plumes:30,plumeHeight:.62,plumeElevation:[.95,1.35],plumeDroop:.6,plumeLength:.12,plumeWidth:.012,stem:[.2,.2,.1],plume:[.30,.24,.18],plumeLight:[.46,.38,.30]};

// Box ball: a lumpy dense sphere sprinkled with small lighter leaves.
function boxBall(random,radius=.28){
  const plant=new PlantBuilder(),sphere=new T.IcosahedronGeometry(1,3),p=sphere.attributes.position;
  const centre=[0,radius*.85,0],dark=[.022,.05,.014],light=[.06,.105,.03];
  const lump=(x,y,z)=>1+.07*(noise(x*2.3+5,z*2.3+y*1.7,3)-.5)+.05*(noise(x*6+1,y*6+z*3,7)-.5);
  const point=i=>{
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),l=lump(x,y,z);
    return [x*radius*l,Math.max(.01,(y*.88+.92)*radius*l),z*radius*l];
  };
  for(let i=0;i<p.count;i+=3){
    const a=point(i),b=point(i+1),c=point(i+2);
    // Colour by place, so neighbouring triangles share it at their corners: no facets.
    const colour=q=>scale(mixColor(dark,light,.7*noise(q[0]*40,q[2]*40+q[1]*33,11)),.55+.45*Math.min(1,q[1]/(radius*1.2)));
    plant.triangle(a,b,c,colour(a),colour(b),colour(c),centre,1);
  }
  for(let i=0;i<700;i++){
    const u=random()*2-1,a=random()*Math.PI*2,s=Math.sqrt(1-u*u),dir=[s*Math.cos(a),u,s*Math.sin(a)];
    const l=lump(...dir)*1.02,c=[dir[0]*radius*l,Math.max(.01,(dir[1]*.88+.92)*radius*l),dir[2]*radius*l];
    const t=random()*6,size=.014,tangent=[Math.cos(t)*dir[1],Math.sin(t)*.7,-Math.cos(t)*dir[0]];
    const tip=c.map((v,k)=>v+tangent[k]*size+dir[k]*.006),left=c.map((v,k)=>v+dir[k]*.004+(k===1?size*.5:0));
    const colour=scale(mixColor(dark,light,.5+random()*.5),.6+.4*Math.min(1,c[1]/(radius*1.2)));
    plant.triangle(c,tip,left,colour,colour,colour,centre,.8);
  }
  sphere.dispose();
  return plant.geometry();
}

// Kinds, the space each needs (radius, m) and how far it may lean over a bed's edge.
const KINDS={
  lavender:{build:random=>spikePlant(random,LAVENDER),radius:.3,variants:4},
  catmint:{build:random=>spikePlant(random,CATMINT),radius:.32,variants:3},
  salvia:{build:random=>spikePlant(random,SALVIA),radius:.21,variants:3},
  coneflower:{build:random=>coneflower(random),radius:.22,variants:4},
  geranium:{build:random=>geranium(random),radius:.24,variants:3},
  featherReed:{build:random=>grass(random,FEATHER_REED),radius:.26,variants:3},
  fountainGrass:{build:random=>grass(random,FOUNTAIN),radius:.34,variants:3},
  boxBall:{build:random=>boxBall(random),radius:.3,variants:2}
};

// Shared lighting for the plants: the baked occlusion is in the vertex colours, normals keep
// their outward lean on both sides of a leaf, thin parts let the sun through (yellow-green
// for leaves), and the sun's shadow map is read with one bilinear tap as for grass blades.
function plantMaterial(){
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.82,side:T.DoubleSide});
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=cheapBladeShadow(shader.fragmentShader)
      .replace('#include <normal_fragment_begin>',T.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;',''))
      .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
          float plantThrough=saturate(-dot(geometryNormal,directLight.direction));
          reflectedLight.directDiffuse+=plantThrough*directLight.color*BRDF_Lambert(material.diffuseColor)*vec3(.62,.66,.42);
        #endif`);
  };
  material.customProgramCacheKey=()=>'garden-bed-plant';
  return material;
}

function inside(polygon,x,z){
  let result=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const [xi,zi]=polygon[i],[xj,zj]=polygon[j];
    if((zi>z)!==(zj>z)&&x<(xj-xi)*(z-zi)/(zj-zi)+xi)result=!result;
  }
  return result;
}
function edgeDistance(polygon,x,z){
  let best=Infinity;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const [ax,az]=polygon[j],[bx,bz]=polygon[i],dx=bx-ax,dz=bz-az;
    const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)));
    best=Math.min(best,Math.hypot(ax+dx*t-x,az+dz*t-z));
  }
  return best;
}

// Plants a bed: darts thrown at random, each place takes the kind that suits its depth
// (distance from the bed's front, as the general view sees it) best, varied by slow noise
// so kinds grow in drifts; a kind keeps its spacing from its neighbours.
// depth(x,z): metres from the front; kinds: [kind, from, to, weight] by depth.
function plantBed(placed,{polygon,depth,kinds,seed,allow=()=>true,margin=.1,tries=4000,spacing=.62,fixed=[]}){
  const random0=generator(seed+1);
  for(const [kind,x,z] of fixed)placed.push({kind,x,z,radius:KINDS[kind].radius,turn:random0()*6.28,variant:Math.floor(random0()*KINDS[kind].variants),tint:.95+.1*random0()});
  const random=generator(seed),xs=polygon.map(p=>p[0]),zs=polygon.map(p=>p[1]);
  const [x0,x1,z0,z1]=[Math.min(...xs),Math.max(...xs),Math.min(...zs),Math.max(...zs)];
  for(let n=0;n<tries;n++){
    const x=x0+random()*(x1-x0),z=z0+random()*(z1-z0);
    if(!inside(polygon,x,z)||!allow(x,z))continue;
    const d=depth(x,z);let best=null,score=0;
    kinds.forEach(([kind,from,to,weight],k)=>{
      if(d<from||d>to)return;
      const s=weight*(.25+noise(x*1.3,z*1.3,seed+k*13))**2*(.85+.3*random());
      if(s>score){score=s;best=kind;}
    });
    if(!best)continue;
    const radius=KINDS[best].radius*(.85+.3*random());
    if(edgeDistance(polygon,x,z)<radius*.55+margin)continue;
    if(placed.some(p=>Math.hypot(p.x-x,p.z-z)<(p.radius+radius)*spacing))continue;
    placed.push({kind:best,x,z,radius,turn:random()*Math.PI*2,variant:Math.floor(random()*KINDS[best].variants),tint:.88+.24*random()});
  }
}

// Beds in the lawn: a dark leaf-litter mulch flush with the turf, with a short side down
// to it, so no lawn shows through at the edges.
function mulchBed(polygon,material){
  const shape=new T.Shape(polygon.map(([x,z])=>new T.Vector2(x,-z)));
  const top=new T.ShapeGeometry(shape);top.rotateX(-Math.PI/2);
  const positions=[...top.attributes.position.array],indices=[...top.index.array],count=positions.length/3;
  for(let i=0;i<count;i++)positions[3*i+1]=.004;
  // The side: each edge goes down 3 cm.
  polygon.forEach(([x,z],i)=>{
    const [nx,nz]=polygon[(i+1)%polygon.length],v=positions.length/3;
    positions.push(x,.004,z,nx,.004,nz,x,-.03,z,nx,-.03,nz);indices.push(v,v+2,v+1,v+1,v+2,v+3);
  });
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(positions.flatMap((v,i)=>i%3===0?[(v+80)/160]:i%3===2?[(80-v)/160]:[]),2));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  top.dispose();
  const mesh=new T.Mesh(geometry,material);mesh.receiveShadow=true;mesh.name='Bed mulch';
  return mesh;
}

// The beds (x, z in metres; the house's front faces +z):
// - the notch between the front steps and the garage, back to the house wall;
// - a border along the lawn side of the walk, from the front path to its far end;
// - two drifts in the kerbside meadow: its front end (by the drive and the open end) and
//   a low band near its back, both out of the kerb view's sight; the middle stays grass.
const PATH_KERB=x=>1.035-.0978*(x-3.97);                 // back kerb of the path to the drive (kerbRuns 10)
const WALK_KERB=z=>2.012+.0938*(z-1.26);                 // lawn-side kerb of the walk (kerbRuns 2)
const FRONT_KERB=x=>1.23+.098*(1.98-x);                  // front kerb of the path along the house (kerbRuns 0)
const NOTCH=[[4.58,-2.22],[6.86,-2.22],[6.86,PATH_KERB(6.86)-.03],[3.97,PATH_KERB(3.97)-.03],[3.97,-.42],[4.58,-.42]];
const WALK_BED=(()=>{
  const inner=[],outer=[];
  for(let i=0;i<=24;i++){
    const z=FRONT_KERB(1.6)+.04+i*(9.55-FRONT_KERB(1.6)-.04)/24;
    const width=1.3+.22*Math.sin(z*.9+1.3)+.1*Math.sin(z*2.3);
    inner.push([WALK_KERB(z)-.03,z]);outer.push([WALK_KERB(z)-width,Math.max(z,FRONT_KERB(WALK_KERB(z)-width)+.04)]);
  }
  // Round off the far end.
  const end=inner[24],last=outer[24];
  return [...inner,[(end[0]+last[0])/2,end[1]+.25],...outer.reverse()];
})();

export function createGardenBeds({mulchTexture=null}={}){
  const placed=[],meadowPlaced=[];
  plantBed(placed,{polygon:NOTCH,seed:4021,depth:(x,z)=>PATH_KERB(x)-z,kinds:[
    ['lavender',0,.75,1],['catmint',0,.7,.7],['coneflower',.5,1.8,1],['salvia',.4,1.5,.8],['fountainGrass',.6,1.7,.7],
    ['featherReed',1.5,3.2,1.2],['geranium',0,1.4,.45]],fixed:[['boxBall',6.42,.3],['boxBall',6.45,-1.8]]});
  plantBed(placed,{polygon:WALK_BED,seed:7310,depth:(x,z)=>WALK_KERB(z)-x,kinds:[
    ['lavender',0,.6,1.1],['catmint',0,.55,.6],['salvia',.35,1,.8],['coneflower',.4,1.1,1],['fountainGrass',.5,1.2,.7],
    ['featherReed',.85,1.7,1],['geranium',0,.9,.45]],fixed:[['boxBall',1.55,1.95]]});
  // The meadow's open end is at z 10.07; its drive-side kerb runs from (8.80, 10.07) to (8.00, 1.82).
  const MEADOW=[[4.12,2.32],[7.93,1.97],[8.72,10.0],[4.85,10.0]];
  const driveKerb=z=>8.796-.0937*(10.07-z);
  plantBed(meadowPlaced,{polygon:MEADOW,seed:2203,margin:.04,
    allow:(x,z)=>z>7.25+.55*noise(x*.9,3.1,5),
    depth:(x,z)=>Math.min(driveKerb(z)-x,10.07-z),kinds:[
      ['lavender',0,.55,1.2],['catmint',0,.5,.6],['coneflower',.35,1.3,1],['salvia',.3,1.2,.8],
      ['fountainGrass',.9,2.6,.9],['lavender',1.3,4,.5],['coneflower',1.3,4,.6]]});
  plantBed(meadowPlaced,{polygon:MEADOW,seed:991,margin:.04,
    allow:(x,z)=>z>2.95+.25*noise(x*1.4,1.7,9)&&z<3.85+.35*noise(x*1.1,6.2,4),
    depth:(x,z)=>4.1-z,kinds:[['lavender',0,.6,1],['catmint',0,.7,.8],['salvia',.4,1.3,.7],['coneflower',.5,1.3,.8]]});
  // A curved border behind the mown strip. Leave the sightline along the kerb
  // open, with seed heads behind the lower pink flowers and catmint.
  plantBed(meadowPlaced,{polygon:MEADOW,seed:6215,margin:.12,spacing:.72,
    allow:(x,z)=>z>4.1&&z<7.7&&x<6.45+.35*Math.sin(2.4*z)&&Math.hypot(x-5.16,z-4.85)>.32,
    depth:(x,z)=>6.45+.35*Math.sin(2.4*z)-x,kinds:[
      ['catmint',0,.32,1],['geranium',0,.36,.8],['coneflower',.22,.84,1.15],
      ['fountainGrass',.5,1.2,.9],['featherReed',.85,2.4,1.2]]});

  const material=plantMaterial(),group=new T.Group(),meadowGroup=new T.Group();
  const geometries=Object.fromEntries(Object.entries(KINDS).map(([kind,{build,variants}],k)=>
    [kind,Array.from({length:variants},(_,v)=>build(generator(1000+97*k+v)))]));
  const obj=new T.Object3D(),colour=new T.Color();
  function addInstances(list,target){
    for(const [kind,variants] of Object.entries(geometries))variants.forEach((geometry,v)=>{
      const items=list.filter(p=>p.kind===kind&&p.variant===v);if(!items.length)return;
      const mesh=new T.InstancedMesh(geometry,material,items.length);
      items.forEach((p,i)=>{
        const size=p.radius/KINDS[kind].radius;
        obj.position.set(p.x,0,p.z);obj.rotation.set(0,p.turn,0);obj.scale.set(size,.9+.2*size*size,size);obj.updateMatrix();
        mesh.setMatrixAt(i,obj.matrix);mesh.setColorAt(i,colour.setScalar(p.tint));
      });
      mesh.castShadow=mesh.receiveShadow=true;mesh.computeBoundingSphere();mesh.name='Bed plants: '+kind;
      target.add(mesh);
    });
  }
  addInstances(placed,group);addInstances(meadowPlaced,meadowGroup);
  const mulch=new T.MeshStandardMaterial({color:0x4a3c33,map:mulchTexture,roughness:1});
  group.add(mulchBed(NOTCH,mulch),mulchBed(WALK_BED,mulch));
  group.name='Flower beds';meadowGroup.name='Meadow flower drifts';
  const beds=[NOTCH,WALK_BED];
  return {group,meadowGroup,mulchMaterial:mulch,plantMaterial:material,
    // Lawn blades stay out of the beds.
    contains:(x,z)=>beds.some(bed=>inside(bed,x,z)),
    counts:{beds:placed.length,meadow:meadowPlaced.length,triangles:[...placed,...meadowPlaced].reduce((n,p)=>n+geometries[p.kind][p.variant].attributes.position.count/3,0)}};
}
