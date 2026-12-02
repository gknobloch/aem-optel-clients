/* Run: node --test test/optel-fake.test.mjs */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as optel from '../optel-client.js';
import * as fake from '../optel-fake.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const noNetwork = () => { throw new Error('no network in fake mode'); };
const START = '2026-09-01';
const END = '2026-09-15';
const load = (profile = true, o = {}) => optel.loadBundles({
  domain: 'www.example.com', start: START, end: END, granularity: 'hour', fake: profile, fetch: noNetwork, ...o,
});
const ids = (res) => res.bundles.map((b) => `${b.id}${b.time}`);

test('fake: no key, no network, every bundle marked', async () => {
  const res = await optel.loadBundles({ start: START, end: END, granularity: 'hour', fake: true, fetch: noNetwork });
  assert.equal(res.fake, true);
  assert.equal(res.failed.length, 0);
  assert.ok(res.bundles.length > 1000);
  assert.ok(res.bundles.every((b) => b.fake === true && new URL(b.url).hostname === 'www.example.com'));
  const s = optel.summary(res.bundles);
  assert.ok(s.botViews > 0 && s.views > s.botViews, 'bots are generated and kept out of views');
  assert.ok(s.bounceRate > 0.1 && s.bounceRate < 0.7);
});

test('fake: the same input gives the same bundles; another domain gives others', async () => {
  assert.deepEqual(ids(await load()), ids(await load()));
  const other = await load(true, { domain: 'shop.example.com' });
  assert.notDeepEqual(ids(other).slice(0, 50), ids(await load()).slice(0, 50));
  assert.ok(other.bundles.every((b) => b.url.startsWith('https://shop.example.com/')));
});

test('fake: day files hold the hours, month files a subsample at a higher weight', async () => {
  const views = (res) => optel.summary(res.bundles).views;
  const hour = views(await load());
  const day = views(await load(true, { granularity: 'day' }));
  assert.equal(day, hour);
  const month = await load(true, { granularity: 'month' });
  assert.ok(month.bundles.length < (await load()).bundles.length / 2);
  assert.ok(Math.abs(views(month) - hour) / hour < 0.25, `month ${views(month)} vs hour ${hour}`);
});

test('fake: nothing after now', async () => {
  const res = await optel.loadBundles({ last: '2d', fake: true, fetch: noNetwork });
  assert.ok(res.bundles.every((b) => new Date(b.time) <= new Date()));
});

test('fake scenarios show in their reports', async () => {
  const sc = (s, o) => fake.resolveProfile(true, { scenarios: s }).then((p) => load({ ...p, ...o }));
  const plain = (await load()).bundles;

  const ai = (await sc('ai-growth', { scenarios: [{ name: 'ai-growth', from: START, to: END }] })).bundles;
  const share = (bs) => optel.aiReferralReport(bs).ai.share;
  assert.ok(share(ai) > share(plain) * 1.5, `ai ${share(ai)} vs ${share(plain)}`);

  const dead = (await sc('dead-click-hotspot', { scenarios: [{ name: 'dead-click-hotspot', from: START, to: END }] })).bundles;
  assert.ok(optel.deadClickReport(dead).deadViewShare > optel.deadClickReport(plain).deadViewShare * 1.5);

  const exp = (await sc('experiment', { scenarios: [{ name: 'experiment', from: START, to: END }] })).bundles;
  const [row] = optel.experimentReport(exp);
  assert.ok(row && row.variants.length === 2);

  const agents = (await sc('agent-surge', { scenarios: [{ name: 'agent-surge', from: START, to: END }] })).bundles;
  assert.ok(optel.personalAgentReport(agents).views > optel.personalAgentReport(plain).views);

  const app = (await sc('app', { scenarios: [{ name: 'app', from: START }] })).bundles;
  const ar = optel.appHandoverReport(app, { app: { packages: ['com.example.app'] } });
  assert.equal(optel.appHandoverReport(plain).fromApp.bundles, 0);
  assert.ok(ar.fromApp.bundles > 20 && ar.fromApp.desktopShare > 0.6, `from app ${ar.fromApp.bundles} ${ar.fromApp.desktopShare}`);
  assert.ok(ar.fromApp.kinds.some((k) => k.key === 'app'));
  assert.ok(ar.banner.shareOfPhoneViews > 0.4 && ar.banner.shareOfPhoneViews < 0.7);
  assert.ok(ar.toApp.kinds.some((k) => k.key === 'store'));

  assert.throws(() => fake.compileProfile({ scenarios: ['nope'] }), /nope/);
});

