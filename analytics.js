// Lankytojų elgsenos matavimas: kas pasirenkama ir kiek laiko žiūrima.
// Įvykiai siunčiami į Google Analytics 4 (kai nurodytas matavimo ID ir lankytojas sutiko)
// arba į svetainę, į kurią studija įdėta (embed.js juos perduoda svetainės GA / GTM).
// Įvykių sąrašas ir GA nustatymai aprašyti INTEGRACIJA.md.
const CONSENT_KEY = 'brikers-analytics-consent-v1';
const IDLE_MS = 60_000;             // be judesio ilgiau nei minutę laikas nebeskaičiuojamas
const MAX_SEGMENT_S = 30 * 60;      // vienas matavimas ne ilgesnis nei 30 min.
const MIN_SEGMENT_S = 1;
const LOG_LIMIT = 200;
const QUEUE_LIMIT = 100;
const ITEM_LIST = 'Kiemo studija';

const config = () => window.BRIKERS_STUDIO_CONFIG || {};
const clip = value => String(value ?? '').slice(0, 100);

export function colourNames(selection) { return selection.colours.map(colour => colour.name).join(' + '); }
export function colourSurfaces(selection) { return [...new Set(selection.colours.map(colour => colour.surface))].join(' + '); }

// Bendri parametrai, kurie keliauja su kiekvienu įvykiu. GA juos reikia užregistruoti kaip pasirinktines dimensijas.
export function selectionParams(selection) {
  if (!selection) return {};
  return {
    product_id: clip(selection.product.id),
    product_name: clip(selection.product.name),
    product_category: clip(selection.product.category),
    colour_id: clip(selection.colours.map(colour => colour.id).join('+')),
    colour_name: clip(colourNames(selection)),
    colour_surface: clip(colourSurfaces(selection)),
    colour_layout: clip(selection.colourLayout.name),
    pattern_name: clip(selection.pattern.name),
    kerb_name: clip(selection.kerb.name),
    kerb_colour_name: clip(selection.kerbColour.name)
  };
}

// GA4 elektroninės prekybos prekės: populiarumą galima matyti standartinėse ataskaitose be papildomų nustatymų.
export function pavingItem(selection, quantity = 1) {
  return {
    item_id: clip(selection.product.id), item_name: clip(selection.product.name), item_brand: 'Brikers',
    item_category: 'Trinkelės', item_category2: clip(selection.product.category), item_category3: clip(selection.pattern.name),
    item_category4: clip(colourSurfaces(selection)), item_category5: clip(selection.colourLayout.name),
    item_variant: clip(colourNames(selection)), item_list_name: ITEM_LIST, quantity
  };
}
export function kerbItem(selection, quantity = 1) {
  return {
    item_id: clip(selection.kerb.id), item_name: clip(selection.kerb.name), item_brand: 'Brikers',
    item_category: 'Bortai', item_variant: clip(selection.kerbColour.name), item_list_name: ITEM_LIST, quantity
  };
}

function storedConsent() {
  try { return localStorage.getItem(CONSENT_KEY); } catch { return null; }
}
function storeConsent(value) {
  try { localStorage.setItem(CONSENT_KEY, value); } catch { /* Saugykla neprivaloma. */ }
}

