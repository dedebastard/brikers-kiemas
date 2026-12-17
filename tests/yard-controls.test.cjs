const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

test('three camera controls fit on screen in short windows and both phone orientations', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  t.after(() => browser.close());
  for (const hasTouch of [false, true]) {
    // Exercise the real responsive styles independently of WebGL and model loading.
    const page = await browser.newPage({ javaScriptEnabled: false, hasTouch });
    await page.goto(pathToFileURL(path.join(__dirname, '..', 'index.html')).href);
    assert.equal(await page.locator('#beauty-render').count(), 0);
    const buttons = page.locator('.camera-views button');
    assert.deepEqual(await buttons.allTextContents(), ['Kiemas', 'Iš viršaus', 'Bortai iš arti']);
    for (const [width, height] of [[320, 640], [844, 390], [768, 1024], [1440, 800]]) {
      await page.setViewportSize({ width, height });
      const rects = await buttons.evaluateAll(list => list.map(b => b.getBoundingClientRect().toJSON()));
      for (const r of rects) {
        assert.ok(r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 &&
          r.right <= width && r.bottom <= height, JSON.stringify({ width, height, hasTouch, r }));
      }
      if (width <= 820 || (hasTouch && width === 844)) {
        assert.ok(Math.abs(rects[0].left - (width - rects[2].right)) <= 1, 'no empty mobile slot');
      }
    }
    await page.close();
  }
});
