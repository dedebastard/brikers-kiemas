import * as THREE from 'three';
import {aggregatePixels} from './aggregate-height.js?v=seamless1';

// Approximate visible grain widths in the source photos. The same millimetres
// per *grain* need different metres per image. Keep the two physical scales
// independent of the paver, laying pattern and kerb dimensions.
const grainPixels = {
  'signature-white-marble.webp': 20.5,
  'signature-quartz.webp': 21,
  'ia-white-marble.webp': 17,
  'ia-black-marble.webp': 12.5,
  'ia-white-pearl.webp': 8.5,
  'shared-signature-black-pearl.webp': 2.2
};

export function aggregateScale(file, width, height) {
  // All product-specific Abrasive IDs resolve to these five photographs.
  // Keep the original framing and colour, with 16% smaller exposed grains.
  if (/^standard-dekor240-(grey|white|black|red|brown)-abrasive\.webp$/.test(file)) {
    const pitch = .84 / 3875;
    return {grain:.00165, width:width*pitch, height:height*pitch, abrasive:true};
  }
  const pixels = grainPixels[file];
  if (!pixels) return null;
  const grain = file === 'shared-signature-black-pearl.webp' ? .001 : .0021;
  return {grain, width: width * grain / pixels, height: height * grain / pixels};
}

// Use the full photographs instead of small crops or Komo atlases with
// photographed joints. Catalogue IDs and the original swatches stay intact.
export function signatureSource(id) {
  if (id.endsWith('signature-black-pearl')) return 'signature-black-pearl';
  const finish = id.match(/^(?:daile-|komo-)?signature-(white-marble|black-marble|white-pearl)$/)?.[1];
  if (!finish) return id;
  return finish === 'white-marble' ? 'signature-white-marble' : 'ia-' + finish;
}

const reliefMaps = new WeakMap();
const controls = new WeakMap();

// One reusable worker keeps first-time map preparation off the UI thread.
// Keep the input pixels available until the result arrives so a blocked
// worker can fall back to the same algorithm without reloading the photo.
let worker, sequence = 0;
const pending = new Map();
function stopWorker() {
  worker?.terminate();
  worker = null;
  for (const resolve of pending.values()) resolve(null);
  pending.clear();
}

async function buildPixels(kind, ...args) {
  if (worker === undefined) {
    try {
      worker = new Worker(new URL('./aggregate-height.js?v=seamless1', import.meta.url), {type:'module'});
      worker.onmessage = ({data}) => {
        pending.get(data.id)?.(data.pixels);
        pending.delete(data.id);
      };
      worker.onerror = worker.onmessageerror = stopWorker;
    } catch { stopWorker(); }
  }
  if (worker) {
    const pixels = await new Promise(resolve => {
      const id = ++sequence;
      pending.set(id, resolve);
      try { worker.postMessage({id, kind, args}); } catch { stopWorker(); }
    });
    if (pixels) return pixels;
  }
  return aggregatePixels(kind, args);
}

