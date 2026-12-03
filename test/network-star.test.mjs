/* Run: node --test test/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as o from '../optel-client.js';
import {
  checkRules, loadRules, hostOfUrl, networkHosts, tallyBundle, mergeMonths, computeStar, buildNetwork,
} from '../skills/network-star/scripts/lib.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const skill = path.join(dir, '../skills/network-star');

const rules = checkRules({
  hub: { id: 'hub', label: 'Club', host: 'www.club.test', doors: ['login.club.test', 'club.test'], redirects: ['club.test'] },
  spokes: [
    { id: 'shop', label: 'Shop', host: 'www.shop.test', section: '^/club(/|$)' },
    { id: 'news', label: 'News', hosts: ['www.news.test'] },
    { id: 'ins', label: 'Insurance', host: 'ins.club.test', hosts: ['www.carcover.test'] },
    { id: 'app', label: 'App', kind: 'app', hosts: ['club.app.link', 'com.club.app'] },
  ],
});
const net = networkHosts(rules);
let n = 0;
const view = (host, p, { ref, clicks = [], ua = 'desktop:mac', weight = 100, month = '2026-10' } = {}) => {
  n += 1;
  return {
    id: `b${n}`, url: `https://${host}${p}`, userAgent: ua, weight, time: `${month}-0${1 + (n % 8)}T10:00:00.000Z`,
    events: [
      ...(ref === undefined ? [] : [{ checkpoint: 'enter', source: ref }]),
      ...clicks.map((target) => ({ checkpoint: 'click', target, source: 'a' })),
    ],
  };
};
const tallyOf = (site, bundles) => { const t = {}; bundles.forEach((b) => tallyBundle(o, t, site, b, net)); return t; };
const times = (k, f) => Array.from({ length: k }, f);
const site = (id) => (id === 'hub' ? rules.hub : rules.spokes.find((s) => s.id === id));

test('rules: checked and filled in', () => {
  assert.throws(() => checkRules({ hub: { id: 'x' }, spokes: [] }), /hub/);
  assert.throws(() => checkRules({ hub: { id: 'x', host: 'x.test' }, spokes: [{ id: 'a', label: 'A' }] }), /needs a host/);
  assert.throws(() => checkRules({ hub: { id: 'x', host: 'x.test' }, spokes: [{ id: 'x', label: 'A', host: 'a.test' }] }), /used twice/);
  assert.deepEqual(rules.spokes.find((s) => s.id === 'ins').hosts, ['ins.club.test', 'www.carcover.test']);
  assert.equal(rules.minSamples, 10);
});

test('the example rules load and name no real brand', async () => {
  const r = await loadRules(path.join(skill, 'network-rules.js'));
  assert.ok(r.spokes.length >= 4);
  [r.hub.host, ...r.hub.doors, ...r.spokes.flatMap((s) => s.hosts)].forEach((h) => assert.match(h, /example|^com\.example\./, h));
});

test('hosts: URLs, bare hosts and Android app referrers', () => {
  assert.equal(hostOfUrl('https://WWW.Club.test/a?b=1'), 'www.club.test');
  assert.equal(hostOfUrl('club.app.link'), 'club.app.link');
  assert.equal(hostOfUrl('android-app://com.club.app/'), 'com.club.app');
  assert.equal(hostOfUrl(''), '');
});

test('tally: network hosts only, bots out, the program pages inside a site', () => {
  const t = tallyOf(site('shop'), [
    view('www.shop.test', '/', { ref: 'https://www.club.test/offers' }),
    view('www.shop.test', '/', { ref: 'https://www.google.com/' }),
    view('www.shop.test', '/', { ref: 'https://www.club.test/', ua: 'bot:crawler' }),
    view('www.shop.test', '/fruit', { clicks: ['https://login.club.test/sign-in', 'https://www.elsewhere.test/'] }),
    view('www.shop.test', '/fruit', { clicks: ['https://www.shop.test/club/points'] }),
    view('www.shop.test', '/club/points', { clicks: ['https://www.shop.test/fruit', 'https://www.shop.test/club/logo.png'] }),
  ]);
  const m = t['2026-10'];
  assert.deepEqual(m.views, { v: 500, n: 5 });
  assert.deepEqual(Object.keys(m.inbound), ['www.club.test']);
  assert.deepEqual(Object.keys(m.outbound), ['login.club.test']);
  assert.deepEqual(m.section.views, { v: 100, n: 1 });
  assert.deepEqual(m.section.in, { v: 100, n: 1 });
  assert.deepEqual(m.section.out, { v: 100, n: 1 });
  assert.deepEqual(Object.keys(m.section.inTargets), ['/club/points']);
});

/** A small network where every flow is known, to check that each is counted once and from the right side. */
function network() {
  const hub = tallyOf(site('hub'), [
    ...times(30, () => view('www.club.test', '/', { ref: 'https://www.shop.test/' })),           // shop → hub, arrival
    ...times(5, () => view('www.club.test', '/', { ref: 'https://www.news.test/a' })),           // news → hub, arrival
    ...times(4, () => view('www.club.test', '/', { ref: 'https://club.app.link/x' })),           // app link → hub
    ...times(3, () => view('www.club.test', '/', { ref: 'android-app://com.club.app/' })),       // app hand-off → hub
    ...times(2, () => view('www.club.test', '/', { ref: 'https://login.club.test/' })),          // the hub's own door: not a spoke
    ...times(20, () => view('www.club.test', '/', { clicks: ['https://www.shop.test/'] })),     // a click to a spoke with Optel: ignored, its arrival counts
    ...times(6, () => view('www.club.test', '/', { clicks: ['https://www.news.test/'] })),      // hub → news, click (no Optel there)
    ...times(7, () => view('www.club.test', '/', { clicks: ['https://www.carcover.test/'] })),  // hub → insurance's second domain, click
    ...times(2, () => view('www.club.test', '/', { clicks: ['https://club.app.link/open'] })),  // hub → app, click
  ]);
  const shop = tallyOf(site('shop'), [
    ...times(18, () => view('www.shop.test', '/', { ref: 'https://www.club.test/' })),           // hub → shop, arrival
    ...times(1, () => view('www.shop.test', '/', { ref: 'https://login.club.test/done' })),      // hub door → shop, arrival
    ...times(9, () => view('www.shop.test', '/', { clicks: ['https://login.club.test/'] })),     // shop → hub door, click
    ...times(50, () => view('www.shop.test', '/', { clicks: ['https://club.test/'] })),          // shop → redirect to hub: already an arrival
    ...times(4, () => view('www.shop.test', '/', { clicks: ['https://www.news.test/'] })),       // shop → news, click
    ...times(8, () => view('www.shop.test', '/', { ref: 'https://ins.club.test/' })),            // insurance → shop, arrival
  ]);
  const ins = tallyOf(site('ins'), [
    ...times(12, () => view('ins.club.test', '/', { ref: 'https://www.club.test/' })),           // hub → insurance, arrival
    ...times(3, () => view('ins.club.test', '/', { clicks: ['https://www.shop.test/'] })),      // ignored: the shop's arrival counts
  ]);
  return { hub, shop, ins };
}

