import * as THREE from 'three';

// Approximate visible grain widths in the source photos. The same millimetres
// per *grain* need different metres per image. Keep the two physical scales
// independent of the paver, laying pattern and kerb dimensions.
const grainPixels = {
  'daile-signature-white-marble.webp': 8.5,
  'daile-signature-black-marble.webp': 9.0,
  'daile-signature-white-pearl.webp': 4.9,
  'signature-white-marble.webp': 20.5,
  'signature-quartz.webp': 21,
  'ia-white-marble.webp': 17,
  'ia-black-marble.webp': 12.5,
  'ia-white-pearl.webp': 8.5,
  'shared-signature-black-pearl.webp': 2.2
};

export function signatureScale(file, width, height) {
  const pixels = grainPixels[file];
  if (!pixels) return null;
  const grain = file === 'shared-signature-black-pearl.webp' ? .0008 : .0021;
  return {grain, width: width * grain / pixels, height: height * grain / pixels};
}

// The clean 490 x 210 interior in each Komo atlas is also the Daile
// photograph. Reuse it to repeat within a stone without repeating grout.
export function signatureSource(id) {
  if (id.endsWith('signature-black-pearl')) return 'signature-black-pearl';
  if (id.startsWith('komo-signature-')) return id.replace('komo-', 'daile-');
  if (id === 'signature-white-pearl' || id === 'signature-black-marble') return 'daile-' + id;
  return id;
}

const reliefMaps = new WeakMap();
const controls = new WeakMap();

// Contrast with the surrounding binder finds pale chips AND dark chips.
// A soft crown, rather than raw luminance, keeps dark mineral flecks raised.
// Input rows run down the photo. Store bottom-up for WebGL, with +V upwards.
export function reliefPixels(rgba, width, height, pitch, peak) {
  const count = width * height;
  const luma = new Float32Array(count), heights = new Float32Array(count);
  const packed = new Uint8Array(4 * count);
  for (let i = 0; i < count; i++) {
    luma[i] = .21 * rgba[4*i] + .72 * rgba[4*i+1] + .07 * rgba[4*i+2];
  }
  for (let y = 0; y < height; y++) {
    const row = y * width;
    const up = ((y+height-1) % height) * width, down = ((y+1) % height) * width;
    const above = ((y+height-3) % height) * width, below = ((y+3) % height) * width;
    for (let x = 0; x < width; x++) {
      const i = row+x, left = (x+width-1) % width, right = (x+1) % width;
      const west = (x+width-3) % width, east = (x+3) % width;
      const local = (4*luma[i] + luma[up+x] + luma[down+x] + luma[row+left] + luma[row+right]) / 8;
      const base = (luma[above+x] + luma[below+x] + luma[row+west] + luma[row+east]
        + luma[above+west] + luma[above+east] + luma[below+west] + luma[below+east]) / 8;
      const delta = local - base;
      const d = Math.abs(delta) * (delta < 0 ? .8 : 1);
      heights[i] = d*d / (d*d + 19*19);
    }
  }
  const slope = peak / (2 * pitch);
  const encode = v => Math.round(128 + 127 * Math.max(-1, Math.min(1, v)));
  for (let y = 0; y < height; y++) {
    const up = ((y+height-1) % height) * width, down = ((y+1) % height) * width;
    for (let x = 0; x < width; x++) {
      const i = y * width + x, j = 4 * ((height-1-y)*width + x);
      const l = heights[x ? i-1 : i+width-1], r = heights[x+1 < width ? i+1 : i-width+1];
      const t = heights[up+x], b = heights[down+x], h = heights[i];
      packed[j] = encode((l-r)*slope);
      packed[j+1] = encode((b-t)*slope);
      packed[j+2] = Math.round(255*h);
      packed[j+3] = Math.round(255*Math.max(0, (l+r+t+b)*.25 - h));
    }
  }
  return packed;
}

export function prepareSignature(map, file) {
  const scale = signatureScale(file, map.image.width, map.image.height);
  if (!scale) return;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1/scale.width, 1/scale.height);
  // One lazy, bounded texture per source photograph. No per-stone geometry.
  const pitch = Math.max(scale.grain / 6, scale.width / 1024, scale.height / 1024);
  const peak = scale.grain * .30;
  const canvas = document.createElement('canvas');
  const w = canvas.width = Math.round(scale.width / pitch);
  const h = canvas.height = Math.round(scale.height / pitch);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(map.image, 0, 0, w, h);
  const data = reliefPixels(ctx.getImageData(0, 0, w, h).data, w, h, pitch, peak);
  const detail = new THREE.DataTexture(data, w, h);
  detail.wrapS = detail.wrapT = THREE.RepeatWrapping;
  detail.generateMipmaps = true;
  detail.minFilter = THREE.LinearMipmapLinearFilter;
  detail.magFilter = THREE.LinearFilter;
  detail.anisotropy = Math.min(4, map.anisotropy);
  detail.needsUpdate = true;
  reliefMaps.set(map, {detail, metrics: new THREE.Vector3(peak/scale.width, peak/scale.height, scale.grain)});
}

