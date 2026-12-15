import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// How much of the sky each spot of the yard sees past the house. Next to a wall half
// the sky is gone, under the garage canopy more; there sky light (and the sky's
// reflection) is weaker, as in the path-traced reference. Sunlight is unaffected:
// the sun's own shadow map handles that.
//
// Baked once after the first frame: the house is drawn from 48 directions spread over
// the sky (cosine-weighted), as for a shadow map, and every ground point counts the
// directions it can see. The result is a 512 × 512 map of 40 × 40 m around the house.

export const SKY_OCCLUSION = Object.freeze({area: [-20, 20, -20, 20], size: 512, depthSize: 1024, directions: 48, height: .07});

const vertexShader = 'varying vec2 vUv;\nvoid main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';

export function createSkyOcclusion() {
  const [x0, x1, z0, z1] = SKY_OCCLUSION.area;
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.needsUpdate = true;
  const uniforms = {
    skyVisibility: {value: white},
    skyArea: {value: new THREE.Vector4(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0))},
    skyStrength: {value: 0}
  };
  const patched = new WeakSet();

  // Ground materials scale their sky light (diffuse and reflected) by the map.
  function patch(material) {
    if (patched.has(material) || !material.isMeshStandardMaterial) return;
    patched.add(material);
    const compile = material.onBeforeCompile, key = material.customProgramCacheKey();
    material.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = 'varying vec2 vSkyXZ;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec4 skyPoint = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            skyPoint = instanceMatrix * skyPoint;
          #endif
          vSkyXZ = (modelMatrix * skyPoint).xz;
        }`);
      shader.fragmentShader = 'varying vec2 vSkyXZ;\nuniform sampler2D skyVisibility;\nuniform vec4 skyArea;\nuniform float skyStrength;\n' +
        shader.fragmentShader.replace('#include <lights_fragment_end>', `#ifndef SKY_VISIBILITY_OFF
        {
          vec2 skyUV = (vSkyXZ - skyArea.xy) * skyArea.zw;
          float skyInside = step(0.0, min(skyUV.x, skyUV.y)) * step(max(skyUV.x, skyUV.y), 1.0);
          float skySeen = mix(1.0, texture2D(skyVisibility, vec2(skyUV.x, 1.0 - skyUV.y)).r, skyStrength * skyInside);
          iblIrradiance *= skySeen;
          radiance *= skySeen;
        }
        #endif
        #include <lights_fragment_end>`);
    };
    material.customProgramCacheKey = () => key + '-sky-visibility';
    material.needsUpdate = true;
  }

  // Everything outside the house: paving, kerbs, joint sand, lawn, grass, plants.
  function cover(scene, house) {
    scene.traverse(object => {
      if (object === house) return;
      if (!object.isMesh) return;
      for (let p = object.parent; p; p = p.parent) if (p === house) return;
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) patch(material);
    });
  }

  function bake(renderer, house) {
    const {size, depthSize, directions, height} = SKY_OCCLUSION;
    const depthTarget = new THREE.WebGLRenderTarget(depthSize, depthSize, {depthBuffer: true});
    depthTarget.depthTexture = new THREE.DepthTexture(depthSize, depthSize);
    const sum = new THREE.WebGLRenderTarget(size, size, {type: THREE.HalfFloatType, depthBuffer: false});
    const result = new THREE.WebGLRenderTarget(size, size, {depthBuffer: false});
    const camera = new THREE.OrthographicCamera();
    const occluders = new THREE.Scene();
    occluders.overrideMaterial = new THREE.MeshBasicMaterial({side: THREE.DoubleSide, colorWrite: false});
    const count = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: {
        depths: {value: depthTarget.depthTexture}, toLight: {value: new THREE.Matrix4()},
        area: {value: uniforms.skyArea.value}, weight: {value: 1 / directions}, bias: {value: 0}, height: {value: height}
      },
      vertexShader,
      fragmentShader: `uniform sampler2D depths;
        uniform mat4 toLight;
        uniform vec4 area;
        uniform float weight, bias, height;
        varying vec2 vUv;
        void main(){
          vec2 xz = area.xy + vec2(vUv.x, 1.0 - vUv.y) / area.zw;
          vec4 clip = toLight * vec4(xz.x, height, xz.y, 1.0);
          vec3 p = clip.xyz / clip.w * .5 + .5;
          float seen = p.z <= texture2D(depths, p.xy).x + bias ? 1.0 : 0.0;
          gl_FragColor = vec4(vec3(seen * weight), 1.0);
        }`,
      blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false
    }));
    // A small blur hides the steps between the directions.
    const blur = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: {source: {value: sum.texture}, texel: {value: 1 / size}},
      vertexShader,
      fragmentShader: `uniform sampler2D source;
        uniform float texel;
        varying vec2 vUv;
        void main(){
          float total = 0.0, weights = 0.0;
          for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) {
            float w = exp(-.18 * float(x * x + y * y));
            total += texture2D(source, vUv + vec2(x, y) * texel).r * w;
            weights += w;
          }
          gl_FragColor = vec4(vec3(total / weights), 1.0);
        }`,
      depthTest: false, depthWrite: false
    }));

    const parent = house.parent, index = parent ? parent.children.indexOf(house) : -1;
    occluders.add(house);
    const previousTarget = renderer.getRenderTarget(), autoClear = renderer.autoClear;
    const clearColor = renderer.getClearColor(new THREE.Color()), clearAlpha = renderer.getClearAlpha();
    const center = new THREE.Vector3((x0 + x1) / 2, 0, (z0 + z1) / 2), corner = new THREE.Vector3();
    const box = new THREE.Box3(), toLight = count.material.uniforms.toLight.value;
    try {
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(sum); renderer.clear(true, false, false);
      for (let i = 0; i < directions; i++) {
        // Cosine-weighted: equal counts stand for equal shares of a level surface's sky light.
        const r = Math.sqrt((i + .5) / directions), phi = i * 2.399963229728653;
        const dir = new THREE.Vector3(r * Math.cos(phi), Math.sqrt(1 - r * r), r * Math.sin(phi));
        camera.position.copy(center).addScaledVector(dir, 60);
        camera.up.set(0, 1, 0);
        if (dir.y > .98) camera.up.set(0, 0, -1);
        camera.lookAt(center); camera.updateMatrixWorld(true);
        box.makeEmpty();
        for (const x of [x0, x1]) for (const y of [-.5, 14]) for (const z of [z0, z1])
          box.expandByPoint(corner.set(x, y, z).applyMatrix4(camera.matrixWorldInverse));
        Object.assign(camera, {left: box.min.x, right: box.max.x, bottom: box.min.y, top: box.max.y, near: Math.max(.1, -box.max.z - 1), far: -box.min.z + 1});
        camera.updateProjectionMatrix();
        renderer.autoClear = true;
        renderer.setRenderTarget(depthTarget);
        renderer.render(occluders, camera);
        toLight.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        count.material.uniforms.bias.value = .03 / (camera.far - camera.near);
        renderer.autoClear = false;
        renderer.setRenderTarget(sum);
        count.render(renderer);
      }
      renderer.setRenderTarget(result);
      blur.render(renderer);
    } finally {
      if (parent) { parent.add(house); parent.children.splice(parent.children.indexOf(house), 1); parent.children.splice(index, 0, house); }
      renderer.setRenderTarget(previousTarget);
      renderer.autoClear = autoClear;
      renderer.setClearColor(clearColor, clearAlpha);
      depthTarget.depthTexture.dispose(); depthTarget.dispose(); sum.dispose();
      occluders.overrideMaterial.dispose();
      count.material.dispose(); count.dispose(); blur.material.dispose(); blur.dispose();
    }
    uniforms.skyVisibility.value = result.texture;
    uniforms.skyStrength.value = 1;
    return result;
  }

  return {uniforms, patch, cover, bake};
}
