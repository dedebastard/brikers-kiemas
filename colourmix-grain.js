import * as THREE from 'three';
import {COLOURMIX_DENSITY, COLOURMIX_ATLAS_SIZE} from './colourmix.js';

const DETAIL_SIZE = 512;
const DETAIL_DENSITY = 3875;
const DETAIL_UV_SCALE = COLOURMIX_ATLAS_SIZE / COLOURMIX_DENSITY * DETAIL_DENSITY / DETAIL_SIZE;

export async function loadColourmixGrain(maxAnisotropy,filename='colourmix-concrete-grain.webp') {
  const texture = await new THREE.TextureLoader().loadAsync('./assets/'+filename);
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = Math.min(16, maxAnisotropy);
  return texture;
}

export function enableColourmixGrain(material) {
  const grainMap = {value: null};
  const enabled = {value: 0};
  const compile = material.onBeforeCompile;
  const cacheKey = material.customProgramCacheKey();
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    shader.uniforms.colourmixGrainMap = grainMap;
    shader.uniforms.colourmixGrainEnabled = enabled;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        #if defined(USE_MAP) && defined(USE_NORMALMAP_TANGENTSPACE)
          uniform sampler2D colourmixGrainMap;
          uniform float colourmixGrainEnabled;
        #endif`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        #if defined(USE_MAP) && defined(USE_NORMALMAP_TANGENTSPACE)
          vec3 concreteGrain = vec3(0.0);
          float grainWeight = colourmixGrainEnabled * (1.0 - smoothstep(1.1, 3.6, length(vViewPosition)));
          // The photo atlas is already metric. Reuse its per-stone orientation
          // at the finer scale, and keep the derivatives for oblique views.
          vec2 grainUV = vMapUv * ${DETAIL_UV_SCALE.toFixed(8)};
          vec2 grainDx = dFdx(grainUV), grainDy = dFdy(grainUV);
          if (grainWeight > 0.0) {
            concreteGrain = (textureGrad(colourmixGrainMap, grainUV, grainDx, grainDy).rgb * 255.0 - 128.0) / 127.0;
            diffuseColor.rgb *= 1.0 + concreteGrain.b * (0.14 * grainWeight);
          }
        #endif`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        #if defined(USE_MAP) && defined(USE_NORMALMAP_TANGENTSPACE)
          if (grainWeight > 0.0) {
            vec3 microRelief = tbn[0] * concreteGrain.r + tbn[1] * concreteGrain.g;
            normal = normalize(mix(normal, nonPerturbedNormal, 0.22 * grainWeight) + grainWeight * microRelief);
          }
        #endif`);
  };
  material.customProgramCacheKey = () => cacheKey + ':colourmix-concrete-grain';
  return (texture,strength=1) => {
    grainMap.value = texture;
    enabled.value = texture ? strength : 0;
  };
}
