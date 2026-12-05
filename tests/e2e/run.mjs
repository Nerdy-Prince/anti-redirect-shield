/**
 * Comic Guard — E2E suite (real Chromium via Playwright).
 *
 *   node tests/e2e/run.mjs
 *
 * Loads the unpacked extension into a persistent Chromium profile and drives
 * real pages on the local test server to verify every guard layer.
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const PW_MODULE = process.env.PW_MODULE || '/tmp/opencode/cg-tools/node_modules/playwright';
let chromium;
try {
  ({ chromium } = require(PW_MODULE));
} catch (e) {
  console.error('Could not load Playwright from ' + PW_MODULE + '\n' + e.message);
  process.exit(2);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXT = path.resolve(__dirname, '..', '..');
const BASE = 'http://127.0.0.1:8799';
const EXT_HOST = 'localhost:8799';
const PROFILE = '/tmp/opencode/cg-pw-profile';

const results = [];
function check(name, cond, extra) {
  results.push({ name, ok: !!cond, extra: extra || '' });
  console.log((cond ? '  \u2713 ' : '  \u2717 ') + name + (cond ? '' : '   -> ' + (extra || 'FAILED')));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

check('guard-core mirror is in sync', fs.readFileSync(path.join(EXT, 'guard-core.js'), 'utf8') === fs.readFileSync(path.join(EXT, 'guard-core.isolated.js'), 'utf8'));

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(BASE + '/'); if (r.ok) return true; } catch (e) {}
    await sleep(150);
  }
  return false;
}

/* ---- test server ---- */
let serverProc = null;
if (!(await waitForServer())) {
  serverProc = spawn('node', [path.join(__dirname, 'server.mjs')], { stdio: 'ignore', detached: true });
  if (!(await waitForServer())) { console.error('test server did not start'); process.exit(2); }
}

/* ---- browser ---- */
fs.rmSync(PROFILE, { recursive: true, force: true });
const context = await chromium.launchPersistentContext(PROFILE, {
  channel: 'chromium',
  headless: true,
  args: [
    '--no-sandbox',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-features=DialMediaRouteProvider',
    `--disable-extensions-except=${EXT}`,
    `--load-extension=${EXT}`,
    '--host-resolver-rules=MAP doubleclick.net 127.0.0.1,MAP ads.example.net 127.0.0.1'
  ]
});

let sw = context.serviceWorkers()[0];
if (!sw) {
  try { sw = await context.waitForEvent('serviceworker', { timeout: 20000 }); } catch (e) { sw = null; }
}
check('extension service worker started', !!sw, sw ? sw.url() : 'no service worker (extension not loaded?)');
if (!sw) { await finish(1); }
const extId = new URL(sw.url()).host;
console.log('  · extension id: ' + extId);

/* helper extension page for runtime messaging */
const helper = await context.newPage();
await helper.goto(`chrome-extension://${extId}/popup.html`).catch(() => {});
const send = (msg) => helper.evaluate((m) => new Promise((res) => chrome.runtime.sendMessage(m, res)), msg);
const getState = () => send({ type: 'get-state' });

/* ---- helpers ---- */
async function newStartPage(query = '') {
  const p = await context.newPage();
  await p.goto(BASE + '/start' + query, { waitUntil: 'domcontentloaded' });
  return p;
}
async function swEval(fn, arg) { return sw.evaluate(fn, arg); }

/* ------------------------------------------------------------------ */
console.log('\n1) injection');
{
  const p = await newStartPage();
  const info = await p.evaluate(() => ({ guard: window.__npGuardMain === true, core: typeof window.ComicGuardCore }));
  check('MAIN-world guard injected', info.guard && info.core === 'object', JSON.stringify(info));
  await p.close();
}

console.log('\n2) same-origin link is allowed');
{
  const p = await newStartPage();
  await p.click('#samlink');
  await p.waitForURL(/marker=same/, { timeout: 5000 }).catch(() => {});
  check('same-origin click navigated', /marker=same/.test(p.url()), p.url());
  await p.close();
}

