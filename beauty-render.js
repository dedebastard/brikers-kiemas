import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// "Gražus vaizdas": one still picture drawn over a few seconds instead of one frame.
// Many frames are averaged, and each one differs:
//  - the camera moves by a fraction of a pixel (clean edges, joints and grass),
//  - the sun moves within its disc (true soft shadow edges),
//  - the sky light comes past real occluders: each frame draws the yard as a shadow map
//    from two directions of the sky, and every surface keeps the sky light of the
//    directions it can see. A few hundred directions add up to sky shading under the
//    plants, eaves, trees and kerbs alike, as in a path-traced picture.
// Frames are averaged before tone mapping, so the result is exact, not just smoothed.
// While nothing is drawn this way the patched shaders skip the extra work (a uniform).

export const BEAUTY = Object.freeze({
  seconds: 6, minSamples: 24, maxSamples: 192,
  // The average replaces the usual picture once it has this many frames.
  firstShown: 8,
  sky: {
    // Occluders and receivers within this box (x, y, z); outside it the sky is open.
    area: [-24, 24, -.5, 16, -24, 24], mapSize: 2048, compactMapSize: 1024,
    // Receivers are moved off their surface (m), and a depth margin grows with the slope.
    offset: .05, bias: .03, slope: 1.5,
    // Light the hidden sky would have sent arrives partly as light from lit surfaces.
    bounce: .15
  }
});

// Directions over the upper half of the sky, as a sequence whose every start is evenly
// spread (R2). Density (1 + 2·up) / 4π: level ground and walls both get enough of them.
export function skyDirection(index, target = new THREE.Vector3()) {
  const u = (.5 + index * .7548776662466927) % 1, v = (.5 + index * .5698402909980532) % 1;
  const up = (Math.sqrt(1 + 8 * u) - 1) / 2, side = Math.sqrt(Math.max(0, 1 - up * up)), angle = 2 * Math.PI * v;
  return target.set(side * Math.cos(angle), up, side * Math.sin(angle));
}

// Shadow casters are put on this layer while the sky maps are drawn.
const SKY_LAYER = 7;

