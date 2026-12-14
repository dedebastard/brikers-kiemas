// Ryšys su svetaine, kai studija įdėta į kitą puslapį (iframe per embed.js).
// Studija siunčia: ready, selection, analytics, cart:add, cart:change.
// Svetainė gali atsiųsti: config ({cart:'host'|'local', analytics:'host'|'studio'|'off'}).
export const MESSAGE_SOURCE = 'brikers-studio';
export const HOST_SOURCE = 'brikers-host';
export const PROTOCOL_VERSION = 1;

const config = () => window.BRIKERS_STUDIO_CONFIG || {};

function detectEmbedded() {
  try { return window.self !== window.top; } catch { return true; }
}

function parentOrigin() {
  const ancestor = window.location.ancestorOrigins?.[0];
  if (ancestor) return ancestor;
  try { return document.referrer ? new URL(document.referrer).origin : null; } catch { return null; }
}

function allowedOrigin(origin) {
  const list = config().hostOrigins;
  return !Array.isArray(list) || list.length === 0 || list.includes(origin);
}

export function createEmbedBridge() {
  const embedded = detectEmbedded();
  const listeners = new Set();
  const host = { cart: 'local', analytics: embedded ? 'host' : 'studio' };
  const origin = embedded ? parentOrigin() : null;
  const targetOrigin = (() => {
    const list = config().hostOrigins;
    if (!Array.isArray(list) || list.length === 0) return '*';
    return list.includes(origin) ? origin : list[0];
  })();

  if (embedded) {
    document.documentElement.classList.add('is-embedded');
    window.addEventListener('message', event => {
      if (event.source !== window.parent || !allowedOrigin(event.origin)) return;
      const data = event.data;
      if (!data || data.source !== HOST_SOURCE || typeof data.type !== 'string') return;
      if (data.type === 'config' && data.payload && typeof data.payload === 'object') {
        if (data.payload.cart === 'host' || data.payload.cart === 'local') host.cart = data.payload.cart;
        if (['host', 'studio', 'off'].includes(data.payload.analytics)) host.analytics = data.payload.analytics;
      }
      for (const listener of listeners) listener(data.type, data.payload, event.origin);
    });
  }

  function post(type, payload) {
    if (!embedded) return false;
    try {
      window.parent.postMessage({ source: MESSAGE_SOURCE, v: PROTOCOL_VERSION, type, payload }, targetOrigin);
      return true;
    } catch { return false; }
  }

  return {
    embedded,
    host,
    post,
    onMessage(listener) { listeners.add(listener); return () => listeners.delete(listener); }
  };
}
