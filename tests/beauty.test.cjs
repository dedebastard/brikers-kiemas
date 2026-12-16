const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

test('an invalid HDR sample cannot spoil a beauty capture or leak from an earlier shot', async t => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'https://studio.test') return route.abort();
    if (url.pathname === '/') return route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><script type="importmap">{"imports":{"three":"/vendor/three.module.js","three/addons/":"/vendor/"}}</script>'
    });
    if (url.pathname === '/beauty-render.js' || url.pathname.startsWith('/vendor/')) {
      return route.fulfill({ path: path.join(__dirname, '..', url.pathname), contentType: 'text/javascript' });
    }
    return route.abort();
  });
  await page.goto('https://studio.test/');
  const samples = await page.evaluate(async () => {
    const T = await import('three');
    const { createAccumulator } = await import('/beauty-render.js');
    const renderer = new T.WebGLRenderer();
    const average = createAccumulator(renderer);
    const input = new T.DataTexture(new Float32Array(16), 4, 1, T.RGBAFormat, T.FloatType);
    const half = average.target.texture.type === T.HalfFloatType;
    const pixels = half ? new Uint16Array(16) : new Float32Array(16);
    function draw(index, values) {
      input.image.data.set(values.flatMap(x => [x, x, x, 1]));
      input.needsUpdate = true;
      average.add({ width: 4, height: 1, texture: input }, index);
      renderer.readRenderTargetPixels(average.target, 0, 0, 4, 1, pixels);
      return Array.from(values, (_, i) => half ? T.DataUtils.fromHalfFloat(pixels[i * 4]) : pixels[i * 4]);
    }
    draw(0, [8, 8, 8, 8]);
    const first = draw(0, [NaN, .25, Infinity, .75]);
    const second = draw(1, [.75, NaN, 1.75, -Infinity]);
    average.dispose();
    input.dispose();
    renderer.dispose();
    return [first, second];
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(samples, [[.25, .25, .25, .75], [.5, .25, 1, .75]]);
});