export function createBeautySky({compact = false} = {}) {
  const {area, offset, bias, slope, bounce} = BEAUTY.sky;
  const size = compact ? BEAUTY.sky.compactMapSize : BEAUTY.sky.mapSize;
  const [x0, x1, y0, y1, z0, z1] = area;
  const empty = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  empty.needsUpdate = true;
  const uniforms = {
    beautyOn: {value: 0},
    beautyViewInverse: {value: new THREE.Matrix4()},
    beautySky0: {value: empty}, beautySky1: {value: empty},
    beautySkyMatrix0: {value: new THREE.Matrix4()}, beautySkyMatrix1: {value: new THREE.Matrix4()},
    // xyz: direction to the sky, w: 1 / (1 + 2·up), the inverse of its relative density.
    beautyDir0: {value: new THREE.Vector4(0, 1, 0, 1 / 3)}, beautyDir1: {value: new THREE.Vector4(0, 1, 0, 1 / 3)},
    // x: depth margin per metre of depth range, y: margin growth with slope, z: texel (m).
    beautySkyBias: {value: new THREE.Vector3()}
  };
  // Depth of everything that casts shadows, seen from each direction. Drawn with a plain
  // material: the plants and trees are real geometry, none is cut out by a texture.
  const maps = [0, 1].map(() => {
    const target = new THREE.WebGLRenderTarget(size, size, {depthBuffer: true});
    target.depthTexture = new THREE.DepthTexture(size, size);
    return target;
  });
  const cameras = [0, 1].map(() => {
    const camera = new THREE.OrthographicCamera();
    camera.layers.set(SKY_LAYER);
    return camera;
  });
  const occluderMaterial = new THREE.MeshBasicMaterial({side: THREE.DoubleSide, colorWrite: false});
  const toTexture = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
  const patched = new WeakSet();

  function patch(material) {
    if (patched.has(material) || !material.isMeshStandardMaterial || material.userData.interior) return;
    patched.add(material);
    const compile = material.onBeforeCompile, key = material.customProgramCacheKey();
    material.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', `uniform float beautyOn;
        uniform mat4 beautyViewInverse;
        uniform sampler2D beautySky0, beautySky1;
        uniform mat4 beautySkyMatrix0, beautySkyMatrix1;
        uniform vec4 beautyDir0, beautyDir1;
        uniform vec3 beautySkyBias;
        // Share of this point's 2 × 2 nearest map texels that are not in front of it.
        float beautySkySeen(sampler2D map, mat4 toMap, vec3 point, vec3 normal, vec3 dir) {
          vec3 q = (toMap * vec4(point, 1.0)).xyz;
          if (min(q.x, min(q.y, q.z)) < 0.0 || max(q.x, max(q.y, q.z)) > 1.0) return 1.0;
          float c = clamp(dot(normal, dir), .05, 1.0);
          float z = q.z - beautySkyBias.x * (1.0 + beautySkyBias.y * sqrt(1.0 - c * c) / c);
          vec2 size = vec2(textureSize(map, 0)), f = q.xy * size - .5, base = floor(f), t = f - base;
          vec2 uv = (base + .5) / size, px = 1.0 / size;
          float a = step(z, texture2D(map, uv).x);
          float b = step(z, texture2D(map, uv + vec2(px.x, 0.0)).x);
          float d = step(z, texture2D(map, uv + vec2(0.0, px.y)).x);
          float e = step(z, texture2D(map, uv + px).x);
          return mix(mix(a, b, t.x), mix(d, e, t.x), t.y);
        }
        void main() {`).replace('#include <lights_fragment_end>', `if (beautyOn > .5) {
          vec3 beautyN = normalize((beautyViewInverse * vec4(geometryNormal, 0.0)).xyz);
          vec3 beautyP = (beautyViewInverse * vec4(-vViewPosition, 1.0)).xyz + beautyN * ${offset.toFixed(3)};
          // Sky light lost to this frame's two directions, against the open sky this
          // surface faces (pi (1 + n.y) / 2): an unbiased estimate, exact for open sky.
          float beautyW0 = max(dot(beautyN, beautyDir0.xyz), 0.0) * beautyDir0.w;
          float beautyW1 = max(dot(beautyN, beautyDir1.xyz), 0.0) * beautyDir1.w;
          float beautyLost = (beautyW0 > 0.0 ? (1.0 - beautySkySeen(beautySky0, beautySkyMatrix0, beautyP, beautyN, beautyDir0.xyz)) * beautyW0 : 0.0)
            + (beautyW1 > 0.0 ? (1.0 - beautySkySeen(beautySky1, beautySkyMatrix1, beautyP, beautyN, beautyDir1.xyz)) * beautyW1 : 0.0);
          float beautySeen = 1.0 - 4.0 * beautyLost / max(1.0 + beautyN.y, .3);
          // Only the sky's share of the light changes; downward faces see the yard.
          float beautyShare = clamp(.5 + .5 * beautyN.y, 0.0, 1.0);
          float beautyLit = mix(1.0, beautySeen + (1.0 - beautySeen) * ${bounce.toFixed(3)}, beautyShare);
          iblIrradiance *= beautyLit;
          radiance *= beautyLit;
        }
        #include <lights_fragment_end>`);
    };
    material.customProgramCacheKey = () => key + '-beauty-sky';
    material.needsUpdate = true;
  }

  // Every lit surface: house, paving, kerbs, lawn, plants, trees.
  function cover(scene) {
    scene.traverse(object => {
      if (!object.isMesh) return;
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) if (material) patch(material);
    });
  }

  const center = new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), corner = new THREE.Vector3(), box = new THREE.Box3();
  // Draws this frame's two sky maps. The paving is flat and left out: it hides no sky.
  // Call it before the sun's shadow map is marked for update: three.js would redraw that
  // map from this camera, which sees only the casters on SKY_LAYER.
  function render(renderer, scene, directions, skip = []) {
    const skipped = new Set(), marked = [];
    for (const root of skip) root?.traverse(object => skipped.add(object));
    scene.traverse(object => {
      if (object.isMesh && object.castShadow && !skipped.has(object)) {object.layers.enable(SKY_LAYER); marked.push(object);}
    });
    const background = scene.background, override = scene.overrideMaterial;
    const previousTarget = renderer.getRenderTarget(), autoClear = renderer.autoClear;
    const clearColor = renderer.getClearColor(new THREE.Color()), clearAlpha = renderer.getClearAlpha();
    scene.background = null; scene.overrideMaterial = occluderMaterial;
    renderer.autoClear = true;
    try {
      cameras.forEach((camera, i) => {
        const dir = directions[i];
        camera.position.copy(center).addScaledVector(dir, 100);
        camera.up.set(0, 1, 0);
        if (dir.y > .98) camera.up.set(0, 0, -1);
        camera.lookAt(center); camera.updateMatrixWorld(true);
        box.makeEmpty();
        for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1])
          box.expandByPoint(corner.set(x, y, z).applyMatrix4(camera.matrixWorldInverse));
        Object.assign(camera, {left: box.min.x, right: box.max.x, bottom: box.min.y, top: box.max.y, near: Math.max(.1, -box.max.z - 1), far: -box.min.z + 1});
        camera.updateProjectionMatrix();
        renderer.setRenderTarget(maps[i]);
        renderer.render(scene, camera);
        uniforms['beautySky' + i].value = maps[i].depthTexture;
        uniforms['beautySkyMatrix' + i].value.copy(toTexture).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
        uniforms['beautyDir' + i].value.set(dir.x, dir.y, dir.z, 1 / (1 + 2 * dir.y));
      });
      const camera = cameras[0], range = camera.far - camera.near;
      const texel = Math.max(camera.right - camera.left, camera.top - camera.bottom) / size;
      uniforms.beautySkyBias.value.set(bias / range, slope * texel / bias, texel);
    } finally {
      for (const object of marked) object.layers.disable(SKY_LAYER);
      scene.background = background; scene.overrideMaterial = override;
      renderer.setRenderTarget(previousTarget);
      renderer.autoClear = autoClear; renderer.setClearColor(clearColor, clearAlpha);
    }
  }

  function dispose() {
    for (const map of maps) {map.depthTexture.dispose(); map.dispose();}
    occluderMaterial.dispose();
  }

  return {uniforms, patch, cover, render, dispose};
}

