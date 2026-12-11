export {makeTestHousePaving} from './yard-paving.js';
import { enhanceTestHouseMaterials } from './test-house-materials.js';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createHouseSurface} from './house-surface.js';
export async function loadTestHouse(renderer,grain=null){
 const [gltf,info]=await Promise.all([new GLTFLoader().loadAsync('./assets/brikers-test-house.glb'),fetch('./assets/test-house-layout.json').then(r=>{if(!r.ok)throw new Error('Nepavyko įkelti naujo namo plano.');return r.json();})]);
 const root=new THREE.Group();root.name='Brikers supplied test house';root.rotation.y=info.transform.rotationY;root.position.fromArray(info.transform.position);root.add(gltf.scene);
 gltf.scene.traverse(object=>{if(/^04_PAVEMENT/.test(object.name))object.visible=false;if(object.isMesh)object.castShadow=object.receiveShadow=true;});
 enhanceTestHouseMaterials(gltf.scene,{anisotropy:Math.min(16,renderer.capabilities.getMaxAnisotropy()),grain});
 const surface=createHouseSurface(info.pavingTriangles);return {root,info,surface,associations:gltf.parser.associations};
}
export function makeTestHouseSand(info,exclusions,material,level=.051,surface=null){
 const positions=[],uvs=[],add=(tri,y)=>{for(const [x,z] of tri){positions.push(x,y,z);uvs.push(x,z);}};
 for(const tri of info.pavingTriangles)add(tri,level);
 // The imported paving starts about 30 mm from the kerb centreline.
 // Back the inner joint even when a narrow replacement kerb exposes it.
 const backingWidth=.045;
 if(surface)for(const [x,z,len,angle] of info.kerbRuns){
  const c=Math.cos(angle),s=Math.sin(angle),p=(u,d)=>[x+c*u-s*d,z+s*u+c*d];
  const inside=[1,-1].filter(side=>surface.contains(...p(len/2,side*backingWidth)));
  if(inside.length!==1)continue;
  const d=inside[0]*backingWidth,b=p(len,0),f=p(len,d),e=p(0,d),y=level-.0004;
  add([[x,z],b,f],y);add([[x,z],f,e],y);
 }
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geo.computeVertexNormals();const mesh=new THREE.Mesh(geo,material);mesh.receiveShadow=true;mesh.material.side=THREE.DoubleSide;return mesh;
}
