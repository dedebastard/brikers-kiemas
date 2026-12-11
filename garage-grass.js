import * as THREE from 'three';
import {enableGarageDaylight} from './garage-daylight.js';

export function createGarageTufts(surface,light) {
  const patches=[],positions=[],colours=[],indices=[];
  const root=new THREE.Color('#3a4826'),tip=new THREE.Color('#879a54');
  let seed=827139;
  const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const edges=surface.edges.filter(([a,b])=>Math.max(a[0],b[0])>=2 && Math.min(a[0],b[0])<=14
    && Math.max(a[1],b[1])>=1.4 && Math.min(a[1],b[1])<=10.4);
  function borderDistance(x,z) {
    let near=Infinity;
    for(const [[ax,az],[bx,bz]] of edges){
      const dx=bx-ax,dz=bz-az,s=dx*dx+dz*dz;
      const t=s>0?Math.min(1,Math.max(0,((x-ax)*dx+(z-az)*dz)/s)):0;
      near=Math.min(near,(x-ax-t*dx)**2+(z-az-t*dz)**2);
    }
    return Math.sqrt(near);
  }
  for(let z=1.5;z<10.45;z+=.095)for(let x=2.1;x<13.95;x+=.095){
    const px=x+(rnd()-.5)*.08,pz=z+(rnd()-.5)*.08;
    if(surface.contains(px,pz))continue;
    const edge=borderDistance(px,pz);
    if(edge<.035||edge>1.15||rnd()>1.15-edge*.58)continue;
    patches.push([px,pz]);
  }
  for(const [px,pz] of patches){
    const density=5+Math.floor(rnd()*4),green=.81+rnd()*.37;
    const growth=.77+.32*rnd()+.16*Math.sin(px*1.65+pz*.71);
    for(let i=0;i<density;i++){
      const angle=rnd()*Math.PI*2,dx=Math.cos(angle),dz=Math.sin(angle);
      const x=px+(rnd()-.5)*.06,z=pz+(rnd()-.5)*.06;
      if(surface.contains(x,z))continue;
      const h=(.019+rnd()*.053)*growth,w=.00085+rnd()*.00185,bend=h*(.28+rnd()*.65);
      const n=positions.length/3;
      positions.push(x-dz*w,-.003,z+dx*w,x+dz*w,-.003,z-dx*w,
        x+dx*bend*.35-dz*w*.6,h*.51,z+dz*bend*.35+dx*w*.6,
        x+dx*bend*.35+dz*w*.6,h*.51,z+dz*bend*.35-dx*w*.6,
        x+dx*bend,h,z+dz*bend);
      indices.push(n,n+1,n+2,n+1,n+3,n+2,n+2,n+3,n+4);
      const tone=green*(.82+rnd()*.4);
      for(const t of [0,0,.53,.53,.96]){
        colours.push((root.r+(tip.r-root.r)*t)*tone,
          (root.g+(tip.g-root.g)*t)*tone,(root.b+(tip.b-root.b)*t)*tone);
      }
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingSphere();
  const material=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:1});
  enableGarageDaylight(material,light,'blade');
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='Garage lawn tufts';mesh.receiveShadow=true;mesh.visible=false;
  return mesh;
}