test('buildProfile reads the sitemap and the pages, skipping library and drafts', async () => {
  const site = 'https://main--site--org.aem.live';
  const pages = {
    '/query-index.json': null,
    '/sitemap.xml': `<urlset><url><loc>https://www.site.com/</loc></url><url><loc>https://www.site.com/pricing</loc></url>
      <url><loc>https://www.site.com/library/blocks/hero</loc></url><url><loc>https://www.site.com/drafts/x</loc></url></urlset>`,
    '/index.plain.html': '<div class="hero"><p><img src="./media_1a2b.png"></p><a href="/pricing?x=1&#x26;y=2">Pricing</a></div><div class="faq"><p>q</p></div>',
    '/pricing.plain.html': '<div class="columns"><a href="https://www.site.com/contact">Contact</a></div><form></form>',
    '/nav.plain.html': '<ul><li><a href="/pricing">Pricing</a></li></ul>',
    '/footer.plain.html': '<a href="/imprint">Imprint</a>',
  };
  const fetchImpl = async (url) => {
    const body = pages[new URL(url).pathname];
    return body == null ? { ok: false, status: 404, text: async () => '' } : { ok: true, status: 200, text: async () => body };
  };
  const p = await fake.buildProfile({ site, fetch: fetchImpl });
  assert.deepEqual(p.pages.map((x) => x.path).sort(), ['/', '/pricing']);
  const home = p.pages.find((x) => x.path === '/');
  assert.deepEqual(home.blocks.map((b) => b.name), ['hero', 'faq']);
  assert.ok(home.blocks[0].links.includes('/pricing'));
  assert.deepEqual(p.header, ['/pricing']);
  const res = await optel.loadBundles({ domain: 'www.site.com', start: START, end: '2026-09-03', fake: p, fetch: noNetwork });
  assert.ok(res.bundles.some((b) => b.events.some((e) => e.checkpoint === 'viewblock' && e.source === '.hero')));
});

test('fake-data sheet: a profile survives the round trip and loads as bundles', async () => {
  const profile = {
    site: 'https://www.site.com',
    viewsPerDay: 800,
    devices: { 'mobile:ios': 0.5, 'desktop:windows': 0.5 },
    goals: ['/pricing', { path: '/demo', weight: 4 }],
    scenarios: [{ name: 'campaign', from: START, to: END }],
    pages: [{ path: '/', share: 0.5, blocks: [{ name: 'hero', links: ['/pricing'], media: 1, form: false }] }, { path: '/pricing', blocks: [] }],
    header: ['/pricing'],
  };
  const sheet = JSON.parse(JSON.stringify(fake.sheetFromProfile(profile, { data: 'fake' })));
  assert.equal(sheet[':type'], 'multi-sheet');
  assert.deepEqual(sheet[':names'], fake.SHEET_TABS);
  assert.equal(fake.settingsFromSheet(sheet).data, 'fake');
  const back = fake.profileFromSheet(sheet);
  ['site', 'viewsPerDay', 'devices', 'header'].forEach((k) => assert.deepEqual(back[k], profile[k], k));
  assert.deepEqual(back.goals, [{ path: '/pricing' }, { path: '/demo', weight: 4 }]);
  assert.deepEqual(back.pages[0].blocks, profile.pages[0].blocks);
  const res = await optel.loadBundles({ domain: 'www.site.com', start: START, end: '2026-09-03', fake: sheet, fetch: noNetwork });
  assert.ok(res.bundles.length > 0 && res.bundles.every((b) => b.fake));

  const typed = fake.profileFromSheet({
    settings: { data: [{ key: 'data', value: 'nonsense' }] },
    site: { data: [{ key: 'viewsPerDay', value: '1200' }, { key: 'bots', value: '5%' }, { key: 'cwv', value: 'poor' }] },
    pages: { data: [{ path: '/a', share: '', blocks: 'hero: /b /c; contact-form' }] },
  });
  assert.equal(typed.viewsPerDay, 1200);
  assert.equal(typed.bots, 0.05);
  assert.deepEqual(typed.pages[0].blocks.map((b) => [b.name, b.form]), [['hero', false], ['contact-form', true]]);
  assert.deepEqual(typed.pages[0].blocks[0].links, ['/b', '/c']);
  assert.equal(fake.settingsFromSheet({ settings: { data: [{ key: 'data', value: 'nonsense' }] } }).data, 'auto');
});

