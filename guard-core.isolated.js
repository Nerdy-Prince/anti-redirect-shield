/**
 * Comic Guard — guard-core.js   (v2)
 * Nerdy Prince · shared, side-effect-free decision core.
 *
 * Loaded in BOTH the isolated content-script world and the page's MAIN world,
 * and imported directly by the Node unit tests. It must never touch the DOM.
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ComicGuardCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ------------------------------------------------------------------ *
   * Knowledge bases
   * ------------------------------------------------------------------ */

  // Query keys that ad-gateways / affiliate hops use to carry the real URL.
  const STRONG_REDIRECT_KEYS = new Set([
    'url', 'uri', 'u', 'redirect', 'redirect_uri', 'redirect_url', 'redirecturl',
    'redir', 'target', 'to', 'dest', 'destination', 'out', 'go', 'link', 'linksrc',
    'jump', 'adurl', 'clickurl', 'click_url', 'adurl', 'href', 'r', 'away', 'visit'
  ]);
  const WEAK_REDIRECT_KEYS = new Set([
    'q', 'query', 'next', 'page', 'p', 'n', 'ref', 'return', 'returnurl', 'forward',
    'open', 'site', 'frame', 'src', 'l', 'continue', 'callback', 'file'
  ]);

  const REDIRECT_PATH_RE = /(^|\/)(redirect|redir|go|out|away|away2|external|exit|visit|jump|link|url|click|clk|ads?|aff|partner|track|gate)(\/|$)/i;

  // Pure ad / tracker / analytics hosts — never a legitimate destination.
  const KNOWN_AD_HOSTS = [
    'googlesyndication.com', 'doubleclick.net', 'googleadservices.com',
    'adservice.google.com', 'adservice.google.co.uk', 'googletagservices.com',
    'amazon-adsystem.com', 'adnxs.com', 'adsrvr.org', 'adsrvr.com',
    'scorecardresearch.com', 'quantserve.com', 'quantcast.com',
    'taboola.com', 'outbrain.com', 'criteo.com', 'criteo.net',
    'pubmatic.com', 'rubiconproject.com', 'openx.net', 'casalemedia.com',
    'contextweb.com', 'indexww.com', 'sharethrough.com', 'teads.tv',
    'popads.net', 'popadscdn.net', 'propellerads.com', 'propellerpops.com',
    'onclickads.net', 'onclckpro.com', 'exoclick.com', 'exosrv.com',
    'adsterra.com', 'hilltopads.net', 'adcash.com', 'adscdn.net',
    'mgid.com', 'revcontent.com', 'dtscout.com', 'bidvertiser.com',
    'yandex.ru/ads', 'ad-maven.com', 'adnow.com', 'zeropark.com',
    'trafficfactory.biz', 'trafficjunky.com', 'juicyads.com',
    'twistads.com', 'clickadu.com', 'adcolony.com', 'applovin.com',
    'google-analytics.com', 'googletagmanager.com', 'analytics.google.com',
    'connect.facebook.net', 'facebook.net', 'hotjar.com', 'clarity.ms',
    'mixpanel.com', 'segment.io', 'amplitude.com', 'branch.io',
    'adsafeprotected.com', 'serving-sys.com', 'moatads.com',
    'adform.net', 'smartadserver.com', 'sizmek.com', 'flashtalking.com',
    'yieldmo.com', 'sovrn.com', 'lijit.com', 'gumgum.com', 'spotxchange.com',
    'disqusads.com', 'zergnet.com', 'adblade.com', 'adengage.com',
    'adroll.com', 'crwdcntrl.net', 'bluekai.com', 'demdex.net',
    'everesttech.net', 'advertising.com', 'atwola.com', 'tribalfusion.com',
    'yieldmanager.com', 'zedo.com', 'adgebra.co.in', 'adgebra.com'
  ];

  // URL shorteners / pay-per-click gateways that exist only to bounce you.
  const KNOWN_REDIRECTORS = [
    'adf.ly', 'adfoc.us', 'adco.la', 'adfocus.com', 'adfly-mirror.com',
    'sh.st', 'shield.ski', 'shorte.st', 'short.to', 'shrinkme.io', 'shrinkearn.com',
    'shrtfly.com', 'clk.sh', 'clk.ink', 'clicksfly.com', 'adrinolinks.in',
    'uii.io', 'fc.lc', 'exe.io', 'exey.io', 'ceesty.com', 'payskip.org',
    'linkvertise.com', 'linkvertise.net', 'up-to-down.net', 'filecrypt.cc',
    'cuty.io', 'cutt.ly', 'rebrand.ly', 'shorturl.at', 'tinyurl.com',
    'bit.ly', 'bit.do', 'mcaf.ee', 'qr.net', 'x.co', 's.id', 'po.st',
    'is.gd', 'v.gd', 'ow.ly', 't.co', 'goo.gl', 'goo.gle', 'rb.gy',
    'trib.al', 'lnk.to', 'urlz.fr', 'surl.li', 'shorturl.gg',
    'q.gs', 'j.gs', 'u2p.ru', 'gg.gg', 'lean.co', 'ht.ly', 'clk.im'
  ];

  // Hosts allowed to open as a pop-up when the user opts into whitelisted pop-ups.
  const POPUP_SAFE_HINT = [
    'accounts.google.com', 'login.live.com', 'auth.com', 'okta.com',
    'paypal.com', 'stripe.com', 'checkout.stripe.com'
  ];

  /* ------------------------------------------------------------------ *
   * Host helpers
   * ------------------------------------------------------------------ */

  function normalizeHost(input) {
    if (input == null || input === '') return '';
    let s = String(input).trim().toLowerCase();
    s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
    s = s.split(/[\/?#@:]/)[0];
    s = s.replace(/^\.+/, '').replace(/^www\./, '');
    return s;
  }

  /** Exact host match, or any subdomain of the rule. */
  function hostMatches(host, rule) {
    const h = normalizeHost(host);
    let r = normalizeHost(rule);
    if (!h || !r) return false;
    if (r.indexOf('/') !== -1) r = r.split('/')[0];
    return h === r || h.endsWith('.' + r);
  }

  function matchAny(host, rules) {
    if (!Array.isArray(rules) || !rules.length) return false;
    for (let i = 0; i < rules.length; i++) {
      if (hostMatches(host, rules[i])) return true;
    }
    return false;
  }

  function toURL(value, base) {
    try {
      if (value == null) return null;
      return new URL(String(value), base || undefined);
    } catch (e) {
      return null;
    }
  }

  function isHttpURL(u) {
    return Boolean(u && (u.protocol === 'http:' || u.protocol === 'https:'));
  }

  function isHttpUrlString(value, base) {
    return isHttpURL(toURL(value, base));
  }

  function hostOf(value, base) {
    const u = toURL(value, base);
    return u ? u.hostname.toLowerCase() : '';
  }

  function isKnownAdHost(host) { return matchAny(host, KNOWN_AD_HOSTS); }
  function isKnownRedirector(host) { return matchAny(host, KNOWN_REDIRECTORS); }
  function isSafePopupHint(host) { return matchAny(host, POPUP_SAFE_HINT); }

  /* ------------------------------------------------------------------ *
   * Redirect unwrapping
   * ------------------------------------------------------------------ */

  function looksLikeAbsoluteUrl(value) {
    const v = String(value || '').trim();
    if (/^https?:\/\//i.test(v)) return true;
    if (/^\/\/[a-z0-9-]/i.test(v)) return true;
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+([\/?#:]|$)/i.test(v) && /\.[a-z]{2,}/i.test(v);
  }

  /**
   * Peel redirect wrappers ("https://gate/?url=https%3A%2F%2Ftarget").
   * Only unwraps when the carrier is a known redirector, uses a strong key, or
   * its path plainly says "redirect". Returns the decoded destination or null.
   */
  function decodeRedirect(value, base) {
    let current = String(value == null ? '' : value).trim();
    if (!current) return null;
    let changed = false;

    for (let depth = 0; depth < 5; depth++) {
      const u = toURL(current, base);
      if (!isHttpURL(u)) return changed ? current : null;
      const host = u.hostname.toLowerCase();
      const knownRedirector = isKnownRedirector(host);
      const pathSaysRedirect = REDIRECT_PATH_RE.test(u.pathname);

      let next = null;
      u.searchParams.forEach(function (v, key) {
        if (next) return;
        const k = String(key).toLowerCase();
        const strong = STRONG_REDIRECT_KEYS.has(k);
        const weak = WEAK_REDIRECT_KEYS.has(k);
        if (!strong && !weak) return;
        if (!looksLikeAbsoluteUrl(v)) return;
        if (weak && !knownRedirector && !pathSaysRedirect) return;
        next = /^https?:\/\//i.test(v) ? v
          : (/^\/\//.test(v) ? u.protocol + v : 'https://' + v);
      });

      if (!next) return changed ? current : null;
      current = next;
      changed = true;
    }
    return changed ? current : null;
  }

  /* ------------------------------------------------------------------ *
   * The single decision function
   * ------------------------------------------------------------------ */

  function decision(action, reason, url, host) {
    return { action: action, reason: reason, url: url || '', host: host || '' };
  }

  /**
   * Classify a navigation target.
   * @returns {{action:'allow'|'ask'|'block', reason:string, url:string, host:string}}
   */
  function classifyTarget(raw, cfg, currentHref) {
    cfg = cfg || {};
    if (cfg.enabled === false) return decision('allow', 'disabled');

    const value = String(raw == null ? '' : raw).trim();
    if (!value || value === '#' || value.charAt(0) === '#') {
      return decision('allow', 'in-page');
    }

    const u = toURL(value, currentHref);
    if (!u) return decision('block', 'unparseable', value);

    if (!isHttpURL(u)) {
      const proto = u.protocol;
      if (proto === 'mailto:' || proto === 'tel:' || proto === 'sms:') {
        return decision('allow', 'protocol');
      }
      // javascript:, data:, blob:, filesystem:, about:, chrome: ...
      return decision('block', 'scheme:' + proto, value);
    }

    const host = u.hostname.toLowerCase();

    if (matchAny(host, cfg.customBlocklist)) {
      return decision('block', 'blocklist', u.href, host);
    }
    if (isKnownAdHost(host) || isKnownRedirector(host)) {
      return decision('block', 'known-ad', u.href, host);
    }

    const current = toURL(currentHref);
    if (cfg.allowSameOrigin !== false && isHttpURL(current) && current.origin === u.origin) {
      return decision('allow', 'same-origin', u.href, host);
    }

    if (matchAny(host, cfg.allowlist)) {
      return decision('allow', 'allowlist', u.href, host);
    }

    return decision('ask', 'external', u.href, host);
  }

  /** Pop-ups are blocked unless explicitly permitted. */
  function isPopupAllowed(raw, cfg, currentHref) {
    cfg = cfg || {};
    if (cfg.enabled === false) return true;
    if (cfg.blockPopups === false) return true;

    const value = raw == null ? '' : String(raw);
    const u = toURL(value || 'about:blank', currentHref);
    if (!isHttpURL(u)) {
      // Blank / non-http pop-ups are only tolerated when the site (or a parent
      // frame) is already allowed to pop, because we cannot judge the target.
      if (cfg.allowWhitelistedPopups !== true) return false;
      const host = isHttpURL(toURL(currentHref)) ? toURL(currentHref).hostname : '';
      return matchAny(host, cfg.allowlist);
    }
    if (cfg.allowWhitelistedPopups !== true) {
      // Even so, never let an obvious ad host pop.
      return false;
    }
    return matchAny(u.hostname, cfg.allowlist) || isSafePopupHint(u.hostname);
  }

  /** Rewrite a wrapper link to its direct destination when that destination is safe. */
  function sanitizeHref(raw, cfg, currentHref) {
    const decoded = decodeRedirect(raw, currentHref);
    if (decoded && decoded !== String(raw)) {
      const d = classifyTarget(decoded, cfg, currentHref);
      return d.action === 'allow' ? decoded : null;
    }
    return String(raw);
  }

  /** Does a navigation need the user's blessing? */
  function needsPrompt(raw, cfg, currentHref) {
    return classifyTarget(raw, cfg, currentHref).action === 'ask';
  }

  return {
    STRONG_REDIRECT_KEYS: STRONG_REDIRECT_KEYS,
    WEAK_REDIRECT_KEYS: WEAK_REDIRECT_KEYS,
    KNOWN_AD_HOSTS: KNOWN_AD_HOSTS,
    KNOWN_REDIRECTORS: KNOWN_REDIRECTORS,
    normalizeHost: normalizeHost,
    hostMatches: hostMatches,
    matchAny: matchAny,
    toURL: toURL,
    isHttpURL: isHttpURL,
    isHttpUrlString: isHttpUrlString,
    hostOf: hostOf,
    isKnownAdHost: isKnownAdHost,
    isKnownRedirector: isKnownRedirector,
    isSafePopupHint: isSafePopupHint,
    looksLikeAbsoluteUrl: looksLikeAbsoluteUrl,
    decodeRedirect: decodeRedirect,
    classifyTarget: classifyTarget,
    isPopupAllowed: isPopupAllowed,
    sanitizeHref: sanitizeHref,
    needsPrompt: needsPrompt
  };
});
