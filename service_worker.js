/**
 * Comic Guard — service_worker.js   (v2)
 * Nerdy Prince · settings, statistics, declarativeNetRequest and the
 * top-level navigation guard (recover from script- or server-initiated
 * redirects that cannot be stopped inside the page).
 */
'use strict';

// Shared decision core (exposes self.ComicGuardCore).
importScripts('guard-core.js');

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
  navGuardMode: 'ad',            // 'ad' (recommended) | 'all' (strict) | 'off'
  allowSameOrigin: true,
  allowSameSite: true,
  allowlist: [],
  customBlocklist: [],
  countdownSeconds: 12,
  schemaVersion: 3
};

// v3: the tab-level guard became precise. Users upgrading from v2 carry
// `navGuardMode: "all"`, which used to block every cross-site hop (including
// robot-check and OAuth redirects). Move them to the safe default once.
const SCHEMA_VERSION = 3;

const DEFAULT_STATS = { redirects: 0, popups: 0, links: 0, meta: 0, forms: 0, overlays: 0, prompts: 0 };

const RESOURCE_TYPES = [
  'sub_frame', 'stylesheet', 'script', 'image', 'font', 'object',
  'xmlhttprequest', 'ping', 'media', 'websocket', 'other'
];

const STATIC_RULESET = 'ad_resources';
const MAX_LOG = 80;

let settings = Object.assign({}, DEFAULTS);
let stats = Object.assign({}, DEFAULT_STATS);
let blockedLog = [];
let flushTimer = null;

/* Navigation-guard state (in-memory; resets when the worker sleeps). */
const tabState = new Map();     // tabId -> { lastGood, revertCount, revertAt }
const approvals = new Map();    // tabId -> { url, until }

/* -------------------------------------------------------------------- *
 * Helpers
 * -------------------------------------------------------------------- */
function C() { return self.ComicGuardCore; }

function normalizeDomain(input) {
  if (!input) return '';
  let s = String(input).trim().toLowerCase();
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  s = s.split(/[\/?#@:]/)[0];
  return s.replace(/^\.+/, '').replace(/^www\./, '');
}

function cleanDomainList(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  list.forEach(function (item) {
    const d = normalizeDomain(item);
    if (d && out.indexOf(d) === -1) out.push(d);
  });
  return out;
}

function statKeyFor(kind) {
  switch (kind) {
    case 'blocked-redirect': return 'redirects';
    case 'blocked-popup': return 'popups';
    case 'blocked-link':
    case 'blocked-external-click': return 'links';
    case 'blocked-meta-refresh': return 'meta';
    case 'blocked-form': return 'forms';
    case 'blocked-overlay': return 'overlays';
    case 'prompt-redirect': return 'prompts';
    default: return null;
  }
}

/* -------------------------------------------------------------------- *
 * Persistence
 * -------------------------------------------------------------------- */
async function loadState() {
  const result = await chrome.storage.local.get({ settings: DEFAULTS, stats: DEFAULT_STATS, blockedLog: [] });
  const stored = result.settings || {};
  settings = Object.assign({}, DEFAULTS, stored);
  if ((Number(stored.schemaVersion) || 0) < SCHEMA_VERSION) {
    // v3 rebalanced the guard. The v2 default ("all") blocked every cross-site
    // hop, including legitimate robot-check / OAuth redirects; reset once so an
    // upgrade stops doing that. Users who want strictness can re-select it.
    settings.navGuardMode = DEFAULTS.navGuardMode;
    settings.schemaVersion = SCHEMA_VERSION;
    await chrome.storage.local.set({ settings: settings }).catch(function () {});
  }
  settings.allowlist = cleanDomainList(settings.allowlist);
  settings.customBlocklist = cleanDomainList(settings.customBlocklist);
  stats = Object.assign({}, DEFAULT_STATS, result.stats || {});
  blockedLog = Array.isArray(result.blockedLog) ? result.blockedLog.slice(0, MAX_LOG) : [];
  await applyAll();
  updateBadge();
}

async function saveSettings() {
  await chrome.storage.local.set({ settings: settings });
  await applyAll();
  await broadcastSettings();
}

function updateBadge() {
  const total = Object.keys(stats).reduce(function (s, k) { return s + (Number(stats[k]) || 0); }, 0);
  chrome.action.setBadgeText({ text: total > 0 ? String(total > 999 ? '999+' : total) : '' }).catch(function () {});
  chrome.action.setBadgeBackgroundColor({ color: '#8b5cff' }).catch(function () {});
}

function scheduleStatsFlush() {
  if (flushTimer) return;
  flushTimer = setTimeout(function () {
    flushTimer = null;
    chrome.storage.local.set({ stats: stats, blockedLog: blockedLog }).catch(function () {});
    updateBadge();
  }, 350);
}

function recordBlock(kind) {
  const key = statKeyFor(kind);
  if (!key) return;
  stats[key] = (Number(stats[key]) || 0) + 1;
  scheduleStatsFlush();
}

function logBlocked(entry) {
  blockedLog.unshift({
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    time: Date.now(),
    kind: entry.kind || 'redirect',
    url: String(entry.url || ''),
    host: String(entry.host || '')
  });
  if (blockedLog.length > MAX_LOG) blockedLog.length = MAX_LOG;
  scheduleStatsFlush();
}

/* -------------------------------------------------------------------- *
 * declarativeNetRequest
 * -------------------------------------------------------------------- */
async function applyAll() {
  try {
    const enabled = settings.enabled !== false;
    await chrome.declarativeNetRequest.updateEnabledRulesets({
      enableRulesetIds: enabled ? [STATIC_RULESET] : [],
      disableRulesetIds: enabled ? [] : [STATIC_RULESET]
    });
  } catch (e) { /* ruleset unavailable */ }
  await applyDynamicRules();
}

async function applyDynamicRules() {
  try {
    const existing = await chrome.declarativeNetRequest.getDynamicRules();
    const removeRuleIds = existing.map(function (r) { return r.id; });
    const rules = [];

    settings.allowlist.forEach(function (domain, index) {
      rules.push({
        id: 100000 + index,
        priority: 100,
        action: { type: 'allow' },
        condition: { urlFilter: '||' + domain + '^', resourceTypes: RESOURCE_TYPES }
      });
    });

    settings.customBlocklist.forEach(function (domain, index) {
      rules.push({
        id: 200000 + index,
        priority: 50,
        action: { type: 'block' },
        condition: { urlFilter: '||' + domain + '^', resourceTypes: RESOURCE_TYPES }
      });
    });

    await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: removeRuleIds, addRules: rules });
  } catch (e) { /* DNR unavailable */ }
}

