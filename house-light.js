import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// Sky light on the house, baked once. Under the eaves and the canopy, in the corner
// between the garage and the house and deep in window reveals the walls see only part of
// the sky, so they get less of its light, as in a photograph; open walls stay as they were.
// The rest of the light (sun and its shadows, the yard's bounce in createYardEnvironment)
// is unchanged.
//
// The bake: the house is drawn from 64 directions spread evenly over the sky, as for a
// shadow map, and every cell of a 128 × 24 × 128 grid around it (31 cm across, 33 cm
// high) counts which directions it can see: the share of sky it sees and the mean
// direction of what it sees (define HOUSE_SKY_OFF on a material to compare without it). A wall then reads the grid just in front of itself and
// takes the sky share of its own half of the sky from that (a straight-line fit of
// visibility over direction). A frame costs one texture read per house pixel.

export const HOUSE_LIGHT = Object.freeze({
  area: [-20, 20, 0, 8, -20, 20], size: [128, 24, 128], directions: 64, depthSize: 1024,
  // A cell within 25 cm behind a surface counts as on it, so walls do not shade themselves.
  bias: .25, offset: .12,
  // Light the hidden sky would have sent arrives partly as light from other lit walls.
  bounce: .15
});

const vertexShader = 'varying vec2 vUv;\nvoid main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';

