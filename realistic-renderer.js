import * as T from 'three';
import {WebGLPathTracer,DenoiseMaterial} from './vendor/realism/pathtracer.js';
import {GenerateMeshBVHWorker} from './vendor/realism/GenerateMeshBVHWorker.js';
import {FullScreenQuad} from './vendor/postprocessing/Pass.js';
import {captureTraceSceneAsync} from './realistic-geometry.js';
import {TracePreparationWorker} from './realistic-preparation.js';

export const RENDER_PROFILES=Object.freeze({
 preview:{samples:0,pixels:900000,bounces:0,textures:1024},
 realistic:{samples:128,pixels:850000,bounces:6,textures:1536},
 photo:{samples:384,pixels:2400000,bounces:10,textures:2048},
});

export function createRealisticRenderer({renderer,scene,camera,requestFrame,onStatus,onQualityChange,renderPreview=()=>renderer.render(scene,camera)}){
 let mode='realistic',tracer=null,worker=null,capture=null,dirty=true,materialsDirty=false,building=false,timer=null,materialTimer=null,failed=false,lastStatus='',epoch=0;
 const compact=matchMedia('(max-width:820px)').matches;
 if(compact)mode='preview';
 const capturePosition=new T.Vector3(Infinity,Infinity,Infinity);
 let preparation=null;
 const denoise=new DenoiseMaterial({sigma:1.6,kSigma:1,threshold:.07}),quad=new FullScreenQuad(denoise);
 const say=text=>{if(text!==lastStatus){lastStatus=text;onStatus(text);}};
 const supports=renderer.capabilities.isWebGL2&&renderer.extensions.has('EXT_color_buffer_float');
 function fail(error){
  console.warn('Realistinis vaizdas:',error);failed=true;building=false;mode='preview';
  say('Šiame įrenginyje veikia greita peržiūra.');
  document.querySelectorAll('[data-render-quality]').forEach(b=>{b.disabled=b.dataset.renderQuality!=='preview';b.setAttribute('aria-pressed',String(b.dataset.renderQuality==='preview'));});
  requestFrame();
 }
 function setup(){
  if(tracer)return;
  if(!supports)throw Error('Reikalinga WebGL2 slankiojo kablelio tekstūrų palaikanti vaizdo plokštė.');
  tracer=new WebGLPathTracer(renderer);worker=new GenerateMeshBVHWorker();tracer.setBVHWorker(worker);
  preparation=new TracePreparationWorker();
  tracer.minSamples=8;tracer.fadeDuration=450;tracer.renderDelay=0;tracer.dynamicLowRes=false;tracer.filterGlossyFactor=.35;tracer.transmissiveBounces=5;tracer.tiles.set(2,2);
  tracer.rasterizeSceneCallback=()=>renderPreview();
  tracer.renderToCanvasCallback=(target,r,originalQuad)=>{
   denoise.map=target.texture;denoise.opacity=originalQuad.material.opacity;denoise.blending=originalQuad.material.blending;denoise.transparent=true;
   denoise.sigma=tracer.samples<32?1.8:1.1;denoise.threshold=tracer.samples<32?.10:.045;
   const clear=r.autoClear;r.autoClear=false;quad.render(r);r.autoClear=clear;
  };
  configure();
 }
 function configure(){
  if(!tracer)return;
  const profile=RENDER_PROFILES[mode],size=renderer.getDrawingBufferSize(new T.Vector2());
  const pixels=compact?Math.min(profile.pixels,700000):profile.pixels;
  tracer.renderScale=Math.min(1,Math.sqrt(pixels/Math.max(1,size.x*size.y)));
  tracer.bounces=profile.bounces||6;tracer.textureSize.setScalar(compact?1024:profile.textures);
 }
 function schedule(){
  clearTimeout(timer);timer=setTimeout(build,140);requestFrame();
 }
 async function build(){
  timer=null;
  if(building||failed||mode==='preview'||!dirty)return;
  building=true;dirty=false;const revision=epoch;
  say('Ruošiama šviesa ir paviršiai…');requestFrame();
  try{
   setup();capture?.dispose();capture=await captureTraceSceneAsync(scene,camera,preparation);capturePosition.copy(camera.position);
   await tracer.setSceneAsync(capture.scene,camera,{onProgress:p=>{if(mode!=='preview')say('Ruošiamas vaizdas · '+Math.round(p*100)+' %');}});
   configure();tracer.updateCamera();materialsDirty=false;clearTimeout(materialTimer);materialTimer=null;
  }catch(error){fail(error);}
  finally{building=false;if(revision!==epoch)dirty=true;if(dirty)schedule();if(mode==='preview'&&!failed)say('Greita peržiūra');requestFrame();}
 }
 function geometryChanged(){epoch++;dirty=true;schedule();}
 function uploadMaterials(){
  materialTimer=null;if(building||dirty||!tracer)return;
  try{tracer.updateMaterials();materialsDirty=false;requestFrame();}catch(error){fail(error);}
 }
 function materialsChanged(){materialsDirty=true;tracer?.reset();clearTimeout(materialTimer);materialTimer=setTimeout(uploadMaterials,100);requestFrame();}
 function cameraChanged(){if(capture&&camera.position.distanceTo(capturePosition)>2)geometryChanged();tracer?.updateCamera();configure();requestFrame();}
 function selectQuality(value){
  if(!Object.hasOwn(RENDER_PROFILES,value)||failed&&value!=='preview')return;
  mode=value;onQualityChange?.();
  document.querySelectorAll('[data-render-quality]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.renderQuality===mode)));
  if(mode==='preview'){say('Greita peržiūra');requestFrame();return;}
  if(!tracer||dirty)schedule();else{configure();materialsDirty=true;tracer.reset();requestFrame();}
 }
 document.querySelectorAll('[data-render-quality]').forEach(b=>b.addEventListener('click',()=>selectQuality(b.dataset.renderQuality)));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)requestFrame();});
 if(compact){document.querySelectorAll('[data-render-quality]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.renderQuality==='preview')));say('Greita peržiūra · kokybę pasirinkite skiltyje „Namas“');}
 return {
  geometryChanged,materialsChanged,cameraChanged,
  get interactive(){return mode==='preview'||failed;},
  get needsFrame(){return !document.hidden&&mode!=='preview'&&!failed&&(building||!!timer||dirty||materialsDirty||tracer&&(tracer.isCompiling||tracer.samples<RENDER_PROFILES[mode].samples));},
  render(){
   if(mode==='preview'||failed||building||dirty||!tracer){renderPreview();if(dirty&&!timer&&!building&&mode!=='preview'&&!failed)schedule();return;}
   try{
    if(materialsDirty){renderPreview();if(!materialTimer)materialTimer=setTimeout(uploadMaterials,100);return;}
    tracer.pausePathTracing=tracer.samples>=RENDER_PROFILES[mode].samples;
    tracer.renderSample();
    if(tracer.isCompiling)say('Ruošiamas apšvietimas…');
    else if(tracer.samples<8)say('Tikslinamas vaizdas…');
    else if(tracer.samples<RENDER_PROFILES[mode].samples)say('Tikslinamas apšvietimas · '+Math.floor(tracer.samples/RENDER_PROFILES[mode].samples*10)*10+' %');
    else say(mode==='photo'?'Aukštos kokybės vaizdas paruoštas':'Realistinis vaizdas paruoštas');
   }catch(error){fail(error);renderPreview();}
  },
  dispose(){clearTimeout(timer);clearTimeout(materialTimer);preparation?.dispose();worker?.dispose();capture?.dispose();tracer?.dispose();quad.dispose();denoise.dispose();},
 };
}
