import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import * as T from '../vendor/three.module.js';
import { QUADRO } from '../quadro-profile.js';
import { createHouseSurface } from '../house-surface.js';
const aliases={'three':'three.module.js','three/addons/postprocessing/Pass.js':'postprocessing/Pass.js'};
registerHooks({resolve(id,context,next){
  if(!Object.hasOwn(aliases,id))return next(id,context);
  return {url:new URL('../vendor/'+aliases[id],import.meta.url).href,shortCircuit:true};
}});
const {gardenCamera,gardenCrop,gardenEdge,drivewayContains,includeInDrive}=await import('../garden-view.js');
const layout=JSON.parse(readFileSync(new URL('../assets/test-house-layout.json',import.meta.url)));
const paving=createHouseSurface(layout.pavingTriangles);
const run=layout.kerbRuns.find(([x,z])=>Math.abs(x-8.79624)<.001&&Math.abs(z-10.07005)<.001);
const view=new T.PerspectiveCamera(42,1,.025,250);
gardenCamera(view,new T.Vector3());

test('garden crops keep the live drive registered to the photo on phones, tablets and wide screens',()=>{
  const slab=new T.Vector3(10.2,.06,5);
  for(const aspect of [.45,.6,.8,1,1.3,1.8,1821/864,2.4,3.8]){
    const {x,y,z:w,w:h}=gardenCrop(aspect);
    assert.ok(x>=0 && y>=0 && x+w<=1821.001 && y+h<=864.001);
    assert.ok(Math.abs(w/h-aspect)<1e-6);
    view.setViewOffset(1821,864,x,y,w,h);
    const p=slab.clone().project(view);
    assert.ok(Math.abs(p.x)<1 && Math.abs(p.y)<1);
    const screen=[x+w*(p.x+1)/2,y+h*(1-p.y)/2];
    view.setViewOffset(1821,864,0,0,1821,864);
    const q=slab.clone().project(view);
    assert.ok(Math.hypot(screen[0]-1821*(q.x+1)/2,screen[1]-864*(1-q.y)/2)<1e-5);
  }
});

test('photo layer shows the original paving and fill without showing the old house',()=>{
  const group=new T.Group(),mesh=new T.Mesh(),house=new T.Group();
  group.add(mesh);
  includeInDrive(group);
  assert.ok(view.layers.test(mesh.layers));
  assert.ok(!view.layers.test(house.layers));
  assert.ok(new T.PerspectiveCamera().layers.test(mesh.layers));
});

test('the garage, lawn and paving are separated across every kerb profile',()=>{
  const ray=new T.Raycaster(), plane=new T.Plane(new T.Vector3(0,1,0),-.06);
  const point=new T.Vector3();
  view.setViewOffset(1821,864,0,0,1821,864);
  for(const kerb of Object.values(QUADRO)){
    const edge=gardenEdge(run,kerb);
    assert.ok(!drivewayContains(1460,490,edge));
    assert.ok(!drivewayContains(800,660,edge));
    assert.ok(drivewayContains(1380,760,edge));
    for(let x=510;x<1821;x+=8){
      for(let y=556;y<864;y+=6){
        if(!drivewayContains(x,y,edge) || y<edge.x*x+edge.y+34)continue;
        ray.setFromCamera(new T.Vector2(x*2/1821-1,1-y*2/864),view);
        ray.ray.intersectPlane(plane,point);
        assert.ok(paving.contains(point.x,point.z), 'outside paving at '+[x,y]);
      }
    }
  }
  assert.ok(gardenEdge(run,QUADRO.quadroHigh).y<gardenEdge(run,QUADRO.quadroLow).y);
});

test('each garden walk samples real paving with a margin on both sides',async()=>{
  const {PATH_BOUNDS,pathField}=await import('../garden-paths.js');
  const [left,top,w,h]=PATH_BOUNDS;
  // Neutral concrete throughout exposes the complete mapping, including
  // the occluded edges which are normally hidden behind the planting.
  const field=pathField(new Uint8Array(4*w*h).fill(200));
  const ray=new T.Raycaster(),plane=new T.Plane(new T.Vector3(0,1,0),-.06);
  const position=new T.Vector3();
  view.setViewOffset(1821,864,0,0,1821,864);
  let count=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=4*(y*w+x);
    if(field[i]<128)continue;
    const px=x+left+.5,py=y+top+.5+field[i+2]+field[i+3]/256-128;
    for(const dy of [-2,0,2]){
      ray.setFromCamera(new T.Vector2(px/910.5-1,1-(py+dy)/432),view);
      ray.ray.intersectPlane(plane,position);
      assert.ok(paving.contains(position.x,position.z),'path outside paving at '+[px,py,dy]);
    }
    count++;
  }
  assert.ok(count>49000);
});
