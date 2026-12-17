import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {existsSync} from 'node:fs';
import {MeshStandardMaterial, ShaderLib, Texture} from '../vendor/three.module.js';
import {PRODUCTS} from '../products.js';
import {QUADRO} from '../quadro-profile.js';
import {makeQuadroData} from '../quadro.js';

registerHooks({resolve(id,context,next) {
  if (id==='three') return {url:new URL('../vendor/three.module.js',import.meta.url).href,shortCircuit:true};
  return next(id,context);
}});
import {reliefPixels} from '../aggregate-height.js';
const {aggregateScale, signatureSource, prepareAggregate, setAggregateRelief} =
  await import('../signature-surface.js');

test('all paving and QUADRO Signature photos use one grain size except fine Black Pearl', () => {
  const sources = new Set();
  for (const product of [...Object.values(PRODUCTS), ...Object.values(QUADRO)]) {
    for (const id of product.colors ?? []) {
      if (!id.includes('signature-')) continue;
      let file = signatureSource(id).replace('quadro-signature-', 'ia-')+'.webp';
      if (file==='signature-black-pearl.webp') file='shared-'+file;
      assert.ok(existsSync(new URL('../assets/'+file,import.meta.url)),file);
      const scale = aggregateScale(file,632,271);
      assert.ok(scale,file);
      assert.equal(scale.grain,id.endsWith('black-pearl') ? .0010 : .0021);
      assert.ok(Math.abs(scale.width/scale.height - 632/271)<1e-8);
      sources.add(file);
    }
  }
  assert.equal(sources.size,6);
  for (const id of ['komo-signature-white-marble','daile-signature-white-marble','signature-white-marble']) {
    assert.equal(signatureSource(id),'signature-white-marble');
  }
  for (const prefix of ['', 'daile-', 'komo-']) {
    assert.equal(signatureSource(prefix+'signature-white-pearl'),'ia-white-pearl');
    assert.equal(signatureSource(prefix+'signature-black-marble'),'ia-black-marble');
  }
  assert.equal(signatureSource('tetris-t-signature-black-pearl'),'signature-black-pearl');
  assert.equal(signatureSource('komo-grey'),'komo-grey');
  assert.equal(aggregateScale('grey.webp',632,271),null);
});

test('all Abrasive aliases use the five shared photos at 84% of their original scale', () => {
  const sources=new Set();
  for (const product of Object.values(PRODUCTS)) {
    for (const id of product.colors ?? []) {
      if (!id.endsWith('-abrasive')) continue;
      const key=id.split('-').slice(-2).join('-');
      const file='standard-dekor240-'+key+'.webp';
      const scale=aggregateScale(file,1728,1152);
      assert.ok(existsSync(new URL('../assets/'+file,import.meta.url)),file);
      assert.ok(scale?.abrasive, id);
      assert.ok(Math.abs(scale.width*3875/1728-.84)<1e-8);
      assert.ok(Math.abs(scale.height*3875/1152-.84)<1e-8);
      sources.add(key);
    }
  }
  assert.equal(sources.size,5);
  assert.equal(aggregateScale('plain-photo-white.webp',1728,1152),null);
  assert.equal(aggregateScale('retro-red.webp',1728,1152),null);
});

test('chips are repeatable and leave more binder exposed on Abrasive', () => {
  const pixels=new Uint8Array(96*108*4).fill(128);
  const generate=abrasive=>reliefPixels(pixels,96,108,.00035,.0021,abrasive);
  const signature=generate(false), abrasive=generate(true);
  assert.deepEqual(signature,generate(false));
  const coverage=data=>data.filter((v,i)=>i%2===0 && v>55).length/(96*108);
  assert.ok(coverage(signature)>.6);
  assert.ok(coverage(abrasive)>.4 && coverage(abrasive)<coverage(signature)-.06);
  for (const data of [signature,abrasive]) {
    assert.equal(data.length,2*96*108);
    const heights=data.filter((v,i)=>i%2===0);
    assert.ok(heights.every(h=>h>0), "zero is reserved for missing height samples");
    assert.ok(new Set(heights).size>150);
    assert.ok(data.some((v,i)=>i%2===1 && v>100));
  }
});

