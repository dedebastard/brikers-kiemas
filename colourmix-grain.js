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
  // Set per surface in setSurface (realistic-app.js); 0 turns the photo relief off.
  const relief = material.userData.photoRelief = {value: 0};
  const compile = material.onBeforeCompile;
  const cacheKey = material.customProgramCacheKey();
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    shader.uniforms.colourmixGrainMap = grainMap;
    shader.uniforms.colourmixGrainEnabled = enabled;
    shader.uniforms.photoReliefStrength = relief;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        #if defined(USE_MAP) && defined(USE_NORMALMAP_TANGENTSPACE)
          uniform sampler2D colourmixGrainMap;
          uniform float colourmixGrainEnabled;
        #endif
        #ifdef USE_MAP
          uniform float photoReliefStrength;
          vec3 photoReliefNormal(vec3 position, vec3 normal, vec2 slope, float faceDirection) {
            vec3 sigmaX = normalize(dFdx(position)), sigmaY = normalize(dFdy(position));
            vec3 r1 = cross(sigmaY, normal), r2 = cross(normal, sigmaX);
            float det = dot(sigmaX, r1) * faceDirection;
            return normalize(abs(det) * normal - sign(det) * (slope.x * r1 + slope.y * r2));
          }
        #endif`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        #ifdef USE_MAP
          // Photo relief: the light grains in a paver photo are the exposed aggregate.
          // Its brightness, already read for the colour, is the height; the slope comes
          // from screen derivatives, so the relief needs no further texture reads.
          float photoHeight = dot(sampledDiffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          vec2 photoSlope = photoReliefStrength * vec2(dFdx(photoHeight), dFdy(photoHeight));
          // plain-stone.js scales the relief with each stone's grain.
          #define PHOTO_SLOPE photoSlope
        #endif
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
        #ifdef USE_MAP
          if (photoReliefStrength > 0.0) normal = photoReliefNormal(-vViewPosition, normal, photoSlope, faceDirection);
        #endif
        #if defined(USE_MAP) && defined(USE_NORMALMAP_TANGENTSPACE)
          if (grainWeight > 0.0) {
            vec3 microRelief = tbn[0] * concreteGrain.r + tbn[1] * concreteGrain.g;
            normal = normalize(mix(normal, nonPerturbedNormal, 0.22 * grainWeight) + grainWeight * microRelief);
          }
        #endif`);
  };
  material.customProgramCacheKey = () => cacheKey + ':colourmix-concrete-grain:photo-relief';
  return (texture,strength=1) => {
    grainMap.value = texture;
    enabled.value = texture ? strength : 0;
  };
}