// Use the final map UV for both cut and instanced stones. Reconstruct the
// tangent directions in view space, including rotated units and kerb sides.
const sampleSurface = `
  // Break up repeated rows of chips with a shallow, continuous metric
  // offset. Filter the height and colour with exactly the same footprint.
  vec2 sigPhase = vMapUv.yx / signatureMetrics.yx;
  vec2 sigUV = vMapUv + signatureMetrics.xy *
    (1.45 * sin(sigPhase * vec2(.067, .079)) + .57 * sin(sigPhase * vec2(.115, .127)));
  vec2 sigDx = dFdx(sigUV), sigDy = dFdy(sigUV);
  vec3 sigX = dFdx(-vViewPosition), sigY = dFdy(-vViewPosition);
  float sigDet = sigDx.x*sigDy.y - sigDx.y*sigDy.x;
  vec3 sigU = sigX*sigDy.y - sigY*sigDx.y;
  vec3 sigV = sigY*sigDx.x - sigX*sigDy.x;
  sigU *= sign(sigDet) / max(length(sigU), 1.e-12);
  sigV *= sign(sigDet) / max(length(sigV), 1.e-12);
  float footprint = sqrt(length(cross(sigX, sigY))) / signatureMetrics.z;
  float sigWeight = 1.0 - smoothstep(.5, 2.2, footprint);
  vec4 sigStone = vec4(0.);
  if (sigWeight > 0.) {
    // March from the crowns towards the binder, then refine the first hit.
    // Limit the lateral travel at grazing angles and preserve the original
    // filter footprint across occlusions, where displaced derivatives jump.
    vec3 eye = normalize(vViewPosition);
    vec2 ray = vec2(dot(eye,sigU), dot(eye,sigV)) * signatureMetrics.xy
      * sigWeight / max(abs(dot(eye,normalize(vNormal))), .36);
    float prev = 1.0 - textureGrad(signatureDetail, sigUV + ray, sigDx, sigDy).b;
    for (int i=1; i<=4; ++i) {
      float z = 1.0 - float(i)*.25;
      float gap = z - textureGrad(signatureDetail, sigUV + ray*z, sigDx, sigDy).b;
      if (gap <= 0.) {
        sigUV += ray * (z + .25 * (-gap) / max(prev-gap, 1.e-5));
        break;
      }
      prev = gap;
    }
    sigStone = textureGrad(signatureDetail, sigUV, sigDx, sigDy);
  }
  vec4 sampledDiffuseColor = textureGrad(map, sigUV, sigDx, sigDy);
  diffuseColor *= sampledDiffuseColor;
  diffuseColor.rgb *= 1.0 - .28 * sigWeight * sigStone.a;
`;

const shadeSurface = `
  #include <normal_fragment_maps>
  if (sigWeight > 0.) {
    vec2 slope = (255.0 * sigStone.rg - 128.0) / 127.0;
    normal = normalize(normal + sigWeight * (sigU*slope.x + sigV*slope.y));
    roughnessFactor = clamp(roughnessFactor - .26 * sigWeight * sigStone.b, .45, 1.);
  }
`;

// The same material can switch between plain, Colormix and Signature many
// times. Keep uniforms stable across cached programs. Other finishes do not
// pay for a sampler, extra derivatives or a parallax loop.
export function setSignatureRelief(material) {
  const relief = reliefMaps.get(material.map);
  let uniforms = controls.get(material);
  if (!uniforms) {
    if (!relief) return false;
    uniforms = {signatureDetail: {value:null}, signatureMetrics: {value:null}};
    controls.set(material, uniforms);
    const previous = material.onBeforeCompile;
    material.onBeforeCompile = function(shader, renderer) {
      previous.call(this, shader, renderer);
      if (!this.defines.SIGNATURE_RELIEF) return;
      Object.assign(shader.uniforms, uniforms);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D signatureDetail;
          uniform vec3 signatureMetrics;`)
        .replace('#include <map_fragment>', sampleSurface)
        .replace('#include <normal_fragment_maps>', shadeSurface);
    };
  }
  if (!!relief !== !!material.defines.SIGNATURE_RELIEF) {
    if (relief) material.defines.SIGNATURE_RELIEF = 1;
    else delete material.defines.SIGNATURE_RELIEF;
    material.needsUpdate = true;
  }
  uniforms.signatureDetail.value = relief?.detail ?? null;
  uniforms.signatureMetrics.value = relief?.metrics ?? null;
  return !!relief;
}
