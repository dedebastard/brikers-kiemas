import * as THREE from 'three';

export function createGarageDaylight() {
  return {
    atlas:{value:null}, bounds:{value:new THREE.Vector4()}, sun:{value:new THREE.Vector3()},
    gain:{value:new THREE.Vector2()}, blend:{value:0}, grain:{value:null}, detail:{value:0}
  };
}

export async function loadGarageDaylight(light,house,maxAnisotropy) {
  const [meta,atlas] = await Promise.all([
    fetch('./assets/garage-daylight-v2.json').then(res=>{
      if(!res.ok)throw new Error('Nepavyko įkelti garažo apšvietimo duomenų.');
      return res.json();
    }),
    new THREE.TextureLoader().loadAsync('./assets/garage-daylight-v2.webp')
  ]);
  if(meta.version!==2||meta.houseSha!==house.info.metadata.sha256){
    atlas.dispose();
    throw new Error('Garažo apšvietimas paruoštas kitam namo modeliui.');
  }
  atlas.colorSpace=THREE.NoColorSpace;
  atlas.anisotropy=Math.min(8,maxAnisotropy);
  installGarageLightmap(light,house,meta);
  light.bounds.value.fromArray(meta.box);
  light.sun.value.fromArray(meta.sun);
  light.gain.value.set(meta.directRange,meta.ambientRange);
  light.atlas.value=atlas;
}

export function installGarageLightmap(light,house,meta) {
  // GLTFLoader retains node/primitive IDs even if mesh names are sanitized.
  let count=0;
  const materials={house:new Map(),lawn:new Map()};
  const lawn=new Set(meta.lawn);
  house.root.traverse(object=>{
    if(!object.isMesh || !object.visible)return;
    const {nodes,primitives=0}=house.associations.get(object)??{};
    const id=nodes+':'+primitives,uv=meta.uvs[id];
    const source=object.geometry,mode=lawn.has(id)?'lawn':'house';
    if(mode==='house'){
      if(!uv || uv.length!==2*(source.index?.count??source.attributes.position.count))return;
      const geometry=source.index?source.toNonIndexed():source.clone();
      geometry.setAttribute('garageUV',new THREE.Float32BufferAttribute(uv,2));
      object.geometry=geometry;
      count++;
    }
    const cache=materials[mode];
    const bakedMaterial=original=>{
      if(!cache.has(original)){
        const baked=original.clone();
        // Three's clone intentionally doesn't retain custom shader callbacks.
        baked.onBeforeCompile=original.onBeforeCompile;
        baked.customProgramCacheKey=()=>original.customProgramCacheKey();
        enableGarageDaylight(baked,light,mode);
        cache.set(original,baked);
      }
      return cache.get(original);
    };
    object.material=Array.isArray(object.material)?object.material.map(bakedMaterial):bakedMaterial(object.material);
  });
  return count;
}

