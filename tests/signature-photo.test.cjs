const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');

test('Signature photos repeat without exposure bands and keep grain contrast', async t => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.route('https://studio.test/**', route => {
    const file = new URL(route.request().url()).pathname;
    if (file === '/') return route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><script type="importmap">{"imports":{"three":"/vendor/three.module.js"}}</script>'
    });
    return route.fulfill({path:path.join(__dirname, '..', file),
      contentType:file.endsWith('.webp') ? 'image/webp' : 'text/javascript'});
  });
  await page.goto('https://studio.test/');
  const stats = await page.evaluate(async () => {
    const T = await import('three');
    const {prepareAggregate} = await import('/signature-surface.js');
    const linear = Float64Array.from({length:256},(_,c)=>T.ColorManagement.toWorkingColorSpace(
      new T.Color(c/255,c/255,c/255),T.SRGBColorSpace).r);
    const stdev = a => {
      const mean = a.reduce((s,n)=>s+n,0)/a.length;
      return Math.sqrt(a.reduce((s,n)=>s+(n-mean)**2,0)/a.length);
    };
    // Whole scanlines catch directional stripes. Area means catch uneven
    // lighting between corners, and adjacent pixels measure grain contrast.
    function measure(image) {
      const canvas = document.createElement('canvas');
      const w = canvas.width = image.width, h = canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image,0,0);
      const data = ctx.getImageData(0,0,w,h).data;
      const rows = new Float64Array(h), cols = new Float64Array(w);
      const cells = new Float64Array(120), counts = new Int32Array(120);
      const rgb = [0,0,0];
      let edges=0;
      for (let y=0,i=0; y<h; y++) {
        let prev=0;
        for (let x=0; x<w; x++,i+=4) {
          const r=linear[data[i]],g=linear[data[i+1]],b=linear[data[i+2]];
          rgb[0]+=r; rgb[1]+=g; rgb[2]+=b;
          const lum=.2126*r+.7152*g+.0722*b;
          rows[y]+=lum/w;
          cols[x]+=lum/h;
          const cell=Math.floor(y*10/h)*12+Math.floor(x*12/w);
          cells[cell]+=lum;
          counts[cell]++;
          if (x) edges+=Math.abs(lum-prev);
          prev=lum;
        }
      }
      return {color:rgb.map(n=>n/(w*h)), rows:stdev(rows),cols:stdev(cols),
        blocks:stdev(cells.map((c,i)=>c/counts[i])),contrast:edges/((w-1)*h)};
    }
    const result = {};
    for (const file of ['ia-white-pearl','signature-quartz','signature-white-marble',
      'ia-black-marble','ia-white-marble','shared-signature-black-pearl']) {
      const source = file+'.webp';
      const map = await new T.TextureLoader().loadAsync('/assets/'+source);
      const before = measure(map.image);
      await prepareAggregate(map,source);
      result[file] = {before,after:measure(map.image)};
    }
    return result;
  });
  for (const [file,{before,after}] of Object.entries(stats)) {
    assert.ok(after.rows < .15*before.rows && after.cols < .15*before.cols, file+' has directional bands');
    assert.ok(after.blocks < .6*before.blocks, file+' has broad patches');
    assert.ok(Math.abs(after.contrast/before.contrast-1)<.05, file+' lost grain contrast');
    assert.ok(after.color.every((v,i)=>Math.abs(v-before.color[i])<.002), file+' changed colour');
  }
});
