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
const {signatureScale, signatureSource, reliefPixels, prepareSignature, setSignatureRelief} =
  await import('../signature-surface.js');

test('all paving and QUADRO Signature photos use one grain size except fine Black Pearl', () => {
  const sources = new Set();
  for (const product of [...Object.values(PRODUCTS), ...Object.values(QUADRO)]) {
    for (const id of product.colors ?? []) {
      if (!id.includes('signature-')) continue;
      let file = signatureSource(id).replace('quadro-signature-', 'ia-')+'.webp';
      if (file==='signature-black-pearl.webp') file='shared-'+file;
      assert.ok(existsSync(new URL('../assets/'+file,import.meta.url)),file);
      const scale = signatureScale(file,632,271);
      assert.ok(scale,file);
      assert.equal(scale.grain,id.endsWith('black-pearl') ? .0008 : .0021);
      assert.ok(Math.abs(scale.width/scale.height - 632/271)<1e-8);
      sources.add(file);
    }
  }
  assert.equal(sources.size,9);
  assert.equal(signatureSource('komo-signature-white-pearl'),'daile-signature-white-pearl');
  assert.equal(signatureSource('tetris-t-signature-black-pearl'),'signature-black-pearl');
  assert.equal(signatureSource('komo-grey'),'komo-grey');
  assert.equal(signatureScale('grey.webp',632,271),null);
});

test('both pale and dark chips rise above binder with outward slopes in texture coordinates', () => {
  const size=17, pixels=new Uint8Array(size*size*4).fill(128);
  const offset=(x,y)=>4*((size-y-1)*size+x);
  for (const value of [5,250]) {
    pixels.fill(value,4*(5*size+7),4*(5*size+7)+3);
    const data=reliefPixels(pixels,size,size,.00035,.00063);
    assert.deepEqual([...data.slice(0,4)],[128,128,0,0]);
    assert.ok(data[offset(7,5)+2]>200);
    assert.ok(data[offset(6,5)]<128 && data[offset(8,5)]>128);
    assert.ok(data[offset(7,4)+1]>128 && data[offset(7,6)+1]<128);
    assert.ok(data.some((v,i)=>i%4===3 && v>0));
  }
});

test('switches reuse relief and leave non-Signature shaders unchanged', () => {
  const material=new MeshStandardMaterial(), plain=new Texture(), marble=new Texture({width:64,height:32});
  const pearl=new Texture({width:64,height:32});
  const compile=()=>{
    const shader={uniforms:{},fragmentShader:ShaderLib.standard.fragmentShader};
    material.onBeforeCompile(shader);
    return shader;
  };
  const doc=globalThis.document;
  try {
    globalThis.document={createElement:()=>({getContext:()=>({
      drawImage(){},getImageData:(x,y,w,h)=>({data:new Uint8Array(w*h*4).fill(130)})
    })})};
    prepareSignature(marble,'daile-signature-white-marble.webp');
    prepareSignature(pearl,'shared-signature-black-pearl.webp');
  } finally {
    if (doc===undefined) delete globalThis.document;
    else globalThis.document=doc;
  }
  material.map=marble;
  assert.ok(setSignatureRelief(material));
  const {uniforms,fragmentShader}=compile();
  assert.match(fragmentShader,/textureGrad\(signatureDetail/);
  const detail=uniforms.signatureDetail.value;
  assert.ok(detail.generateMipmaps);
  assert.equal(detail.wrapS,marble.wrapS);
  const version=material.version;
  material.map=pearl;
  assert.ok(setSignatureRelief(material));
  assert.equal(material.version,version);
  assert.notEqual(uniforms.signatureDetail.value,detail);
  assert.equal(uniforms.signatureMetrics.value.z,.0008);
  material.map=plain;
  assert.equal(setSignatureRelief(material),false);
  assert.equal(compile().fragmentShader,ShaderLib.standard.fragmentShader);
  assert.equal(uniforms.signatureDetail.value,null);
  assert.ok(material.version>version);
  material.map=marble;
  assert.ok(setSignatureRelief(material));
  assert.equal(compile().uniforms.signatureDetail.value,detail);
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