async function broadcastSettings() {
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (!tab.id) continue;
      chrome.tabs.sendMessage(tab.id, { type: 'settings-updated', settings: settings }).catch(function () {});
    }
  } catch (e) {}
}

/* -------------------------------------------------------------------- *
 * Navigation guard
 * -------------------------------------------------------------------- */
function handleCommitted(details) {
  if (details.frameId !== 0) return;
  const tabId = details.tabId;
  if (tabId < 0) return;
  const url = details.url;

  const st = tabState.get(tabId) || {};
  const prev = st.lastGood;

  if (!/^https?:/i.test(url)) {
    tabState.set(tabId, Object.assign({}, st, { lastGood: url }));
    return;
  }

  // User-approved hop (an approved click / interstitial "Open" button)?
  const appr = approvals.get(tabId);
  const approved = Boolean(appr && appr.url === url && Date.now() < appr.until);
  if (approved) approvals.delete(tabId);

  const c = C();
  const d = c ? c.classifyNavigation({
    fromUrl: prev || '',
    toUrl: url,
    transitionType: details.transitionType,
    transitionQualifiers: details.transitionQualifiers,
    approved: approved,
    isNewTab: !prev || !/^https?:/i.test(prev),
    gestureAgeMs: -1
  }, settings) : { action: 'allow' };

  if (d.action === 'block') {
    blockNavigation(tabId, url, prev, d.reason === 'known-ad' || d.reason === 'blocklist');
    return;
  }

  tabState.set(tabId, Object.assign({}, st, { lastGood: url }));
}

/**
 * Send the user to the extension's interstitial instead of the blocked page.
 * The interstitial never auto-redirects, so a site that redirects on every load
 * cannot win in a loop; the user decides explicitly.
 */
