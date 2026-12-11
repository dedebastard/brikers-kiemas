import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

function generator(seed) {
  return () => ((seed = (Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
}

// Intersections of the existing lawn-side kerb runs, inset to the soil face.
export const lawnCorners=[[4.105,2.263],[7.949,1.898],[8.714,10.057],[4.856,10.057]];

export function createMeadow() {
  const random=generator(53721), group=new T.Group();
  const soilGeometry=new T.BufferGeometry();
  soilGeometry.setAttribute('position',new T.Float32BufferAttribute(lawnCorners.flatMap(([x,z])=>[x,0,z]),3));
  soilGeometry.setIndex([0,2,1,0,3,2]);soilGeometry.computeVertexNormals();
  const soil=new T.Mesh(soilGeometry,new T.MeshStandardMaterial({color:0x2b241d,roughness:1,side:T.DoubleSide}));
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
    shader.fragmentShader='varying float meadowHeight;\n'+shader.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
      float meadowShade=mix(.45,1.0,smoothstep(.05,.95,meadowHeight));
      reflectedLight.directDiffuse*=meadowShade;reflectedLight.directSpecular*=meadowShade;
      reflectedLight.indirectDiffuse*=meadowShade;reflectedLight.indirectSpecular*=meadowShade;`);
  };
  material.customProgramCacheKey=()=>'meadow-blade-shade';
  const clumpParts=[blade,blade.clone().scale(.83,.86,.83).rotateY(2.14).translate(.055,0,.02),
    blade.clone().scale(.74,.75,.74).rotateY(4.16).translate(-.04,0,.025)];
  const clump=mergeGeometries(clumpParts);clumpParts.forEach(g=>g.dispose());
  const grass=new T.InstancedMesh(clump,material,24576);
  const obj=new T.Object3D(),color=new T.Color(),[a,b,c,d]=lawnCorners;
  const shades=[0x61753c,0x677e42,0x718544,0x89934c,0x586b38,0x9a985c];
  for(let i=0;i<grass.count;i++){
    const u=random(),v=random();
    const x=(1-v)*(a[0]+u*(b[0]-a[0]))+v*(d[0]+u*(c[0]-d[0]));
    const z=(1-v)*(a[1]+u*(b[1]-a[1]))+v*(d[1]+u*(c[1]-d[1]));
    obj.position.set(x,0,z);obj.rotation.y=random()*Math.PI*2;
    const h=.047+random()*.049;obj.scale.set(h*(.9+random()*.7),h,h);
    obj.updateMatrix();grass.setMatrixAt(i,obj.matrix);
    grass.setColorAt(i,color.setHex(shades[Math.floor(random()*shades.length)]).multiplyScalar(.84+random()*.28));
  }
  grass.receiveShadow=true;grass.name='Meadow blades';group.name='Kerbside meadow';
  group.position.y=.065;group.add(grass);
  return {group,setTime(seconds){time.value=seconds;}};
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
