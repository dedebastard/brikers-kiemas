import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {Matrix4,Vector3} from '../vendor/three.module.js';
import {createHouseSurface} from '../house-surface.js';

registerHooks({resolve(id,context,next){
  if(id==='three')return {url:new URL('../vendor/three.module.js',import.meta.url).href,shortCircuit:true};
  return next(id,context);
}});
const {ECO_BED,createEcoDetails,gravelMaterial}=await import('../eco-fill.js');
const {isGardenOpening}=await import('../garden.js');
const plan=JSON.parse(readFileSync(new URL('../assets/test-house-layout.json',import.meta.url)));
const yard=createHouseSurface(plan.pavingTriangles);

test('the gravel bed has reusable colour and relief with the same physical scale',()=>{
  const a=gravelMaterial(16),b=gravelMaterial(16);
  assert.notEqual(a,b);
  assert.equal(a.map,b.map);
  assert.equal(a.bumpMap,b.bumpMap);
  assert.notEqual(a.map,a.bumpMap);
  assert.ok(a.map.repeat.equals(a.bumpMap.repeat));
  assert.ok(a.map.generateMipmaps && a.bumpMap.generateMipmaps);
  assert.ok(new Set(a.bumpMap.image.data).size>128);
  assert.ok(ECO_BED<.06 && ECO_BED>.05);
});

for(const id of ['garden200Modern','ekoGarden400']){
  test(id+' keeps stones below the concrete, with sparse grass confined to openings',()=>{
    const {gravel,grass}=createEcoDetails(yard,id,plan.presets.kerb.target);
    assert.ok(gravel.isInstancedMesh && gravel.count>500 && gravel.count<10000);
    const m=new Matrix4(),v=new Vector3(),p=gravel.geometry.attributes.position;
    const vertices=[...new Set(Array.from({length:p.count},(_,i)=>
      JSON.stringify(v.fromBufferAttribute(p,i).toArray())))].map(s=>JSON.parse(s));
    for(let i=0;i<gravel.count;i++){
      gravel.getMatrixAt(i,m);
      let peak=0;
      for(const point of vertices){
        v.fromArray(point).applyMatrix4(m);
        assert.ok(yard.contains(v.x,v.z) && isGardenOpening(v.x,v.z,0,id));
        peak=Math.max(peak,v.y);
      }
      assert.ok(peak>ECO_BED && peak<.06);
    }
    const blades=grass.geometry.attributes.position;
    assert.ok(blades.count>5000 && blades.count<160000);
    for(let i=0;i<blades.count;i++){
      v.fromBufferAttribute(blades,i);
      assert.ok(yard.contains(v.x,v.z) && isGardenOpening(v.x,v.z,0,id));
      if(i%5<2)assert.ok(v.y<ECO_BED);
      if(i%5===4)assert.ok(v.y>.06 && v.y<.084);
    }
  });
}

test('rebuilding an EKO selection reproduces the same stones and tufts',()=>{
  const surface=createHouseSurface([[[0,0],[1,0],[1,1]],[[0,0],[1,1],[0,1]]]);
  const build=()=>createEcoDetails(surface,'ekoGarden400',[.5,.06,.5]);
  const a=build(),b=build();
  assert.ok(a.gravel.count && a.grass.geometry.attributes.position.count);
  assert.deepEqual(a.gravel.instanceMatrix.array,b.gravel.instanceMatrix.array);
  assert.deepEqual(a.gravel.instanceColor.array,b.gravel.instanceColor.array);
  assert.deepEqual(a.grass.geometry.attributes.position.array,b.grass.geometry.attributes.position.array);
});