export async function prepareAggregate(map, file) {
  const scale = aggregateScale(file, map.image.width, map.image.height);
  if (!scale) return;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1/scale.width, 1/scale.height);
  if (!scale.abrasive) {
    // Keep the full resolution and original catalogue assets. Reuse this
    // balanced photo for the colour, the relief and the yard bounce light.
    const photo = document.createElement('canvas');
    const width = photo.width = map.image.width, height = photo.height = map.image.height;
    const context = photo.getContext('2d', {willReadFrequently:true});
    context.drawImage(map.image, 0, 0);
    const image = context.getImageData(0, 0, width, height);
    const pixels = await buildPixels('photo', image.data, width, height, grainPixels[file]);
    if (pixels !== image.data) image.data.set(pixels);
    context.putImageData(image, 0, 0);
    map.image = photo;
    map.needsUpdate = true;
  }
  // One lazy, bounded texture per source photograph. No per-stone geometry.
  const pitch = Math.max(scale.grain / 6, scale.width / 1024, scale.height / 1024);
  const peak = scale.grain * (scale.abrasive ? .33 : .32);
  const canvas = document.createElement('canvas');
  const w = canvas.width = Math.round(scale.width / pitch);
  const h = canvas.height = Math.round(scale.height / pitch);
  const ctx = canvas.getContext('2d', {willReadFrequently:true});
  ctx.drawImage(map.image, 0, 0, w, h);
  const data = await buildPixels('height', ctx.getImageData(0, 0, w, h).data, w, h, pitch, scale.grain, scale.abrasive);
  const detail = new THREE.DataTexture(data, w, h, THREE.RGFormat);
  detail.unpackAlignment = 1;
  detail.wrapS = detail.wrapT = THREE.RepeatWrapping;
  detail.generateMipmaps = true;
  // Filter scalar heights independently of the photo’s anisotropy.
  detail.minFilter = THREE.LinearMipmapLinearFilter;
  detail.magFilter = THREE.LinearFilter;
  detail.needsUpdate = true;
  reliefMaps.set(map, {detail, metrics: new THREE.Vector3(peak/scale.width, peak/scale.height, scale.grain)});
}

// Use the final map UV for both cut and instanced stones. Reconstruct the
// tangent directions in view space, including rotated units and kerb sides.
const sampleSurface = `
  // Break up repeated rows of chips with a shallow, continuous metric
  // offset. Use the same UVs for the photo and the relief.
  vec2 sigPhase = vMapUv.yx / aggregateMetrics.yx;
  vec2 sigUV = vMapUv + aggregateMetrics.xy *
    (1.45 * sin(sigPhase * vec2(.067, .079)) + .57 * sin(sigPhase * vec2(.115, .127)));
  vec2 sigDx = dFdx(sigUV), sigDy = dFdy(sigUV);
  vec3 sigX = dFdx(-vViewPosition), sigY = dFdy(-vViewPosition);
  float sigDet = sigDx.x*sigDy.y - sigDx.y*sigDy.x;
  vec3 sigU = sigX*sigDy.y - sigY*sigDx.y;
  vec3 sigV = sigY*sigDx.x - sigX*sigDy.x;
  sigU *= sign(sigDet) / max(length(sigU), 1.e-12);
  sigV *= sign(sigDet) / max(length(sigV), 1.e-12);
  float footprint = sqrt(length(cross(sigX, sigY))) / aggregateMetrics.z;
  // Skip the parallax march as soon as the grain is smaller than a pixel.
  // Its filtered normals still catch the light a little further out.
  float sigWeight = 1.0 - smoothstep(.76, 2.15, footprint);
  float reliefWeight = 1.0 - smoothstep(.55, 1.15, footprint);
  vec2 sigStone = vec2(0.);
  if (reliefWeight > 0.) {
    vec3 eye = normalize(vViewPosition);
    vec2 ray = vec2(dot(eye,sigU), dot(eye,sigV)) * aggregateMetrics.xy
      * reliefWeight / max(abs(dot(eye,normalize(vNormal))), .36);
    // March towards the binder, then refine the first hit.
    float prev = 1.0 - textureGrad(aggregateDetail, sigUV + ray, sigDx, sigDy).r;
    for (int i=1; i<=4; ++i) {
      float z = 1.0 - float(i)*.25;
      float gap = z - textureGrad(aggregateDetail, sigUV + ray*z, sigDx, sigDy).r;
      if (gap <= 0.) {
        sigUV += ray * (z + .25 * (-gap) / max(prev-gap, 1.e-5));
        break;
      }
      prev = gap;
    }
  }
  vec2 grainDx = .78 * sigDx, grainDy = .78 * sigDy;
  if (sigWeight > 0.) sigStone = textureGrad(aggregateDetail, sigUV, grainDx, grainDy).rg;
  vec4 sampledDiffuseColor = textureGrad(map, sigUV, sigDx, sigDy);
  diffuseColor *= sampledDiffuseColor;
  diffuseColor.rgb *= 1.0 - .34 * sigWeight * sigStone.g;
`;

