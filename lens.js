import * as THREE from 'three';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// A camera lens, not a perfect pinhole: a little of every bright area spreads into a
// wide soft glow (veiling glare round the sky, white walls and sunlit kerbs), and the
// frame darkens gently toward its corners. Both are slight; they make the image read
// as a photograph without changing the colour of the paving.
//
// The glow is drawn once per view from the first frame at reduced size (a chain of
// half-size steps, then back up). The averaged still frames reuse it: it is far
// wider than their sub-pixel shifts.

export const LENS = Object.freeze({glow: .04, levels: 6, vignette: .2});

const vertexShader = 'varying vec2 vUv;\nvoid main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';

// 13 taps, weighted as in Jimenez (2014): no flicker from single bright texels.
const DOWN = `uniform sampler2D source;
uniform vec2 texel;
varying vec2 vUv;
vec3 tap(vec2 o){return min(texture2D(source,vUv+o*texel).rgb,vec3(64.));}
void main(){
  vec3 a=tap(vec2(-2,2)),b=tap(vec2(0,2)),c=tap(vec2(2,2));
  vec3 d=tap(vec2(-2,0)),e=tap(vec2(0,0)),f=tap(vec2(2,0));
  vec3 g=tap(vec2(-2,-2)),h=tap(vec2(0,-2)),i=tap(vec2(2,-2));
  vec3 j=tap(vec2(-1,1)),k=tap(vec2(1,1)),l=tap(vec2(-1,-1)),m=tap(vec2(1,-1));
  vec3 colour=e*.125+(a+c+g+i)*.03125+(b+d+f+h)*.0625+(j+k+l+m)*.125;
  gl_FragColor=vec4(colour,1.);
}`;

// 3×3 tent, added onto the next larger level.
const UP = `uniform sampler2D source;
uniform vec2 texel;
varying vec2 vUv;
void main(){
  vec3 s=texture2D(source,vUv).rgb*4.;
  s+=(texture2D(source,vUv+vec2(-1,0)*texel).rgb+texture2D(source,vUv+vec2(1,0)*texel).rgb+
      texture2D(source,vUv+vec2(0,-1)*texel).rgb+texture2D(source,vUv+vec2(0,1)*texel).rgb)*2.;
  s+=texture2D(source,vUv+vec2(-1,-1)*texel).rgb+texture2D(source,vUv+vec2(1,-1)*texel).rgb+
     texture2D(source,vUv+vec2(-1,1)*texel).rgb+texture2D(source,vUv+vec2(1,1)*texel).rgb;
  gl_FragColor=vec4(s/16.,1.);
}`;

export class LensPass extends OutputPass {
  constructor() {
    super();
    this.hold = false;
    this.valid = false;
    this.uniforms.tGlow = {value: null};
    this.uniforms.glow = {value: LENS.glow};
    this.uniforms.vignette = {value: LENS.vignette};
    this.uniforms.aspect = {value: 1};
    this.material.fragmentShader = this.material.fragmentShader
      .replace('uniform sampler2D tDiffuse;', `uniform sampler2D tDiffuse;
		uniform sampler2D tGlow;
		uniform float glow;
		uniform float vignette;
		uniform float aspect;`)
      .replace('gl_FragColor = texture2D( tDiffuse, vUv );', `gl_FragColor = texture2D( tDiffuse, vUv );
			// Glow mixes in (energy is kept), then the corners lose up to a fifth of their light.
			gl_FragColor.rgb = mix( gl_FragColor.rgb, texture2D( tGlow, vUv ).rgb * ${(1/LENS.levels).toFixed(6)}, glow );
			vec2 lensXY = ( vUv - 0.5 ) * vec2( aspect, 1.0 ) / ( 0.5 * sqrt( aspect * aspect + 1.0 ) );
			float lensR2 = dot( lensXY, lensXY );
			gl_FragColor.rgb *= 1.0 - vignette * lensR2 * lensR2;`);
    this.levels = [];
    const make = shader => new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: {source: {value: null}, texel: {value: new THREE.Vector2()}},
      vertexShader, fragmentShader: shader, depthTest: false, depthWrite: false
    }));
    this.down = make(DOWN);
    this.up = make(UP);
    this.up.material.blending = THREE.AdditiveBlending;
    this.up.material.transparent = true;
  }

  setSize(width, height) {
    this.uniforms.aspect.value = width / Math.max(1, height);
    for (const target of this.levels) target.dispose();
    this.levels = [];
    let w = width, h = height;
    for (let i = 0; i < LENS.levels; i++) {
      w = Math.max(1, Math.round(w / 2)); h = Math.max(1, Math.round(h / 2));
      this.levels.push(new THREE.WebGLRenderTarget(w, h, {type: THREE.HalfFloatType, depthBuffer: false}));
    }
    this.valid = false;
  }

  renderGlow(renderer, source) {
    const draw = (quad, input, target, texelFrom) => {
      quad.material.uniforms.source.value = input.texture ?? input;
      quad.material.uniforms.texel.value.set(1 / texelFrom.width, 1 / texelFrom.height);
      renderer.setRenderTarget(target);
      quad.render(renderer);
    };
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    let input = source;
    for (const target of this.levels) { draw(this.down, input, target, input); input = target; }
    // Up: each level is added onto the next larger one, so the largest holds the sum of
    // all widths (divided by the number of levels in the output shader).
    for (let i = this.levels.length - 1; i > 0; i--) draw(this.up, this.levels[i], this.levels[i - 1], this.levels[i]);
    renderer.autoClear = autoClear;
    this.uniforms.tGlow.value = this.levels[0].texture;
    this.valid = true;
  }

  render(renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
    if (!this.levels.length) this.setSize(readBuffer.width, readBuffer.height);
    if (!this.hold || !this.valid) this.renderGlow(renderer, readBuffer);
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
  }

  dispose() {
    for (const target of this.levels) target.dispose();
    this.down.material.dispose(); this.down.dispose();
    this.up.material.dispose(); this.up.dispose();
    super.dispose();
  }
}
