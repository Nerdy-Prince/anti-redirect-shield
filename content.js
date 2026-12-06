/**
 * Comic Guard — content.js   (v2)
 * Nerdy Prince · isolated-world brain.
 *
 * Owns the interactive approval panel, click/form interception, the toast UI,
 * the blocked-activity log and cosmetic cleanup. Talks to the MAIN-world guard
 * (injected.js) over postMessage and to the service worker over chrome.runtime.
 */
(function () {
  'use strict';

  if (window.__npGuardContent) return;
  window.__npGuardContent = true;

  const C = window.ComicGuardCore;
  if (!C) {
    try { document.documentElement.setAttribute('data-np-content', 'no-core'); } catch (e) {}
    return;
  }
  try { document.documentElement.setAttribute('data-np-content', 'boot'); } catch (e) {}

  const IS_TOP = (function () { try { return window.top === window; } catch (e) { return false; } })();

  const DEFAULTS = {
    enabled: true,
    askBeforeRedirect: true,
    blockPopups: true,
    allowWhitelistedPopups: false,
    guardExternalClicks: true,
    unwrapRedirectParams: true,
    guardMetaRefresh: true,
    guardForms: true,
    guardOverlays: true,
    cosmetics: true,
    guardNavigation: true,
    allowSameOrigin: true,
    allowSameSite: true,
    allowlist: [],
    customBlocklist: [],
    countdownSeconds: 12
  };

  let cfg = Object.assign({}, DEFAULTS);
  let nonce = '';
  let prepared = false;

  /* ------------------------------------------------------------------ *
   * Bridge to the MAIN world
   * ------------------------------------------------------------------ */
  const TAG = '__NP_CG__';

  function sendToMain(type, detail) {
    try {
      window.postMessage({ tag: TAG, dir: 'to-main', nonce: nonce, type: type, detail: detail || {} }, '*');
    } catch (e) {}
  }

  function pushConfig() { sendToMain('config', { config: cfg }); }

  function toWorker(message, cb) {
    try {
      if (cb) chrome.runtime.sendMessage(message, cb);
      else chrome.runtime.sendMessage(message);
    } catch (e) {}
  }

  function report(kind, url, host) {
    toWorker({ type: 'blocked', kind: kind, url: String(url || ''), host: String(host || '') });
  }

  /* ------------------------------------------------------------------ *
   * Shadow-DOM UI
   * ------------------------------------------------------------------ */
  const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; }
  .np-root {
    position: fixed; top: 14px; right: 14px; z-index: 2147483647;
    display: flex; flex-direction: column; gap: 10px;
    width: 380px; max-width: calc(100vw - 28px);
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    direction: rtl; pointer-events: none; color: #eef2fb;
  }
  .np-card, .np-toast {
    pointer-events: auto; position: relative; overflow: hidden;
    background: linear-gradient(160deg, rgba(23,29,42,.985), rgba(11,15,23,.985));
    border: 1px solid rgba(126,155,226,.34);
    border-radius: 14px; padding: 13px 14px 12px;
    box-shadow: 0 22px 60px rgba(0,0,0,.62), inset 0 1px 0 rgba(255,255,255,.05);
    animation: np-in .26s cubic-bezier(.2,.9,.3,1.2) both;
  }
  .np-card::before {
    content: ""; position: absolute; inset: 0 0 auto 0; height: 2px;
    background: linear-gradient(90deg, #ffcf6b, #a67bff 45%, #5b8cff);
  }
  .np-card.np-leaving { animation: np-out .18s ease forwards; }
  @keyframes np-in { from { opacity: 0; transform: translateY(-10px) scale(.97); } to { opacity: 1; transform: none; } }
  @keyframes np-out { to { opacity: 0; transform: translateY(-8px) scale(.98); } }
  .np-brand { display: flex; align-items: center; gap: 7px; font-size: 10.5px; letter-spacing: .3px; color: #ffd98a; margin-bottom: 7px; }
  .np-mark { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 6px; background: linear-gradient(135deg, #a67bff, #5b8cff); color: #fff; font-size: 11px; font-weight: 800; box-shadow: 0 2px 10px rgba(91,140,255,.45); }
  .np-sep { color: #5c6780; } .np-action { color: #b9c6e2; }
  .np-links { margin-inline-start: auto; display: inline-flex; gap: 5px; }
  .np-gh { cursor: pointer; color: #a9bde5; font-size: 10px; border: 1px solid #334261; border-radius: 999px; padding: 1px 8px; }
  .np-gh:hover { color: #fff; border-color: #a67bff; }
  .np-title { font-size: 13.5px; font-weight: 700; margin: 0 0 6px; line-height: 1.45; }
  .np-url { font: 11px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; color: #bcd0ff; background: #0a0e17; border: 1px solid #26304a; border-radius: 8px; padding: 7px 9px; word-break: break-all; max-height: 58px; overflow: hidden; }
  .np-meta { display: flex; gap: 6px; align-items: center; margin-top: 7px; font-size: 10.5px; color: #8f9cb5; }
  .np-badge { background: #222c42; border: 1px solid #334261; border-radius: 999px; padding: 1px 8px; font: 10px ui-monospace, monospace; color: #a9bde5; }
  .np-buttons { display: flex; gap: 6px; margin-top: 11px; }
  .np-btn { flex: 1; border-radius: 8px; padding: 8px 6px; font-size: 11px; font-weight: 600; cursor: pointer; border: 1px solid transparent; font-family: inherit; color: #fff; transition: transform .12s ease, filter .12s ease; }
  .np-btn:hover { transform: translateY(-1px); filter: brightness(1.12); }
  .np-btn:active { transform: none; }
  .np-btn.allow { background: linear-gradient(135deg, #a67bff, #5b8cff); box-shadow: 0 5px 16px rgba(91,140,255,.35); }
  .np-btn.always { background: #1d2942; color: #cfe0ff; border-color: #3a5282; }
  .np-btn.block { background: #2a1b25; color: #ffb3c1; border-color: #5a2c3c; flex: .85; }
  .np-timer { position: absolute; left: 0; bottom: 0; height: 2px; width: 100%; background: linear-gradient(90deg, #ff5c7a, #a67bff); transform-origin: right center; }
  .np-toast { padding: 9px 11px; font-size: 11.5px; border-right: 3px solid #ff5c7a; animation-duration: .22s; }
  .np-toast strong { color: #ffd98a; font-weight: 700; }
  .np-toast .np-url { margin-top: 5px; max-height: 34px; font-size: 10px; }
  .np-toast-actions { display: flex; gap: 6px; margin-top: 8px; }
  .np-mini { border: 1px solid #3c5282; background: #22304c; color: #d6e5ff; border-radius: 6px; padding: 4px 9px; font: 10px/1 system-ui, sans-serif; cursor: pointer; }
  .np-mini:hover { filter: brightness(1.15); }
  @media (max-width: 430px) { .np-root { right: 8px; top: 8px; width: calc(100vw - 16px); } }
  `;

  let shadow = null;
  let root = null;

  function ensureUI() {
    if (!IS_TOP) return null;
    if (root && root.isConnected) return root;
    try {
      let host = document.getElementById('__np_cg_host');
      if (!host) {
        host = document.createElement('div');
        host.id = '__np_cg_host';
        (document.documentElement || document.body).appendChild(host);
      }
      shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });
      if (!shadow.querySelector('style')) {
        const style = document.createElement('style');
        style.textContent = CSS;
        shadow.appendChild(style);
      }
      root = shadow.querySelector('.np-root');
      if (!root) {
        root = document.createElement('div');
        root.className = 'np-root';
        shadow.appendChild(root);
      }
      return root;
    } catch (e) {
      return null;
    }
  }

  function el(tag, cls) { const n = document.createElement(tag); if (cls) n.className = cls; return n; }

  /* ------------------------------------------------------------------ *
   * Toasts
   * ------------------------------------------------------------------ */
  let toastCooldown = 0;
  function toast(title, detailUrl, opts) {
    opts = opts || {};
    const now = Date.now();
    if (!opts.force && now < toastCooldown) return;
    toastCooldown = now + 600;
    const r = ensureUI();
    if (!r) return;

    const card = el('div', 'np-toast');
    const strong = el('strong');
    strong.textContent = 'Nerdy Prince · ' + title;
    card.appendChild(strong);

    if (detailUrl) {
      const u = el('div', 'np-url');
      u.textContent = detailUrl;
      card.appendChild(u);
    }

    const actions = el('div', 'np-toast-actions');
    if (opts.openUrl) {
      const openBtn = el('button', 'np-mini');
      openBtn.type = 'button';
      openBtn.textContent = 'باز کن';
      openBtn.addEventListener('click', function () {
        openUrl(opts.openUrl, true);
        card.remove();
      });
      actions.appendChild(openBtn);
    }
    if (opts.allowDomain) {
      const allowBtn = el('button', 'np-mini');
      allowBtn.type = 'button';
      allowBtn.textContent = 'همیشه اجازه: ' + C.normalizeHost(opts.allowDomain);
      allowBtn.addEventListener('click', function () {
        addAllow(opts.allowDomain);
        card.remove();
      });
      actions.appendChild(allowBtn);
    }
    if (actions.children.length) card.appendChild(actions);

    r.appendChild(card);
    setTimeout(function () { if (card.parentNode) card.remove(); }, opts.long ? 7000 : 4500);
  }

  /* ------------------------------------------------------------------ *
   * Approval panel
   * ------------------------------------------------------------------ */
  const KIND_TITLE = {
    'external-click': 'این لینک شما را از سایت خارج می‌کند',
    'redirect-param': 'این یک لینک واسطهٔ تبلیغاتی است',
    'meta-refresh': 'سایت می‌خواهد خودکار شما را جابه‌جا کند',
    'blocked-form': 'این فرم شما را به سایت دیگری می‌فرستد',
    'navigation-guard': 'یک ریدایرکت مشکوک متوقف شد',
    'popup': 'سایت می‌خواهد پنجرهٔ جدید باز کند'
  };

  let promptSeq = 0;
  const openCards = new Map();

  function requestApproval(info) {
    if (!IS_TOP) { report('blocked-redirect', info.url, info.host); return; }
    if (cfg.enabled === false || cfg.askBeforeRedirect === false) {
      report('blocked-redirect', info.url, info.host);
      toast(info.blockedTitle || 'دسترسی مسدود شد', info.url, { openUrl: info.url });
      return;
    }
    const r = ensureUI();
    if (!r) return;

    const id = 'np_' + (++promptSeq) + '_' + Date.now().toString(36);
    const card = el('div', 'np-card');
    card.setAttribute('dir', 'rtl');

    const brand = el('div', 'np-brand');
    brand.innerHTML = '<span class="np-mark">NP</span><span>Nerdy Prince</span><span class="np-sep">//</span><span>Comic Guard</span>';
    const links = el('span', 'np-links');
    const gh = el('span', 'np-gh');
    gh.textContent = 'GitHub ↗';
    gh.title = 'Nerdy Prince on GitHub';
    gh.addEventListener('click', function () { openUrl('https://github.com/Nerdy-Prince/anti-redirect-shield', true); });
    links.appendChild(gh);
    const tw = el('span', 'np-gh');
    tw.textContent = '𝕏 @Nerdy_Prince1';
    tw.title = '@Nerdy_Prince1 on X';
    tw.addEventListener('click', function () { openUrl('https://x.com/Nerdy_Prince1', true); });
    links.appendChild(tw);
    brand.appendChild(links);
    const title = el('div', 'np-title');
    title.textContent = KIND_TITLE[info.kind] || KIND_TITLE['external-click'];
    const urlBox = el('div', 'np-url');
    urlBox.textContent = info.url || '(نامشخص)';
    const meta = el('div', 'np-meta');
    const reasonLabel = { 'known-ad': 'تبلیغ/ردیاب', 'blocklist': 'در لیست مسدود', 'external': 'دامنهٔ خارجی', 'unparseable': 'لینک نامعتبر', 'scheme': 'پروتکل ناامن' }[info.reason] || (info.reason || '');
    meta.innerHTML = '<span>دلیل:</span><span class="np-badge"></span>';
    meta.querySelector('.np-badge').textContent = reasonLabel || info.via || 'redirect';

    const buttons = el('div', 'np-buttons');
    const specs = [
      ['allow', 'باز کن', 'once'],
      ['always', 'همیشه اجازه بده', 'always'],
      ['block', 'مسدود کن', 'block']
    ];
    specs.forEach(function (spec) {
      const b = el('button', 'np-btn ' + spec[0]);
      b.type = 'button';
      b.textContent = spec[1];
      b.addEventListener('click', function () { resolveApproval(id, spec[2], info); });
      buttons.appendChild(b);
    });

    const timer = el('div', 'np-timer');
    card.appendChild(brand); card.appendChild(title); card.appendChild(urlBox);
    card.appendChild(meta); card.appendChild(buttons); card.appendChild(timer);

    const seconds = Math.max(4, Number(cfg.countdownSeconds) || 12);
    const startedAt = performance.now();
    timer.style.transform = 'scaleX(1)';
    function tick() {
      const left = seconds - (performance.now() - startedAt) / 1000;
      timer.style.transform = 'scaleX(' + Math.max(0, left / seconds) + ')';
      if (left <= 0) { resolveApproval(id, 'block', info, true); return; }
      card.__raf = requestAnimationFrame(tick);
    }
    card.__raf = requestAnimationFrame(tick);

    openCards.set(id, card);
    r.appendChild(card);
    report('prompt-redirect', info.url, info.host);
    return id;
  }

  function resolveApproval(id, decision, info, timedOut) {
    const card = openCards.get(id);
    if (!card) return;
    openCards.delete(id);
    if (card.__raf) cancelAnimationFrame(card.__raf);
    card.classList.add('np-leaving');
    setTimeout(function () { if (card.parentNode) card.remove(); }, 180);

    if (decision === 'once' || decision === 'always') {
      if (decision === 'always') addAllow(C.hostOf(info.url, location.href) || info.url);
      openUrl(info.url, info.newTab === true);
    } else {
      report('blocked-redirect', info.url, info.host);
      if (timedOut) toast('مهلت تمام شد · مسدود شد', info.url);
    }
  }

  function openUrl(url, newTab) {
    if (!url) return;
    // Ask the worker to mark this navigation as user-approved so the navigation
    // guard does not bounce it back, then navigate.
    toWorker({ type: 'approve-nav', url: String(url) }, function () {
      try {
        if (newTab) toWorker({ type: 'open-url', url: String(url), newTab: true });
        else location.assign(String(url));
      } catch (e) {
        try { location.href = String(url); } catch (e2) {}
      }
    });
  }

  function addAllow(domain) {
    const d = C.normalizeHost(domain);
    if (!d) return;
    const list = Array.isArray(cfg.allowlist) ? cfg.allowlist.slice() : [];
    if (list.indexOf(d) === -1) list.push(d);
    cfg.allowlist = list;
    pushConfig();
    toWorker({ type: 'add-allow', domain: d });
  }

  /* ------------------------------------------------------------------ *
   * Click / gesture interception
   * ------------------------------------------------------------------ */
  function closestAnchor(node) {
    try { return node && node.closest ? node.closest('a[href], area[href]') : null; } catch (e) { return null; }
  }

  function isInteractive(node) {
    try {
      return Boolean(node && node.closest && node.closest('a, button, input, select, textarea, label, [role="button"], [role="link"], [contenteditable="true"]'));
    } catch (e) { return false; }
  }

  /** Combined alpha of an element's painted background (colour alpha × opacity). */
  function overlayTintAlpha(cs) {
    let alpha = 1;
    const bg = cs.backgroundColor || '';
    const m = bg.match(/rgba?\(([^)]+)\)/i);
    if (m) {
      const parts = m[1].split(',').map(function (s) { return s.trim(); });
      if (parts.length === 4) {
        const a = parseFloat(parts[3]);
        if (!isNaN(a)) alpha = a;
      }
    }
    const op = parseFloat(cs.opacity);
    if (!isNaN(op)) alpha *= op;
    return alpha;
  }

  function looksLikeAdOverlay(node) {
    try {
      // Never touch a real dialog / modal container — that is where legitimate
      // flows such as GitHub's profile editor live.
      if (node.closest && node.closest('dialog[open], [role="dialog"], [aria-modal="true"]')) return false;

      const r = node.getBoundingClientRect();
      if (!r || r.width < 12 || r.height < 12) return false;
      const coverage = (r.width * r.height) / Math.max(1, window.innerWidth * window.innerHeight);
      if (coverage < 0.5) return false;

      const cs = getComputedStyle(node);
      if (cs.position !== 'fixed' && cs.position !== 'absolute') return false;
      if (cs.visibility === 'hidden' || cs.display === 'none' || cs.pointerEvents === 'none') return false;
      const z = parseInt(cs.zIndex, 10);
      if (!(z >= 1000)) return false;

      const inline = (node.getAttribute && (
        node.getAttribute('onclick') ||
        node.getAttribute('onmousedown') ||
        node.getAttribute('onpointerdown') ||
        node.getAttribute('onmouseup'))) || '';
      if (/location|window\.open|\.href|assign|replace|redirect/i.test(inline)) return true;

      // A dead-transparent full-screen layer with no tint is the classic
      // clickjacking skin over an ad — a real modal backdrop is tinted.
      if (overlayTintAlpha(cs) < 0.12) return true;

      return false;
    } catch (e) { return false; }
  }

  function onPointerDown(event) {
    if (cfg.enabled === false || cfg.guardOverlays === false) return;
    if (!event.isTrusted) return;
    if (isInteractive(event.target)) return;
    let node = event.target;
    for (let depth = 0; node && depth < 3; depth++) {
      if (node.nodeType === 1 && looksLikeAdOverlay(node)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        report('blocked-overlay', '', '');
        toast('کلیک مخرب (اورلی تبلیغاتی) مسدود شد', '');
        return;
      }
      node = node.parentNode;
    }
  }

  function onNavigateEvent(event) {
    if (cfg.enabled === false) return;
    if (event.button != null && event.button !== 0 && event.button !== 1) return;

    const anchor = closestAnchor(event.target);
    if (!anchor) return;

    const raw = anchor.getAttribute('href');
    if (raw == null) return;
    const trimmed = String(raw).trim();
    if (!trimmed || trimmed.charAt(0) === '#') return;
    if (/^(mailto|tel|sms):/i.test(trimmed)) return;

    if (/^(javascript|data|blob|filesystem|about|vbscript):/i.test(trimmed)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      report('blocked-link', trimmed, '');
      toast('لینک ناامن مسدود شد', trimmed, {});
      return;
    }

    let target = trimmed;
    let wasWrapper = false;
    if (cfg.unwrapRedirectParams !== false) {
      const decoded = C.decodeRedirect(trimmed, location.href);
      if (decoded && decoded !== trimmed) { target = decoded; wasWrapper = true; }
    }

    const d = C.classifyTarget(target, cfg, location.href);

    if (d.action === 'allow') {
      if (target !== trimmed) { try { anchor.setAttribute('href', target); } catch (e) {} }
      return;
    }

    if (d.action === 'block') {
      event.preventDefault();
      event.stopImmediatePropagation();
      report('blocked-link', d.url || target, d.host);
      toast(d.reason === 'known-ad' ? 'لینک تبلیغاتی مسدود شد' : 'لینک غیرمجاز مسدود شد', d.url || target, { openUrl: d.url || target });
      return;
    }

    // action === 'ask'
    if (cfg.guardExternalClicks === false) return;
    // Only prompt for genuine user gestures; programmatic cross-origin clicks
    // are uncommon and usually legitimate plumbing.
    if (!event.isTrusted) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    requestApproval({
      url: d.url || target,
      kind: wasWrapper ? 'redirect-param' : 'external-click',
      reason: wasWrapper ? 'redirect' : d.reason,
      via: 'click',
      host: d.host,
      newTab: event.button === 1 || event.ctrlKey || event.metaKey
    });
  }

  function onSubmit(event) {
    if (cfg.enabled === false || cfg.guardForms === false) return;
    const form = event.target;
    if (!form || form.tagName !== 'FORM') return;
    const action = form.getAttribute('action') || form.action || location.href;
    const method = (form.getAttribute('method') || 'get').toLowerCase();
    let url = action;
    try {
      const u = new URL(action, location.href);
      if (method !== 'get') u.search = '';
      url = u.href;
    } catch (e) {}
    const d = C.classifyTarget(url, cfg, location.href);
    if (d.action === 'allow') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (d.action === 'block') {
      report('blocked-form', d.url || url, d.host);
      toast('ارسال فرم به مقصد غیرمجاز مسدود شد', d.url || url, { openUrl: d.url || url });
      return;
    }
    if (!event.isTrusted) { return; }
    requestApproval({ url: d.url || url, kind: 'blocked-form', reason: d.reason, via: 'form', host: d.host });
  }

  try {
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('mousedown', onPointerDown, true);
    window.addEventListener('click', onNavigateEvent, true);
    window.addEventListener('auxclick', onNavigateEvent, true);
    document.addEventListener('submit', onSubmit, true);
    document.documentElement.setAttribute('data-np-content', 'armed');
  } catch (e) {
    try { document.documentElement.setAttribute('data-np-content', 'error:' + (e && e.message)); } catch (e2) {}
  }

  /* ------------------------------------------------------------------ *
   * Cosmetic cleanup
   * ------------------------------------------------------------------ */
  const AD_SELECTOR = [
    // Network iframes
    'iframe[src*="doubleclick"]', 'iframe[src*="googlesyndication"]',
    'iframe[src*="adservice.google"]', 'iframe[src*="adnxs.com"]',
    'iframe[src*="adsystem"]', 'iframe[src*="amazon-adsystem"]',
    'iframe[src$="/pagead/"]', 'iframe[id^="google_ads_iframe"]',
    'iframe[id^="aswift"]', 'iframe[name^="aswift"]',
    // Google AdSense / GPT slots
    'ins.adsbygoogle', '[class*="adsbygoogle"]', '[id*="adsbygoogle"]',
    '[id^="div-gpt-ad"]', '[data-ad-slot]', '[data-ad-client]',
    // Generic clearly-ad containers (ad-specific, never "modal"/"container")
    '[class*="ad-slot"]', '[id*="ad-slot"]', '[class*="ad-unit"]',
    '[class*="ad-placement"]', '[data-ad-position]',
    '[class*="advertisement"]', '[id*="advertisement"]',
    '[class*="sponsored-content"]', '[id*="sponsored-content"]',
    // Native ad widgets
    '[id^="taboola"]', '[class*="taboola"]', '[id*="outbrain"]',
    '[class*="outbrain"]', '[id^="mgid"]', '[class*="mgid"]',
    '[id*="revcontent"]', '[class*="revcontent"]', '[id*="dtscout"]'
  ].join(',');

  const YT_AD_SELECTOR = [
    '.ytp-ad-overlay-container', '.ytp-ad-overlay-slot', '.ytp-ad-module',
    '.ytp-ad-progress-list', '#player-ads',
    'ytd-promoted-sparkles-web-renderer', 'ytd-promoted-video-renderer',
    'ytd-display-ad-renderer', 'ytd-ad-slot-renderer',
    'ytd-in-feed-ad-layout-renderer', 'ytd-banner-promo-renderer',
    '#masthead-ad', 'ytd-statement-banner-renderer', 'ytd-brand-video-shelf-renderer'
  ].join(',');

  const YT_SKIP_SELECTOR = [
    'button.ytp-skip-ad-button', '.ytp-skip-ad-button',
    '.ytp-ad-skip-button', '.ytp-ad-skip-button-modern'
  ].join(',');

  let cosmeticTimer = 0;

  function removeAll(selector) {
    try {
      const nodes = document.querySelectorAll(selector);
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (n && n.parentNode) n.remove();
      }
    } catch (e) { /* invalid / detached */ }
  }

  function cleanYouTubeAds() {
    let host = '';
    try { host = location.hostname.toLowerCase(); } catch (e) { return; }
    if (!/(^|\.)youtube\.com$/.test(host)) return;
    removeAll(YT_AD_SELECTOR);
    try {
      const skip = document.querySelector(YT_SKIP_SELECTOR);
      if (skip && !skip.disabled) skip.click();
    } catch (e) { /* ignore */ }
  }

  function cleanAds() {
    if (cfg.enabled === false || cfg.cosmetics === false) return;
    removeAll(AD_SELECTOR);
    cleanYouTubeAds();
  }

  try {
    document.addEventListener('DOMContentLoaded', cleanAds, { once: true });
    const observer = new MutationObserver(function () {
      if (cosmeticTimer) return;
      cosmeticTimer = setTimeout(function () { cosmeticTimer = 0; cleanAds(); }, 300);
    });
    observer.observe(document, { childList: true, subtree: true });
  } catch (e) {}

  /* ------------------------------------------------------------------ *
   * Messages from MAIN world
   * ------------------------------------------------------------------ */
  window.addEventListener('message', function (event) {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.tag !== TAG || data.dir !== 'from-main') return;

    if (data.type === 'hello') {
      nonce = String(data.nonce || '');
      pushConfig();
      return;
    }
    if (nonce && data.nonce !== nonce) return;

    const detail = data.detail || {};
    switch (data.type) {
      case 'blocked-redirect':
        if (detail.requestId) { /* legacy path, unused in v2 */ }
        break;
      case 'blocked-popup':
        report('blocked-popup', detail.url, C.hostOf(detail.url, location.href));
        toast(detail.ad ? 'پاپ‌آپ تبلیغاتی مسدود شد' : 'پاپ‌آپ مسدود شد', detail.url, { openUrl: detail.url });
        break;
      case 'blocked-meta-refresh': {
        const url = detail.url || '';
        report('blocked-meta-refresh', url, C.hostOf(url, location.href));
        if (url && IS_TOP) {
          requestApproval({ url: url, kind: 'meta-refresh', reason: detail.reason || 'meta', via: 'meta', host: C.hostOf(url, location.href) });
        } else {
          toast('ریدایرکت خودکار مسدود شد', url);
        }
        break;
      }
      case 'blocked-form':
        report('blocked-form', detail.url, C.hostOf(detail.url, location.href));
        toast('ارسال فرم به مقصد غیرمجاز مسدود شد', detail.url, { openUrl: detail.url });
        break;
      case 'self-test-finished':
        sendToMain('config', { config: cfg });
        break;
      default:
        break;
    }
  }, false);

  /* ------------------------------------------------------------------ *
   * Messages from the service worker
   * ------------------------------------------------------------------ */
  chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
    if (!message || typeof message.type !== 'string') return undefined;

    if (message.type === 'settings-updated') {
      applySettings(message.settings);
      return undefined;
    }
    if (message.type === 'nav-guard-blocked') {
      toast('ریدایرکت تبلیغاتی مسدود شد', message.url || '', { openUrl: message.url || '' });
      return undefined;
    }
    if (message.type === 'self-test') {
      sendToMain('self-test', {});
      sendResponse({ ok: true, armed: !!nonce, top: IS_TOP });
      return undefined;
    }
    return undefined;
  });

  /* ------------------------------------------------------------------ *
   * Settings
   * ------------------------------------------------------------------ */
  function applySettings(input) {
    cfg = Object.assign({}, DEFAULTS, input || {});
    cfg.allowlist = Array.isArray(cfg.allowlist) ? cfg.allowlist.slice() : [];
    cfg.customBlocklist = Array.isArray(cfg.customBlocklist) ? cfg.customBlocklist.slice() : [];
    pushConfig();
    cleanAds();
  }

  function boot() {
    try {
      chrome.storage.local.get({ settings: DEFAULTS }, function (result) {
        applySettings((result && result.settings) || DEFAULTS);
        prepared = true;
      });
    } catch (e) {
      applySettings(DEFAULTS);
      prepared = true;
    }
  }

  boot();

  // Expose a tiny hook for the popup's self-test.
  window.__npSelfTest = function () {
    return { prepared: prepared, nonce: !!nonce, top: IS_TOP };
  };
})();
