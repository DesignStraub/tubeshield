/*
 * TubeShield – YouTube page script (runs in the page's own JavaScript world).
 *
 * YouTube tells its player where ads go via fields in the player response
 * (adPlacements, playerAds, adSlots). This script takes those fields out
 * before the player reads them, so the player never schedules an ad – there
 * is nothing to skip and nothing to wait for. It follows the approach of
 * uBlock Origin / uBlock Origin Lite:
 *
 *   - fetch and XHR responses of /youtubei/v1/player (and get_watch): the
 *     raw text is rewritten ("adPlacements" -> "no_ads", …) before YouTube
 *     parses it,
 *   - window.ytInitialPlayerResponse and JSON.parse results (first page
 *     load and data YouTube parses itself): the fields are deleted.
 *
 * Important for not being detected: TubeShield must NOT block YouTube's own
 * requests to Google ad hosts (see YOUTUBE_EXEMPT in tools/update-filters.py).
 * Blocked requests – not the missing ad data – triggered YouTube's
 * "ad blockers are not allowed" wall in 1.5.0.
 *
 * Off when the user switches off "Block ads" or "Block YouTube ads": the
 * content script then sets localStorage "tubeshield-yt-off" (read here
 * synchronously, before YouTube's first script runs) and
 * html[data-tubeshield-ads-off].
 */
