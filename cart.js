// Krepšelis: pasirinktas gaminys su spalva, raštu ir bortais.
// Kol studija veikia viena, krepšelis saugomas naršyklėje ir jį galima atsisiųsti ar nukopijuoti.
// Įdėtoje studijoje svetainė gali perimti krepšelį: tada pasirinkimas siunčiamas svetainei (cart:add).
import { selectionParams, pavingItem, kerbItem } from './analytics.js';

const CART_KEY = 'brikers-cart-v1';
const PAYLOAD_SOURCE = 'brikers-kiemo-studija';
const ICONS = {
  add: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 4.5h2.2l2.1 10.2a1.5 1.5 0 0 0 1.5 1.2h7.9a1.5 1.5 0 0 0 1.5-1.1l1.6-6.3H6.4"/><circle cx="9.8" cy="19.6" r="1.2"/><circle cx="17" cy="19.6" r="1.2"/></svg>',
  bag: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 8h13l-1 12.5h-11z"/><path d="M9 10.5V7a3 3 0 0 1 6 0v3.5"/></svg>',
  check: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m5.5 12.5 4.2 4.2 8.8-9.2"/></svg>',
  close: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m6.5 6.5 11 11m0-11-11 11"/></svg>',
  back: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 6-6 6 6 6"/></svg>',
  trash: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 4.5h4M7 7l.8 12.5h8.4L17 7M10.2 10.5v6m3.6-6v6"/></svg>'
};

const config = () => window.BRIKERS_STUDIO_CONFIG || {};
const number = value => Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
const formatQuantity = value => String(number(value)).replace('.', ',');

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function swatchStyle(node, urls) {
  node.style.backgroundImage = urls.map(url => `url("${url}")`).join(',');
  if (urls.length > 1) {
    node.style.backgroundSize = `${100 / urls.length}% 100%`;
    node.style.backgroundPosition = urls.map((_, i) => `${100 * i / (urls.length - 1)}% center`).join(',');
    node.style.backgroundRepeat = 'no-repeat';
  }
}

export function pavingKey(selection) {
  return ['paving', selection.product.id, selection.colours.map(c => c.id).join('+'), selection.colourLayout.id, selection.pattern.id].join('|');
}
export function kerbKey(selection) {
  return ['kerb', selection.kerb.id, selection.kerbColour.id].join('|');
}

function pavingLine(selection, quantity) {
  return {
    key: pavingKey(selection), type: 'paving', unit: 'm2', quantity,
    product: { ...selection.product },
    colours: selection.colours.map(c => ({ ...c })),
    colourLayout: { ...selection.colourLayout },
    pattern: { ...selection.pattern },
    link: selection.link, addedAt: new Date().toISOString()
  };
}
function kerbLine(selection, quantity) {
  return {
    key: kerbKey(selection), type: 'kerb', unit: 'm', quantity,
    kerb: { ...selection.kerb }, colour: { ...selection.kerbColour },
    addedAt: new Date().toISOString()
  };
}

// Prekė GA4 formatu iš krepšelio eilutės (kai pasirinkimas jau pasikeitė).
function lineItem(line) {
  if (line.type === 'kerb') return kerbItem({ kerb: line.kerb, kerbColour: line.colour }, line.quantity);
  return pavingItem({ product: line.product, colours: line.colours, colourLayout: line.colourLayout, pattern: line.pattern }, line.quantity);
}

function lineTitle(line) { return line.type === 'kerb' ? 'Bortai ' + line.kerb.name : line.product.name; }
function lineUnit(line) { return line.unit === 'm2' ? 'm²' : 'm'; }

function totals(lines) {
  const paving = lines.filter(l => l.type === 'paving').reduce((sum, l) => sum + l.quantity, 0);
  const kerbs = lines.filter(l => l.type === 'kerb').reduce((sum, l) => sum + l.quantity, 0);
  return { paving: number(paving), kerbs: number(kerbs) };
}