function blockNavigation(tabId, blockedUrl, prev, isAd) {
  const st = tabState.get(tabId) || {};
  const now = Date.now();
  if (!st.blockAt || now - st.blockAt > 4000) st.blockCount = 0;
  st.blockCount = (st.blockCount || 0) + 1;
  st.blockAt = now;
  tabState.set(tabId, st);

  const c = C();
  recordBlock('blocked-redirect');
  logBlocked({ kind: isAd ? 'ad-redirect' : 'redirect', url: blockedUrl, host: c ? c.hostOf(blockedUrl) : '' });

  // Cooldown: if a page keeps hammering us, don't thrash — just settle.
  if (st.blockCount > 5) return;

  let target;
  try {
    target = chrome.runtime.getURL('blocked.html') +
      '?to=' + encodeURIComponent(blockedUrl) +
      '&from=' + encodeURIComponent(prev || '') +
      '&reason=' + encodeURIComponent(isAd ? 'ad' : 'external');
  } catch (e) { return; }

  chrome.tabs.update(tabId, { url: target }).catch(function () {});
}

/* -------------------------------------------------------------------- *
 * Lifecycle
 * -------------------------------------------------------------------- */
chrome.runtime.onInstalled.addListener(function () { loadState().catch(function () {}); });
chrome.runtime.onStartup.addListener(function () { loadState().catch(function () {}); });
loadState().catch(function () {});

try {
  chrome.webNavigation.onCommitted.addListener(handleCommitted, { url: [{ schemes: ['http', 'https'] }] });
} catch (e) { /* webNavigation unavailable */ }

chrome.tabs.onRemoved.addListener(function (tabId) {
  tabState.delete(tabId); approvals.delete(tabId);
});

/* -------------------------------------------------------------------- *
 * Messaging
 * -------------------------------------------------------------------- */
chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  if (!message || typeof message.type !== 'string') return undefined;
  const tabId = sender && sender.tab ? sender.tab.id : -1;

  switch (message.type) {
    case 'blocked':
      recordBlock(message.kind);
      if (message.url) logBlocked({ kind: (message.kind || '').replace('blocked-', ''), url: message.url, host: message.host });
      return undefined;

    case 'approve-nav':
      if (tabId >= 0 && message.url) approvals.set(tabId, { url: String(message.url), until: Date.now() + 6000 });
      sendResponse({ ok: true });
      return undefined;

    case 'open-url':
      if (message.url) {
        chrome.tabs.create({ url: String(message.url) }).catch(function () {});
      }
      sendResponse({ ok: true });
      return undefined;

    case 'navigate-tab':
      if (tabId >= 0 && message.url) {
        chrome.tabs.update(tabId, { url: String(message.url) }).catch(function () {});
      }
      sendResponse({ ok: true });
      return undefined;

    case 'get-state':
      sendResponse({ settings: settings, stats: stats, blockedLog: blockedLog });
      return undefined;

    case 'set-settings':
      settings = Object.assign({}, DEFAULTS, message.settings || {});
      settings.allowlist = cleanDomainList(settings.allowlist);
      settings.customBlocklist = cleanDomainList(settings.customBlocklist);
      saveSettings().then(function () { sendResponse({ ok: true, settings: settings }); }).catch(function (e) {
        sendResponse({ ok: false, error: String(e && e.message || e) });
      });
      return true;

    case 'add-allow': {
      const domain = normalizeDomain(message.domain);
      if (!domain) { sendResponse({ ok: false }); return undefined; }
      if (settings.allowlist.indexOf(domain) === -1) settings.allowlist.push(domain);
      saveSettings().then(function () { sendResponse({ ok: true, domain: domain }); }).catch(function () { sendResponse({ ok: false }); });
      return true;
    }

    case 'remove-allow': {
      const domain = normalizeDomain(message.domain);
      settings.allowlist = settings.allowlist.filter(function (d) { return d !== domain; });
      saveSettings().then(function () { sendResponse({ ok: true }); }).catch(function () { sendResponse({ ok: false }); });
      return true;
    }

    case 'reset-stats':
      stats = Object.assign({}, DEFAULT_STATS);
      chrome.storage.local.set({ stats: stats }).then(function () {
        updateBadge();
        sendResponse({ ok: true, stats: stats });
      }).catch(function () { sendResponse({ ok: false }); });
      return true;

    case 'clear-log':
      blockedLog = [];
      chrome.storage.local.set({ blockedLog: blockedLog }).then(function () { sendResponse({ ok: true }); }).catch(function () {});
      return true;

    case 'open-popup':
      sendResponse({ ok: true });
      return undefined;

    default:
      return undefined;
  }
});