console.log('\n3) external link asks and does not navigate');
{
  const p = await newStartPage();
  await p.click('#extlink');
  const cardShown = await p.locator('.np-card').first().isVisible({ timeout: 3000 }).catch(() => false);
  check('approval card appears for external click', cardShown);
  check('page did not navigate yet', p.url().includes('/start'), p.url());
  // allow once
  await p.locator('.np-btn.allow').first().click();
  await p.waitForURL(/marker=click/, { timeout: 6000 }).catch(() => {});
  check('allow-once performs the navigation', /marker=click/.test(p.url()), p.url());
  await p.close();
}

console.log('\n4) external link can be blocked');
{
  const p = await newStartPage();
  await p.click('#extlink');
  await p.locator('.np-card').first().waitFor({ state: 'visible', timeout: 3000 });
  await p.locator('.np-btn.block').first().click();
  await sleep(700);
  check('block keeps the page put', p.url().includes('/start'), p.url());
  await p.close();
}

console.log('\n5) redirect wrapper (?url=) is unwrapped and asked');
{
  const p = await newStartPage();
  await p.click('#wrapperlink');
  const cardShown = await p.locator('.np-card').first().isVisible({ timeout: 3000 }).catch(() => false);
  check('wrapper click shows the approval card', cardShown);
  await p.locator('.np-btn.allow').first().click();
  await p.waitForURL(/marker=wrapped/, { timeout: 6000 }).catch(() => {});
  check('wrapper resolves to the real destination', /marker=wrapped/.test(p.url()), p.url());
  await p.close();
}

console.log('\n6) advertising pop-up is blocked with a notice');
{
  const p = await newStartPage();
  const before = context.pages().length;
  await p.click('#popbtn');
  await sleep(700);
  const after = context.pages().length;
  const toast = await p.locator('.np-toast').first().isVisible().catch(() => false);
  check('window.open created no new tab', after === before, `before=${before} after=${after}`);
  check('a notice toast is shown', toast);
  await p.close();
}

console.log('\n7) programmatic redirect to an ad host is intercepted');
{
  const p = await newStartPage();
  const adUrl = `http://doubleclick.net:8799/ad.html?marker=realad`;
  await p.evaluate((u) => { setTimeout(() => { location.href = u; }, 60); }, adUrl).catch(() => {});
  await p.waitForURL(/blocked\.html/, { timeout: 6000 }).catch(() => {});
  check('blocked interstitial appeared', p.url().includes('blocked.html'), p.url());
  const shown = await p.locator('#toBox').textContent().catch(() => '');
  check('interstitial names the blocked destination', shown.indexOf('doubleclick.net') !== -1, shown);
  await p.click('#backBtn');
  await p.waitForURL(/127\.0\.0\.1:8799\/start/, { timeout: 6000 }).catch(() => {});
  check('back button returns to the origin page', p.url().includes('127.0.0.1:8799/start'), p.url());
  await p.close();
}

console.log('\n8) meta refresh is neutralised');
{
  const p = await newStartPage('?vector=metarefresh&target=' + encodeURIComponent(`http://${EXT_HOST}/final.html?marker=meta`));
  await sleep(900);
  const stillHere = p.url().includes('/start');
  const card = await p.locator('.np-card').first().isVisible().catch(() => false);
  check('meta refresh did not navigate', stillHere, p.url());
  check('meta refresh produced a prompt', card);
  await p.close();
}

console.log('\n9) form.submit() to an external host is stopped');
{
  const p = await newStartPage();
  await p.click('#formbtn');
  await sleep(900);
  check('form did not navigate', p.url().includes('/start'), p.url());
  const toast = await p.locator('.np-toast').first().isVisible().catch(() => false);
  check('form block raised a notice', toast);
  await p.close();
}

console.log('\n10) full-screen ad overlay click is neutralised');
{
  const p = await context.newPage();
  await p.goto(BASE + '/start?overlay=1', { waitUntil: 'domcontentloaded' });
  await p.mouse.click(200, 300);
  await sleep(400);
  const toast = await p.locator('.np-toast').first().isVisible().catch(() => false);
  check('overlay click blocked with notice', toast);
  await p.close();
}

console.log('\n11) service worker state & DNR');
{
  const enabled = await swEval(async () => await chrome.declarativeNetRequest.getEnabledRulesets());
  check('static ruleset is enabled', Array.isArray(enabled) && enabled.indexOf('ad_resources') !== -1, JSON.stringify(enabled));
  const state = await getState();
  check('stats recorded pop-ups', (state.stats.popups || 0) > 0, JSON.stringify(state.stats));
  check('stats recorded redirects', (state.stats.redirects || 0) > 0 || (state.stats.meta || 0) > 0, JSON.stringify(state.stats));
  check('blocked log has entries', (state.blockedLog || []).length > 0, JSON.stringify((state.blockedLog || []).slice(0, 2)));
}