export function createHouseLight() {
  const [x0, x1, y0, y1, z0, z1] = HOUSE_LIGHT.area;
  const empty = new THREE.Data3DTexture(new Uint8Array([255, 0, 128, 0]), 1, 1, 1);
  empty.needsUpdate = true;
  const uniforms = {
    houseSky: {value: empty},
    houseSkyMin: {value: new THREE.Vector3(x0, y0, z0)},
    houseSkyScale: {value: new THREE.Vector3(1 / (x1 - x0), 1 / (y1 - y0), 1 / (z1 - z0))},
    houseSkyStrength: {value: 0},
    houseSkyBounce: {value: HOUSE_LIGHT.bounce}
  };
  const patched = new WeakSet();

  function patch(material) {
    if (patched.has(material) || !material.isMeshStandardMaterial) return;
    patched.add(material);
    const facade = !!material.userData.facadePaint;
    const compile = material.onBeforeCompile, key = material.customProgramCacheKey();
    material.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = 'varying vec3 vHouseWorld;\nvarying vec3 vHouseNormal;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec4 housePoint = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            housePoint = instanceMatrix * housePoint;
          #endif
          vHouseWorld = (modelMatrix * housePoint).xyz;
          vHouseNormal = normalize(mat3(modelMatrix) * objectNormal);
        }`);
      shader.fragmentShader = `varying vec3 vHouseWorld;
        varying vec3 vHouseNormal;
        uniform sampler3D houseSky;
        uniform vec3 houseSkyMin, houseSkyScale;
        uniform float houseSkyStrength, houseSkyBounce;
        ` + shader.fragmentShader.replace('#include <lights_fragment_end>', `#ifndef HOUSE_SKY_OFF
        {
          vec3 houseN = normalize(vHouseNormal) * (gl_FrontFacing ? 1.0 : -1.0);
          vec3 houseQ = (vHouseWorld + houseN * ${HOUSE_LIGHT.offset.toFixed(3)} - houseSkyMin) * houseSkyScale;
          float houseInside = step(0.0, min(houseQ.x, min(houseQ.y, houseQ.z))) * step(max(houseQ.x, max(houseQ.y, houseQ.z)), 1.0);
          // Stored: mean visibility E[V] and E[V d] over the upper half of the sphere.
          vec4 houseMoments = texture(houseSky, houseQ.xzy);
          // Visibility as a + b·d, fitted to those moments (uniform directions: mean (0, .5, 0),
          // variances 1/3, 1/12, 1/3).
          vec3 houseB = (houseMoments.yzw - houseMoments.x * vec3(0.0, .5, 0.0)) * vec3(3.0, 12.0, 3.0);
          float houseA = houseMoments.x - .5 * houseB.y;
          // The cosine-weighted mean direction of the sky this surface faces.
          vec3 houseFacing = .667 * houseN + vec3(0.0, .424 * (1.0 - houseN.y), 0.0);
          float houseSeen = clamp(houseA + dot(houseB, houseFacing), 0.0, 1.0);
          // Only the sky's share of the surface's light is affected; downward faces see the yard.
          float houseShare = clamp(.5 + .5 * houseN.y, 0.0, 1.0);
          float houseLit = mix(1.0, houseSeen + (1.0 - houseSeen) * houseSkyBounce, houseShare * houseSkyStrength * houseInside);
          iblIrradiance *= houseLit;
          radiance *= houseLit;
        }
        #endif
        #include <lights_fragment_end>`);
      // Reuse the plaster's roughness noise at two world scales. The slight
      // variation continues across UV seams. Ground splash fades up the plinth.
      if (facade) shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        #ifdef USE_ROUGHNESSMAP
          vec2 wallUV = vec2(vHouseWorld.x + vHouseWorld.z, vHouseWorld.y);
          float mineral = texture2D(roughnessMap, wallUV * .31).r - .88;
          float lime = texture2D(roughnessMap, wallUV * .021).r - .88;
          float skirting = 1.0 - smoothstep(.055, .38 + .38 * lime, vHouseWorld.y);
          diffuseColor.rgb *= (1.0 + .46 * mineral + .32 * lime) * (1.0 - .19 * skirting);
        #endif`);
    };
    material.customProgramCacheKey = () => key + (facade ? '-house-sky-facade' : '-house-sky');
    material.needsUpdate = true;
  }

  // House surfaces, not the closed window reveals (realistic-light.js dimInteriors).
  function cover(house) {
    house.traverse(object => {
      if (!object.isMesh) return;
      for (const material of Array.isArray(object.material) ? object.material : [object.material])
        if (material && !material.userData.interior) patch(material);
    });
  }

  function bake(renderer, house) {
    const {size: [nx, ny, nz], directions, depthSize, bias} = HOUSE_LIGHT;
    const depthTarget = new THREE.WebGLRenderTarget(depthSize, depthSize, {depthBuffer: true});
    depthTarget.depthTexture = new THREE.DepthTexture(depthSize, depthSize);
    const volume = new THREE.WebGL3DRenderTarget(nx, nz, ny, {type: THREE.HalfFloatType, depthBuffer: false});
    volume.texture.minFilter = volume.texture.magFilter = THREE.LinearFilter;
    const camera = new THREE.OrthographicCamera();
    const occluders = new THREE.Scene();
    occluders.overrideMaterial = new THREE.MeshBasicMaterial({side: THREE.DoubleSide, colorWrite: false});
    const count = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: {
        depths: {value: depthTarget.depthTexture}, toLight: {value: new THREE.Matrix4()}, direction: {value: new THREE.Vector3()},
        area: {value: new THREE.Vector4(x0, z0, x1 - x0, z1 - z0)}, height: {value: 0}, weight: {value: 1 / directions}, bias: {value: 0}
      },
      vertexShader,
      fragmentShader: `uniform sampler2D depths;
        uniform mat4 toLight;
        uniform vec3 direction;
        uniform vec4 area;
        uniform float height, weight, bias;
        varying vec2 vUv;
        void main(){
          vec2 xz = area.xy + vUv * area.zw;
          vec4 clip = toLight * vec4(xz.x, height, xz.y, 1.0);
          vec3 p = clip.xyz / clip.w * .5 + .5;
          float seen = p.z <= texture2D(depths, p.xy).x + bias ? 1.0 : 0.0;
          gl_FragColor = vec4(seen, seen * direction) * weight;
        }`,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
      depthTest: false, depthWrite: false
    }));

    const parent = house.parent, index = parent ? parent.children.indexOf(house) : -1;
    occluders.add(house);
    const previousTarget = renderer.getRenderTarget(), autoClear = renderer.autoClear;
    const clearColor = renderer.getClearColor(new THREE.Color()), clearAlpha = renderer.getClearAlpha();
    const center = new THREE.Vector3((x0 + x1) / 2, 0, (z0 + z1) / 2), corner = new THREE.Vector3();
    const box = new THREE.Box3(), {toLight, direction, height, bias: depthBias} = count.material.uniforms;
    try {
      renderer.setClearColor(0x000000, 0);
      for (let layer = 0; layer < ny; layer++) {renderer.setRenderTarget(volume, layer); renderer.clear(true, false, false);}
      for (let i = 0; i < directions; i++) {
        // Even over the upper half of the sphere (equal areas), as the fit in the shader assumes.
        const y = (i + .5) / directions, r = Math.sqrt(1 - y * y), phi = i * 2.399963229728653;
        const dir = direction.value.set(r * Math.cos(phi), y, r * Math.sin(phi));
        camera.position.copy(center).addScaledVector(dir, 60);
        camera.up.set(0, 1, 0);
        if (dir.y > .98) camera.up.set(0, 0, -1);
        camera.lookAt(center); camera.updateMatrixWorld(true);
        box.makeEmpty();
        for (const x of [x0, x1]) for (const h of [-.5, 14]) for (const z of [z0, z1])
          box.expandByPoint(corner.set(x, h, z).applyMatrix4(camera.matrixWorldInverse));
        Object.assign(camera, {left: box.min.x, right: box.max.x, bottom: box.min.y, top: box.max.y, near: Math.max(.1, -box.max.z - 1), far: -box.min.z + 1});
        camera.updateProjectionMatrix();
        renderer.autoClear = true;
        renderer.setRenderTarget(depthTarget);
        renderer.render(occluders, camera);
        toLight.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        depthBias.value = bias / (camera.far - camera.near);
        renderer.autoClear = false;
        for (let layer = 0; layer < ny; layer++) {
          height.value = y0 + (layer + .5) * (y1 - y0) / ny;
          renderer.setRenderTarget(volume, layer);
          count.render(renderer);
        }
      }
    } finally {
      if (parent) { parent.add(house); parent.children.splice(parent.children.indexOf(house), 1); parent.children.splice(index, 0, house); }
      renderer.setRenderTarget(previousTarget);
      renderer.autoClear = autoClear;
      renderer.setClearColor(clearColor, clearAlpha);
      depthTarget.depthTexture.dispose(); depthTarget.dispose();
      occluders.overrideMaterial.dispose();
      count.material.dispose(); count.dispose();
    }
    uniforms.houseSky.value = volume.texture;
    uniforms.houseSkyStrength.value = 1;
    return volume;
  }

  return {uniforms, patch, cover, bake};
}
