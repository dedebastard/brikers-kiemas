import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// The views are fixed, so once a frame is shown nothing moves. A few more frames
// are then drawn with the camera shifted by a fraction of a pixel and averaged.
// Joints and grass blades thinner than a pixel settle into clean lines instead of
// dots. The first frame is the usual one, so nothing waits for the extra frames.
export function halton(index, base) {
  let fraction = 1, result = 0;
  for (let i = index; i > 0; i = Math.floor(i / base)) {
    fraction /= base;
    result += fraction * (i % base);
  }
  return result;
}
export const STILL_OFFSETS = Array.from({length: 32}, (_, i) => i ? [halton(i, 2) - .5, halton(i, 3) - .5] : [0, 0]);

const vertexShader = 'varying vec2 vUv;\nvoid main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';

export function createStillFrame(renderer) {
  // Display-ready colours are averaged, so a rare bright pixel cannot dominate.
  const target = new THREE.WebGLRenderTarget(1, 1, {type: THREE.HalfFloatType, depthBuffer: false});
  const add = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: {frame: {value: null}, weight: {value: 1}},
    vertexShader,
    fragmentShader: 'uniform sampler2D frame;\nuniform float weight;\nvarying vec2 vUv;\nvoid main(){gl_FragColor=vec4(texture2D(frame,vUv).rgb,weight);}',
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    depthTest: false, depthWrite: false
  }));
  const show = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: {frame: {value: target.texture}},
    vertexShader,
    fragmentShader: 'uniform sampler2D frame;\nvarying vec2 vUv;\nvoid main(){gl_FragColor=vec4(texture2D(frame,vUv).rgb,1.);}',
    depthTest: false, depthWrite: false
  }));
  const draw = (quad, destination) => {
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(destination);
    quad.render(renderer);
    renderer.autoClear = autoClear;
  };
  return {
    // Running average: frame n (from 0) gets the weight 1 / (n + 1).
    add(renderTarget, index) {
      if (target.width !== renderTarget.width || target.height !== renderTarget.height) target.setSize(renderTarget.width, renderTarget.height);
      const material = add.material;
      material.uniforms.frame.value = renderTarget.texture;
      material.uniforms.weight.value = 1 / (index + 1);
      material.blending = index ? THREE.CustomBlending : THREE.NoBlending;
      draw(add, target);
    },
    show() {
      draw(show, null);
    }
  };
}
