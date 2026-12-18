const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');

test('concrete keeps the six Colormix pigments and reduces oversized chips', async t => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
    args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('console', m => { if (m.type()==='error') errors.push(m.text()); });
  await page.route('https://studio.test/**', route => {
    const file = new URL(route.request().url()).pathname;
    if (file==='/') return route.fulfill({contentType:'text/html',
      body:'<!doctype html><script type="importmap">{"imports":{"three":"/vendor/three.module.js"}}</script>'});
    return route.fulfill({path:path.join(__dirname,'..',file),
      contentType:file.endsWith('.webp')?'image/webp':'text/javascript'});
  });
  await page.goto('https://studio.test/');
  const results = await page.evaluate(async () => {
    const T = await import('three');
    const {photoAtlasUV} = await import('./colourmix.js');
    const {enableColourmixGrain,loadColourmixGrain} = await import('./colourmix-grain.js');
    const renderer = new T.WebGLRenderer();
    const scene = new T.Scene(), loader = new T.TextureLoader();
    const material = new T.MeshStandardMaterial({roughness:.95});
    const concrete = enableColourmixGrain(material);
    const camera = new T.OrthographicCamera(-.6,.6,.6,-.6,.01,8);
    camera.position.z = 1;
    scene.add(new T.AmbientLight('white',Math.PI));
    // Draw the 16 different fields at the scale of Polo 300, without joints
    // or shadows. Adjacent photos must keep their independent colouring.
    const side = 160, width = side*4;
    renderer.setSize(width,width);
    for (let i=0; i<16; i++) {
      const geometry = new T.PlaneGeometry(.3,.3);
      const {uv,position} = geometry.attributes;
      for (let j=0; j<4; j++) uv.setXY(j,...photoAtlasUV(position.getX(j),position.getY(j),(i+.5)/64));
      const tile = new T.Mesh(geometry,material);
      tile.position.set((i%4-1.5)*.3,(Math.floor(i/4)-1.5)*.3,0);
      scene.add(tile);
    }
    function measure() {
      renderer.render(scene,camera);
      const gl = renderer.getContext(), pixels = new Uint8Array(width*width*4);
      gl.readPixels(0,0,width,width,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      const fields = [];
      for (let i=0; i<16; i++) {
        const mean = [0,0,0];
        let count = 0, fine = 0, coarse = 0;
        for (let y=2; y<side-2; y++) for (let x=2; x<side-10; x++) {
          const k = 4*((Math.floor(i/4)*side+y)*width + i%4*side+x);
          for (let c=0; c<3; c++) mean[c]+=pixels[k+c];
          // Compare local contrast across one pixel (1.875 mm) and eight
          // pixels (15 mm). Green is the largest contributor to luminance.
          fine+=Math.abs(pixels[k+1]-pixels[k+5]);
          coarse+=Math.abs(pixels[k+1]-pixels[k+33]);
          count++;
        }
        fields.push({mean:mean.map(v=>v/count),fine:fine/count,coarse:coarse/count});
      }
      return fields;
    }
    const result = {};
    for (const stem of ['shared-mercury-v2','shared-amber','venera','shared-bronze','silver-photo-v2','moon-photo-v2']) {
      const own = stem.endsWith('photo-v2');
      const [map,normal,grain] = await Promise.all([
        loader.loadAsync('./assets/'+stem+'-albedo.webp'), loader.loadAsync('./assets/'+stem+'-normal.webp'),
        loadColourmixGrain(4,own?stem+'-grain.webp':undefined)
      ]);
      map.colorSpace = T.SRGBColorSpace;
      material.map = map;
      material.normalMap = normal;
      const before = measure();
      concrete(grain,own?1.12:1);
      const after = measure();
      concrete(null);
      result[stem] = {before,after,restored:measure()};
      for (const texture of [map,normal,grain]) texture.dispose();
    }
    return result;
  });
  assert.deepEqual(errors,[]);
  for (const [stem,{before,after,restored}] of Object.entries(results)) {
    assert.deepEqual(restored,before,stem);
    const maxShift = Math.max(...after.flatMap((f,i)=>f.mean.map((v,k)=>Math.abs(v-before[i].mean[k]))));
    const maxCoarse = fields => Math.max(...fields.map(f=>f.coarse));
    assert.ok(maxShift < 6, stem+' changed a field’s mean colour by '+maxShift);
    assert.ok(after.every(f => f.fine > 1), stem+' lost the fine concrete grain');
    assert.ok(maxCoarse(after) < .7*maxCoarse(before), stem+' still has oversized flecks');
  }
});