export function cartText(lines, date = new Date()) {
  const out = ['BRIKERS · KREPŠELIS', 'Sudaryta: ' + date.toISOString().slice(0, 10), ''];
  lines.forEach((line, index) => {
    if (line.type === 'kerb') {
      out.push(`${index + 1}. Bortai: ${line.kerb.name} · ${line.kerb.dimensions}`);
      out.push(`   Spalva: ${line.colour.name}`);
    } else {
      out.push(`${index + 1}. ${line.product.name} · ${line.product.dimensions}`);
      out.push(`   Spalva: ${line.colours.map(c => `${c.name} (${c.surface})`).join(', ')}`);
      if (line.colours.length > 1) out.push(`   Spalvų išdėstymas: ${line.colourLayout.name}`);
      out.push(`   Klojimo raštas: ${line.pattern.name}`);
    }
    out.push(`   Kiekis: ${formatQuantity(line.quantity)} ${lineUnit(line)}`);
    if (line.link) out.push(`   Peržiūra: ${line.link}`);
    out.push('');
  });
  const { paving, kerbs } = totals(lines);
  out.push(`Iš viso: trinkelių ${formatQuantity(paving)} m², bortų ${formatQuantity(kerbs)} m.`);
  return out.join('\n');
}

function readStored() {
  try {
    const data = JSON.parse(localStorage.getItem(CART_KEY) || 'null');
    if (!data || !Array.isArray(data.items)) return [];
    return data.items.filter(line => line && typeof line.key === 'string' && (line.type === 'paving' || line.type === 'kerb'))
      .map(line => ({ ...line, quantity: Math.max(0, number(Number(line.quantity))) }));
  } catch { return []; }
}