(() => {
  'use strict';

  function off() {
    try { if (localStorage.getItem('tubeshield-yt-off') === '1') return true; } catch (_) {}
    const root = document.documentElement;
    return !!(root && root.hasAttribute('data-tubeshield-ads-off'));
  }

  const AD_KEYS = ['adPlacements', 'playerAds', 'adSlots'];
  const AD_KEY_TEXT = /"(adPlacements|playerAds|adSlots)"/g;
  const PLAYER_URL = /\/youtubei\/v1\/(player|get_watch)(\?|$)|\/get_watch\?/;

  // ---------- Objects (first load, JSON.parse) ----------
  function stripAds(obj) {
    let hit = false;
    for (const key of AD_KEYS) {
      if (Object.prototype.hasOwnProperty.call(obj, key)) { delete obj[key]; hit = true; }
    }
    return hit;
  }

  // Top level, .playerResponse and short arrays of page parts.
  function prune(value, depth) {
    if (!value || typeof value !== 'object' || depth > 2) return value;
    if (Array.isArray(value)) {
      if (value.length <= 8) for (const item of value) prune(item, depth + 1);
      return value;
    }
    stripAds(value);
    if (value.playerResponse && typeof value.playerResponse === 'object') stripAds(value.playerResponse);
    return value;
  }

  function safePrune(value) {
    if (off()) return value;
    try { return prune(value, 0); } catch (_) { return value; }
  }

  // ---------- Raw text (fetch / XHR of the player endpoint) ----------
  function rewrite(text) {
    if (off() || typeof text !== 'string' || text.indexOf('"ad') === -1) return text;
    return text.replace(AD_KEY_TEXT, '"no_ads"');
  }

  function urlOf(input) {
    try { return typeof input === 'string' ? input : (input && input.url) || String(input); } catch (_) { return ''; }
  }

  // 1. First page load: `var ytInitialPlayerResponse = {…}` in an inline script.
  try {
    let initial;
    Object.defineProperty(window, 'ytInitialPlayerResponse', {
      configurable: true,
      get() { return initial; },
      set(v) { initial = safePrune(v); }
    });
  } catch (_) { /* already defined – the other hooks still apply */ }

  // 2. JSON.parse – only when the text contains ad fields.
  const origParse = JSON.parse;
  JSON.parse = new Proxy(origParse, {
    apply(target, thisArg, args) {
      const result = Reflect.apply(target, thisArg, args);
      const text = args[0];
      if (typeof text === 'string' && text.length > 200 &&
          (text.includes('"adPlacements"') || text.includes('"playerAds"') || text.includes('"adSlots"'))) {
        return safePrune(result);
      }
      return result;
    }
  });

  // 3. fetch – rewrite the player response text before YouTube reads it.
  const origFetch = window.fetch;
  window.fetch = new Proxy(origFetch, {
    apply(target, thisArg, args) {
      const promise = Reflect.apply(target, thisArg, args);
      if (off() || !PLAYER_URL.test(urlOf(args[0]))) return promise;
      return promise.then((resp) => {
        if (!resp || !resp.ok) return resp;
        return resp.clone().text().then((text) => {
          const changed = rewrite(text);
          if (changed === text) return resp;
          const out = new Response(changed, { status: resp.status, statusText: resp.statusText, headers: resp.headers });
          try { Object.defineProperty(out, 'url', { value: resp.url }); } catch (_) {}
          return out;
        }, () => resp);
      });
    }
  });

  // 4. Start delay: without ads YouTube holds the video back with a 17-second
  //    timer (a bound/native callback). Like uBO's
  //    `nano-stb, [native code], 17000, 0.001`, shorten it to 17 ms.
  const origSetTimeout = window.setTimeout;
  window.setTimeout = new Proxy(origSetTimeout, {
    apply(target, thisArg, args) {
      try {
        if (args[1] === 17000 && typeof args[0] === 'function' && !off() &&
            Function.prototype.toString.call(args[0]).includes('[native code]')) {
          args[1] = 17;
        }
      } catch (_) {}
      return Reflect.apply(target, thisArg, args);
    }
  });

  // 4b. Server-side wait: with SABR streaming YouTube's server holds back the
  //     video for as long as the removed ad would have run (the player sits
  //     in "buffering" with nothing loaded). Like uBO, detect that stall and
  //     reload the video with a player request that carries an extra
  //     `params` value – YouTube then serves the video without an ad break.
  //     If YouTube refuses one value (UNPLAYABLE), the next one is tried.
  const VARIANTS = ['oAEBogYBLg', 'eAFgAQ'];
  let variant = -1;            // -1: player requests unchanged
  const origStringify = JSON.stringify;
  JSON.stringify = new Proxy(origStringify, {
    apply(target, thisArg, args) {
      const o = args[0];
      try {
        if (variant >= 0 && !off() && o && typeof o === 'object' && o.playbackContext &&
            o.context && o.context.client && o.context.client.clientName === 'WEB') {
          o.params = VARIANTS[variant];
        }
      } catch (_) {}
      return Reflect.apply(target, thisArg, args);
    }
  });

  let watchedId = '', stallSince = 0, reloads = 0;
  setInterval(() => {
    if (off() || !location.pathname.startsWith('/watch')) return;
    const mp = document.getElementById('movie_player');
    if (!mp || typeof mp.getProgressState !== 'function') return;
    try {
      const id = (mp.getVideoData && mp.getVideoData() || {}).video_id || '';
      if (id !== watchedId) { watchedId = id; reloads = 0; stallSince = 0; }
      const resp = mp.getPlayerResponse && mp.getPlayerResponse();
      const status = resp && resp.playabilityStatus && resp.playabilityStatus.status;
      // A variant YouTube does not accept: try the next one (or none).
      if (status === 'UNPLAYABLE' && variant >= 0 && reloads > 0 && reloads <= VARIANTS.length) {
        variant = variant + 1 < VARIANTS.length ? variant + 1 : -1;
        reloads++;
        mp.loadVideoById(id, 0);
        return;
      }
      const p = mp.getProgressState();
      const stalled = p && p.duration > 0 && p.loaded === 0 && mp.getPlayerState() === 3 &&
        !mp.classList.contains('ad-showing');
      if (!stalled) { stallSince = 0; return; }
      const now = performance.now();
      if (!stallSince) { stallSince = now; return; }
      if (now - stallSince < 1000 || reloads >= 2) return;
      stallSince = 0;
      reloads++;
      if (variant < 0) variant = 0;
      mp.loadVideoById(id, p.current || 0);
    } catch (_) {}
  }, 250);

  // 5. XMLHttpRequest – same for the player endpoint.
  const XHR = XMLHttpRequest.prototype;
  const origOpen = XHR.open;
  XHR.open = new Proxy(origOpen, {
    apply(target, thisArg, args) {
      try { thisArg.__tsPlayer = PLAYER_URL.test(String(args[1])); } catch (_) {}
      return Reflect.apply(target, thisArg, args);
    }
  });
  for (const prop of ['responseText', 'response']) {
    const desc = Object.getOwnPropertyDescriptor(XHR, prop);
    if (!desc || !desc.get) continue;
    Object.defineProperty(XHR, prop, {
      configurable: true,
      enumerable: desc.enumerable,
      get() {
        const value = desc.get.call(this);
        if (!this.__tsPlayer || this.readyState !== 4 || typeof value !== 'string') return value;
        return rewrite(value);
      }
    });
  }
})();
