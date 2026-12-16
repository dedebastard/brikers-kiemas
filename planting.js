import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

function generator(seed) {
  return () => ((seed = (Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
}

// The bed is bounded by three kerb runs (test-house-layout.json kerbRuns 3, 5 and 19,
// as start x, start z and direction) and an open lawn edge at the far end. Listed
// in order around the bed, so the inside always lies to the same side of each line.
const bedEdges=[
  [4.051206933930069,2.2241051202821716,1.4772019764337676],
  [4.787694800000001,10.07005205,0],
  [8.796239280132818,10.070051223704343,-1.6643906755470965],
  [7.991952745176397,1.8240612486132066,3.0479983603183105]
];
const KERB_SIDES=[true,false,true,true];

// Bed edges moved inwards by their own distances; (dz, -dx) points into the bed.
function bedLines(insets){
  return bedEdges.map(([x,z,angle],i)=>{
    const dx=Math.cos(angle),dz=Math.sin(angle);
    return {x:x+dz*insets[i],z:z-dx*insets[i],dx,dz};
  });
}
function bedCorners(insets){
  const lines=bedLines(insets);
  return lines.map((a,i)=>{
    const b=lines[(i+3)%4],det=a.dx*b.dz-a.dz*b.dx;
    const t=((b.x-a.x)*b.dz-(b.z-a.z)*b.dx)/det;
    return [a.x+a.dx*t,a.z+a.dz*t];
  });
}
// Grass grows up to the kerb's inner face; the open edge keeps a narrow margin.
const OPEN_EDGE=.013;
const bladeInsets=kerbDepth=>KERB_SIDES.map(kerb=>kerb?kerbDepth/2+.004:OPEN_EDGE+.012);

// Slow patches across the bed: some ground richer and greener, some drier and paler.
function patch(x,z){
  return .55*Math.sin(1.9*x+.7*z+.4)*Math.sin(1.3*z-.5*x+1.7)+.45*Math.sin(3.7*x-2.9*z+2.2)*Math.sin(2.3*x+3.1*z);
}

// Dense blades shade each other: little sun or sky reaches the lower half.
// The shadow map is far too coarse for blades, so darken the light with depth.
// Blades are thin: sun on the far side shines through them, yellow-green.
function bladeLight(fragmentShader){
  return 'varying float meadowHeight;\n'+fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
        float meadowThrough=saturate(-dot(geometryNormal,directLight.direction));
        reflectedLight.directDiffuse+=meadowThrough*directLight.color*BRDF_Lambert(material.diffuseColor)*vec3(.62,.66,.30);
      #endif
      float meadowShade=mix(.56,1.0,smoothstep(.05,.86,meadowHeight));
      reflectedLight.directDiffuse*=meadowShade;reflectedLight.directSpecular*=meadowShade;
      reflectedLight.indirectDiffuse*=meadowShade;reflectedLight.indirectSpecular*=meadowShade;`);
}

// A blade is a few pixels wide: one bilinear lookup of the sun's shadow map is enough
// for it, where the ground pays for the soft penumbra (realistic-light.js).
export function cheapBladeShadow(fragmentShader){
  return fragmentShader.replace('#include <shadowmap_pars_fragment>',`#include <shadowmap_pars_fragment>
    #ifdef USE_SHADOWMAP
      float bladeShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
        shadowCoord.xyz /= shadowCoord.w;
        shadowCoord.z += shadowBias;
        if ( shadowCoord.x < 0.0 || shadowCoord.x > 1.0 || shadowCoord.y < 0.0 || shadowCoord.y > 1.0 || shadowCoord.z > 1.0 ) return 1.0;
        vec2 texel = 1.0 / shadowMapSize, p = shadowCoord.xy * shadowMapSize - 0.5, f = fract( p );
        vec2 base = ( floor( p ) + 0.5 ) * texel;
        float lit = mix(
          mix( texture2DCompare( shadowMap, base, shadowCoord.z ), texture2DCompare( shadowMap, base + vec2( texel.x, 0.0 ), shadowCoord.z ), f.x ),
          mix( texture2DCompare( shadowMap, base + vec2( 0.0, texel.y ), shadowCoord.z ), texture2DCompare( shadowMap, base + texel, shadowCoord.z ), f.x ),
          f.y );
        return mix( 1.0, lit, shadowIntensity );
      }
      #define getShadow bladeShadow
    #endif`);
}

// Blades spread over a few centimetres and two short ones fill the lower layer,
// so neighbouring clumps overlap and the ground shows only in small gaps.
// The three tall blades bend; the two short ones are single triangles (11 triangles
// a clump, a quarter fewer than five bent blades).
const CLUMP_BASES=[[0,0],[.3,.12],[-.26,.2],[.1,-.31],[-.3,-.16]];
// Blade colours from base to tip; a lighter base keeps a single-triangle blade as bright
// on average as a bent one. Each clump is tinted by one of the shades, and drier where
// the slow patches are pale.
const MEADOW_BLADE={base:[.39,.45,.26],middle:[.83,.92,.65],tip:[1,.97,.73],spike:[.5,.58,.34]};
const MEADOW_SHADES=[0x61863c,0x6d9346,0x7b9d44,0x91aa52,0x557c3a,0x8c9f53],MEADOW_DRY=0xadac6d;
// flat: all five blades single triangles (5 triangles), for clumps only seen from afar.
function createClump({base,middle,tip,spike:spikeBase}=MEADOW_BLADE,flat=false){
  const blade=new T.BufferGeometry();
  blade.setAttribute('position',new T.Float32BufferAttribute([-.037,0,0,.037,0,0,-.023,.55,.085,.023,.55,.085,.012,1,.25],3));
  blade.setAttribute('color',new T.Float32BufferAttribute([...base,...base,...middle,...middle,...tip],3));
  blade.setIndex([0,1,2,1,3,2,2,3,4]);blade.computeVertexNormals();
  const spike=new T.BufferGeometry();
  spike.setAttribute('position',new T.Float32BufferAttribute([-.037,0,0,.037,0,0,.012,1,.25],3));
  spike.setAttribute('color',new T.Float32BufferAttribute([...spikeBase,...spikeBase,...tip],3));
  spike.setIndex([0,1,2]);spike.computeVertexNormals();
  const tall=flat?spike:blade;
  const clumpParts=[tall.clone(),tall.clone().scale(.83,.86,.83).rotateY(2.14),
    tall.clone().scale(.74,.75,.74).rotateY(4.16),
    spike.clone().scale(.9,.5,.9).rotateY(1.05),
    spike.clone().scale(.85,.44,.85).rotateY(3.3)];
  clumpParts.forEach((g,i)=>{if(i)g.translate(CLUMP_BASES[i][0],0,CLUMP_BASES[i][1]);});
  const clump=mergeGeometries(clumpParts);clumpParts.forEach(g=>g.dispose());blade.dispose();spike.dispose();
  return clump;
}

export function createMeadow(groundTexture=null) {
  const group=new T.Group();
  // The soil runs on under the kerbs (to their centre lines), so no gap opens at the
  // kerb face whatever kerb is chosen; the kerb body hides the rest. A short side
  // closes the open edge down to the lawn.
  const soilCorners=bedCorners(KERB_SIDES.map(kerb=>kerb?0:OPEN_EDGE));
  const [, back0, back1]=soilCorners;
  const soilGeometry=new T.BufferGeometry();
  const soilPoints=[...soilCorners.map(([x,z])=>[x,0,z]),
    [back0[0],0,back0[1]],[back1[0],0,back1[1]],[back0[0],-.2,back0[1]],[back1[0],-.2,back1[1]]];
  soilGeometry.setAttribute('position',new T.Float32BufferAttribute(soilPoints.flat(),3));
  soilGeometry.setAttribute('uv',new T.Float32BufferAttribute(soilPoints.flatMap(([x,y,z])=>[(x+80)/160,(80-z+y)/160]),2));
  soilGeometry.setIndex([0,1,2,0,2,3,4,6,7,4,7,5]);soilGeometry.computeVertexNormals();
  // Under tall grass the ground is old blades and thatch, not bare earth.
  const soil=new T.Mesh(soilGeometry,new T.MeshStandardMaterial({color:groundTexture?0x34422a:0x2b241d,map:groundTexture,roughness:1,side:T.DoubleSide}));
  soil.receiveShadow=true;group.add(soil);
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.88,side:T.DoubleSide});
  const time={value:0};
  material.onBeforeCompile=shader=>{
    shader.uniforms.meadowTime=time;
    shader.vertexShader='uniform float meadowTime;\nvarying float meadowHeight;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      meadowHeight=position.y;
      float phase=dot(instanceMatrix[3].xz,vec2(.9,.45));
      transformed.x+=.085*position.y*position.y*(sin(meadowTime*1.6+phase)-sin(phase));`);
    shader.fragmentShader=bladeLight(cheapBladeShadow(shader.fragmentShader));
  };
  material.customProgramCacheKey=()=>'meadow-blade-shade-through';
  const clump=createClump();
  const grass=new T.InstancedMesh(clump,material,24576);
  const obj=new T.Object3D(),color=new T.Color(),dry=new T.Color(MEADOW_DRY),shades=MEADOW_SHADES;
  // Same seed every time: changing the kerb only moves the blades along the edges.
  function placeBlades(kerbDepth){
    const random=generator(53721),insets=bladeInsets(kerbDepth),lines=bedLines(insets),[a,b,c,d]=bedCorners(insets);
    for(let i=0;i<grass.count;i++){
      const u=random(),v=random();
      let x=(1-v)*(a[0]+u*(b[0]-a[0]))+v*(d[0]+u*(c[0]-d[0]));
      let z=(1-v)*(a[1]+u*(b[1]-a[1]))+v*(d[1]+u*(c[1]-d[1]));
      const p=patch(x,z),angle=random()*Math.PI*2,cos=Math.cos(angle),sin=Math.sin(angle);
      const h=(.047+random()*.049)*(1+.13*p),sx=h*(.9+random()*.7);
      // Keep every blade of the clump out of the kerb: near an edge, step the clump inwards.
      for(const line of lines){
        let reach=.037*sx;
        for(const [ox,oz] of CLUMP_BASES)reach=Math.max(reach,.037*sx-((cos*sx*ox+sin*h*oz)*line.dz-(cos*h*oz-sin*sx*ox)*line.dx));
        const inside=(x-line.x)*line.dz-(z-line.z)*line.dx;
        if(inside<reach){x+=line.dz*(reach-inside);z-=line.dx*(reach-inside);}
      }
      obj.position.set(x,0,z);obj.rotation.y=angle;obj.scale.set(sx,h,h);
      obj.updateMatrix();grass.setMatrixAt(i,obj.matrix);
      color.setHex(shades[Math.floor(random()*shades.length)]).multiplyScalar(.84+random()*.28);
      grass.setColorAt(i,color.lerp(dry,Math.max(0,-p)*.42).multiplyScalar(1+.07*p));
    }
    grass.instanceMatrix.needsUpdate=true;grass.instanceColor.needsUpdate=true;
    grass.computeBoundingSphere();
  }
  placeBlades(.05);
  // Flowers and the trees beyond the drive now shade the meadow as well as the soil.
  grass.receiveShadow=true;grass.name='Meadow blades';group.name='Kerbside meadow';
  group.position.y=.065;group.add(grass);
  // An airy multi-stem tree on the grass island. Keep its roots and lower
  // branches back from both kerbs and away from the entrance walk.
  const island=createTrees([[5.16,4.85,3.55],[5.25,4.8,2.52,.46],[5.06,4.9,2.02,-.35]],524,44);
  island.name='Meadow tree';
  group.add(island);
  let fitted=.05;
  return {group,setTime(seconds){time.value=seconds;},
    fitKerb(kerbDepth){if(Math.abs(kerbDepth-fitted)>1e-6){fitted=kerbDepth;placeBlades(kerbDepth);}}};
}

// The lawn around the house, grown like the kerbside bed: the same clumps, colours and
// heights. The studio has only fixed views, so clumps grow only in the zones where a view
// can see lawn (measured from phone to ultra-wide window shapes; the paving inside a zone
// is skipped) and as densely as the closest view needs: a view looking down steeply sees
// between the blades, a low one sees them overlap. Past ~30 m blades are below a pixel
// and the ground carries the lawn. views: camera positions [x,y,z] of the general view;
// lowViews: those of the kerb view with its target [x,y,z,tx,ty,tz]. It looks along the
// lawn in front of the house and counts only within its widest field of view.
const LAWN_ZONES=[
  [1,8.5,-3,1], // the notch by the garage
  [-17,0,-2.5,1],[-17,3,1,6],[-14,3.5,6,8],[-5,3.5,8,10], // along the terrace, left of the walk
  [11.8,17,6,12] // by the drive, close to the tall-screen view
];
const LAWN_GROUND=-.012;
const LAWN_FADE=[22,32],LAWN_DETAIL=14,LAWN_TILE=2;
export function createLawn({views,lowViews=[],exclude=()=>false,density=1}){
  // Clumps per m2 for a full cover (the bed has 765 where views look down at ~.35);
  // capped where a view looks down steeply from close.
  const COVER=2200,MOST=765,FADE=LAWN_FADE;
  // [x, y, z, horizontal direction x, z]; no direction: the view sees every way.
  const all=[...views.map(([x,y,z])=>[x,y,z,0,0]),...lowViews.map(([x,y,z,tx,,tz])=>{
    const length=Math.hypot(tx-x,tz-z);return [x,y,z,(tx-x)/length,(tz-z)/length];
  })];
  // Within ~50 degrees of the view's direction: cos >= .64.
  const sees=(view,x,z)=>{
    const dx=view[3],dz=view[4];if(dx===0&&dz===0)return true;
    const ox=x-view[0],oz=z-view[2],ahead=ox*dx+oz*dz;
    return ahead>=0&&ahead*ahead>=.4096*(ox*ox+oz*oz);
  };
  function need(x,z){
    let slope=0,near=Infinity;
    for(let i=0;i<all.length;i++){
      if(i>=views.length&&!sees(all[i],x,z))continue;
      const [vx,vy,vz]=all[i],flat=(x-vx)*(x-vx)+(z-vz)*(z-vz);
      slope=Math.max(slope,(vy-LAWN_GROUND)/Math.sqrt(Math.max(flat,.25)));
      if(i<views.length)near=Math.min(near,flat+(vy-LAWN_GROUND)*(vy-LAWN_GROUND));
    }
    const fade=1-T.MathUtils.smoothstep(Math.sqrt(near),FADE[0],FADE[1]);
    return Math.min(MOST,COVER*slope)*fade*density;
  }
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.88,side:T.DoubleSide});
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying float meadowHeight;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n      meadowHeight=position.y;');
    shader.fragmentShader=bladeLight(cheapBladeShadow(shader.fragmentShader));
  };
  material.customProgramCacheKey=()=>'meadow-blade-shade-through:lawn';
  // Past LAWN_DETAIL m from every view a clump is a few pixels tall: flat blades do.
  const clumps=[createClump(),createClump(MEADOW_BLADE,true)];
  const group=new T.Group(),random=generator(90417);
  const color=new T.Color(),dry=new T.Color(MEADOW_DRY),shades=MEADOW_SHADES.map(hex=>new T.Color(hex));
  // One mesh for every tile of up to LAWN_TILE m square, so a view skips the tiles it
  // does not face.
  const tiles=LAWN_ZONES.flatMap(([x0,x1,z0,z1])=>{
    const nx=Math.ceil((x1-x0)/LAWN_TILE-1e-6),nz=Math.ceil((z1-z0)/LAWN_TILE-1e-6),dx=(x1-x0)/nx,dz=(z1-z0)/nz;
    return Array.from({length:nx*nz},(_,i)=>[x0+dx*(i%nx),x0+dx*(i%nx+1),z0+dz*Math.floor(i/nx),z0+dz*(Math.floor(i/nx)+1)]);
  });
  for(const [x0,x1,z0,z1] of tiles){
    // The need changes slowly across a tile: sample at its most, keep in proportion.
    let most=0;
    for(let i=0;i<25;i++)most=Math.max(most,need(x0+(x1-x0)*(i%5)/4,z0+(z1-z0)*Math.floor(i/5)/4));
    most=Math.min(MOST*density,most*1.1);
    const places=[],candidates=Math.round((x1-x0)*(z1-z0)*most);
    for(let i=0;i<candidates;i++){
      const x=x0+random()*(x1-x0),z=z0+random()*(z1-z0),keep=random()*most;
      if(keep<need(x,z)&&!exclude(x,z))places.push(x,z);
    }
    if(!places.length)continue;
    // Nearest clumps first: they hide the ones behind before those are shaded.
    const count=places.length/2,keys=new Float64Array(count);
    for(let i=0;i<count;i++){
      const x=places[2*i],z=places[2*i+1];let key=Infinity;
      for(let v=0;v<views.length;v++){const dx=x-views[v][0],dz=z-views[v][2];key=Math.min(key,dx*dx+dz*dz);}
      keys[i]=key;
    }
    const order=new Uint32Array(count).map((_,i)=>i).sort((a,b)=>keys[a]-keys[b]);
    let closest=Infinity;
    for(const view of all){
      const [vx,vy,vz]=view;
      if(![[x0,z0],[x1,z0],[x0,z1],[x1,z1]].some(([x,z])=>sees(view,x,z)))continue;
      const dx=Math.max(x0-vx,0,vx-x1),dz=Math.max(z0-vz,0,vz-z1);
      closest=Math.min(closest,Math.hypot(dx,vy-LAWN_GROUND,dz));
    }
    const grass=new T.InstancedMesh(clumps[closest>LAWN_DETAIL?1:0],material,count);
    const matrices=grass.instanceMatrix.array,colours=new Float32Array(3*grass.count);
    for(let i=0;i<grass.count;i++){
      const x=places[2*order[i]],z=places[2*order[i]+1],p=patch(x,z);
      const h=(.047+random()*.049)*(1+.13*p),sx=h*(.9+random()*.7),angle=random()*Math.PI*2;
      // Turned about the vertical, scaled (sx, h, h), standing on the ground.
      const cos=Math.cos(angle),sin=Math.sin(angle),m=16*i;
      matrices[m]=sx*cos;matrices[m+2]=-sx*sin;matrices[m+5]=h;matrices[m+8]=h*sin;matrices[m+10]=h*cos;
      matrices[m+12]=x;matrices[m+13]=LAWN_GROUND-.002;matrices[m+14]=z;
      color.copy(shades[Math.floor(random()*shades.length)]).multiplyScalar(.84+random()*.28);
      color.lerp(dry,Math.max(0,-p)*.42).multiplyScalar(1+.07*p).toArray(colours,3*i);
    }
    grass.instanceColor=new T.InstancedBufferAttribute(colours,3);
    grass.computeBoundingSphere();
    // Unlike the bed, the lawn lies in the shadows of the house and garage.
    grass.receiveShadow=true;grass.name='Lawn blades';group.add(grass);
  }
  group.name='Lawn';group.userData.material=material;
  return group;
}

// The lawn's ground: lawn-turf.webp, the dense short grass the blade clumps stand in
// (source/prepare-lawn-turf.py). Where clumps grow it is the dim layer between them, so
// the lit blades carry the colour; past them it is the whole lawn, lighter. Far away the
// tile would repeat in rows, so its mean colour takes over there, with slow mown patches.
// near, far: mean albedo there (linear); mean: the texture's own mean (linear).
export function enableLawnGround(material,views,{mean,near=[.025,.045,.009],far=[.047,.082,.013]}){
  const compile=material.onBeforeCompile,key=material.customProgramCacheKey();
  const uniforms={lawnViews:{value:views.map(v=>new T.Vector3(...v))},
    lawnNear:{value:new T.Vector3(...near.map((v,i)=>v/mean[i]))},
    lawnFar:{value:new T.Vector3(...far.map((v,i)=>v/mean[i]))}};
  material.userData.lawnGround=uniforms;
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer);
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nvarying vec3 vLawnWorld;')
      .replace('#include <project_vertex>','#include <project_vertex>\nvLawnWorld=(modelMatrix*vec4(transformed,1.0)).xyz;');
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>
        varying vec3 vLawnWorld;
        uniform vec3 lawnViews[${views.length}];
        uniform vec3 lawnNear,lawnFar;
        float lawnHash(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
        float lawnNoise(vec2 p){vec2 c=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
          return mix(mix(lawnHash(c),lawnHash(c+vec2(1,0)),f.x),mix(lawnHash(c+vec2(0,1)),lawnHash(c+vec2(1,1)),f.x),f.y);}`)
      .replace('#include <map_fragment>',`#include <map_fragment>
        {
          float lawnDistance=1e4;
          for(int i=0;i<${views.length};i++)lawnDistance=min(lawnDistance,distance(vLawnWorld,lawnViews[i]));
          float lawnCover=1.0-smoothstep(${LAWN_FADE[0].toFixed(1)},${LAWN_FADE[1].toFixed(1)},lawnDistance);
          vec3 lawnTexel=diffuseColor.rgb/max(diffuse,vec3(.001));
          lawnTexel=mix(lawnTexel,vec3(${mean.map(v=>v.toFixed(4)).join(',')}),smoothstep(16.0,40.0,length(vViewPosition)));
          float lawnPatch=lawnNoise(vLawnWorld.xz*.21+vec2(7.3,1.9))*.6+lawnNoise(vLawnWorld.zx*.53)*.4-.5;
          diffuseColor.rgb=lawnTexel*mix(lawnFar,lawnNear,lawnCover)*(1.0+.2*lawnPatch);
        }`);
  };
  material.customProgramCacheKey=()=>key+':lawn-ground';
  return uniforms;
}

