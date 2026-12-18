import * as THREE from 'three';
import {COLOURMIX_DENSITY, COLOURMIX_ATLAS_SIZE, COLOURMIX_GRID} from './colourmix.js';

// The four fields across the atlas cover the same distance at both resolutions.
// Preserve the photographed pigment swirls, replacing the magnified grit in
// individual source fields with the same physical concrete scales on every stone.
const METRES_PER_ATLAS = COLOURMIX_ATLAS_SIZE / COLOURMIX_DENSITY;
const GRAIN_SIZE = 512;
const SAND_DENSITY = 1660, PORE_DENSITY = 3875;
const PIGMENT_FILTER_M = .014;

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
      .replace('#include <map_fragment>', `
        #if defined(USE_MAP) && defined(USE_NORMALMAP_TANGENTSPACE)
          vec3 cmBase = diffuseColor.rgb;
        #endif
        #include <map_fragment>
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
          const float cmSpan = ${METRES_PER_ATLAS.toFixed(8)};
          vec2 cmMetres = vMapUv * cmSpan;
          vec2 photoDx = dFdx(vMapUv), photoDy = dFdy(vMapUv);
          vec2 cmDx = photoDx * cmSpan, cmDy = photoDy * cmSpan;
          float cmPixel = sqrt(abs(determinant(mat2(cmDx, cmDy))));
          float cmWeight = colourmixGrainEnabled * (1.0 - smoothstep(.003, .010, cmPixel));
          vec3 cmGrain = vec3(0.);
          if (colourmixGrainEnabled > 0.) {
            // Keep the pigment pattern at its original scale. Suppress isolated
            // large chips in the photo relative to the surrounding colour.
            const float fieldSize = ${(1/COLOURMIX_GRID).toFixed(5)};
            vec2 cell = (floor(vMapUv / fieldSize) + .5) * fieldSize;
            float atlasWidth = float(textureSize(map, 0).x);
            float cmLevel = log2(atlasWidth * ${PIGMENT_FILTER_M} / cmSpan);
            float broadLevel = cmLevel + 2.8;
            // Keep the entire footprint of the coarser mip inside the field.
            float safeRadius = .5 * (fieldSize - exp2(ceil(broadLevel)) / atlasWidth);
            vec2 centre = cell + clamp(vMapUv-cell, -safeRadius, safeRadius);
            vec3 broad = textureLod(map, centre, broadLevel).rgb;
            vec3 tint = textureLod(map, vMapUv, cmLevel).rgb;
            const vec3 lum = vec3(.2126, .7152, .0722);
            float highlight = smoothstep(1.35, 2.3, dot(tint,lum)/max(.01,dot(broad,lum)));
            tint = mix(clamp(tint, .45*broad, 1.36*broad), broad, highlight);
            vec3 fleck = clamp(sampledDiffuseColor.rgb - tint, -.8 * tint, 1.15 * tint);
            vec3 colour = tint + .21 * (1.-highlight) * fleck;
            // Distant foreshortened surfaces already have a coarser native mip.
            diffuseColor.rgb = cmBase * mix(colour, sampledDiffuseColor.rgb, smoothstep(.019,.046,cmPixel));

            if (cmWeight > 0.) {
              // Extract only fine pigment variations from a smaller copy of the
              // same field. Fold UVs inside its padded border, even on large slabs.
              const float density = 2.55;
              const float radius = .43 * fieldSize;
              vec2 delta = mod((vMapUv-cell)*density + radius, 4.*radius) - 2.*radius;
              vec2 fineUV = cell + radius - abs(delta);
              vec2 scale = mix(vec2(density), vec2(-density), step(vec2(0.),delta));
              vec3 pigment = textureGrad(map, fineUV, photoDx*scale, photoDy*scale).rgb;
              vec3 local = textureLod(map, fineUV, cmLevel).rgb;
              vec3 detail = clamp((pigment-local)/max(local,vec3(.024)),vec3(-.72),vec3(1.25));
              diffuseColor.rgb *= 1. + .52 * cmWeight * detail;

              // The concrete map stores slopes in RG and zero-centred tone in B.
              // Rotate the fine pass and transform its slopes to the same basis.
              const mat2 turn = mat2(.8, .6, -.6, .8);
              const float sand = ${(SAND_DENSITY / GRAIN_SIZE).toFixed(8)};
              const float pore = ${(PORE_DENSITY / GRAIN_SIZE).toFixed(8)};
              vec3 grit = (textureGrad(colourmixGrainMap, cmMetres*sand, cmDx*sand, cmDy*sand).rgb*255. - 128.) / 127.;
              vec3 pores = (textureGrad(colourmixGrainMap, turn*cmMetres*pore, turn*cmDx*pore, turn*cmDy*pore).rgb*255. - 128.) / 127.;
              cmGrain = vec3(.53*grit.rg + .46*(pores.rg*turn), .25*grit.b + .21*pores.b) * cmWeight;
              diffuseColor.rgb *= 1. + cmGrain.b;
            }
          }
        #endif`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        #ifdef USE_MAP
          if (photoReliefStrength > 0.0) normal = photoReliefNormal(-vViewPosition, normal, photoSlope, faceDirection);
        #endif
        #if defined(USE_MAP) && defined(USE_NORMALMAP_TANGENTSPACE)
          if (colourmixGrainEnabled > 0.) {
            vec3 microRelief = tbn[0] * cmGrain.r + tbn[1] * cmGrain.g;
            normal = normalize(mix(normal, nonPerturbedNormal, .72) + microRelief);
            roughnessFactor = clamp(roughnessFactor - .26 * cmGrain.b, .78, 1.);
          }
        #endif`);
  };
  material.customProgramCacheKey = () => cacheKey + ':colourmix-concrete-grain:photo-relief';
  return (texture,strength=1) => {
    grainMap.value = texture;
    enabled.value = texture ? strength : 0;
  };
}