test('star: each flow once, from the side that can see it', () => {
  const t = network();
  const T = { hub: mergeMonths(t.hub, ['2026-10']), shop: mergeMonths(t.shop, ['2026-10']), ins: mergeMonths(t.ins, ['2026-10']) };
  const { links, pairs, hubParts, doors } = computeStar(rules, T);
  const L = Object.fromEntries(links.map((l) => [l.id, l]));
  // shop → hub: 30 arrivals + 9 clicks to a door; the 50 clicks to a redirect are not added
  assert.equal(L.shop.toHub, 3900);
  assert.deepEqual(L.shop.toHubParts.map(([, , k]) => k), ['arrival', 'click']);
  // hub → shop: arrivals on the shop from the hub and its door; the hub's 20 clicks are not added
  assert.equal(L.shop.fromHub, 1900);
  // a spoke without Optel: arrivals on the hub, clicks from the hub
  assert.equal(L.news.toHub, 500);
  assert.equal(L.news.fromHub, 600);
  // a spoke with a second domain: arrival on its Optel host + click to the other host
  assert.equal(L.ins.fromHub, 1900);
  // the app: link and package arrivals, clicks to the link
  assert.equal(L.app.toHub, 700);
  assert.equal(L.app.fromHub, 200);
  assert.equal(L.app.views, null);
  // sample counts travel with the views
  assert.equal(L.news.toHubN, 5);
  // the hub's own door is listed, not drawn
  assert.deepEqual(doors, [['login.club.test', 200]]);
  assert.equal(hubParts[0][1], 7900);
  // between spokes: news has no Optel, so shop → news is a click; insurance → shop an arrival on the shop
  const P = Object.fromEntries(pairs.map((p) => [`${p.from}>${p.to}`, p.v]));
  assert.equal(P['shop>news'], 400);
  assert.equal(P['ins>shop'], 800);
  assert.equal(P['ins>shop'] + (P['shop>ins'] || 0), 800, 'the clicks from insurance to the shop are not added');
});

test('buildNetwork: months, totals and the low-sample threshold', () => {
  const t = network();
  const later = tallyOf(site('hub'), times(4, () => view('www.club.test', '/', { ref: 'https://www.news.test/', month: '2026-11' })));
  const flows = { sites: { hub: { months: { ...t.hub, ...later } }, shop: { months: t.shop }, ins: { months: t.ins } } };
  const d = buildNetwork(rules, flows);
  assert.deepEqual(d.months, ['2026-10', '2026-11']);
  assert.equal(d.period, 'Oct–Nov 2026');
  assert.equal(d.links.find((l) => l.id === 'news').toHub, 900);
  assert.deepEqual(d.links.find((l) => l.id === 'news').monthly.map((x) => x.in), [500, 400]);
  assert.equal(d.totals.in, d.links.reduce((s, l) => s + l.toHub, 0));
  assert.equal(d.fake, false);
});

test('pipeline: demo → flows → star, offline, labelled synthetic', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'network-star-'));
  const run = (s, ...a) => execFileSync('node', [path.join(skill, 'scripts', s), '--rules', path.join(skill, 'network-rules.js'), ...a], { stdio: 'pipe' });
  run('demo.js', '--data', path.join(tmp, 'data'), '--months', '3', '--per-month', '300');
  run('flows.js', '--data', path.join(tmp, 'data'), '--out', path.join(tmp, 'out'));
  run('star.js', '--out', path.join(tmp, 'out'));
  const data = JSON.parse(fs.readFileSync(path.join(tmp, 'out/network.json'), 'utf8'));
  assert.equal(data.fake, true);
  assert.equal(data.months.length, 3);
  assert.ok(data.links.find((l) => l.id === 'shop').fromHub > 0);
  const html = fs.readFileSync(path.join(tmp, 'out/star.html'), 'utf8');
  assert.match(html, /<title>Example Rewards and its network<\/title>/);
  assert.doesNotMatch(html, /\/\*DATA\*\/null/);
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href=/, 'self-contained');
  const flows = fs.readFileSync(path.join(tmp, 'out/flows.json'), 'utf8');
  assert.doesNotMatch(flows, /google|\?/, 'only network hosts, no query strings');
  fs.rmSync(tmp, { recursive: true });
});
