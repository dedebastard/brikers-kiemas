/*!
 * Brikers kiemo studijos įdėjimas į svetainę.
 *
 *   <div data-brikers-studio data-cart="host" style="height:85vh"></div>
 *   <script src="https://STUDIJOS-ADRESAS/embed.js" async></script>
 *
 * Konteinerio nustatymai:
 *   data-brikers-studio="URL"  studijos adresas (numatytasis: aplankas, iš kurio įkeltas embed.js)
 *   data-cart="host|local"     host: „Į krepšelį“ perduodama svetainei (įvykis brikers:add-to-cart)
 *   data-analytics="host|off"  host: studijos įvykiai siunčiami į svetainės gtag() arba dataLayer
 *   data-product, data-main, data-kerb, data-pattern  pradinis pasirinkimas (pvz. gaminio puslapyje)
 *
 * Įvykiai konteineryje (bubbles): brikers:ready, brikers:selection, brikers:analytics,
 * brikers:add-to-cart, brikers:cart-change. Duomenys – event.detail.
 * Programiškai: BrikersStudioEmbed.mount(element, {cart:'host', onAddToCart(payload){...}}).
 * Išsamiau: INTEGRACIJA.md.
 */
(function () {
  'use strict';
  if (window.BrikersStudioEmbed) return;
  var script = document.currentScript;
  var defaultSrc = script && script.src ? new URL('./', script.src).href : null;
  var EVENTS = { ready: 'brikers:ready', selection: 'brikers:selection', analytics: 'brikers:analytics', 'cart:add': 'brikers:add-to-cart', 'cart:change': 'brikers:cart-change' };
  var CALLBACKS = { ready: 'onReady', selection: 'onSelection', analytics: 'onEvent', 'cart:add': 'onAddToCart', 'cart:change': 'onCartChange' };
  var PRESETS = ['product', 'main', 'kerb', 'pattern'];

  function forwardAnalytics(name, params) {
    if (typeof window.gtag === 'function') { window.gtag('event', name, params); return; }
    var layer = window.dataLayer = window.dataLayer || [];
    var data = { event: name };
    for (var key in params) if (Object.prototype.hasOwnProperty.call(params, key) && key !== 'items') data[key] = params[key];
    if (params && params.items) { layer.push({ ecommerce: null }); data.ecommerce = { items: params.items }; }
    layer.push(data);
  }

  function mount(target, options) {
    var container = typeof target === 'string' ? document.querySelector(target) : target;
    if (!container) throw new Error('Brikers: nerastas konteineris studijai.');
    if (container.__brikersStudio) return container.__brikersStudio;
    options = options || {};
    var data = container.dataset || {};
    var settings = {
      src: options.src || data.brikersStudio || defaultSrc,
      cart: (options.cart || data.cart) === 'host' ? 'host' : 'local',
      analytics: (options.analytics || data.analytics) === 'off' ? 'off' : 'host'
    };
    if (!settings.src) throw new Error('Brikers: nenurodytas studijos adresas (data-brikers-studio).');
    var url = new URL(settings.src, location.href);
    PRESETS.forEach(function (key) { var value = options[key] || data[key]; if (value) url.searchParams.set(key, value); });
    var origin = url.origin;

    var iframe = document.createElement('iframe');
    iframe.src = url.href;
    iframe.title = options.title || 'Brikers kiemo studija';
    iframe.allow = 'fullscreen; clipboard-write';
    iframe.setAttribute('allowfullscreen', '');
    iframe.loading = options.loading || data.loading || 'lazy';
    iframe.style.cssText = 'display:block;width:100%;height:100%;border:0;min-height:560px';
    if (!container.style.height && !container.getAttribute('style')) container.style.height = 'min(88vh,900px)';
    container.appendChild(iframe);

    function send(type, payload) {
      if (iframe.contentWindow) iframe.contentWindow.postMessage({ source: 'brikers-host', v: 1, type: type, payload: payload }, origin);
    }
    function sendConfig() { send('config', { cart: settings.cart, analytics: settings.analytics }); }

    function onMessage(event) {
      if (event.source !== iframe.contentWindow || event.origin !== origin) return;
      var message = event.data;
      if (!message || message.source !== 'brikers-studio') return;
      if (message.type === 'hello' || message.type === 'ready') sendConfig();
      if (message.type === 'analytics' && settings.analytics === 'host' && message.payload)
        forwardAnalytics(message.payload.name, message.payload.params || {});
      var name = EVENTS[message.type];
      if (name) container.dispatchEvent(new CustomEvent(name, { bubbles: true, detail: message.payload }));
      var callback = options[CALLBACKS[message.type]];
      if (typeof callback === 'function') callback(message.payload);
    }
    window.addEventListener('message', onMessage);
    iframe.addEventListener('load', sendConfig);

    var instance = {
      iframe: iframe,
      setCart: function (mode) { settings.cart = mode === 'host' ? 'host' : 'local'; sendConfig(); },
      destroy: function () { window.removeEventListener('message', onMessage); iframe.remove(); delete container.__brikersStudio; }
    };
    container.__brikersStudio = instance;
    return instance;
  }

  function autoMount() {
    var nodes = document.querySelectorAll('[data-brikers-studio]');
    for (var i = 0; i < nodes.length; i++) if (!nodes[i].__brikersStudio && nodes[i].dataset.autoMount !== 'false') mount(nodes[i]);
  }

  window.BrikersStudioEmbed = { mount: mount, version: 1 };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoMount);
  else autoMount();
})();
