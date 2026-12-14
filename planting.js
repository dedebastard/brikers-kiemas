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
  const blade=new T.BufferGeometry();
  blade.setAttribute('position',new T.Float32BufferAttribute([-.037,0,0,.037,0,0,-.023,.55,.085,.023,.55,.085,.012,1,.25],3));
  blade.setAttribute('color',new T.Float32BufferAttribute([.39,.45,.26,.39,.45,.26,.83,.92,.65,.83,.92,.65,1,.97,.73],3));
  blade.setIndex([0,1,2,1,3,2,2,3,4]);blade.computeVertexNormals();
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.88,side:T.DoubleSide});
  const time={value:0};
  material.onBeforeCompile=shader=>{
    shader.uniforms.meadowTime=time;
    shader.vertexShader='uniform float meadowTime;\nvarying float meadowHeight;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      meadowHeight=position.y;
      float phase=dot(instanceMatrix[3].xz,vec2(.9,.45));
      transformed.x+=.085*position.y*position.y*(sin(meadowTime*1.6+phase)-sin(phase));`);
    // Dense blades shade each other: little sun or sky reaches the lower half.
    // The shadow map is far too coarse for blades, so darken the light with depth.
    // Blades are thin: sun on the far side shines through them, yellow-green.
    shader.fragmentShader='varying float meadowHeight;\n'+shader.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
        float meadowThrough=saturate(-dot(geometryNormal,directLight.direction));
        reflectedLight.directDiffuse+=meadowThrough*directLight.color*BRDF_Lambert(material.diffuseColor)*vec3(.62,.66,.30);
      #endif
      float meadowShade=mix(.45,1.0,smoothstep(.05,.95,meadowHeight));
      reflectedLight.directDiffuse*=meadowShade;reflectedLight.directSpecular*=meadowShade;
      reflectedLight.indirectDiffuse*=meadowShade;reflectedLight.indirectSpecular*=meadowShade;`);
  };
  material.customProgramCacheKey=()=>'meadow-blade-shade-through';
  // Blades spread over a few centimetres and two short ones fill the lower layer,
  // so neighbouring clumps overlap and the ground shows only in small gaps.
  // The three tall blades bend; the two short ones are single triangles (11 triangles
  // a clump, a quarter fewer than five bent blades).
  const spike=new T.BufferGeometry();
  spike.setAttribute('position',new T.Float32BufferAttribute([-.037,0,0,.037,0,0,.012,1,.25],3));
  // A lighter base keeps the triangle as bright on average as a bent blade.
  spike.setAttribute('color',new T.Float32BufferAttribute([.5,.58,.34,.5,.58,.34,1,.97,.73],3));
  spike.setIndex([0,1,2]);spike.computeVertexNormals();
  const bases=[[0,0],[.3,.12],[-.26,.2],[.1,-.31],[-.3,-.16]];
  const clumpParts=[blade,blade.clone().scale(.83,.86,.83).rotateY(2.14),
    blade.clone().scale(.74,.75,.74).rotateY(4.16),
    spike.clone().scale(.9,.5,.9).rotateY(1.05),
    spike.clone().scale(.85,.44,.85).rotateY(3.3)];
  clumpParts.forEach((g,i)=>{if(i)g.translate(bases[i][0],0,bases[i][1]);});
  const clump=mergeGeometries(clumpParts);clumpParts.forEach(g=>g.dispose());spike.dispose();
  const grass=new T.InstancedMesh(clump,material,24576);
  const obj=new T.Object3D(),color=new T.Color(),dry=new T.Color(0xa29a5e);
  const shades=[0x61753c,0x677e42,0x718544,0x89934c,0x586b38,0x9a985c];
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
        for(const [ox,oz] of bases)reach=Math.max(reach,.037*sx-((cos*sx*ox+sin*h*oz)*line.dz-(cos*h*oz-sin*sx*ox)*line.dx));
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
  // The sun shines from the lawn side, so the house and trees cast no shadow on the bed.
  // Skipping the soft shadow lookup makes the denser blades cheaper to draw than the old ones.
  grass.receiveShadow=false;grass.name='Meadow blades';group.name='Kerbside meadow';
  group.position.y=.065;group.add(grass);
  let fitted=.05;
  return {group,setTime(seconds){time.value=seconds;},
    fitKerb(kerbDepth){if(Math.abs(kerbDepth-fitted)>1e-6){fitted=kerbDepth;placeBlades(kerbDepth);}}};
}

export function createGarden() {
  const random=generator(8517),group=new T.Group(),branches=[],clusters=[];
  const up=new T.Vector3(0,1,0);
  function branch(start,end,r1,r2){
    const direction=end.clone().sub(start);
    const g=new T.CylinderGeometry(r2,r1,direction.length(),7,1);
    const q=new T.Quaternion().setFromUnitVectors(up,direction.normalize());
    g.applyMatrix4(new T.Matrix4().compose(start.clone().lerp(end,.5),q,new T.Vector3(1,1,1)));
    branches.push(g);
  }
  for(const [x,z,h] of [[-16.5,1.2,8.2],[-7.0,-18,9],[15.9,-6.2,7.0],[-1.6,3.7,4.75],[-5,3.9,1.35],[-8,4.5,1.55],[18.7,1.1,1.7]]){
    const base=new T.Vector3(x,0,z),top=base.clone().add(new T.Vector3(.03*h,.77*h,-.02*h));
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
  const leaves=new T.InstancedMesh(leaf,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.82}),clusters.length*56);
  leaf.setAttribute('color',new T.Float32BufferAttribute([.68,.73,.63,.83,.89,.79,1,1,1,.91,.94,.83,.90,.93,.78],3));
  const m=new T.Object3D(),v=new T.Vector3(),color=new T.Color(),shades=[0x536735,0x667b3d,0x789047,0x89994b,0x596e38];
  let i=0;
  for(const {tip,r,h} of clusters)for(let k=0;k<56;k++){
    v.set(random()-.5,random()-.5,random()-.5).normalize().multiplyScalar(Math.cbrt(random())*r);
    m.position.copy(tip).add(v);m.rotation.set(random()*2-.8,random()*Math.PI*2,random()*2-1);
    m.scale.setScalar((.015+.017*random())*h);m.updateMatrix();leaves.setMatrixAt(i,m.matrix);
    leaves.setColorAt(i++,color.setHex(shades[Math.floor(random()*shades.length)]).multiplyScalar(.82+random()*.32));
  }
  leaves.castShadow=leaves.receiveShadow=true;group.add(leaves);group.name='Perimeter planting';
  return group;
}