const directionalShadow=/directLight\.color \*= (\( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap[^;]+? : 1\.0);/;
const lights=THREE.ShaderChunk.lights_fragment_begin.replace(directionalShadow,(_,webShadow)=>
  'directLight.color *= mix( ('+webShadow+'), garageSunVisibility, garageWeight * garageDirectMix );');

export function enableGarageDaylight(material,light,mode='ground') {
  const house=mode==='house',turf=mode==='lawn'||mode==='blade',blade=mode==='blade';
  const micro=mode==='paver'||mode==='joint'||mode==='kerb';
  const compile=material.onBeforeCompile,key=material.customProgramCacheKey();
  const grainWeight={value:mode==='joint'?.66:1};
  if(micro)material.userData.garageGrainWeight=grainWeight;
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer);
    Object.assign(shader.uniforms,{
      garageAtlas:light.atlas, garageBounds:light.bounds, garageSun:light.sun,
      garageGain:light.gain, garageBlend:light.blend
    });
    if(micro)Object.assign(shader.uniforms,{garageGrain:light.grain,garageDetail:light.detail,garageGrainWeight:grainWeight});
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>',`#include <common>
        varying ${house?'vec2 vGarageUv':'vec3 vGarageWorld'};
        ${house?'attribute vec2 garageUV;':''}`)
      .replace('#include <project_vertex>',`#include <project_vertex>
        ${house?'vGarageUv = garageUV;':`vec4 garageVertex = vec4(transformed,1.0);
          #ifdef USE_INSTANCING
            garageVertex = instanceMatrix * garageVertex;
          #endif
          vGarageWorld = (modelMatrix * garageVertex).xyz;`}`);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>
        varying ${house?'vec2 vGarageUv':'vec3 vGarageWorld'};
        uniform sampler2D garageAtlas;
        uniform vec4 garageBounds;
        uniform vec3 garageSun;
        uniform vec2 garageGain;
        uniform float garageBlend;
        ${micro?'uniform sampler2D garageGrain; uniform float garageDetail; uniform float garageGrainWeight;':''}
        ${turf?`float garageLawnHash(vec2 p) {
          vec3 q = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973));
          q += dot(q,q.yzx + 33.33);
          return fract((q.x+q.y)*q.z);
        }
        float garageLawnField(vec2 p) {
          vec2 c=floor(p), f=fract(p);
          f=f*f*(3.0-2.0*f);
          return mix(mix(garageLawnHash(c),garageLawnHash(c+vec2(1,0)),f.x),
                     mix(garageLawnHash(c+vec2(0,1)),garageLawnHash(c+vec2(1,1)),f.x),f.y);
        }`:''}`)
      .replace('#include <map_fragment>',`#include <map_fragment>
        ${turf?`// Break up repetition in the lawn's source photo at two outdoor scales.
          float lawnBroad = garageLawnField(vGarageWorld.xz*.87) - .5;
          float lawnSmall = garageLawnField(vGarageWorld.zx*3.75 + vec2(2,6)) - .5;
          float lawnTone = 1.0 + lawnBroad*.19 + lawnSmall*.098;
          diffuseColor.rgb *= vec3(lawnTone + .024*lawnSmall, lawnTone, lawnTone - .019*lawnSmall);`:''}`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        ${micro?`// Two physical grain scales: aggregate and fine surface pores.
          vec3 garageN = inverseTransformDirection(nonPerturbedNormal, viewMatrix);
          ${mode==='kerb'?`vec3 face = abs(garageN);
          bool xFacing = face.x > face.y && face.x > face.z;
          bool yFacing = face.y >= face.x && face.y > face.z;
          vec2 garageSurface = xFacing ? vGarageWorld.zy : (yFacing ? vGarageWorld.xz : vGarageWorld.xy);`: `vec2 garageSurface = vGarageWorld.xz;`}
          vec2 garageGritUV = garageSurface * (2840.0 / 512.0);
          vec2 garagePoreUV = (mat2(.8,.6,-.6,.8)*garageSurface + vec2(.29,.14)) * (5630.0 / 512.0);
          vec2 gritDx = dFdx(garageGritUV), gritDy = dFdy(garageGritUV);
          vec2 poreDx = dFdx(garagePoreUV), poreDy = dFdy(garagePoreUV);
          float garageFine = garageDetail * garageGrainWeight * (1.0 - smoothstep(2.3, 7.4, length(vViewPosition)));
          if (garageFine > .001${mode==='kerb'?'':' && abs(garageN.y) > .38'}) {
            vec3 grit = (textureGrad(garageGrain,garageGritUV,gritDx,gritDy).rgb*255.0-128.0)/127.0;
            vec3 pores = (textureGrad(garageGrain,garagePoreUV,poreDx,poreDy).rgb*255.0-128.0)/127.0;
            vec2 mineral = grit.rg*.22 + mat2(.8,-.6,.6,.8)*pores.rg*.087;
            ${mode==='kerb'?`vec3 reliefWorld = xFacing ? vec3(0.,-mineral.y,mineral.x) :
              (yFacing ? vec3(mineral.x,0.,-mineral.y) : vec3(mineral.x,-mineral.y,0.));`:
              `vec3 reliefWorld = vec3(mineral.x,0.,-mineral.y);`}
            reliefWorld -= garageN * dot(garageN,reliefWorld);
            normal = normalize(normal + (mat3(viewMatrix)*reliefWorld) * garageFine);
            float mineralValue = grit.b *.74 + pores.b *.26;
            roughnessFactor = clamp(roughnessFactor + mineralValue * .11 * garageFine, .08, 1.0);
            diffuseColor.rgb *= 1.0 + mineralValue * .081 * garageFine;
          }`:''}`)
      .replace('#include <lights_fragment_begin>',`float garageWeight = 0.0;
        float garageSunVisibility = 1.0;
        float garageSky = 1.0;
        float garageWarmth = 0.0;
        const float garageDirectMix = ${house?'.94':'.83'};
        ${house?`vec2 garageUV = vGarageUv;
          float garageEdge = 1.0;`:`vec2 garagePosition = (vGarageWorld.xz - garageBounds.xz) / max(garageBounds.yw - garageBounds.xz, vec2(.001));
          vec2 garageUV = vec2(.02, .02) + vec2(.46, .96) * clamp(garagePosition,0.0,1.0);
          vec2 garageDist = min(garagePosition, 1.0 - garagePosition);
          float garageEdge = smoothstep(0.0, .065, min(garageDist.x,garageDist.y));`}
        vec2 garageLightDx = dFdx(garageUV), garageLightDy = dFdy(garageUV);
        if (garageBlend > 0.0 && garageEdge > 0.0) {
          vec3 baked = textureGrad(garageAtlas,garageUV,garageLightDx,garageLightDy).rgb;
          garageWeight = garageBlend * garageEdge * smoothstep(.035,.16,baked.b);
          garageSky = clamp(baked.g * garageGain.y, .036, 1.28);
          garageWarmth = clamp((baked.b - .53) / .35, -1.0, 1.0);
          float garageDirect = baked.r * garageGain.x;
          ${house?`float garageSunCos = dot(inverseTransformDirection(nonPerturbedNormal,viewMatrix), garageSun);
            garageDirect = garageSunCos > .05 ? garageDirect * garageSun.y / garageSunCos : 1.0;`:''}
          garageSunVisibility = clamp(garageDirect,0.0,1.0);
        }
        ${lights}`)
      .replace('#include <lights_fragment_end>',`#if defined( RE_IndirectDiffuse )
          vec3 bounceTint = vec3(1.0 + garageWarmth*.115,1.0 + garageWarmth*.022,1.0 - garageWarmth*.15);
          vec3 garageBounce = mix(vec3(1.0), (.12 + .88 * garageSky) * bounceTint, garageWeight * .94);
          irradiance *= garageBounce;
          iblIrradiance *= garageBounce;
        #endif
        #if defined( RE_IndirectSpecular )
          radiance *= mix(1.0, .44 + .56 * garageSky, garageWeight * .72);
        #endif
        #include <lights_fragment_end>
        ${blade?`// Thin blades are slightly translucent in outdoor light.
          float grassTransmission = clamp(garageSky, .15, 1.15) * (.066 + .12 * garageSunVisibility);
          reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.07,1.0,.66) * grassTransmission;`:''}`);
  };
  material.customProgramCacheKey=()=>key+':garage-daylight-v2:'+mode;
}
