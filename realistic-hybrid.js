import * as T from 'three';
import {FullScreenQuad} from './vendor/postprocessing/Pass.js';
import {hdrSamples} from './contact-ao.js';

// The path tracer runs below screen resolution, so on its own it blurs the
// paving joints, timber grooves and window frames that the raster preview shows
// sharply. Here the trace only supplies light: per pixel it is divided by a raster
// render of the same view at the trace's resolution, the ratio is denoised with the
// raster as edge guide, and the result multiplies the full-resolution raster render.
// Texture and edges come from the raster, shadows, bounce light and AO from the trace.

const FLOOR=.01; // linear radiance below which the raster gives no usable detail

const vertexShader=`varying vec2 vUv;
void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`;

const guideLog=`
uniform float floorValue;
vec3 guideLog(vec3 c){return log(max(c,vec3(floorValue)));}`;

function pass(fragmentShader,uniforms,options={}){
 const material=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,depthTest:false,depthWrite:false,toneMapped:false,blending:T.NoBlending,...options});
 return {material,quad:new FullScreenQuad(material)};
}

export function createHybridCompositor(renderer){
 const half={type:T.HalfFloatType,depthBuffer:false};
 // Full-resolution raster in linear HDR (render targets are not tone mapped).
 const guide=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,samples:Math.min(2,hdrSamples(renderer))});
 const guideLow=new T.WebGLRenderTarget(1,1,half);
 const light=new T.WebGLRenderTarget(1,1,half);
 const size=new T.Vector2();
 let guideVersion=0,lowVersion=-1;

 // Box-filter the raster down to the trace's pixel footprint.
 const down=pass(`varying vec2 vUv;
uniform sampler2D map;uniform vec2 srcSize,dstSize;
void main(){
 vec2 step=srcSize/dstSize/srcSize;vec4 sum=vec4(0.0);
 for(int y=0;y<4;y++)for(int x=0;x<4;x++)sum+=texture2D(map,vUv+((vec2(x,y)+.5)/4.0-.5)*step);
 gl_FragColor=sum/16.0;
}`,{map:{value:null},srcSize:{value:new T.Vector2()},dstSize:{value:new T.Vector2()}});

 // Light ratio trace/raster, cross-bilateral filtered with the raster as guide.
 const ratio=pass(`varying vec2 vUv;
uniform sampler2D traceMap,guideMap;uniform vec2 lowSize;uniform float radius,sigmaSpatial,sigmaGuide,maxRatio;
${guideLog}
vec3 lightAt(vec2 uv){return min(texture2D(traceMap,uv).rgb/max(texture2D(guideMap,uv).rgb,vec3(floorValue)),vec3(maxRatio));}
void main(){
 vec3 centre=guideLog(texture2D(guideMap,vUv).rgb);
 vec3 sum=vec3(0.0);float weights=0.0;
 for(int y=-4;y<=4;y++)for(int x=-4;x<=4;x++){
  vec2 d=vec2(x,y);if(abs(d.x)>radius||abs(d.y)>radius)continue;
  vec2 uv=vUv+d/lowSize;
  vec3 g=guideLog(texture2D(guideMap,uv).rgb)-centre;
  float w=exp(-dot(d,d)/(2.0*sigmaSpatial*sigmaSpatial)-dot(g,g)/(2.0*sigmaGuide*sigmaGuide));
  sum+=w*lightAt(uv);weights+=w;
 }
 gl_FragColor=vec4(sum/max(weights,1e-6),1.0);
}`,{traceMap:{value:null},guideMap:{value:null},lowSize:{value:new T.Vector2()},radius:{value:3},sigmaSpatial:{value:2},sigmaGuide:{value:.15},maxRatio:{value:6},floorValue:{value:FLOOR}});

 // Edge-aware upsampling of the light onto the full-resolution raster.
 const compose=pass(`varying vec2 vUv;
uniform sampler2D guideMap,guideLowMap,lightMap;uniform vec2 lowSize;uniform float sigmaGuide,opacity;
${guideLog}
void main(){
 vec3 raster=texture2D(guideMap,vUv).rgb,centre=guideLog(raster);
 vec2 p=vUv*lowSize-.5,base=floor(p),f=p-base;
 vec3 sum=vec3(0.0),plain=vec3(0.0);float weights=0.0,plainWeights=0.0;
 for(int y=-1;y<=2;y++)for(int x=-1;x<=2;x++){
  vec2 o=vec2(x,y),uv=(base+o+.5)/lowSize,d=o-f;
  vec3 g=guideLog(texture2D(guideLowMap,uv).rgb)-centre,l=texture2D(lightMap,uv).rgb;
  float spatial=exp(-dot(d,d)/1.1),w=spatial*exp(-dot(g,g)/(2.0*sigmaGuide*sigmaGuide));
  sum+=w*l;weights+=w;plain+=spatial*l;plainWeights+=spatial;
 }
 // Where no neighbour resembles this pixel (thin silhouettes), fall back to a smooth blend.
 vec3 light=mix(plain/plainWeights,sum/max(weights,1e-6),smoothstep(.02,.2,weights));
 gl_FragColor=vec4(max(raster,vec3(floorValue))*light,opacity);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`,{guideMap:{value:guide.texture},guideLowMap:{value:guideLow.texture},lightMap:{value:light.texture},lowSize:{value:new T.Vector2()},sigmaGuide:{value:.25},opacity:{value:1},floorValue:{value:FLOOR}},
 {toneMapped:true,transparent:true});

 function draw({quad},target){
  renderer.setRenderTarget(target);quad.render(renderer);
 }

 return {
  // Render the raster view for the current camera and materials (once per trace reset).
  renderGuide(scene,camera){
   renderer.getDrawingBufferSize(size);
   if(guide.width!==size.x||guide.height!==size.y)guide.setSize(size.x,size.y);
   const target=renderer.getRenderTarget(),autoClear=renderer.autoClear;
   renderer.autoClear=true;renderer.setRenderTarget(guide);renderer.clear();renderer.render(scene,camera);
   renderer.setRenderTarget(target);renderer.autoClear=autoClear;
   guideVersion++;
  },
  // Called by the tracer in place of its own copy to the canvas.
  render(traceTarget,{opacity=1,blending=T.NoBlending,samples=0}={}){
   const target=renderer.getRenderTarget(),autoClear=renderer.autoClear,w=traceTarget.width,h=traceTarget.height;
   renderer.autoClear=false;
   if(guideLow.width!==w||guideLow.height!==h){guideLow.setSize(w,h);light.setSize(w,h);lowVersion=-1;}
   if(lowVersion!==guideVersion){
    down.material.uniforms.map.value=guide.texture;
    down.material.uniforms.srcSize.value.set(guide.width,guide.height);down.material.uniforms.dstSize.value.set(w,h);
    draw(down,guideLow);lowVersion=guideVersion;
   }
   const u=ratio.material.uniforms,r=samples<16?4:samples<48?3:samples<96?2:1;
   u.traceMap.value=traceTarget.texture;u.guideMap.value=guideLow.texture;u.lowSize.value.set(w,h);
   u.radius.value=r;u.sigmaSpatial.value=Math.max(.8,r*.6);
   draw(ratio,light);
   const c=compose.material.uniforms;c.lowSize.value.set(w,h);c.opacity.value=opacity;
   compose.material.blending=blending;
   renderer.setRenderTarget(target);compose.quad.render(renderer);
   renderer.autoClear=autoClear;
  },
  dispose(){guide.dispose();guideLow.dispose();light.dispose();for(const p of [down,ratio,compose]){p.material.dispose();p.quad.dispose();}},
 };
}