export function createCart({ bridge, analytics, getSelection, toast = () => {} }) {
  const lines = readStored();
  const defaults = { pavingM2: 10, kerbM: 10, ...(config().cartDefaults || {}) };
  let enabled = false, opener = null, clearArmed = 0, addedTimer;

  const hostCart = () => bridge.embedded && bridge.host.cart === 'host';

  // Mygtukai: į [data-cart-slot], jei maketas jį turi, kitaip viršutinėje juostoje šalia „Išsaugoti pasirinkimą“.
  const actions = el('div', 'cart-actions');
  const addButton = el('button', 'cart-add');
  addButton.type = 'button';
  addButton.disabled = true;
  addButton.innerHTML = ICONS.add + '<span>Į krepšelį</span>';
  addButton.setAttribute('aria-label', 'Dėti pasirinkimą į krepšelį');
  const openButton = el('button', 'cart-open');
  openButton.type = 'button';
  openButton.innerHTML = ICONS.bag + '<span class="cart-badge" aria-hidden="true"></span>';
  openButton.setAttribute('aria-haspopup', 'dialog');
  openButton.setAttribute('aria-controls', 'cart-drawer');
  actions.append(addButton, openButton);
  const slot = document.querySelector('[data-cart-slot]');
  const save = document.getElementById('save-config');
  if (slot) slot.append(actions);
  else if (save) save.after(actions);
  else (document.querySelector('.topbar') || document.body).append(actions);

  const drawer = el('div', 'cart-drawer');
  drawer.id = 'cart-drawer';
  drawer.hidden = true;
  drawer.innerHTML = `
    <div class="cart-scrim" data-cart-close></div>
    <section class="cart-sheet" role="dialog" aria-modal="true" aria-labelledby="cart-title">
      <header class="cart-head">
        <button type="button" class="cart-back" data-cart-view="list" aria-label="Grįžti į krepšelį">${ICONS.back}</button>
        <h2 id="cart-title">Krepšelis</h2><span class="cart-count"></span>
        <button type="button" class="cart-close" data-cart-close aria-label="Uždaryti krepšelį">${ICONS.close}</button>
      </header>
      <ol class="cart-items"></ol>
      <div class="cart-empty"><span class="cart-empty-mark">${ICONS.bag}</span><p>Krepšelis tuščias.</p><small>Pasirinkite trinkelę, spalvą ir raštą, tada spauskite „Į krepšelį“.</small></div>
      <form class="cart-quote" novalidate>
        <p class="cart-quote-intro">Atsiųsime pasiūlymą pagal krepšelį: <span class="cart-quote-summary"></span></p>
        <label class="cart-field"><span>Vardas *</span><input name="name" autocomplete="name" maxlength="100" required></label>
        <label class="cart-field"><span>El. paštas</span><input name="email" type="email" autocomplete="email" maxlength="150"></label>
        <label class="cart-field"><span>Telefonas</span><input name="phone" type="tel" autocomplete="tel" maxlength="40"></label>
        <label class="cart-field"><span>Objekto vieta</span><input name="place" autocomplete="address-level2" maxlength="100" placeholder="Miestas ar rajonas"></label>
        <label class="cart-field"><span>Komentaras</span><textarea name="comment" rows="3" maxlength="2000" placeholder="Pvz. kada planuojate darbus, ar reikia klojimo"></textarea></label>
        <label class="cart-hp" aria-hidden="true">Svetainė<input name="website" tabindex="-1" autocomplete="off"></label>
        <label class="cart-check"><input type="checkbox" name="agree" required><span>Sutinku, kad Brikers susisiektų su manimi dėl šios užklausos.<a class="cart-privacy" target="_blank" rel="noopener" hidden>Privatumo politika</a></span></label>
        <p class="cart-quote-error" role="alert" hidden></p>
        <button type="submit" class="cart-submit">Siųsti užklausą</button>
      </form>
      <div class="cart-sent" role="status">
        <span class="cart-sent-mark">${ICONS.check}</span>
        <p>Užklausa išsiųsta</p>
        <small>Brikers atsakys nurodytu el. paštu ar telefonu.</small>
        <button type="button" class="cart-sent-close" data-cart-close>Grįžti į studiją</button>
      </div>
      <footer class="cart-foot">
        <p class="cart-totals"></p>
        <button type="button" class="cart-quote-open" data-cart-action="quote" hidden>Siųsti užklausą</button>
        <div class="cart-buttons">
          <button type="button" class="primary" data-cart-action="download">Atsisiųsti sąrašą</button>
          <button type="button" data-cart-action="copy">Kopijuoti</button>
          <button type="button" class="cart-clear" data-cart-action="clear">Išvalyti</button>
        </div>
        <small class="cart-note">Krepšelis saugomas šioje naršyklėje. Kiekius galite pakeisti.</small>
      </footer>
    </section>`;
  document.body.append(drawer);
  const list = drawer.querySelector('.cart-items');
  const sheet = drawer.querySelector('.cart-sheet');
  const form = drawer.querySelector('.cart-quote');
  const quoteEndpoint = () => String(config().quoteEndpoint || '').trim();
  const quoteEmail = () => String(config().quoteEmail || '').trim();
  const privacyUrl = String(config().privacyUrl || '').trim();
  if (privacyUrl) { const link = form.querySelector('.cart-privacy'); link.href = privacyUrl; link.hidden = false; }
  let view = 'list', sending = false;

  // Krepšelio langas turi tris vaizdus: sąrašas, užklausos forma ir patvirtinimas.
  function setView(next) {
    view = next;
    drawer.dataset.view = next;
    drawer.querySelector('#cart-title').textContent = next === 'quote' ? 'Užklausa' : 'Krepšelis';
    if (next === 'quote') {
      form.querySelector('.cart-quote-summary').textContent = lines.map(line => `${lineTitle(line)} ${formatQuantity(line.quantity)} ${lineUnit(line)}`).join(', ') + '.';
      form.querySelector('.cart-quote-error').hidden = true;
      requestAnimationFrame(() => form.elements.name.focus({ preventScroll: true }));
    }
  }
  setView('list');

  function persist() {
    try { localStorage.setItem(CART_KEY, JSON.stringify({ version: 1, items: lines })); } catch { /* Saugykla neprivaloma. */ }
    if (bridge.embedded) bridge.post('cart:change', payload());
  }

  function payload() {
    return { source: PAYLOAD_SOURCE, version: 1, createdAt: new Date().toISOString(), items: lines.map(line => ({ ...line })) };
  }

  function renderBadge() {
    const count = lines.length;
    const badge = openButton.querySelector('.cart-badge');
    badge.textContent = count ? String(count) : '';
    openButton.classList.toggle('has-items', count > 0);
    openButton.setAttribute('aria-label', count ? `Krepšelis, prekių: ${count}` : 'Krepšelis tuščias');
    openButton.title = 'Krepšelis';
    openButton.hidden = hostCart();
  }

  function renderInCart() {
    const selection = enabled ? getSelection() : null;
    const inCart = !!selection && !hostCart() && [pavingKey(selection), kerbKey(selection)]
      .every(key => lines.some(line => line.key === key));
    if (!inCart && !hostCart()) addButton.classList.remove('just-added');
    addButton.classList.toggle('in-cart', inCart);
    if (!addButton.classList.contains('just-added'))
      addButton.innerHTML = (inCart ? ICONS.check + '<span>Krepšelyje</span>' : ICONS.add + '<span>Į krepšelį</span>');
    addButton.setAttribute('aria-label', inCart ? 'Šis pasirinkimas jau krepšelyje. Atidaryti krepšelį' : 'Dėti pasirinkimą į krepšelį');
  }

  function renderList(highlight) {
    drawer.querySelector('.cart-count').textContent = lines.length ? `(${lines.length})` : '';
    drawer.classList.toggle('is-empty', lines.length === 0 && view === 'list');
    list.replaceChildren(...lines.map(line => {
      const row = el('li', 'cart-item');
      row.dataset.key = line.key;
      if (line.key === highlight) row.classList.add('highlight');
      const swatch = el('span', 'cart-swatch');
      swatchStyle(swatch, line.type === 'kerb' ? [line.colour.swatch] : line.colours.map(c => c.swatch));
      const copy = el('div', 'cart-item-copy');
      copy.append(el('strong', '', lineTitle(line)));
      if (line.type === 'kerb') {
        copy.append(el('span', '', line.colour.name), el('span', 'muted', line.kerb.dimensions));
      } else {
        copy.append(el('span', '', line.colours.map(c => c.name).join(' + ') + ' · ' + [...new Set(line.colours.map(c => c.surface))].join(' + ')));
        copy.append(el('span', 'muted', line.pattern.name + (line.colours.length > 1 ? ' · ' + line.colourLayout.name : '')));
      }
      const qty = el('div', 'cart-qty');
      const input = el('input');
      input.type = 'text'; input.inputMode = 'decimal'; input.autocomplete = 'off';
      input.value = formatQuantity(line.quantity);
      input.setAttribute('aria-label', `${lineTitle(line)}: kiekis, ${lineUnit(line)}`);
      const setQuantity = value => {
        line.quantity = Math.max(0, number(value));
        input.value = formatQuantity(line.quantity);
        persist(); renderTotals();
      };
      input.addEventListener('change', () => {
        const value = parseFloat(String(input.value).replace(/\s/g, '').replace(',', '.'));
        setQuantity(Number.isFinite(value) ? value : line.quantity);
      });
      input.addEventListener('keydown', event => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        setQuantity(line.quantity + (event.key === 'ArrowUp' ? 1 : -1));
      });
      const step = (delta, label, symbol) => {
        const button = el('button', 'cart-step', symbol);
        button.type = 'button'; button.setAttribute('aria-label', label);
        button.addEventListener('click', () => setQuantity(line.quantity + delta));
        return button;
      };
      qty.append(step(-1, 'Sumažinti kiekį', '−'), input, el('span', 'cart-unit', lineUnit(line)), step(1, 'Padidinti kiekį', '+'));
      const remove = el('button', 'cart-remove');
      remove.type = 'button'; remove.innerHTML = ICONS.trash;
      remove.setAttribute('aria-label', 'Pašalinti: ' + lineTitle(line));
      remove.addEventListener('click', () => removeLine(line.key));
      row.append(swatch, copy, qty, remove);
      return row;
    }));
    renderTotals();
  }

  function renderTotals() {
    const { paving, kerbs } = totals(lines);
    drawer.querySelector('.cart-totals').textContent = `Trinkelės: ${formatQuantity(paving)} m² · Bortai: ${formatQuantity(kerbs)} m`;
    drawer.querySelector('.cart-quote-open').hidden = !quoteEndpoint() && !quoteEmail();
    drawer.querySelector('[data-cart-action="download"]').classList.toggle('primary', !!drawer.querySelector('.cart-quote-open').hidden);
  }

  function quoteError(message) {
    const node = form.querySelector('.cart-quote-error');
    node.textContent = message; node.hidden = !message;
  }

  function openMail() {
    const address = quoteEmail();
    if (!address) return false;
    location.href = `mailto:${address}?subject=${encodeURIComponent('Užklausa iš kiemo studijos')}&body=${encodeURIComponent(cartText(lines))}`;
    analytics.track('configurator_cart_export', { method: 'email', item_count: lines.length });
    return true;
  }

  async function submitQuote(event) {
    event.preventDefault();
    if (sending) return;
    if (!lines.length) { quoteError('Krepšelis tuščias.'); return; }
    const field = name => String(form.elements[name].value || '').trim();
    const contact = { name: field('name'), email: field('email'), phone: field('phone'), place: field('place'), comment: field('comment') };
    if (!contact.name) { quoteError('Įrašykite vardą.'); form.elements.name.focus(); return; }
    if (!contact.email && !contact.phone) { quoteError('Įrašykite el. paštą arba telefoną.'); form.elements.email.focus(); return; }
    if (contact.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)) { quoteError('Patikrinkite el. pašto adresą.'); form.elements.email.focus(); return; }
    if (!form.elements.agree.checked) { quoteError('Pažymėkite sutikimą, kad galėtume su jumis susisiekti.'); form.elements.agree.focus(); return; }
    quoteError('');
    sending = true;
    const submitted = payload();
    const submit = form.querySelector('.cart-submit');
    submit.disabled = true; submit.textContent = 'Siunčiama…';
    try {
      const response = await fetch(quoteEndpoint(), {
        method: 'POST',
        // text/plain: paprasta užklausa be CORS išankstinio patikrinimo; serveris skaito JSON iš teksto.
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ ...contact, website: field('website'), cart: submitted, text: cartText(submitted.items), page: location.href, language: document.documentElement.lang || 'lt' })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.ok) throw new Error(result.message || 'HTTP ' + response.status);
      const { paving, kerbs } = totals(submitted.items);
      analytics.track('generate_lead', { lead_source: 'kiemo_studija', item_count: submitted.items.length, paving_m2: paving, kerb_m: kerbs });
      // Atsakymo laukiant krepšelis gali būti papildytas ar pakeistas ir kitoje kortelėje.
      const sent = new Map(submitted.items.map(line => [line.key, line]));
      const remaining = lines.filter(line => {
        const original = sent.get(line.key);
        return !original || line.addedAt !== original.addedAt || line.quantity !== original.quantity;
      });
      lines.splice(0, lines.length, ...remaining);
      persist(); form.reset(); render();
      if (!drawer.hidden && view === 'quote') {
        setView('sent');
        drawer.querySelector('.cart-sent-close').focus({ preventScroll: true });
      } else {
        toast('Užklausa išsiųsta.');
      }
    } catch (error) {
      console.error(error);
      const message = quoteEmail() ? `Nepavyko išsiųsti. Bandykite dar kartą arba parašykite ${quoteEmail()}.` : 'Nepavyko išsiųsti. Patikrinkite ryšį ir bandykite dar kartą.';
      if (!drawer.hidden && view === 'quote') quoteError(message);
      else toast(message);
    } finally {
      sending = false; submit.disabled = false; submit.textContent = 'Siųsti užklausą';
    }
  }
  form.addEventListener('submit', submitQuote);
  form.addEventListener('input', () => { if (!sending) quoteError(''); });

  function render(highlight) { renderBadge(); renderInCart(); if (!drawer.hidden) renderList(highlight); }

  function removeLine(key) {
    const index = lines.findIndex(line => line.key === key);
    if (index < 0) return;
    const [line] = lines.splice(index, 1);
    analytics.track('remove_from_cart', { items: [lineItem(line)] });
    persist(); render();
    (list.querySelector('.cart-remove') || drawer.querySelector('.cart-close')).focus();
  }

  function flashAdded() {
    addButton.classList.add('just-added');
    addButton.innerHTML = ICONS.check + '<span>Pridėta</span>';
    clearTimeout(addedTimer);
    addedTimer = setTimeout(() => { addButton.classList.remove('just-added'); renderInCart(); }, 1600);
    openButton.classList.remove('bump'); void openButton.offsetWidth; openButton.classList.add('bump');
  }

  function add() {
    if (!enabled) return;
    const selection = getSelection();
    if (!selection) return;
    const paving = pavingLine(selection, number(defaults.pavingM2));
    const kerb = kerbLine(selection, number(defaults.kerbM));
    const params = selectionParams(selection);
    if (hostCart()) {
      bridge.post('cart:add', { source: PAYLOAD_SOURCE, version: 1, items: [paving, kerb], selection });
      analytics.track('add_to_cart', { ...params, items: [pavingItem(selection, paving.quantity), kerbItem(selection, kerb.quantity)] });
      flashAdded();
      toast(`Į krepšelį: ${selection.product.name} · ${paving.colours.map(c => c.name).join(' + ')}`);
      return;
    }
    const added = [paving, kerb].filter(line => !lines.some(existing => existing.key === line.key));
    if (!added.length) { open(paving.key); return; }
    lines.push(...added);
    persist();
    analytics.track('add_to_cart', { ...params, items: added.map(lineItem) });
    flashAdded();
    render();
    open(added[0].key);
  }

  function trapFocus(event) {
    if (event.key === 'Escape') { event.preventDefault(); close(); return; }
    if (event.key !== 'Tab') return;
    const focusable = [...sheet.querySelectorAll('button,input,textarea,a[href]')].filter(node => !node.closest('.cart-hp')).filter(node => !node.hidden && node.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  function open(highlight) {
    if (hostCart()) return;
    const wasOpen = !drawer.hidden;
    opener = wasOpen ? opener : document.activeElement;
    if (!wasOpen || view === 'sent') setView('list');
    drawer.hidden = false;
    renderList(highlight);
    requestAnimationFrame(() => drawer.classList.add('open'));
    openButton.setAttribute('aria-expanded', 'true');
    const target = highlight && list.querySelector(`[data-key="${CSS.escape(highlight)}"] input`);
    (target || drawer.querySelector('.cart-close')).focus({ preventScroll: true });
    if (target) target.select();
    if (!wasOpen) {
      document.addEventListener('keydown', trapFocus, true);
      analytics.track('view_cart', { items: lines.map(lineItem) });
    }
  }

  function close() {
    if (drawer.hidden) return;
    drawer.classList.remove('open');
    drawer.hidden = true;
    openButton.setAttribute('aria-expanded', 'false');
    document.removeEventListener('keydown', trapFocus, true);
    opener?.focus?.({ preventScroll: true });
    opener = null;
    clearArmed = 0;
    setView('list');
    drawer.querySelector('.cart-clear').textContent = 'Išvalyti';
  }

  async function copyText() {
    const text = cartText(lines);
    try { await navigator.clipboard.writeText(text); }
    catch {
      const area = el('textarea'); area.value = text; area.setAttribute('readonly', '');
      area.style.position = 'fixed'; area.style.opacity = '0'; document.body.append(area); area.select();
      try { document.execCommand('copy'); } finally { area.remove(); }
    }
    toast('Krepšelio sąrašas nukopijuotas.');
  }

  function download() {
    const blob = new Blob([cartText(lines)], { type: 'text/plain;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'brikers-krepselis-' + new Date().toISOString().slice(0, 10) + '.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 3000);
    toast('Krepšelio sąrašas paruoštas atsisiųsti.');
  }

  drawer.addEventListener('click', event => {
    if (event.target.closest('[data-cart-close]')) { close(); return; }
    if (event.target.closest('[data-cart-view="list"]')) { setView('list'); renderList(); drawer.querySelector('.cart-close').focus({ preventScroll: true }); return; }
    const action = event.target.closest('[data-cart-action]')?.dataset.cartAction;
    if (!action || (!lines.length && action !== 'clear')) {
      if (action) { event.preventDefault(); toast('Krepšelis tuščias.'); }
      return;
    }
    if (action === 'quote') {
      if (quoteEndpoint()) { setView('quote'); analytics.track('configurator_quote_form', { item_count: lines.length }); }
      else openMail();
      return;
    }
    if (action === 'download') download();
    else if (action === 'copy') copyText();
    else if (action === 'clear') {
      const button = event.target.closest('[data-cart-action]');
      if (!lines.length) return;
      if (Date.now() - clearArmed > 4000) { clearArmed = Date.now(); button.textContent = 'Tikrai išvalyti?'; return; }
      const removed = lines.splice(0);
      analytics.track('remove_from_cart', { items: removed.map(lineItem) });
      clearArmed = 0; button.textContent = 'Išvalyti';
      persist(); render(); drawer.querySelector('.cart-close').focus();
      return;
    }
    analytics.track('configurator_cart_export', { method: action, item_count: lines.length });
  });
  addButton.addEventListener('click', add);
  openButton.addEventListener('click', () => drawer.hidden ? open() : close());
  bridge.onMessage(type => { if (type === 'config') { if (hostCart()) close(); render(); } });
  window.addEventListener('storage', event => {
    if (event.key !== CART_KEY) return;
    lines.splice(0, lines.length, ...readStored());
    render();
  });
  render();

  return {
    enable() { enabled = true; addButton.disabled = false; render(); },
    refresh: () => render(),
    add, open: () => open(), close,
    get items() { return lines.map(line => ({ ...line })); },
    payload,
    text: () => cartText(lines)
  };
}
