/**
 * Comic Guard — guard-core.js   (v3)
 * Nerdy Prince · shared, side-effect-free decision core.
 *
 * Loaded in BOTH the isolated content-script world and the page's MAIN world,
 * and imported directly by the Node unit tests. It must never touch the DOM.
 *
 * v3 philosophy: a guard must be *precise*, not merely strict. Blocking every
 * pop-up and every cross-site hop breaks the web (GitHub profile editing,
 * OAuth logins, robot-check redirects), while doing nothing about the ad hosts
 * that actually hijack you. So every decision below is anchored to a concrete
 * signal: a known ad/tracker host, a known ad gateway, or the user's own
 * gesture — never to "it left the site" alone.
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

  // Query keys ad-gateways / affiliate hops use to carry the real URL.
  const STRONG_REDIRECT_KEYS = new Set([
    'url', 'uri', 'u', 'redirect', 'redirect_uri', 'redirect_url', 'redirecturl',
    'redir', 'target', 'to', 'dest', 'destination', 'out', 'go', 'link', 'linksrc',
    'jump', 'adurl', 'clickurl', 'click_url', 'href', 'r', 'away', 'visit'
  ]);
  const WEAK_REDIRECT_KEYS = new Set([
    'q', 'query', 'next', 'page', 'p', 'n', 'ref', 'return', 'returnurl', 'forward',
    'open', 'site', 'frame', 'src', 'l', 'continue', 'callback', 'file'
  ]);

  const REDIRECT_PATH_RE = /(^|\/)(redirect|redir|go|out|away|away2|external|exit|visit|jump|link|url|click|clk|ads?|aff|partner|track|gate)(\/|$)/i;

  // Pure ad / tracker / analytics / ad-SDK hosts. Never a legitimate destination.
  const KNOWN_AD_HOSTS = [
    // Google / DoubleClick
    'googlesyndication.com', 'doubleclick.net', 'googleadservices.com',
    'adservice.google.com', 'adservice.google.co.uk', 'googletagservices.com',
    'googletagmanager.com', 'google-analytics.com', 'analytics.google.com',
    'imasdk.googleapis.com', '2mdn.net', 'app-measurement.com',
    // Mediators / DSPs / exchanges
    'amazon-adsystem.com', 'adnxs.com', 'adnxs-simple.com', 'adsrvr.org', 'adsrvr.com',
    'scorecardresearch.com', 'quantserve.com', 'quantcast.com',
    'taboola.com', 'outbrain.com', 'criteo.com', 'criteo.net',
    'pubmatic.com', 'rubiconproject.com', 'openx.net', 'casalemedia.com',
    'contextweb.com', 'indexww.com', 'sharethrough.com', 'teads.tv', 'spotxchange.com',
    'media.net', '33across.com', 'bidswitch.net', 'districtm.io', 'ezoic.net', 'ezoic.com',
    'adthrive.com', 'yieldmo.com', 'sovrn.com', 'lijit.com', 'gumgum.com',
    'adform.net', 'smartadserver.com', 'sizmek.com', 'flashtalking.com',
    'adnxs.com', 'turn.com', 'mediaplex.com', 'mathtag.com', 'tapad.com',
    'agkn.com', 'rlcdn.com', 'krxd.net', 'demdex.net', 'everesttech.net',
    'advertising.com', 'atwola.com', 'tribalfusion.com', 'yieldmanager.com', 'zedo.com',
    // Pop / push ad networks
    'popads.net', 'popadscdn.net', 'propellerads.com', 'propellerpops.com',
    'onclickads.net', 'onclckpro.com', 'exoclick.com', 'exosrv.com',
    'adsterra.com', 'hilltopads.net', 'adcash.com', 'adscdn.net', 'ad-maven.com',
    'adnow.com', 'zeropark.com', 'trafficfactory.biz', 'trafficjunky.com',
    'juicyads.com', 'twistads.com', 'clickadu.com', 'adcolony.com', 'applovin.com',
    'adroll.com', 'mgid.com', 'revcontent.com', 'dtscout.com', 'bidvertiser.com',
    'serving-sys.com', 'adsafeprotected.com', 'moatads.com', 'adblade.com',
    'adengage.com', 'zergnet.com', 'disqusads.com', 'adgebra.co.in', 'adgebra.com',
    // Social / mobile trackers & ad SDKs
    'ads-twitter.com', 'static.ads-twitter.com', 'analytics.twitter.com',
    'ads.linkedin.com', 'px.ads.linkedin.com', 'bat.bing.com', 'c.bing.com',
    'connect.facebook.net', 'facebook.net', 'branch.io', 'appsflyer.com',
    'adjust.com', 'kochava.com', 'vungle.com', 'chartboost.com', 'inmobi.com',
    'mopub.com', 'unityads.unity3d.com',
    // Analytics suites that only profile you
    'hotjar.com', 'clarity.ms', 'mixpanel.com', 'segment.io', 'amplitude.com',
    'crwdcntrl.net', 'bluekai.com', 'exelator.com', 'addthis.com', 'sharethis.com'
  ];

  // Pay-per-click / monetised "you must pass this" gateways. These are the only
  // hosts we unwrap (?url=) and block: their whole purpose is to bounce you.
  const KNOWN_REDIRECTORS = [
    'adf.ly', 'adfoc.us', 'adco.la', 'adfocus.com', 'adfly-mirror.com',
    'sh.st', 'shield.ski', 'shorte.st', 'short.to', 'linkvertise.com',
    'linkvertise.net', 'up-to-down.net', 'filecrypt.cc', 'cuty.io',
    'shrinkme.io', 'shrinkearn.com', 'shrtfly.com', 'clk.sh', 'clk.ink',
    'clicksfly.com', 'adrinolinks.in', 'uii.io', 'fc.lc', 'exe.io', 'exey.io',
    'ceesty.com', 'payskip.org', 'q.gs', 'j.gs', 'u2p.ru', 'gg.gg', 'clk.im',
    'adshrink.it', 'shrinkforprofit.com', 'ay.gy', 'bc.vc', 'ouo.io',
    'sub2unlock.com', 'sub2unlock.net', 'sub2unlock.io', 'yoshare.net', 'tii.ai',
    'mboost.me', 'boost.ink', 'gplinks.co', 'gplinks.in', 'try2link.com',
    'ez4short.com', 'shrinke.me', 'shortmoz.com', 'shrinkforearn.in', 'earn4link.in',
    'linkshortify.com', 'droplink.co', 'clickscoin.com', 'go.flow-forge.com'
  ];

  // Plain link shorteners. We never *block* these (t.co would break every X
  // link); they are listed only so the UI can flag that the destination is hidden.
  const KNOWN_SHORTENERS = [
    't.co', 'bit.ly', 'bit.do', 'goo.gl', 'goo.gle', 'tinyurl.com', 'rb.gy',
    'is.gd', 'v.gd', 'ow.ly', 'buff.ly', 'mcaf.ee', 'qr.net', 'x.co', 's.id',
    'po.st', 'cutt.ly', 'rebrand.ly', 'shorturl.at', 'trib.al', 'lnk.to',
    'urlz.fr', 'surl.li', 'shorturl.gg', 'lean.co', 'ht.ly', 's2r.co'
  ];

  // Hosts that are allowed to open as a pop-up on a genuine user gesture
  // (login, identity, checkout) even when it is a different site.
  const POPUP_SAFE_HINT = [
    'accounts.google.com', 'login.live.com', 'login.microsoftonline.com',
    'appleid.apple.com', 'github.com', 'paypal.com', 'stripe.com',
    'checkout.stripe.com', 'js.stripe.com', 'auth0.com', 'okta.com',
    'onelogin.com', 'amazon.com', 'booking.com'
  ];

  // Transitions the browser reports when the *user* asked for the navigation.
  const TRUSTED_TRANSITIONS = new Set([
    'typed', 'auto_bookmark', 'start_page', 'reload', 'form_submit',
    'keyword', 'keyword_generated', 'generated', 'auto_toplevel'
  ]);

  /* Common multi-label public suffixes (small, pragmatic subset). */
  const MULTI_PART_SUFFIXES = new Set([
    'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'net.uk', 'sch.uk',
    'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au',
    'co.nz', 'net.nz', 'org.nz', 'co.jp', 'ne.jp', 'or.jp', 'co.kr',
    'com.br', 'com.mx', 'com.ar', 'com.tr', 'com.cn', 'com.tw', 'com.hk',
    'com.sg', 'com.my', 'com.sa', 'com.ae', 'co.in', 'co.za', 'co.il',
    'co.id', 'co.th', 'com.pk', 'com.bd', 'com.ng', 'co.ke', 'github.io',
    'pages.dev', 'web.app', 'firebaseapp.com', 'herokuapp.com', 'vercel.app'
  ]);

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

  /** Best-effort eTLD+1 without shipping a full public-suffix list. */
  function registrableDomain(host) {
    const h = normalizeHost(host);
    if (!h) return '';
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return h; // IPv4
    if (h.indexOf(':') !== -1) return h;              // IPv6-ish
    const parts = h.split('.');
    if (parts.length <= 2) return h;
    for (const suffix of MULTI_PART_SUFFIXES) {
      if (h === suffix) return h;
      if (h.endsWith('.' + suffix)) {
        return parts.slice(-(suffix.split('.').length + 1)).join('.');
      }
    }
    return parts.slice(-2).join('.');
  }

  /** Two hosts belong to the same registrable site (www.example.com ~= api.example.com). */
  function sameSite(a, b) {
    const da = registrableDomain(a);
    const db = registrableDomain(b);
    return Boolean(da) && da === db;
  }

  function isKnownAdHost(host) { return matchAny(host, KNOWN_AD_HOSTS); }
  function isKnownRedirector(host) { return matchAny(host, KNOWN_REDIRECTORS); }
  function isKnownShortener(host) { return matchAny(host, KNOWN_SHORTENERS); }
  function isSafePopupHint(host) { return matchAny(host, POPUP_SAFE_HINT); }

  /** Is this host something we must never let a page use? */
  function isForbiddenHost(host, cfg) {
    if (matchAny(host, cfg && cfg.customBlocklist)) return 'blocklist';
    if (isKnownAdHost(host)) return 'known-ad';
    if (isKnownRedirector(host)) return 'known-ad';
    return '';
  }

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
   *
   * v3 only unwraps a URL when the carrier is a known ad-gateway OR its path
   * literally says redirect/out/gate/... — otherwise legitimate parameters such
   * as an OAuth `redirect_uri` would be mistaken for a wrapper and the login
   * flow would be rewritten to the callback URL.
   *
   * @returns {string|null} the decoded destination, or null when nothing matched.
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
      if (!knownRedirector && !pathSaysRedirect) return changed ? current : null;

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
   * Decisions
   * ------------------------------------------------------------------ */

  function decision(action, reason, url, host) {
    return { action: action, reason: reason, url: url || '', host: host || '' };
  }

  /**
   * Classify a navigation target (a click, form action or meta-refresh URL).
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

    const forbidden = isForbiddenHost(host, cfg);
    if (forbidden) return decision('block', forbidden, u.href, host);

    const current = toURL(currentHref);
    if (isHttpURL(current)) {
      if (cfg.allowSameOrigin !== false && current.origin === u.origin) {
        return decision('allow', 'same-origin', u.href, host);
      }
      if (cfg.allowSameSite !== false && sameSite(current.hostname, host)) {
        return decision('allow', 'same-site', u.href, host);
      }
    }

    if (matchAny(host, cfg.allowlist)) return decision('allow', 'allowlist', u.href, host);

    return decision('ask', 'external', u.href, host);
  }

  /**
   * Pop-ups are only stopped when they are genuinely hostile: a known ad host,
   * an automatic (no user gesture) window, or a strict-mode non-allowlisted host.
   * Same-origin and same-site windows are always fine — that is how GitHub's
   * profile editor, payment editors and "open in window" views work.
   *
   * @param {object} opts { userActivated?:boolean, fromTopFrame?:boolean }
   */
  function classifyPopup(raw, cfg, currentHref, opts) {
    cfg = cfg || {};
    opts = opts || {};
    if (cfg.enabled === false) return decision('allow', 'disabled');
    if (cfg.blockPopups === false) return decision('allow', 'popups-off');

    const value = String(raw == null ? '' : raw).trim();
    const userActivated = opts.userActivated === true;

    // Blank / blob / data windows carry no destination we can judge.
    const target = (value === '' ? 'about:blank' : value);
    const u = toURL(target, currentHref);
    if (!isHttpURL(u)) {
      if (!value || value === 'about:blank') {
        return userActivated
          ? decision('allow', 'blank-gesture', 'about:blank')
          : decision('block', 'blank-auto', 'about:blank');
      }
      if (u && (u.protocol === 'blob:' || u.protocol === 'data:')) {
        return userActivated
          ? decision('allow', 'blob-gesture', target)
          : decision('block', 'scheme:' + u.protocol, target);
      }
      return decision('block', 'scheme:' + (u ? u.protocol : ''), target);
    }

    const host = u.hostname.toLowerCase();
    const forbidden = isForbiddenHost(host, cfg);
    if (forbidden) return decision('block', forbidden, u.href, host);

    const current = toURL(currentHref);
    if (isHttpURL(current)) {
      if (current.origin === u.origin) return decision('allow', 'same-origin', u.href, host);
      if (sameSite(current.hostname, host)) return decision('allow', 'same-site', u.href, host);
    }
    if (matchAny(host, cfg.allowlist)) return decision('allow', 'allowlist', u.href, host);
    if (isSafePopupHint(host)) return decision('allow', 'safe-popup', u.href, host);

    if (!userActivated) return decision('block', 'auto-popup', u.href, host);

    // A real gesture, cross-site, unknown host. Allowed by default (auth,
    // share dialogs, "open in new window"); strict mode blocks it instead.
    if (cfg.allowWhitelistedPopups === true) {
      return decision('block', 'popup-strict', u.href, host);
    }
    return decision('allow', 'user-gesture', u.href, host);
  }

  /**
   * Decide what to do with a committed top-level navigation (the tab-level
   * navigation guard). Returns 'block' only for real threats.
   *
   * @param {object} input
   *   { fromUrl, toUrl, transitionType, transitionQualifiers, approved,
   *     isNewTab, gestureAgeMs }
   */
  function classifyNavigation(input, cfg) {
    cfg = cfg || {};
    input = input || {};
    const mode = cfg.navGuardMode || 'ad';

    if (cfg.enabled === false || cfg.guardNavigation === false || mode === 'off') {
      return decision('allow', 'disabled');
    }

    const toUrl = String(input.toUrl || '');
    const fromUrl = String(input.fromUrl || '');
    if (!/^https?:/i.test(toUrl)) return decision('allow', 'non-http', toUrl);

    const toHost = hostOf(toUrl);

    // Known ad / redirector / custom-blocked hosts are always stopped.
    const forbidden = isForbiddenHost(toHost, cfg);
    if (forbidden) return decision('block', forbidden, toUrl, toHost);

    if (matchAny(toHost, cfg.allowlist)) return decision('allow', 'allowlist', toUrl, toHost);

    // "Known ads only": only the hosts above are blocked, nothing else.
    if (mode === 'ad') return decision('allow', 'ad-mode', toUrl, toHost);

    // ---------- strict mode ("all") ----------
    if (input.approved === true) return decision('allow', 'approved', toUrl, toHost);
    if (input.isNewTab === true || !/^https?:/i.test(fromUrl)) {
      return decision('allow', 'no-previous', toUrl, toHost);
    }
    if (sameSite(hostOf(fromUrl), toHost)) return decision('allow', 'same-site', toUrl, toHost);
    if (isSafePopupHint(toHost)) return decision('allow', 'safe-host', toUrl, toHost);

    const type = String(input.transitionType || '');
    if (TRUSTED_TRANSITIONS.has(type)) return decision('allow', 'trusted-transition', toUrl, toHost);

    const quals = input.transitionQualifiers;
    if (Array.isArray(quals) && quals.indexOf('forward_back') !== -1) {
      return decision('allow', 'forward-back', toUrl, toHost);
    }

    const age = Number(input.gestureAgeMs);
    if (!isNaN(age) && age >= 0 && age < 4000) {
      return decision('allow', 'recent-gesture', toUrl, toHost);
    }

    // Cross-site hop the user never asked for, on a page with no recent gesture:
    // a script-, meta- or server-driven redirect. Stop it at the interstitial.
    return decision('block', 'strict-redirect', toUrl, toHost);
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
    KNOWN_SHORTENERS: KNOWN_SHORTENERS,
    POPUP_SAFE_HINT: POPUP_SAFE_HINT,
    TRUSTED_TRANSITIONS: TRUSTED_TRANSITIONS,
    normalizeHost: normalizeHost,
    hostMatches: hostMatches,
    matchAny: matchAny,
    toURL: toURL,
    isHttpURL: isHttpURL,
    isHttpUrlString: isHttpUrlString,
    hostOf: hostOf,
    registrableDomain: registrableDomain,
    sameSite: sameSite,
    isKnownAdHost: isKnownAdHost,
    isKnownRedirector: isKnownRedirector,
    isKnownShortener: isKnownShortener,
    isSafePopupHint: isSafePopupHint,
    isForbiddenHost: isForbiddenHost,
    looksLikeAbsoluteUrl: looksLikeAbsoluteUrl,
    decodeRedirect: decodeRedirect,
    classifyTarget: classifyTarget,
    classifyPopup: classifyPopup,
    classifyNavigation: classifyNavigation,
    sanitizeHref: sanitizeHref,
    needsPrompt: needsPrompt
  };
});