const shadeSurface = `
  #include <normal_fragment_maps>
  // Differentiate the same height used by parallax. Flat or missing data
  // gives zero tilt for every UV rotation. Sample half a peak height to
  // each side so the height difference is already a slope in metres/metre.
  if (sigWeight > 0. && sigStone.r > 0.) {
    vec2 u = vec2(.5*aggregateMetrics.x, 0.), v = vec2(0., .5*aggregateMetrics.y);
    vec2 slope = vec2(
      textureGrad(aggregateDetail, sigUV-u, grainDx, grainDy).r -
      textureGrad(aggregateDetail, sigUV+u, grainDx, grainDy).r,
      textureGrad(aggregateDetail, sigUV-v, grainDx, grainDy).r -
      textureGrad(aggregateDetail, sigUV+v, grainDx, grainDy).r);
    slope *= inversesqrt(1.0 + 1.8*dot(slope,slope));
    normal = normalize(normal + sigWeight * (sigU*slope.x + sigV*slope.y));
    roughnessFactor = clamp(roughnessFactor - .43 * sigWeight * sigStone.r, .47, 1.);
  }
`;

// Trace two short intervals towards the sun. A neighbouring chip blocks
// direct sunlight in the recess, while sky light and bounce are preserved.
const chipShadows = `
  #include <lights_fragment_end>
  #if NUM_DIR_LIGHTS > 0
    if (reliefWeight > 0. && sigStone.r > 0.) {
      vec3 sun = directionalLights[0].direction;
      vec2 travel = vec2(dot(sun,sigU), dot(sun,sigV)) * aggregateMetrics.xy
        / max(dot(sun, normalize(vNormal)), .22);
      float h1 = textureGrad(aggregateDetail, sigUV + .24*travel, sigDx, sigDy).r;
      float h2 = textureGrad(aggregateDetail, sigUV + .51*travel, sigDx, sigDy).r;
      float blocker = max(h1-.24,h2-.51) - sigStone.r;
      float visibility = 1.0 - .64 * reliefWeight * smoothstep(.015,.23,blocker);
      reflectedLight.directDiffuse *= visibility;
      reflectedLight.directSpecular *= visibility;
    }
  #endif
`;

// The same material can switch between plain and aggregate finishes many
// times. Keep uniforms stable across cached programs. Unaffected finishes do not
// pay for a sampler, extra derivatives or a parallax loop.
export function setAggregateRelief(material) {
  const relief = reliefMaps.get(material.map);
  let uniforms = controls.get(material);
  if (!uniforms) {
    if (!relief) return false;
    uniforms = {aggregateDetail: {value:null}, aggregateMetrics: {value:null}};
    controls.set(material, uniforms);
    const previous = material.onBeforeCompile;
    material.onBeforeCompile = function(shader, renderer) {
      previous.call(this, shader, renderer);
      if (!this.defines.AGGREGATE_RELIEF) return;
      Object.assign(shader.uniforms, uniforms);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform highp sampler2D aggregateDetail;
          uniform vec3 aggregateMetrics;`)
        .replace('#include <map_fragment>', sampleSurface)
        .replace('#include <normal_fragment_maps>', shadeSurface)
        .replace('#include <lights_fragment_end>', chipShadows);
    };
  }
  if (!!relief !== !!material.defines.AGGREGATE_RELIEF) {
    if (relief) material.defines.AGGREGATE_RELIEF = 1;
    else delete material.defines.AGGREGATE_RELIEF;
    material.needsUpdate = true;
  }
  uniforms.aggregateDetail.value = relief?.detail ?? null;
  uniforms.aggregateMetrics.value = relief?.metrics ?? null;
  return !!relief;
}