// Running average of linear (not yet tone-mapped) frames in a float target.
export function createAccumulator(renderer) {
  const precise = renderer.extensions.has('EXT_color_buffer_float') && renderer.extensions.has('EXT_float_blend');
  const target = new THREE.WebGLRenderTarget(1, 1, {type: precise ? THREE.FloatType : THREE.HalfFloatType, depthBuffer: false});
  const quad = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: {frame: {value: null}, weight: {value: 1}},
    vertexShader: 'varying vec2 vUv;\nvoid main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    // Both targets have the same size. A filtered read can spread a non-finite
    // HDR sample to its neighbours and poison their averages for the entire shot.
    fragmentShader: `uniform sampler2D frame;
      uniform float weight;
      bool invalidSample(vec3 c) { return any(isnan(c)) || any(isinf(c)); }
      void main() {
        ivec2 p = ivec2(gl_FragCoord.xy);
        vec3 c = texelFetch(frame, p, 0).rgb;
        if (invalidSample(c)) {
          if (weight < 1.) discard; // keep the previous average
          // First sample of a new shot must also replace any old target data.
          int dx = p.x > 0 ? -1 : min(1, textureSize(frame, 0).x - 1);
          c = texelFetch(frame, p + ivec2(dx, 0), 0).rgb;
          if (invalidSample(c)) c = vec3(0.);
        }
        gl_FragColor = vec4(c, weight);
      }`,
    // Colour: new = old + (frame - old) · weight. Alpha stays the first frame's 1.
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    depthTest: false, depthWrite: false
  }));
  return {
    target,
    add(source, index) {
      if (target.width !== source.width || target.height !== source.height) target.setSize(source.width, source.height);
      quad.material.uniforms.frame.value = source.texture;
      quad.material.uniforms.weight.value = 1 / (index + 1);
      quad.material.blending = index ? THREE.CustomBlending : THREE.NoBlending;
      const previous = renderer.getRenderTarget(), autoClear = renderer.autoClear;
      renderer.autoClear = false;
      renderer.setRenderTarget(target);
      quad.render(renderer);
      renderer.setRenderTarget(previous);
      renderer.autoClear = autoClear;
    },
    dispose() {
      target.dispose();
      quad.dispose();
    }
  };
}
