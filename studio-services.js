// Studijos paslaugos, nepriklausančios nuo 3D vaizdo: analitika, krepšelis ir ryšys su svetaine.
// realistic-app.js perduoda tik dabartinio pasirinkimo aprašą (selectionSnapshot) ir praneša apie pakeitimus.
import { createEmbedBridge } from './embed-bridge.js';
import { createAnalytics, selectionParams } from './analytics.js';
import { createCart } from './cart.js';

export function installStudioServices({ getSelection, toast }) {
  let ready = false;
  const bridge = createEmbedBridge();
  const analytics = createAnalytics({ bridge });
  const cart = createCart({ bridge, analytics, getSelection: () => ready ? getSelection() : null, toast });
  bridge.post('hello', { version: 1 });

  const safeSelection = () => { try { return getSelection(); } catch (error) { console.error(error); return null; } };

  // Kiti veiksmai matuojami nekeičiant jų kodo.
  document.addEventListener('click', event => {
    if (!ready) return;
    const target = event.target.closest('#save-config,#download-image,[data-camera]');
    if (!target) return;
    const context = selectionParams(safeSelection());
    if (target.id === 'save-config') analytics.track('configurator_save', context);
    else if (target.id === 'download-image') analytics.track('configurator_image', context);
    else analytics.track('configurator_camera', { ...context, camera: target.dataset.camera });
  });

  window.BrikersStudio = Object.freeze({
    version: 1,
    get embedded() { return bridge.embedded; },
    selection: () => ready ? safeSelection() : null,
    analytics: Object.freeze({ track: analytics.track, consent: analytics.consent, get log() { return [...analytics.log]; } }),
    cart: Object.freeze({ add: cart.add, open: cart.open, close: cart.close, get items() { return cart.items; }, payload: cart.payload, text: cart.text })
  });

  return {
    ready() {
      if (ready) return;
      ready = true;
      const selection = safeSelection();
      analytics.selectionChanged(selection);
      analytics.track('configurator_ready', { ...selectionParams(selection), load_seconds: Math.round(performance.now() / 100) / 10, embedded: bridge.embedded ? 1 : 0 });
      bridge.post('ready', { selection });
      cart.enable();
      analytics.showConsentBar();
    },
    selectionChanged() {
      if (!ready) return;
      const selection = safeSelection();
      if (!selection) return;
      analytics.selectionChanged(selection);
      bridge.post('selection', { selection });
      cart.refresh();
    }
  };
}