test('both pale and dark chips rise above binder with outward slopes in texture coordinates', () => {
  const size=17, pixels=new Uint8Array(size*size*4).fill(128);
  const offset=(x,y)=>2*((size-y-1)*size+x);
  const bake=()=>reliefPixels(pixels,size,size,.00035,.0021,false);
  const binder=bake();
  for (const value of [5,250]) {
    pixels.fill(value,4*(5*size+7),4*(5*size+7)+3);
    const data=bake();
    assert.ok(data[offset(7,5)]>binder[offset(7,5)]+50);
    const slopeU=x=>data[offset(x-1,5)]-data[offset(x+1,5)];
    const slopeV=y=>data[offset(7,y+1)]-data[offset(7,y-1)];
    assert.ok(slopeU(6)<0 && slopeU(8)>0);
    assert.ok(slopeV(4)>0 && slopeV(6)<0);
    assert.ok(data.some((v,i)=>i%2===1 && v>0));
  }
});

test('switches reuse relief across both lines and leave plain shaders unchanged', async () => {
  const material=new MeshStandardMaterial(), plain=new Texture(), marble=new Texture({width:64,height:32});
  const pearl=new Texture({width:64,height:32});
  const grey=new Texture({width:64,height:32});
  const compile=()=>{
    const shader={uniforms:{},fragmentShader:ShaderLib.standard.fragmentShader};
    material.onBeforeCompile(shader);
    return shader;
  };
  const doc=globalThis.document;
  try {
    globalThis.document={createElement:()=>({getContext:()=>({
      drawImage(){},putImageData(){},getImageData:(x,y,w,h)=>({data:new Uint8Array(w*h*4).fill(130)})
    })})};
    await prepareAggregate(marble,'signature-white-marble.webp');
    await prepareAggregate(pearl,'shared-signature-black-pearl.webp');
    await prepareAggregate(grey,'standard-dekor240-grey-abrasive.webp');
  } finally {
    if (doc===undefined) delete globalThis.document;
    else globalThis.document=doc;
  }
  material.map=marble;
  assert.ok(setAggregateRelief(material));
  const {uniforms,fragmentShader}=compile();
  assert.match(fragmentShader,/textureGrad\(aggregateDetail/);
  const detail=uniforms.aggregateDetail.value;
  assert.ok(detail.generateMipmaps);
  assert.equal(detail.wrapS,marble.wrapS);
  const version=material.version;
  material.map=pearl;
  assert.ok(setAggregateRelief(material));
  assert.equal(material.version,version);
  assert.notEqual(uniforms.aggregateDetail.value,detail);
  assert.equal(uniforms.aggregateMetrics.value.z,.0010);
  material.map=grey;
  assert.ok(setAggregateRelief(material));
  assert.equal(material.version,version);
  assert.equal(uniforms.aggregateMetrics.value.z,.00165);
  assert.match(fragmentShader,/reflectedLight.directDiffuse \*= visibility/);
  material.map=plain;
  assert.equal(setAggregateRelief(material),false);
  assert.equal(compile().fragmentShader,ShaderLib.standard.fragmentShader);
  assert.equal(uniforms.aggregateDetail.value,null);
  assert.ok(material.version>version);
  material.map=marble;
  assert.ok(setAggregateRelief(material));
  assert.equal(compile().uniforms.aggregateDetail.value,detail);
});

test('QUADRO 8 Signature maps cut ends and tops in metres without changing the solid', () => {
  const runs=[[0,0,1.42,0]];
  const base=makeQuadroData(null,'quadro8',runs);
  const {positions,normals,uvs,count}=makeQuadroData(null,'quadro8',runs,{signature:true});
  assert.equal(count,2);
  assert.deepEqual(positions,base.positions);
  let ends=0,tops=0;
  for (let i=0; i<positions.length; i+=9) {
    const end=Math.abs(normals[i])>.999, top=normals[i+1]>.999;
    if (!end && !top) continue;
    if (end) ends++; else tops++;
    const j=i/3*2;
    for (let k=1; k<3; k++) {
      const dist=Math.hypot(...[0,1,2].map(a=>positions[i+a]-positions[i+a+k*3]));
      const uvDist=Math.hypot(uvs[j]-uvs[j+2*k],uvs[j+1]-uvs[j+1+2*k]);
      assert.ok(Math.abs(dist-uvDist)<1e-6);
    }
  }
  assert.ok(ends && tops);
});