test('fake: goals draw clicks, referrers send the referral visits', async () => {
  const pages = [
    { path: '/', share: 0.5, blocks: [{ name: 'cards', links: ['/blog', '/start-here'], media: 1, form: false }] },
    { path: '/blog', share: 0.3, blocks: [] },
    { path: '/start-here', share: 0.2, blocks: [] },
  ];
  const share = (bs, path) => {
    const clicks = bs.flatMap((b) => b.events.filter((e) => e.checkpoint === 'click' && e.target));
    return clicks.filter((e) => e.target.endsWith(path)).length / Math.max(1, clicks.length);
  };
  const base = (await load({ site: 'https://www.example.com', pages })).bundles;
  const goal = (await load({ site: 'https://www.example.com', pages, goals: [{ path: '/start-here', weight: 6 }] })).bundles;
  assert.ok(share(goal, '/start-here') > share(base, '/start-here') * 1.3, `${share(goal, '/start-here')} vs ${share(base, '/start-here')}`);

  const ref = (await load({ site: 'https://www.example.com', pages, referrers: { 'https://portal.example.org/': 1 } })).bundles;
  const sources = (bs) => bs.flatMap((b) => b.events.filter((e) => e.checkpoint === 'enter').map((e) => e.source || ''));
  const defaults = /g2\.com|capterra|techcrunch|ycombinator|gartner|medium\.com/;
  assert.ok(sources(ref).some((s) => s.includes('portal.example.org')));
  assert.ok(!sources(ref).some((s) => defaults.test(s)), 'the sheet referrers replace the default ones');
  assert.ok(sources(base).some((s) => defaults.test(s)));
});

