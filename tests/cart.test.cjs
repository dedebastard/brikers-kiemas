// Run with node --test tests/cart.test.cjs and Playwright installed outside the published files.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

let browser;
before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
});
after(async () => { await browser?.close(); });

async function cartPage(t) {
  const page = await browser.newPage();
  t.after(() => page.close());
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'https://studio.test') return route.abort();
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' });
    if (['/cart.js', '/analytics.js'].includes(url.pathname)) {
      return route.fulfill({ path: path.join(__dirname, '..', url.pathname), contentType: 'text/javascript' });
    }
    return route.abort();
  });
  await page.goto('https://studio.test/');
  await page.evaluate(async () => {
    const { createCart } = await import('/cart.js');
    window.BRIKERS_STUDIO_CONFIG = { quoteEndpoint: '/mock' };
    window.selection = {
      product: { id: 'victorian', name: 'Victorian' },
      colours: [{ id: 'grey', name: 'Pilka', surface: 'Colour' }],
      colourLayout: { id: 'single', name: 'Viena' },
      pattern: { id: 'hexagons', name: 'Šešiakampiai' },
      kerb: { id: 'quadroLow', name: 'QUADRO žemas' },
      kerbColour: { id: 'grey', name: 'Pilka' }
    };
    window.events = [];
    window.posts = [];
    window.bridge = { embedded: false, host: {}, post: (...args) => posts.push(args), onMessage() {} };
    window.cart = createCart({
      bridge, getSelection: () => selection,
      analytics: { track: (event, data) => events.push({ event, data }) }
    });
    cart.enable();
  });
  return page;
}

test('adding a different kerb or finish keeps existing quantities and tracks only new lines', async t => {
  const page = await cartPage(t);
  await page.click('.cart-add');
  const quantity = page.locator('.cart-qty input').first();
  await quantity.fill('24,5');
  await quantity.blur();
  await page.locator('.cart-step').nth(1).click();
  assert.equal(await quantity.inputValue(), '25,5');
  await page.locator('.cart-step').first().click();
  assert.equal(await quantity.inputValue(), '24,5');

  await page.evaluate(() => {
    cart.close();
    selection.kerb = { id: 'quadro6', name: 'QUADRO 6' };
    cart.refresh();
  });
  assert.equal(await page.textContent('.cart-add'), 'Į krepšelį');
  await page.click('.cart-add');
  assert.equal(await page.evaluate(() => document.activeElement.closest('.cart-item').dataset.key), 'kerb|quadro6|grey');
  await page.evaluate(() => {
    cart.close();
    selection.kerbColour = { id: 'black', name: 'Juoda' };
    cart.refresh();
    cart.add();
    cart.close();
    cart.add();
  });
  assert.deepEqual(await page.evaluate(() => cart.items.map(line => line.quantity)), [24.5, 10, 10, 10]);
  assert.deepEqual(await page.evaluate(() => events.filter(e => e.event === 'add_to_cart').map(e => e.data.items.length)), [2, 1, 1]);
  await page.locator('.cart-remove').last().click();
  await page.evaluate(() => cart.close());
  await page.click('.cart-add');
  assert.equal(await page.evaluate(() => cart.items.at(-1).key), 'kerb|quadro6|black');
  assert.equal(await page.evaluate(() => cart.items.length), 4);
});

test('a late quote response only clears unchanged submitted lines and reports submitted totals', async t => {
  const page = await cartPage(t);
  let reply;
  const response = new Promise(resolve => { reply = resolve; });
  await page.route('**/mock', async route => {
    await response;
    await route.fulfill({ json: { ok: true } });
  });
  await page.click('.cart-add');
  await page.click('.cart-quote-open');
  await page.fill('[name=name]', 'Test');
  await page.fill('[name=email]', 'test@example.invalid');
  await page.check('[name=agree]');
  const request = page.waitForRequest('**/mock');
  await page.click('.cart-submit');
  assert.equal((await request).postDataJSON().cart.items.length, 2);
  await page.evaluate(() => {
    cart.close();
    selection.kerb = { id: 'quadro6', name: 'QUADRO 6' };
    cart.refresh();
    cart.add();
  });
  await page.locator('.cart-step').nth(1).click();
  reply();
  await page.waitForFunction(() => !document.querySelector('.cart-submit').disabled);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('brikers-cart-v1')).items.map(l => [l.type, l.quantity])),
    [['paving', 11], ['kerb', 10]]);
  assert.equal(await page.evaluate(() => cart.items[1].kerb.id), 'quadro6');
  assert.equal(await page.getAttribute('.cart-drawer', 'data-view'), 'list');
  assert.deepEqual(await page.evaluate(() => events.filter(e => e.event === 'generate_lead').map(e => e.data)),
    [{ lead_source: 'kiemo_studija', item_count: 2, paving_m2: 10, kerb_m: 10 }]);
});

test('host cart receives both items and retains control of storage', async t => {
  const page = await cartPage(t);
  await page.evaluate(() => { bridge.embedded = true; bridge.host.cart = 'host'; cart.refresh(); });
  await page.click('.cart-add');
  assert.deepEqual(await page.evaluate(() => posts.map(([type, data]) => [type, data.items.length])), [['cart:add', 2]]);
  assert.equal(await page.evaluate(() => localStorage.getItem('brikers-cart-v1')), null);
});

test('a failed quote can be retried without losing the cart or counting a failed lead', async t => {
  const page = await cartPage(t);
  let attempts = 0;
  await page.route('**/mock', route => {
    attempts++;
    return route.fulfill({ json: { ok: attempts > 1 } });
  });
  await page.click('.cart-add');
  await page.click('.cart-quote-open');
  await page.fill('[name=name]', 'Test');
  await page.fill('[name=phone]', '00000000');
  await page.check('[name=agree]');
  await page.click('.cart-submit');
  await page.waitForSelector('.cart-quote-error');
  assert.equal(await page.evaluate(() => cart.items.length), 2);
  assert.equal(await page.evaluate(() => events.some(e => e.event === 'generate_lead')), false);
  await page.click('.cart-submit');
  await page.waitForSelector('.cart-drawer[data-view="sent"]');
  assert.equal(await page.evaluate(() => cart.items.length), 0);
  assert.equal(await page.evaluate(() => events.filter(e => e.event === 'generate_lead').length), 1);
  assert.equal(attempts, 2);
});
