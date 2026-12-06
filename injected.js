/**
 * Comic Guard — injected.js   (v2)
 * Nerdy Prince · MAIN-world guard.
 *
 * Runs at document_start inside the page's own world so it can neutralise
 * window.open and harden links/forms before site scripts run. Navigation of the
 * top document that is triggered by a *click* is handled by content.js (isolated
 * world) so the event reaches the page only when the user approves.
 */
(function () {
  'use strict';

  if (window.__npGuardMain) return;
  window.__npGuardMain = true;

  const C = window.ComicGuardCore;
  if (!C) return;

  const TAG = '__NP_CG__';
  const DIR_OUT = 'to-main';
  const DIR_IN = 'from-main';

  const DEFAULTS = {
    enabled: true,
    askBeforeRedirect: true,
    blockPopups: true,
    allowWhitelistedPopups: false,
    guardExternalClicks: true,
    unwrapRedirectParams: true,
    guardMetaRefresh: true,
    guardForms: true,
    cosmetics: true,
    allowSameOrigin: true,
    allowSameSite: true,
    allowlist: [],
    customBlocklist: []
  };

  /** Chrome's activation flag: true while a trusted gesture is in flight. */
  function userActivated() {
    try {
      if (navigator.userActivation) return navigator.userActivation.isActive === true;
    } catch (e) { /* ignore */ }
    return false;
  }

  let cfg = Object.assign({}, DEFAULTS);
  let nonce = '';
  let ready = false;

  try {
    const bytes = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(bytes);
    nonce = Array.prototype.map.call(bytes, function (b) {
      return ('0' + b.toString(16)).slice(-2);
    }).join('');
  } catch (e) {
    nonce = 'n' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  /* ------------------------------------------------------------------ *
   * Isolated world bridge
   * ------------------------------------------------------------------ */
  const pending = new Map();
  let seq = 0;

  function notify(type, detail) {
    if (!ready) queueNotify(type, detail);
    else post(type, detail);
  }

  const notifyQueue = [];
  function queueNotify(type, detail) {
    notifyQueue.push([type, detail]);
  }
  function post(type, detail) {
    try {
      window.postMessage({ tag: TAG, dir: DIR_IN, nonce: nonce, type: type, detail: detail || {}, ts: Date.now() }, '*');
    } catch (e) { /* ignore */ }
  }

  function flushQueue() {
    while (notifyQueue.length) {
      const item = notifyQueue.shift();
      post(item[0], item[1]);
    }
  }

  function rememberDomain(value) {
    const domain = C.normalizeHost(value);
    if (!domain) return;
    const list = Array.isArray(cfg.allowlist) ? cfg.allowlist.slice() : [];
    if (list.indexOf(domain) === -1) list.push(domain);
    cfg.allowlist = list;
  }

  window.addEventListener('message', function (event) {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.tag !== TAG || data.dir !== DIR_OUT) return;
    if (nonce && data.nonce !== nonce) return;

    switch (data.type) {
      case 'config':
        cfg = Object.assign({}, DEFAULTS, (data.detail && data.detail.config) || data.config || {});
        break;
      case 'session-allow':
        rememberDomain(data.detail && data.detail.domain);
        break;
      case 'self-test':
        runSelfTest();
        break;
      default:
        break;
    }
  }, false);

  /* ------------------------------------------------------------------ *
   * window.open — advertising pop-ups
   * ------------------------------------------------------------------ */
  const realOpen = window.open;
  try {
    Object.defineProperty(window, 'open', {
      configurable: true,
      enumerable: true,
      writable: true,
      value: function open(url, name, features) {
        const target = (url == null || url === '') ? 'about:blank' : String(url);
        const d = C.classifyPopup(target, cfg, location.href, {
          userActivated: userActivated(),
          fromTopFrame: window === window.top
        });
        if (d.action === 'block') {
          const u = C.toURL(target, location.href);
          const host = u ? u.hostname : '';
          notify('blocked-popup', {
            url: d.url || target,
            name: String(name == null ? '' : name),
            ad: d.reason === 'known-ad' || C.isKnownAdHost(host) || C.isKnownRedirector(host),
            reason: d.reason,
            topFrame: window === window.top
          });
          return makeFakeWindow(target);
        }
        return realOpen.apply(window, arguments);
      }
    });
  } catch (e) { /* keep the native open if it cannot be replaced */ }

  function makeFakeWindow(url) {
    const safeURL = String(url || 'about:blank');
    const doc = {
      write: function () {}, writeln: function () {}, close: function () {},
      open: function () {}, execCommand: function () { return false; },
      body: {}, documentElement: {}, head: {},
      cookie: '', title: '', readyState: 'complete',
      createElement: function () { return {}; },
      getElementById: function () { return null; },
      querySelector: function () { return null; },
      querySelectorAll: function () { return []; },
      addEventListener: function () {}, removeEventListener: function () {}
    };
    const loc = { href: safeURL, assign: function () {}, replace: function () {}, reload: function () {}, toString: function () { return safeURL; } };
    return {
      document: doc,
      location: loc,
      closed: true,
      close: function () {}, focus: function () {}, blur: function () {},
      moveTo: function () {}, resizeTo: function () {}, moveBy: function () {}, resizeBy: function () {},
      postMessage: function () {}, print: function () {},
      addEventListener: function () {}, removeEventListener: function () {},
      frames: [], length: 0, name: '', opener: null, parent: null, top: null, self: null, window: null
    };
  }

  /* ------------------------------------------------------------------ *
   * Forms — form.submit() does not fire a submit event, so patch it.
   * ------------------------------------------------------------------ */
  if (cfg.guardForms !== false) patchFormSubmit();
  patchMetaInsertion();

  function patchFormSubmit() {
    try {
      const realSubmit = HTMLFormElement.prototype.submit;
      if (typeof realSubmit !== 'function') return;
      Object.defineProperty(HTMLFormElement.prototype, 'submit', {
        configurable: true,
        writable: true,
        value: function submit() {
          const url = resolveFormTarget(this);
          if (url) {
            const d = C.classifyTarget(url, cfg, location.href);
            if (d.action !== 'allow') {
              notify('blocked-form', { url: d.url || url, reason: d.reason, kind: d.action });
              return undefined;
            }
          }
          return realSubmit.apply(this, arguments);
        }
      });
    } catch (e) { /* prototype locked */ }
  }

  function resolveFormTarget(form) {
    try {
      const action = form.getAttribute('action') || form.action || location.href;
      if (!action) return '';
      const method = (form.getAttribute('method') || 'get').toLowerCase();
      const u = C.toURL(action, location.href);
      if (!u) return action;
      if (method === 'get' && !u.search && form.elements) {
        return u.href; // query string is irrelevant to the origin decision
      }
      return u.href;
    } catch (e) { return ''; }
  }

  /* ------------------------------------------------------------------ *
   * Meta refresh — remove before it fires; classify and notify.
   * ------------------------------------------------------------------ */
  function metaRefreshURL(el) {
    return parseMetaContent(el.getAttribute('content'));
  }

  function parseMetaContent(content) {
    const m = String(content || '').match(/^\s*[\d.]+\s*(?:[;,]\s*url\s*=\s*)?["']?\s*([^"'\s;]+)?/i);
    return m && m[1] ? m[1].trim() : '';
  }

  function metaDecisionForContent(content) {
    const target = parseMetaContent(content);
    const d = target ? C.classifyTarget(target, cfg, location.href) : { action: 'block', reason: 'meta', url: '' };
    return { target: target, d: d };
  }

  function notifyMetaBlocked(target, d) {
    if (cfg.guardMetaRefresh === false) return;
    notify('blocked-meta-refresh', {
      url: d.url || target,
      content: target,
      reason: d.reason,
      blocked: d.action !== 'ask',
      topFrame: window === window.top
    });
  }

  function isRefreshMeta(node) {
    try {
      return !!node && node.nodeType === 1 && node.tagName === 'META' &&
        /refresh/i.test(node.getAttribute('http-equiv') || '');
    } catch (e) { return false; }
  }

  /** Returns false when the refresh meta must not be inserted. */
  function gateMetaInsert(node) {
    if (!isRefreshMeta(node)) return true;
    const md = metaDecisionForContent(node.getAttribute('content'));
    if (md.d.action === 'allow') return true;
    notifyMetaBlocked(md.target, md.d);
    return false;
  }

  function patchMetaInsertion() {
    try {
      const realAppend = Node.prototype.appendChild;
      const realInsert = Node.prototype.insertBefore;
      if (typeof realAppend === 'function') {
        Object.defineProperty(Node.prototype, 'appendChild', {
          configurable: true, writable: true,
          value: function (node) { if (!gateMetaInsert(node)) return node; return realAppend.apply(this, arguments); }
        });
      }
      if (typeof realInsert === 'function') {
        Object.defineProperty(Node.prototype, 'insertBefore', {
          configurable: true, writable: true,
          value: function (node) { if (!gateMetaInsert(node)) return node; return realInsert.apply(this, arguments); }
        });
      }
    } catch (e) {}
    try {
      ['append', 'prepend'].forEach(function (name) {
        const real = Element.prototype[name];
        if (typeof real !== 'function') return;
        Object.defineProperty(Element.prototype, name, {
          configurable: true, writable: true,
          value: function () {
            const args = Array.prototype.filter.call(arguments, function (n) {
              return !(n && n.nodeType === 1 && isRefreshMeta(n) && !gateMetaInsert(n));
            });
            return real.apply(this, args);
          }
        });
      });
    } catch (e) {}
    try {
      const realSet = Element.prototype.setAttribute;
      Object.defineProperty(Element.prototype, 'setAttribute', {
        configurable: true, writable: true,
        value: function (name, value) {
          if (this && this.tagName === 'META') {
            try {
              const lower = String(name).toLowerCase();
              if (lower === 'http-equiv' && /refresh/i.test(String(value))) {
                const md = metaDecisionForContent(this.getAttribute('content'));
                if (md.d.action !== 'allow') { notifyMetaBlocked(md.target, md.d); return realSet.call(this, name, 'x-np-blocked-refresh'); }
              } else if (lower === 'content' && /refresh/i.test(this.getAttribute('http-equiv') || '')) {
                const md = metaDecisionForContent(value);
                if (md.d.action !== 'allow') { notifyMetaBlocked(md.target, md.d); return; }
              }
            } catch (e) {}
          }
          return realSet.apply(this, arguments);
        }
      });
    } catch (e) {}
  }

  function handleMeta(el) {
    if (!el || el.tagName !== 'META') return;
    if (!/refresh/i.test(el.getAttribute('http-equiv') || '')) return;
    const target = metaRefreshURL(el);
    const d = target ? C.classifyTarget(target, cfg, location.href) : { action: 'block', reason: 'meta', url: '' };
    if (d.action === 'allow') return; // leave a safe same-origin refresh alone
    try { el.remove(); } catch (e) {}
    if (cfg.guardMetaRefresh === false) return;
    if (d.action === 'ask') {
      notify('blocked-meta-refresh', { url: d.url || target, content: target, reason: d.reason, topFrame: window === window.top });
    } else {
      notify('blocked-meta-refresh', { url: d.url || target, content: target, reason: d.reason, blocked: true, topFrame: window === window.top });
    }
  }

  /* ------------------------------------------------------------------ *
   * Link hardening — unwrap redirect params, tame _blank.
   * ------------------------------------------------------------------ */
  function hardenAnchor(el) {
    if (!el || (el.tagName !== 'A' && el.tagName !== 'AREA')) return;
    const href = el.getAttribute('href');
    if (href == null) return;

    if (cfg.unwrapRedirectParams !== false) {
      const decoded = C.decodeRedirect(href, location.href);
      if (decoded && decoded !== href) {
        const d = C.classifyTarget(decoded, cfg, location.href);
        if (d.action === 'allow') {
          el.setAttribute('href', decoded);
        } else if (d.action === 'block') {
          el.setAttribute('data-np-blocked-href', href);
          el.setAttribute('href', '#');
        }
      }
    }

    // Convert genuinely cross-site blank targets to same-tab so a click is never
    // a silent pop-up; same-site windows (e.g. docs.example.com) are left alone.
    if (cfg.blockPopups !== false && el.getAttribute('target') === '_blank') {
      const u = C.toURL(el.getAttribute('href') || '', location.href);
      if (C.isHttpURL(u) && C.toURL(location.href) && !C.sameSite(u.hostname, location.hostname)) {
        el.setAttribute('target', '_self');
      }
    }
  }

  /* ------------------------------------------------------------------ *
   * DOM sweep
   * ------------------------------------------------------------------ */
  function inspectElement(el) {
    if (!el || el.nodeType !== 1) return;
    if (el.tagName === 'META') { handleMeta(el); return; }
    if (el.tagName === 'A' || el.tagName === 'AREA') { hardenAnchor(el); }
  }

  function sweep(root) {
    if (!root || root.nodeType !== 1) return;
    inspectElement(root);
    if (!root.querySelectorAll) return;
    try {
      const found = root.querySelectorAll('meta[http-equiv], a[href], area[href]');
      for (let i = 0; i < found.length; i++) inspectElement(found[i]);
    } catch (e) { /* detached */ }
  }

  try {
    sweep(document.documentElement);
    const observer = new MutationObserver(function (records) {
      for (let i = 0; i < records.length; i++) {
        const record = records[i];
        if (record.type === 'childList') {
          for (let j = 0; j < record.addedNodes.length; j++) {
            if (record.addedNodes[j].nodeType === 1) sweep(record.addedNodes[j]);
          }
        } else if (record.target && record.target.nodeType === 1) {
          inspectElement(record.target);
        }
      }
    });
    observer.observe(document, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['href', 'target', 'content', 'http-equiv']
    });
    document.addEventListener('DOMContentLoaded', function () { sweep(document.documentElement); }, { once: true });
  } catch (e) { /* the core guards above still stand */ }

  /* ------------------------------------------------------------------ *
   * Self-test
   * ------------------------------------------------------------------ */
  function runSelfTest() {
    try { window.open('https://comic-guard.invalid/self-test-popup', '_blank'); } catch (e) {}
    notify('self-test-finished', {});
  }

  /* ------------------------------------------------------------------ *
   * Boot
   * ------------------------------------------------------------------ */
  ready = true;
  post('hello', { url: location.href, top: window === window.top });
  flushQueue();
  // Also announce readiness a tick later in case the isolated world was late.
  setTimeout(function () { post('hello', { url: location.href, top: window === window.top }); }, 30);
})();