test('fake: each source has its own devices, engagement and landing pages; the site keeps its device mix', async () => {
  const { bundles } = await load(true, { start: '2026-08-01', end: END });
  const visits = bundles.filter((b) => optel.isHumanView(b) && optel.classifyAcquisition(b));
  const of = (label) => visits.filter((b) => optel.classifyAcquisition(b).label.startsWith(label));
  const share = (bs, test) => bs.filter(test).length / Math.max(1, bs.length);
  const phone = (b) => b.userAgent.startsWith('mobile');
  const clickedThrough = (b) => b.events.some((e) => e.checkpoint === 'click' && optel.classifyClick(e, b.url) === 'link');
  const home = (b) => new URL(b.url).pathname === '/';
  assert.ok(of('paid:social').length > 50 && of('earned:ai').length > 50);
  assert.ok(share(of('paid:social'), phone) > 0.75, `paid social on phones ${share(of('paid:social'), phone)}`);
  assert.ok(share(of('earned:ai'), phone) < 0.45, `AI referrals on phones ${share(of('earned:ai'), phone)}`);
  assert.ok(share(of('earned:ai'), clickedThrough) > share(of('paid:social'), clickedThrough) * 2, 'AI referrals click through, paid social leaves');
  assert.ok(share(of('earned:direct'), home) > share(of('earned:search'), home) * 1.5, 'direct visits start on the homepage, search lands deeper');
  // the profile says 50% phones: the sources shift who is on a phone, not how many
  assert.ok(Math.abs(share(visits, phone) - 0.5) < 0.04, `phones over all visits ${share(visits, phone)}`);
  // email: webmail referrers without a tag, tags without a referrer, both owned:email
  const email = of('owned:email');
  const ref = (b) => b.events.find((e) => e.checkpoint === 'enter').source;
  assert.ok(email.some((b) => /mail\.google\.com|android-app:\/\/com\.google\.android\.gm/.test(ref(b))) && email.some((b) => !ref(b)));
  // most search ads carry the click id alone
  const ads = of('paid:search');
  assert.ok(share(ads, (b) => b.events.some((e) => e.checkpoint === 'utm')) < 0.5);
  assert.ok(bundles.some(optel.isPersonalAgent), 'a few personal agents without a scenario');
});

test('fake: internal visits come from the domain asked for; a bare host is a site; null survives the sheet', async () => {
  const profile = { site: 'https://main--site--org.aem.live', sources: { internal: 1 } };
  const { bundles } = await load(profile, { domain: 'www.customer.com', end: '2026-09-03' });
  const visits = bundles.filter((b) => optel.isHumanView(b) && optel.classifyAcquisition(b));
  assert.ok(visits.length > 20 && visits.every((b) => optel.classifyAcquisition(b).label.startsWith('owned:internal')), 'support.customer.com is the brand, not a referral');

  assert.equal(fake.compileProfile({ site: 'www.customer.com' }).site, 'https://www.customer.com');
  const bare = await load({ site: 'www.customer.com' }, { end: '2026-09-03' });
  assert.ok(bare.bundles.length > 0 && bare.failed.length === 0);

  const back = fake.profileFromSheet(JSON.parse(JSON.stringify(fake.sheetFromProfile({ consent: null }))));
  assert.equal(back.consent, null, 'no cookie banner stays no cookie banner');
  const noBanner = await load(back, { end: '2026-09-03' });
  assert.ok(!noBanner.bundles.some((b) => b.events.some((e) => e.checkpoint === 'consent')));

  const single = { ':type': 'sheet', data: [{ path: '/only', share: '', blocks: 'hero' }] };
  assert.ok(fake.isSheet(single));
  const one = await load(single, { end: '2026-09-03' });
  assert.ok(one.bundles.every((b) => new URL(b.url).pathname === '/only'));
});

test('CLI --fake needs no key and labels the output', () => {
  const env = { ...process.env };
  delete env.OPTEL_DOMAIN_KEY;
  delete env.OPTEL_FAKE;
  const out = JSON.parse(execFileSync(process.execPath, [path.join(root, 'optel-client.js'), '--fake', '--scenario', 'campaign', '--last', '3d', '--report', 'summary', '--quiet'], { env, encoding: 'utf8' }));
  assert.equal(out.meta.fake, true);
  assert.equal(out.meta.domain, 'www.example.com');
  assert.deepEqual(out.meta.scenarios, ['campaign']);
  assert.match(out.meta.fakeNote, /SYNTHETIC/);
  assert.throws(() => execFileSync(process.execPath, [path.join(root, 'optel-client.js'), '--domain', 'www.example.com', '--scenario', 'campaign'], { env, stdio: 'pipe' }), /needs --fake/);
  const on = JSON.parse(execFileSync(process.execPath, [path.join(root, 'optel-client.js'), '--last', '2d', '--report', 'summary', '--quiet'], { env: { ...env, OPTEL_FAKE: 'on' }, encoding: 'utf8' }));
  assert.equal(on.meta.fake, true, 'OPTEL_FAKE=on is a generic site, as ?fake=on in the panels');
  assert.throws(() => execFileSync(process.execPath, [path.join(root, 'optel-client.js'), '--domain', 'www.example.com', '--last', '2d', '--report', 'summary', '--quiet'], { env: { ...env, OPTEL_FAKE: 'off' }, stdio: 'pipe' }), (err) => !/ENOENT/.test(String(err.stderr)), 'OPTEL_FAKE=off is not a profile file');
});