export function createGarden() {
  // Keep the original trees and random sequence independent of the two looser
  // crowns beyond the drive. The last two perimeter trees frame the wide view.
  const garden=createTrees([[-16.5,1.2,8.2],[-7.0,-18,9],[15.9,-6.2,7.0],[-1.6,3.7,4.75],[-5,3.9,1.35],[-8,4.5,1.55],[18.7,1.1,1.7],[-23,-3,10.5],[-26,8.5,9]],8517,84);
  garden.name='Perimeter planting';
  // At 30 degrees of elevation, a leaf 5 m high casts its shadow about 8.7 m
  // away. Keep the centre of the drive clear for comparing finishes.
  const verge=createTrees([[1.3,15.65,5.85],[10.45,13.5,5.6]],3476,35);
  verge.name='Driveway trees';
  garden.add(verge);
  // A taller tree behind the walk breaks up the sun on the upper facade.
  const canopy=createTrees([[-3.65,12.8,8.35,0,8.1]],814,28);
  canopy.name='Tall garden tree';
  garden.add(canopy);
  return garden;
}

function createTrees(trees,seed,leavesPerCluster) {
  const random=generator(seed),group=new T.Group(),branches=[],clusters=[];
  const up=new T.Vector3(0,1,0);
  function branch(start,end,r1,r2){
    const direction=end.clone().sub(start);
    const g=new T.CylinderGeometry(r2,r1,direction.length(),7,1);
    const q=new T.Quaternion().setFromUnitVectors(up,direction.normalize());
    g.applyMatrix4(new T.Matrix4().compose(start.clone().lerp(end,.5),q,new T.Vector3(1,1,1)));
    branches.push(g);
  }
  for(const [x,z,h,lean=0,clearStem=0] of trees){
    const base=new T.Vector3(x,clearStem,z),top=base.clone().add(new T.Vector3(.03*h+lean,.77*h,-.02*h));
    if(clearStem)branch(new T.Vector3(x-.6,0,z+.25),base,.031*h,.021*h);
    branch(base,top,.021*h,.006*h);
    for(let j=0;j<19;j++){
      const az=j*2.39996+random()*.42,f=j/19;
      const start=base.clone().lerp(top,.40+f*.58);
      const reach=h*(.14+.18*Math.sin(Math.PI*(f+.09)))*(.76+.33*random());
      const end=start.clone().add(new T.Vector3(reach*Math.cos(az),h*(.08+.09*random()),reach*Math.sin(az)));
      branch(start,end,h*(.010-.004*f),.0025*h);
      for(let k=0;k<4;k++){
        const angle=az+(random()-.5)*2.8;
        const tip=end.clone().add(new T.Vector3(.1*h*Math.cos(angle),(.045+random()*.13)*h,.1*h*Math.sin(angle)));
        branch(end,tip,.003*h,.001*h);clusters.push({tip,r:h*(.082+.03*random()),h});
      }
    }
  }
  const wood=mergeGeometries(branches);branches.forEach(g=>g.dispose());
  const bark=new T.Mesh(wood,new T.MeshStandardMaterial({color:0x504537,roughness:.97}));
  bark.castShadow=bark.receiveShadow=true;group.add(bark);
  const leaf=new T.BufferGeometry();
  leaf.setAttribute('position',new T.Float32BufferAttribute([0,0,-.65,-.36,.07,-.1,0,.15,.12,.36,.04,-.1,.02,0,.70],3));
  leaf.setIndex([0,2,1,0,3,2,1,2,4,2,3,4]);leaf.computeVertexNormals();
  const leaves=new T.InstancedMesh(leaf,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.82}),clusters.length*leavesPerCluster);
  // Light through a leaf comes from the same shadowed sun as the front face.
  leaves.material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
        float throughLeaf=saturate(-dot(geometryNormal,directLight.direction));
        reflectedLight.directDiffuse+=throughLeaf*directLight.color*BRDF_Lambert(material.diffuseColor)*vec3(.46,.59,.22);
      #endif`);
  };
  leaves.material.customProgramCacheKey=()=>'garden-leaf-transmission';
  leaf.setAttribute('color',new T.Float32BufferAttribute([.68,.73,.63,.83,.89,.79,1,1,1,.91,.94,.83,.90,.93,.78],3));
  const m=new T.Object3D(),v=new T.Vector3(),color=new T.Color(),shades=[0x536735,0x667b3d,0x789047,0x89994b,0x596e38];
  let i=0;
  for(const {tip,r,h} of clusters)for(let k=0;k<leavesPerCluster;k++){
    v.set(random()-.5,random()-.5,random()-.5).normalize().multiplyScalar(Math.cbrt(random())*r);
    m.position.copy(tip).add(v);m.rotation.set(random()*2-.8,random()*Math.PI*2,random()*2-1);
    m.scale.setScalar((.015+.017*random())*h);m.updateMatrix();leaves.setMatrixAt(i,m.matrix);
    leaves.setColorAt(i++,color.setHex(shades[Math.floor(random()*shades.length)]).multiplyScalar(.82+random()*.32));
  }
  leaves.castShadow=leaves.receiveShadow=true;group.add(leaves);
  return group;
}
