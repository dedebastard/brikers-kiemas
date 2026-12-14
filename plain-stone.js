// Laid Colour pavers are never alike: from one delivery a stone comes out a
// shade lighter or darker, warmer or cooler, with a faint cement haze, or with
// more or less exposed sand in its face. Up close each stone reads as its own;
// across a square metre they still average to the one colour of the swatch.
//
// plainPhotoUV (colourmix.js) gives every Colour stone one of 63 types and
// carries it in the texture coordinates. The vertex shader takes the type back
// out and looks up the stone's shade, cast, haze and grain here; the fragment
// shader applies them to the photo it has already read. No new textures and no
// new vertex data; one extra read of the photo's 1 px mip level per pixel.
import {PLAIN_STONE_PERIOD, PLAIN_STONE_BIAS, PLAIN_STONE_COLUMNS, PLAIN_STONE_TYPES} from './colourmix.js';

// Linear-light amounts. Lightness ±24 % at the extremes (about ±10 % in the
// displayed colour), a triangular spread, so most stones stay near the mean.
const LIGHTNESS = .24, WARMTH = .04, HAZE = .1, HAZED_SHARE = .28, GRAIN = [.72, 1.38];
// Haze lies in clouds; their mean cover over a stone, see the fragment code.
const CLOUD_MIN = .35, CLOUD_MEAN = CLOUD_MIN + (1 - CLOUD_MIN) * .5;

function random(seed) {
  return () => {
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// [lightness, warmth, haze, grain] per type; type 0 is a surface without one.
export const PLAIN_STONES = (() => {
  const next = random(240), types = [];
  for (let i = 1; i < PLAIN_STONE_TYPES; i++) {
    const lightness = 1 + LIGHTNESS * (next() + next() - 1);
    const warmth = WARMTH * (2 * next() - 1);
    const h = next(), haze = h < HAZED_SHARE ? HAZE * (1 - h / HAZED_SHARE) : 0;
    const grain = GRAIN[0] + (GRAIN[1] - GRAIN[0]) * next();
    types.push([lightness, warmth, haze, grain]);
  }
  // Centre the spread so the paving keeps the swatch's mean colour.
  const mean = k => types.reduce((sum, t) => sum + t[k], 0) / types.length;
  const l = mean(0), w = mean(1), g = mean(3);
  return [[1, 0, 0, 1], ...types.map(([lightness, warmth, haze, grain]) => [lightness / l, warmth - w, haze, grain - g + 1])];
})();
export const PLAIN_HAZE_MEAN = PLAIN_STONES.slice(1).reduce((sum, t) => sum + t[2], 0) / (PLAIN_STONE_TYPES - 1) * CLOUD_MEAN;

const glslFloat = x => Number.isInteger(x) ? x.toFixed(1) : String(+x.toFixed(5));
const TABLE = `const vec4 PLAIN_STONES[${PLAIN_STONE_TYPES}] = vec4[${PLAIN_STONE_TYPES}](\n  ${
  PLAIN_STONES.map(t => `vec4(${t.map(glslFloat).join(',')})`).join(',\n  ')});`;

// How much of the table a Colour paving shows: 1 is the full spread above.
// Saul found that too strong (2026-12-14); half keeps each stone its own
// while the paving reads calmer.
export const PLAIN_STONE_STRENGTH = .5;

export function enablePlainStones(material) {
  // Set per surface in setSurface (realistic-app.js): PLAIN_STONE_STRENGTH for Colour finishes, 0 otherwise.
  const strength = material.userData.plainStoneStrength = {value: 0};
  const compile = material.onBeforeCompile;
  const cacheKey = material.customProgramCacheKey();
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    shader.uniforms.plainStoneStrength = strength;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float plainStoneStrength;
        varying vec4 vPlainStone;
        ${TABLE}`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vPlainStone = PLAIN_STONES[0];
        #ifdef USE_MAP
          #if defined(USE_INSTANCING) && defined(TACTILE_UV)
            vec2 plainSource = TACTILE_UV;
          #elif !defined(USE_INSTANCING)
            vec2 plainSource = uv;
          #else
            vec2 plainSource = vec2(0.0);
          #endif
          if (plainStoneStrength > 0.0) {
            vec2 plainCell = floor((plainSource + ${glslFloat(PLAIN_STONE_BIAS)}) / ${glslFloat(PLAIN_STONE_PERIOD)});
            int plainType = int(plainCell.x + ${glslFloat(PLAIN_STONE_COLUMNS)} * plainCell.y);
            if (plainType > 0 && plainType < ${PLAIN_STONE_TYPES}) {
              vPlainStone = mix(PLAIN_STONES[0], PLAIN_STONES[plainType], plainStoneStrength);
              vMapUv = (mapTransform * vec3(plainSource - plainCell * ${glslFloat(PLAIN_STONE_PERIOD)}, 1.0)).xy;
            }
          }
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float plainStoneStrength;
        varying vec4 vPlainStone;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        #ifdef USE_MAP
          if (plainStoneStrength > 0.0) {
            vec3 plainLuma = vec3(0.2126, 0.7152, 0.0722);
            // The smallest mip level is the photo's mean colour.
            float plainMean = max(dot(textureLod(map, vMapUv, 12.0).rgb, plainLuma), 0.004);
            // Grain: more or less of the photo's own detail around its mean, so a
            // stone looks sandier or smoother and its average stays the same.
            float plainDetail = dot(sampledDiffuseColor.rgb, plainLuma) / plainMean - 1.0;
            diffuseColor.rgb *= max(1.0 + (vPlainStone.w - 1.0) * plainDetail, 0.0);
            diffuseColor.rgb *= vPlainStone.x * vec3(1.0 + vPlainStone.y, 1.0 + 0.3 * vPlainStone.y, 1.0 - vPlainStone.y);
            // Cement haze: a pale veil in soft clouds, strongest on dark colours.
            vec2 plainCloudUV = vMapUv * vec2(5.6, 3.7);
            float plainCloud = ${glslFloat(CLOUD_MIN)} + ${glslFloat(1 - CLOUD_MIN)} * (0.5 + 0.5 * sin(plainCloudUV.x + 1.3) * sin(plainCloudUV.y + 0.7));
            float plainHazeTone = max(0.42, 1.25 * plainMean);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(plainHazeTone), vPlainStone.z * plainCloud);
            // Hazed stones lift the average; take that back from all stones.
            diffuseColor.rgb /= 1.0 + ${glslFloat(PLAIN_HAZE_MEAN)} * plainStoneStrength * (plainHazeTone / plainMean - 1.0);
            #ifdef PHOTO_SLOPE
              PHOTO_SLOPE *= vPlainStone.w;
            #endif
          }
        #endif`);
  };
  material.customProgramCacheKey = () => cacheKey + ':plain-stones';
}