test('fake-rollout.js tags fake homepage views for review.js and refuses real ones', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-rollout-'));
  const H = path.join(root, 'skills/homepage-cohorts');
  const rules = path.join(H, 'engine/cohort-rules.js');
  const { bundles } = await load(true, { start: '2026-08-01', end: END, filter: optel.byPath('/') });
  fs.writeFileSync(path.join(tmp, 'in.jsonl'), bundles.map((b) => JSON.stringify(b)).join('\n'));
  const run = (args) => execFileSync(process.execPath, [path.join(H, 'scripts/fake-rollout.js'), '--rules', rules, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const sum = JSON.parse(run(['--bundles', path.join(tmp, 'in.jsonl'), '--out', path.join(tmp, 'out.jsonl'), '--lift', '0.5']));
  assert.equal(sum.fake, true);
  const tagged = fs.readFileSync(path.join(tmp, 'out.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  const aud = tagged.filter((b) => b.events.some((e) => e.checkpoint === 'audience'));
  assert.ok(aud.length > 100);
  const control = aud.filter((b) => b.events.find((e) => e.checkpoint === 'audience').target === 'control').length / aud.length;
  assert.ok(control > 0.05 && control < 0.15, `control ${control}`);
  assert.ok(sum.rules.some((r) => r.rule !== 'none'), 'some views match a cohort rule');

  // a pattern that starts with a regex escape still gets its lift; a goal that is only a path is
  // the page viewed, which no click reaches: the summary says no lift was given
  const runWith = (name, goal) => {
    const file = path.join(tmp, name);
    fs.writeFileSync(file, fs.readFileSync(rules, 'utf8').replace(/goal: \{[^}]*\}/g, `goal: ${goal}`));
    const out = path.join(tmp, `${name}.jsonl`);
    const res = JSON.parse(execFileSync(process.execPath, [path.join(H, 'scripts/fake-rollout.js'), '--rules', file, '--bundles', path.join(tmp, 'in.jsonl'), '--out', out, '--lift', '0.5'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
    return { res, rows: fs.readFileSync(out, 'utf8').trim().split('\n').map(JSON.parse) };
  };
  const escaped = runWith('escaped.mjs', "{ click: '\\\\bdemo' }");
  // the generic site has a .cta block of its own: count what the rollout added
  const cta = (rows, re = /./) => rows.reduce((n, row) => n + row.events.filter((e) => e.source === '.cta a' && re.test(e.target || '')).length, 0);
  assert.ok(cta(escaped.rows, /\/demo$/) > cta(bundles, /\/demo$/), 'a \\b pattern gets goal clicks');
  const byPath = runWith('by-path.mjs', "{ path: 'quote' }");
  const lifted = byPath.res.rules.filter((r) => r.rule !== 'none');
  assert.ok(lifted.length && lifted.every((r) => r.lift === 0 && r.liftAsked === 0.5), 'a path goal: no lift, and the summary says so');
  assert.equal(cta(byPath.rows), cta(bundles));

  fs.writeFileSync(path.join(tmp, 'real.jsonl'), JSON.stringify({ ...bundles[0], fake: undefined }));
  assert.throws(() => run(['--bundles', path.join(tmp, 'real.jsonl'), '--out', path.join(tmp, 'x.jsonl')]), /not fake/);
  fs.rmSync(tmp, { recursive: true, force: true });
});
