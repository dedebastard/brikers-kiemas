import * as THREE from 'three';
// Material names are from the supplied GLB. Correct the tile finish only on
// architectural meshes; courtyard and terrace materials are separate groups.
export function enhanceTestHouseMaterials(root,{anisotropy=16,grain=null}={}){
 const replacements=new Map(),seen=new Set(),report={replaced:[],adjusted:[]};
 const isHouse=object=>{for(let p=object;p;p=p.parent)if(/^01_HOUSE/.test(p.name))return true;return false;};
 root.traverse(object=>{
  if(!object.isMesh)return;
  const architectural=isHouse(object),sourceMaterials=Array.isArray(object.material)?object.material:[object.material];
  const materials=sourceMaterials.map(source=>{
   if(architectural&&/Matte Herringbone/i.test(source.name)){
    if(!replacements.has(source)){
     const plaster=new THREE.MeshStandardMaterial({name:'Fasado mineralinis tinkas',color:'#d7d3c9',metalness:0,roughness:.88,side:source.side,bumpMap:grain,bumpScale:.00018});
     plaster.userData.facadePaint=true;plaster.userData.facadeOriginal=plaster.color.getHexString();plaster.userData.sourceMaterial=source.name;plaster.shadowSide=THREE.FrontSide;
     replacements.set(source,plaster);report.replaced.push(source.name);
    }
    return replacements.get(source);
   }
   if(architectural&&/In Situ Concrete/i.test(source.name)){
    if(!replacements.has(source)){
     const paint=source.clone();paint.userData.facadePaint=true;paint.userData.facadeOriginal=paint.color.getHexString();replacements.set(source,paint);
    }
    source=replacements.get(source);
   }
   if(seen.has(source))return source;seen.add(source);
   for(const key of ['map','normalMap','roughnessMap','metalnessMap','aoMap'])if(source[key])source[key].anisotropy=anisotropy;
   if(/In Situ Concrete/i.test(source.name)){source.metalness=0;source.roughness=.88;source.normalScale?.set(.3,.3);}
   else if(/Thermal Redwood|Matte Stack/i.test(source.name)){source.metalness=0;source.roughness=.76;source.normalScale?.set(.45,.45);}
   else if(/Mondo Grass/i.test(source.name)){source.metalness=0;source.roughness=.96;source.opacity=1;source.alphaTest=0;source.transparent=false;source.depthWrite=true;source.normalScale?.set(.35,.35);}
   else if(/Zinc/i.test(source.name)){source.metalness=.9;source.roughness=.42;source.normalScale?.set(.3,.3);}
   else if(/Glass_Mirror/i.test(source.name)){source.metalness=.2;source.roughness=.055;source.envMapIntensity=1.25;}
   else if(/M08_Obsidian/i.test(source.name)){source.metalness=.18;source.roughness=.5;}
   if(!/Glass_Mirror/i.test(source.name)&&source.opacity>=.99){source.transparent=false;source.alphaTest=0;}
   source.needsUpdate=true;report.adjusted.push(source.name);return source;
  });
  object.material=Array.isArray(object.material)?materials:materials[0];
 });
 root.userData.facadeCorrection=report;return report;
}
