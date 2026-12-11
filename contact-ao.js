import { UnsignedByteType } from 'three';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';

const BLUR = /* glsl */`
  uniform sampler2D tDiffuse;
  uniform highp sampler2D tDepth;
  uniform vec2 resolution;
  uniform float cameraNear;
  uniform float cameraFar;
  uniform float depthTolerance;
  varying vec2 vUv;
  #include <packing>

  void main() {
    float depth = texture2D(tDepth, vUv).x;
    if (depth >= 1.0) {
      gl_FragColor = vec4(1.0);
      return;
    }
    float z = perspectiveDepthToViewZ(depth, cameraNear, cameraFar);
    float total = 0.0;
    float weight = 0.0;
    for (int y = -2; y <= 2; ++y) {
      for (int x = -2; x <= 2; ++x) {
        vec2 offset = vec2(float(x), float(y));
        vec2 uv = vUv + offset / resolution;
        float d = texture2D(tDepth, uv).x;
        float sampleZ = perspectiveDepthToViewZ(d, cameraNear, cameraFar);
        // Let the filter follow sloping paving, while rejecting steps
        // across silhouettes and the sky.
        float w = (d < 1.0 ? 1.0 : 0.0) * exp(
          -dot(offset, offset) * 0.25 - abs(sampleZ - z) / depthTolerance
        );
        total += texture2D(tDiffuse, uv).r * w;
        weight += w;
      }
    }
    gl_FragColor = vec4(vec3(total / max(0.001, weight)), 1.0);
  }
`;

const COMPOSITE = /* glsl */`
  uniform sampler2D tDiffuse;
  uniform float strength;
  varying vec2 vUv;
  void main() {
    float ao = texture2D(tDiffuse, vUv).r;
    gl_FragColor = vec4(vec3(mix(1.0, clamp(ao, 0.0, 1.0), strength)), 1.0);
  }
`;

export class ContactAOPass extends SSAOPass {
  constructor(scene, camera) {
    super(scene, camera, 1, 1, 32);
    this.detail = false;
    this.overhead = false;
    const uniforms = this.blurMaterial.uniforms;
    uniforms.tDepth = {value: this.normalRenderTarget.depthTexture};
    uniforms.cameraNear = {value: camera.near};
    uniforms.cameraFar = {value: camera.far};
    uniforms.depthTolerance = {value: .06};
    this.blurMaterial.fragmentShader = BLUR;
    this.copyMaterial.uniforms.strength = {value: .44};
    this.copyMaterial.fragmentShader = COMPOSITE;
    // These two textures only store an occlusion factor, not HDR colour.
    for (const target of [this.ssaoRenderTarget, this.blurRenderTarget]) {
      target.texture.type = UnsignedByteType;
      target.depthBuffer = false;
    }
  }

  setSize(width, height) {
    super.setSize(Math.max(1, Math.round(width * .65)), Math.max(1, Math.round(height * .65)));
  }

  updateCamera() {
    const camera = this.camera;
    const depthRange = camera.far - camera.near;
    const u = this.ssaoMaterial.uniforms;
    const blur = this.blurMaterial.uniforms;
    for (const uniforms of [u, blur, this.depthRenderMaterial.uniforms]) {
      uniforms.cameraNear.value = camera.near;
      uniforms.cameraFar.value = camera.far;
    }
    u.cameraProjectionMatrix.value.copy(camera.projectionMatrix);
    u.cameraInverseProjectionMatrix.value.copy(camera.projectionMatrixInverse);
    this.kernelRadius = this.detail ? .075 : this.overhead ? .115 : .24;
    this.copyMaterial.uniforms.strength.value = this.detail ? .35 : this.overhead ? .32 : .44;
    // Three's SSAO shader compares normalized linear depths, not metres.
    this.minDistance = (this.detail ? .002 : .008) / depthRange;
    this.maxDistance = (this.detail ? .10 : this.overhead ? .16 : .27) / depthRange;
    blur.depthTolerance.value = this.detail ? .035 : .11;
  }

  render(renderer, writeBuffer, readBuffer) {
    this.updateCamera();
    super.render(renderer, writeBuffer, readBuffer);
  }

  dispose() {
    this.ssaoMaterial.dispose();
    this.noiseTexture.dispose();
    super.dispose();
  }
}

export function hdrSamples(renderer) {
  const gl = renderer.getContext();
  const supported = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
  return Math.max(0, ...Array.from(supported || []).filter(n => n <= 4));
}