export function createAnalytics({ bridge }) {
  const query = new URLSearchParams(location.search);
  const debug = query.get('analytics') === 'debug' || config().debug === true;
  const measurementId = /^G-[A-Z0-9]+$/i.test(config().ga4MeasurementId || '') ? config().ga4MeasurementId : '';
  const log = [];
  const queue = [];
  let consent = !config().requireConsent ? 'granted' : storedConsent();
  let gtagLoaded = false;

  const useGa = () => measurementId && !(bridge.embedded && bridge.host.analytics !== 'studio');
  const useHost = () => bridge.embedded && bridge.host.analytics === 'host';

  function loadGtag() {
    if (gtagLoaded) return;
    gtagLoaded = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function gtag() { window.dataLayer.push(arguments); };
    window.gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
    window.gtag('js', new Date());
    window.gtag('config', measurementId, debug ? { debug_mode: true } : {});
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(measurementId);
    document.head.append(script);
  }

  function sendToGa(name, params) {
    if (!useGa()) return;
    if (consent !== 'granted') {
      if (consent !== 'denied' && queue.length < QUEUE_LIMIT) queue.push([name, params]);
      return;
    }
    loadGtag();
    window.gtag('event', name, params);
  }

  function track(name, params = {}) {
    const entry = { name, params, at: Date.now() };
    log.push(entry);
    if (log.length > LOG_LIMIT) log.shift();
    if (debug) console.info('[Brikers analitika]', name, params);
    if (useHost()) bridge.post('analytics', { name, params });
    sendToGa(name, params);
    window.dispatchEvent(new CustomEvent('brikers:analytics', { detail: entry }));
  }

  function setConsent(granted) {
    consent = granted ? 'granted' : 'denied';
    storeConsent(consent);
    document.querySelector('.consent-bar')?.remove();
    if (granted) for (const [name, params] of queue.splice(0)) sendToGa(name, params);
    else queue.length = 0;
  }

  function showConsentBar() {
    if (!useGa() || consent === 'granted' || consent === 'denied' || document.querySelector('.consent-bar')) return;
    const bar = document.createElement('div');
    bar.className = 'consent-bar';
    bar.setAttribute('role', 'dialog');
    bar.setAttribute('aria-label', 'Analitikos slapukai');
    bar.innerHTML = '<p>Ar leidžiate naudoti analitikos slapukus? Jie padeda suprasti, kurie gaminiai ir spalvos domina lankytojus. Duomenys naudojami tik lankomumo statistikai, reklamai – ne.</p>'
      + '<div class="consent-actions"><button type="button" data-consent="deny">Nesutinku</button><button type="button" class="primary" data-consent="grant">Leisti</button></div>';
    bar.addEventListener('click', event => {
      const choice = event.target.closest('[data-consent]')?.dataset.consent;
      if (choice) setConsent(choice === 'grant');
    });
    document.body.append(bar);
  }

  // Kiek laiko lankytojas praleido su tuo pačiu pasirinkimu. Skaičiuojama tik matomame lange ir kol žmogus aktyvus.
  const dwell = (() => {
    let key = null, params = null, seconds = 0, runningSince = null, lastInput = performance.now(), idleTimer = 0;
    const visible = () => document.visibilityState === 'visible';
    function pause(now = performance.now()) {
      if (runningSince === null) return;
      seconds += Math.max(0, Math.min(now, lastInput + IDLE_MS) - runningSince) / 1000;
      runningSince = null;
    }
    function resume() {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => pause(), IDLE_MS + 50);
      if (runningSince !== null || !key || !visible()) return;
      runningSince = performance.now();
    }
    function flush() {
      pause();
      const total = Math.min(MAX_SEGMENT_S, Math.round(seconds));
      if (key && total >= MIN_SEGMENT_S) track('configurator_time', { ...params, dwell_seconds: total });
      seconds = 0;
    }
    function activity() {
      const now = performance.now();
      if (runningSince !== null && now - lastInput > IDLE_MS) pause(now);
      lastInput = now;
      resume();
    }
    for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'])
      window.addEventListener(type, activity, { passive: true, capture: true });
    document.addEventListener('visibilitychange', () => {
      if (visible()) { lastInput = performance.now(); resume(); }
      else flush();
    });
    window.addEventListener('pagehide', () => flush());
    return {
      set(selection) {
        const nextKey = selection ? JSON.stringify(selectionParams(selection)) : null;
        if (nextKey === key) return;
        flush();
        key = nextKey; params = selectionParams(selection);
        lastInput = performance.now();
        resume();
      },
      flush
    };
  })();

  let previous = null;
  function selectionChanged(selection) {
    if (!selection) return;
    const before = previous;
    previous = selection;
    dwell.set(selection);
    if (!before) return;
    const context = selectionParams(selection);
    const option = (type, name) => track('configurator_select', { ...context, option_type: type, option_name: clip(name) });
    const sameProduct = before.product.id === selection.product.id;
    const coloursChanged = before.colours.map(c => c.id).join() !== selection.colours.map(c => c.id).join();
    const patternChanged = before.pattern.id !== selection.pattern.id;
    const layoutChanged = before.colourLayout.id !== selection.colourLayout.id;
    if (!sameProduct) option('product', selection.product.name);
    else {
      if (coloursChanged) option('colour', colourNames(selection));
      if (patternChanged) option('pattern', selection.pattern.name);
    }
    if (layoutChanged) option('colour_layout', selection.colourLayout.name);
    const kerbChanged = before.kerb.id !== selection.kerb.id;
    const kerbColourChanged = before.kerbColour.id !== selection.kerbColour.id;
    if (kerbChanged) option('kerb', selection.kerb.name);
    else if (kerbColourChanged) option('kerb_colour', selection.kerbColour.name);
    if (!sameProduct || coloursChanged || patternChanged || layoutChanged)
      track('view_item', { ...context, items: [pavingItem(selection)] });
    if (kerbChanged || kerbColourChanged)
      track('view_item', { ...context, items: [kerbItem(selection)] });
  }

  return {
    track,
    selectionChanged,
    flush: () => dwell.flush(),
    showConsentBar,
    consent: {
      get state() { return consent; },
      grant: () => setConsent(true),
      deny: () => setConsent(false)
    },
    get measurementId() { return measurementId; },
    log
  };
}