console.log('\n12) programmatic redirects are intercepted in strict mode');
{
  await send({ type: 'set-settings', settings: Object.assign({}, (await getState()).settings, { navGuardMode: 'all' }) });
  const vectors = ['assign', 'replace', 'href', 'whref', 'winloc', 'docloc', 'dochref', 'delayed'];
  let blocked = 0;
  for (const v of vectors) {
    const target = encodeURIComponent(`http://${EXT_HOST}/final.html?marker=${v}`);
    const p = await context.newPage();
    await p.goto(`${BASE}/start?vector=${v}&target=${target}`, { waitUntil: 'domcontentloaded' }).catch(() => {});
    await p.waitForURL(/blocked\.html/, { timeout: 6000 }).catch(() => {});
    if (p.url().includes('blocked.html')) blocked++;
    else check('vector ' + v + ' blocked', false, p.url());
    await p.close();
  }
  check(`all ${vectors.length} programmatic vectors intercepted`, blocked === vectors.length, `${blocked}/${vectors.length}`);
}

console.log('\n13) declarativeNetRequest blocks ad resources');
{
  const p = await newStartPage();
  const dnr = await p.evaluate(async () => {
    try { await fetch('http://doubleclick.net:8799/ad.html'); return 'allowed'; }
    catch (e) { return 'blocked'; }
  });
  check('ad XHR is blocked at the network layer', dnr === 'blocked', dnr);
  await p.close();
}

console.log('\n14) target=_blank external link is tamed');
{
  const p = await newStartPage();
  const before = context.pages().length;
  await p.click('#blanklink');
  await sleep(500);
  const card = await p.locator('.np-card').first().isVisible().catch(() => false);
  check('blank external link prompts for approval', card);
  check('blank external link opened no new tab', context.pages().length === before);
  await p.close();
}

console.log('\n15) unanswered prompt auto-blocks');
{
  const st = await getState();
  await send({ type: 'set-settings', settings: Object.assign({}, st.settings, { countdownSeconds: 4 }) });
  const p = await newStartPage();
  await p.click('#extlink');
  await p.locator('.np-card').first().waitFor({ state: 'visible', timeout: 3000 });
  await sleep(4700);
  const stillThere = await p.locator('.np-card').first().isVisible().catch(() => false);
  check('prompt dismissed itself', !stillThere);
  check('timeout kept us on the page', p.url().includes('/start'), p.url());
  await p.close();
}

console.log('\n16) the interstitial lets you continue on demand');
{
  const p = await newStartPage();
  await p.evaluate((u) => { setTimeout(() => { location.href = u; }, 60); }, 'http://doubleclick.net:8799/ad.html?marker=openit').catch(() => {});
  await p.waitForURL(/blocked\.html/, { timeout: 6000 }).catch(() => {});
  check('blocked page appeared', p.url().includes('blocked.html'), p.url());
  await p.click('#openBtn');
  await p.waitForURL(/ad\.html/, { timeout: 6000 }).catch(() => {});
  check('continue button reaches the destination', p.url().indexOf('ad.html') !== -1, p.url());
  await p.close();
}

console.log('\n17) a div click-hijack calling location.href is intercepted');
{
  const p = await newStartPage();
  await p.click('#divnav');
  await p.waitForURL(/blocked\.html/, { timeout: 6000 }).catch(() => {});
  check('div hijack reached the interstitial', p.url().includes('blocked.html'), p.url());
  await p.close();
}

await finish(0);

async function finish(code) {
  const failed = results.filter((r) => !r.ok);
  console.log('\n' + (results.length - failed.length) + '/' + results.length + ' checks passed');
  if (failed.length) {
    console.log('FAILED:');
    failed.forEach((f) => console.log('  - ' + f.name + ' (' + f.extra + ')'));
  }
  try { await context.close(); } catch (e) {}
  if (serverProc) { try { process.kill(-serverProc.pid); } catch (e) {} }
  process.exit(code || (failed.length ? 1 : 0));
}
