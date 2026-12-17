const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');

test('rotating a single finish cannot darken whole stones when relief reads black', async t => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.route('https://studio.test/**', route => {
    const file = new URL(route.request().url()).pathname;
    if (file === '/') return route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><script type="importmap">{"imports":{"three":"/vendor/three.module.js"}}</script>'
    });
    return route.fulfill({path:path.join(__dirname, '..', file), contentType:'text/javascript'});
  });
  await page.goto('https://studio.test/');
  const readings = await page.evaluate(async () => {
    const T = await import('three');
    const {prepareAggregate, setAggregateRelief} = await import('/signature-surface.js');
    const renderer = new T.WebGLRenderer();
    const size = 96, target = new T.WebGLRenderTarget(size, size);
    renderer.setRenderTarget(target);
    const pixels = new Uint8Array(size*size*4);
    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(-.03,.03,.03,-.03,.01,2);
    camera.position.z = 1;
    const sun = new T.DirectionalLight('white', 2.4);
    sun.position.set(1,-.4,.55);
    scene.add(sun, new T.AmbientLight('white', .55));
    const material = new T.MeshStandardMaterial({roughness:.92});
    scene.add(new T.Mesh(new T.PlaneGeometry(1,1),material));
    // A flat grey photo isolates shading. Rotate the metre UVs with fixed
    // geometry, camera and sunlight, just as neighbouring pavers do.
    const photo = document.createElement('canvas');
    photo.width = 515;
    photo.height = 351;
    const ctx = photo.getContext('2d');
    ctx.fillStyle = '#aaa';
    ctx.fillRect(0,0,photo.width,photo.height);
    function sample(angle) {
      material.map.rotation = angle;
      renderer.render(scene,camera);
      renderer.readRenderTargetPixels(target,0,0,size,size,pixels);
      const red = pixels.filter((_,i)=>i%4===0);
      const mean = red.reduce((a,b)=>a+b)/red.length;
      const variance = red.reduce((a,b)=>a+(b-mean)**2,0)/red.length;
      return {mean, variance};
    }
    const result = {};
    for (const file of [
      'signature-white-marble.webp', 'ia-black-marble.webp', 'ia-white-pearl.webp',
      'signature-quartz.webp', 'shared-signature-black-pearl.webp', 'standard-dekor240-grey-abrasive.webp'
    ]) {
      const map = new T.CanvasTexture(photo);
      await prepareAggregate(map,file);
      material.map = map;
      setAggregateRelief(material);
      const shader = {uniforms:{},fragmentShader:T.ShaderLib.standard.fragmentShader};
      material.onBeforeCompile(shader);
      const detail = shader.uniforms.aggregateDetail.value;
      const rotations = () => Array.from({length:8},(_,i)=>sample(i*Math.PI/4));
      const lit = rotations();
      detail.image.data.fill(0);
      detail.needsUpdate = true;
      const empty = rotations();
      detail.image.data.fill(64);
      detail.needsUpdate = true;
      const flat = rotations();
      result[file] = {lit, empty, flat};
    }
    return result;
  });
  assert.deepEqual(errors,[]);
  for (const [file,{lit,empty,flat}] of Object.entries(readings)) {
    const spread = values => {
      const means = values.map(v=>v.mean);
      return Math.max(...means)-Math.min(...means);
    };
    assert.ok(spread(empty)<1, file+' changed shade with no relief '+JSON.stringify(empty));
    assert.ok(empty.every(v=>v.mean>40 && v.variance<1), file+' should be flat and lit');
    assert.ok(spread(flat)<1, file+' changed shade with constant nonzero height');
    assert.ok(spread(lit)<2, file+' changed shade with relief '+JSON.stringify(lit));
    assert.ok(lit.every(v=>v.variance>2), file+' should retain visible grain under sunlight');
  }
});
