/*
 * TubeShield – YouTube page script (runs in the page's own JavaScript world).
 *
 * YouTube tells its player where ads go via fields in the player response
 * (adPlacements, playerAds, adSlots). This script removes those fields – and
 * YouTube's ad-blocker warning – before
 * the player reads them, so ads are not loaded at all – there is nothing to
 * skip and no black wait. It covers the three ways the data arrives:
 *   - window.ytInitialPlayerResponse (first page load),
 *   - JSON.parse (responses YouTube parses itself),
 *   - Response.json() (fetch of /youtubei/v1/player, /next, …).
 *
 * Ads that YouTube stitches directly into the video stream can't be removed
 * this way; youtube.js still mutes and speeds those up as a fallback.
 *
 * The content script sets html[data-tubeshield-ads-off] when the user turns
 * ad blocking off – then this script changes nothing.
 */
(() => {
  'use strict';

  if (window.__tubeShieldPage) return;
  window.__tubeShieldPage = true;

  // Switched off in 1.5.2: YouTube detects the missing ad data, shows an
  // ad-blocker warning and blocks playback after three videos. Until there is
  // a way that YouTube does not notice, youtube.js handles ads only by
  // muting, speeding up and skipping them. The file stays in the manifest so
  // that Safari does not ask for permission again when this is re-enabled.
  const PRUNE = false;
  if (!PRUNE) return;

  const AD_KEYS = ['adPlacements', 'playerAds', 'adSlots'];
  // YouTube's ad-blocker warning ("Video player will be blocked after
  // 3 videos") also arrives inside the player data.
  const WARNING_PATHS = [
    ['auxiliaryUi', 'messageRenderers', 'enforcementMessageViewModel'],
    ['auxiliaryUi', 'messageRenderers', 'bkaEnforcementMessageViewModel']
  ];
  let pruned = 0;


  function enabled() {
    const root = document.documentElement;
    return !(root && root.hasAttribute('data-tubeshield-ads-off'));
  }

  function stripAds(obj) {
    let hit = false;
    for (const key of AD_KEYS) {
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        delete obj[key];
        hit = true;
      }
    }
    for (const path of WARNING_PATHS) {
      let parent = obj;
      for (let i = 0; i < path.length - 1 && parent; i++) parent = parent[path[i]];
      const last = path[path.length - 1];
      if (parent && typeof parent === 'object' && Object.prototype.hasOwnProperty.call(parent, last)) {
        delete parent[last];
        hit = true;
      }
    }
    return hit;
  }

  // Looks only at the top level, .playerResponse and short arrays of page
  // parts (YouTube's navigation responses) – cheap enough for every parse.
  function prune(value, depth) {
    if (!value || typeof value !== 'object' || depth > 2) return value;
    if (Array.isArray(value)) {
      if (value.length <= 8) for (const item of value) prune(item, depth + 1);
      return value;
    }
    let hit = stripAds(value);
    if (value.playerResponse && typeof value.playerResponse === 'object') {
      hit = stripAds(value.playerResponse) || hit;
    }
    if (hit) {
      pruned++;
      if (document.documentElement) document.documentElement.setAttribute('data-tubeshield-pruned', String(pruned));
    }
    return value;
  }

  function safePrune(value) {
    if (!enabled()) return value;
    try { return prune(value, 0); } catch (_) { return value; }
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

  // 2. JSON.parse
  const origParse = JSON.parse;
  JSON.parse = function parse(text, reviver) {
    const result = origParse.call(this, text, reviver);
    if (typeof text === 'string' && text.length > 200 &&
        (text.includes('"adPlacements"') || text.includes('"playerAds"') || text.includes('"adSlots"') ||
         text.includes('EnforcementMessageViewModel"') || text.includes('"enforcementMessageViewModel"'))) {
      return safePrune(result);
    }
    return result;
  };

  // 3. fetch(...).then(r => r.json())
  const origJson = Response.prototype.json;
  Response.prototype.json = function json() {
    return origJson.call(this).then((data) => {
      if (/\/youtubei\/v1\/(player|next|browse|search|reel)/.test(this.url || '')) return safePrune(data);
      return data;
    });
  };
})();
