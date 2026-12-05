/**
 * Comic Guard — guard-core unit tests   (v2)
 * Run: node tests/guard.test.js
 */
'use strict';

const assert = require('node:assert/strict');
const C = require('../guard-core.js');

const BASE = 'https://comic.example.com/chapter/12';
const strict = {
  enabled: true,
  strictMode: true,
  allowSameOrigin: true,
  allowlist: [],
  customBlocklist: []
};

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('  ✓ ' + name);
}

console.log('Comic Guard · guard-core tests\n');

test('normalizeHost strips scheme, path, port and www', function () {
  assert.equal(C.normalizeHost('https://WWW.Example.com:8443/path?q=1'), 'example.com');
  assert.equal(C.normalizeHost('.ads.example.org'), 'ads.example.org');
  assert.equal(C.normalizeHost('EXAMPLE.COM'), 'example.com');
});

test('hostMatches supports exact host and subdomains', function () {
  assert.equal(C.hostMatches('comic.example.com', 'example.com'), true);
  assert.equal(C.hostMatches('example.com', 'example.com'), true);
  assert.equal(C.hostMatches('notexample.com', 'example.com'), false);
});

test('classifyTarget allows same-origin navigations', function () {
  assert.equal(C.classifyTarget('/chapter/13', strict, BASE).action, 'allow');
  assert.equal(C.classifyTarget('https://comic.example.com/page', strict, BASE).action, 'allow');
  assert.equal(C.classifyTarget('#section', strict, BASE).action, 'allow');
});

test('classifyTarget asks for a plain cross-origin navigation', function () {
  const d = C.classifyTarget('https://other-site.example.net/page', strict, BASE);
  assert.equal(d.action, 'ask');
  assert.equal(d.host, 'other-site.example.net');
});

test('classifyTarget blocks known ad hosts and redirectors', function () {
  assert.equal(C.classifyTarget('https://track.doubleclick.net/x', strict, BASE).action, 'block');
  assert.equal(C.classifyTarget('https://adf.ly/12345', strict, BASE).action, 'block');
  assert.equal(C.classifyTarget('https://x.propellerads.com/y', strict, BASE).action, 'block');
});

test('classifyTarget blocks the custom blocklist even for same-origin', function () {
  const cfg = Object.assign({}, strict, { customBlocklist: ['comic.example.com'] });
  assert.equal(C.classifyTarget('/chapter/13', cfg, BASE).action, 'block');
});

test('classifyTarget allows anything on the allowlist', function () {
  const cfg = Object.assign({}, strict, { allowlist: ['mirror.example.org'] });
  assert.equal(C.classifyTarget('https://cdn.mirror.example.org/read', cfg, BASE).action, 'allow');
});

test('classifyTarget blocks dangerous schemes', function () {
  assert.equal(C.classifyTarget('javascript:alert(1)', strict, BASE).action, 'block');
  assert.equal(C.classifyTarget('data:text/html,x', strict, BASE).action, 'block');
  assert.equal(C.classifyTarget('about:blank', strict, BASE).action, 'block');
  assert.equal(C.classifyTarget('mailto:a@b.com', strict, BASE).action, 'allow');
  assert.equal(C.classifyTarget('tel:+123', strict, BASE).action, 'allow');
});

test('classifyTarget allows everything when the master switch is off', function () {
  assert.equal(C.classifyTarget('https://track.doubleclick.net/x', { enabled: false }, BASE).action, 'allow');
});

test('decodeRedirect unwraps nested redirect parameters', function () {
  const url = 'https://gate.example.com/go?url=' + encodeURIComponent('https://ads.example.net/pop');
  assert.equal(C.decodeRedirect(url, BASE), 'https://ads.example.net/pop');
  const deep = 'https://adf.ly/abc?u=' + encodeURIComponent('https://b.example/?r=' + encodeURIComponent('https://comic.example.com/final'));
  assert.equal(C.decodeRedirect(deep, BASE), 'https://comic.example.com/final');
});

test('decodeRedirect does not mangle normal links', function () {
  assert.equal(C.decodeRedirect('https://comic.example.com/ch?page=2', BASE), null);
  assert.equal(C.decodeRedirect('https://shop.example.com/search?q=shoes', BASE), null);
  assert.equal(C.decodeRedirect('https://comic.example.com/normal', BASE), null);
});

test('decodeRedirect unwraps a strong key even on an unknown host', function () {
  const url = 'https://some-landing.test/out?redirect_uri=' + encodeURIComponent('https://target.example.org/x');
  assert.equal(C.decodeRedirect(url, BASE), 'https://target.example.org/x');
});

test('sanitizeHref rewrites safe wrappers and rejects unsafe ones', function () {
  const safe = 'https://adf.ly/?url=' + encodeURIComponent('https://comic.example.com/next');
  assert.equal(C.sanitizeHref(safe, strict, BASE), 'https://comic.example.com/next');
  const unsafe = 'https://adf.ly/?url=' + encodeURIComponent('https://ads.example.net/pop');
  assert.equal(C.sanitizeHref(unsafe, strict, BASE), null);
});

test('isPopupAllowed blocks by default and needs an allowlist when opted in', function () {
  assert.equal(C.isPopupAllowed('https://comic.example.com/pop', strict, BASE), false);
  const optIn = Object.assign({}, strict, { allowWhitelistedPopups: true, allowlist: ['comic.example.com'] });
  assert.equal(C.isPopupAllowed('https://comic.example.com/pop', optIn, BASE), true);
  assert.equal(C.isPopupAllowed('https://ads.example.net/pop', optIn, BASE), false);
  assert.equal(C.isPopupAllowed('https://accounts.google.com/o/oauth', optIn, BASE), true);
});

test('needsPrompt is true only for the ask action', function () {
  assert.equal(C.needsPrompt('https://other.example.net/x', strict, BASE), true);
  assert.equal(C.needsPrompt('/same', strict, BASE), false);
  assert.equal(C.needsPrompt('https://x.doubleclick.net/y', strict, BASE), false);
});

console.log('\n' + passed + '/' + passed + ' tests passed · Nerdy Prince 👑');
