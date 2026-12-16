import test from 'node:test';
import assert from 'node:assert/strict';
import { PRODUCTS } from '../products.js';
import { patternsFor } from '../laying-patterns.js';
import { makePavingData, preparePavingProduct } from '../paving.js';
import { makeFinishPicker } from '../paving-colour-layout.js';
import { PAVING_JOINT_WIDTH as gap, jointFillLevel, jointSandPixels } from '../paving-joints.js';

const products = ['dekor200Modern', 'prizma6Classic', 'prizma6Modern', 'dekor240Classic', 'bermuda8Classic', 'victorian'];
const colours = ['retro-grey', 'retro-red', 'retro-brown', 'retro-black', 'retro-mercury'];
const options = {retro:true, jointWidth:gap, worldMaterialUV:true, plainPhoto:true, allowFinishInstances:true};
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-7, a+' vs '+b);

// Use the production placement and cutting path, including the first and last
// partial rows. Projecting each triangle verifies coverage across LOD swaps.
function footprintArea(product) {
  if(product.shape==='triangle') return (product.pitchX-Math.sqrt(3)*gap)*(product.pitchZ-1.5*gap)/2;
  return (product.width-gap)*(product.depth-gap)*(product.shape==='hex' ? .75 : 1);
}
function checkMesh(mesh,product) {
  const {positions:p,normals:n} = mesh;
  assert.equal(p.length,n.length);
  assert.ok(p.length>0 && p.length%9===0);
  let area=0, min=Infinity, max=-Infinity;
  for(let i=0;i<p.length;i+=9) {
    area+=((p[i+5]-p[i+2])*(p[i+6]-p[i])-(p[i+3]-p[i])*(p[i+8]-p[i+2]))/2;
    for(let j=i;j<i+9;j+=3) {
      near(Math.hypot(n[j],n[j+1],n[j+2]),1);
      min=Math.min(min,p[j+1]);
      max=Math.max(max,p[j+1]);
    }
  }
  near(area,footprintArea(product));
  near(min,.06-product.height);
  near(max,.06);
}

for(const id of products) test(id+' keeps its footprint, wear and finishes in every laying pattern',async()=>{
  const product=PRODUCTS[id], patterns=patternsFor(id);
  assert.deepEqual(product.colors.filter(c=>c.startsWith('retro-')),colours);
  await preparePavingProduct(id,options);
  const variants=new Map();
  for(const pattern of patterns) {
    const data=makePavingData([-.52,.52,-.52,.52],[],id,{...options,pattern});
    assert.ok(data.positions.length>0 && data.positions.every(Number.isFinite),pattern);
    assert.ok(data.instanceGroups.some(g=>g.instances.length),pattern);
    for(const {template:t} of data.instanceGroups) {
      assert.ok(t.retroSeverity>0 && t.retroSeverity<=1);
      if(variants.has(t.retroSeverity))continue;
      variants.set(t.retroSeverity,t);
      assert.equal(t.lods.length,2);
      for(const mesh of [t,...t.lods])checkMesh(mesh,product);
    }
  }
  assert.equal(variants.size,12);
  const worn=variants.get(1), light=variants.get(.08);
  assert.ok(worn.positions.length>light.positions.length);
  // A fracture is below the unbroken bevel but well above the base.
  assert.ok(worn.positions.some((v,i)=>i%3===1 && v>.03 && v<.052));
  // Flat faces must also have shallow pits away from the perimeter.
  const pit=[...variants.values()].some(({positions:p})=>p.some((y,i)=>
    i%3===1 && y>.055 && y<.059 && Math.abs(p[i-1])<product.width*.2 && Math.abs(p[i+1])<product.depth*.16));
  assert.ok(pit);
});

test('each Bermuda cell has two opposite stones with independent wear and alternating finishes',async()=>{
  const id='bermuda8Classic', product=PRODUCTS[id];
  await preparePavingProduct(id,options);
  const pickFinish=makeFinishPicker('regular',[{index:0},{index:1}],product);
  const {instanceGroups}=makePavingData([-.6,.6,-.6,.6],[],id,{...options,pickFinish});
  const tiles=instanceGroups.flatMap(g=>g.instances.map(tile=>({...tile,bounds:g.template.bounds})));
  const a=tiles.find(t=>t.x===0 && t.z===0);
  const b=tiles.find(t=>t.x===product.pitchX/2 && t.z===product.pitchZ/3);
  assert.equal(a.finish.index,0);
  assert.equal(b.finish.index,1);
  assert.notEqual(a.seed,b.seed);
  near(a.bounds[3],-b.bounds[2]);
  near(a.bounds[2],-b.bounds[3]);
  near(product.pitchZ*2/3+2*a.bounds[2],gap);
});

test('sand is recessed, deterministic and clears domed and relief surfaces',()=>{
  const modern=PRODUCTS.dekor200Modern;
  near(jointFillLevel(modern),.058);
  assert.ok(jointFillLevel(modern,true)<jointFillLevel(modern));
  for(const id of [...products,'nostal6Classic','nostal120Classic','luna360']){
    const level=jointFillLevel(PRODUCTS[id]);
    assert.ok(level>.055 && level<=.058);
    if(PRODUCTS[id].domed || PRODUCTS[id].relief)assert.ok(level<.057);
  }
  const pixels=jointSandPixels(32);
  assert.deepEqual(pixels,jointSandPixels(32));
  assert.ok(new Set(pixels.filter((_,i)=>i%4===0)).size>64);
  assert.ok(pixels.every((v,i)=>i%4!==3 || v===255));
});
