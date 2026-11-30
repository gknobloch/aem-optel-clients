import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  pageKey, resolvePage, railState, topicsOf, suggestionsOf, sourceFacts, fileOf, peekLine,
  ideaPrompt, excludedDoc, isExcluded, shortKey, dateLabel, engagedShare, pageReading,
  topicArrivals, arrivalReading, namedIn, waitingOf, topicReading, standingOf, standingReading,
  carrierOf, changesReading, workspacePath, sitePath, draftOf, draftAt, draftDiff, partLabel,
  workspaceHash, previewOrigin, plainUrl, fingerprint, draftStatus,
  openFacts, draftReading,
} from '../skills/brand-visibility/ew-panel/rail/page-model.js';

const THEMES = [
  {
    id: 'talent',
    label: 'Talent',
    job: 'Defend',
    focus: 'watch',
    potential: { prompts: 900 },
    standing: { share: 12, mentions: 40, leaders: [['A', 90], ['B', 60], ['C', 50], ['D', 10]] },
    suggestions: [{ id: 'talent-1', title: 'T1', page: 'https://www.example.com/a.html' }],
  },
  {
    id: 'health', label: 'Health', job: 'Win', focus: 'focus', potential: { prompts: 5400 }, standing: { share: 6 },
  },
];
const DOC = {
  demo: { '/research/a': 'example.com/a' },
  pages: {
    'example.com/a': {
      url: 'https://www.example.com/a.html',
      site: 'example.com',
      topics: [{ id: 'talent', by: ['suggestion', 'landing'] }, { id: 'health', by: ['set'] }, { id: 'gone', by: [] }],
      visits: 2000,
      sources: { google: [1500, 40, 15], chatgpt: [300, 67, 3], other: [200, 50, 2] },
      suggestions: ['talent-1'],
      citations: null,
    },
    'example.com/b': {
      url: 'https://www.example.com/b', site: 'example.com', topics: [], visits: null, ai: null, suggestions: [], citations: null,
    },
  },
};

test('page key: no scheme, www, .html, query or trailing slash', () => {
  assert.equal(pageKey('https://www.Example.com/En/a/b.html?x=1#y'), 'example.com/en/a/b');
  assert.equal(pageKey('www.example.com/en/a/b/'), 'example.com/en/a/b');
  assert.equal(pageKey('https://example.com'), 'example.com/');
});

test('a demo path resolves to the real page, a URL to its key', () => {
  const r = resolvePage(DOC, '/research/a/');
  assert.equal(r.key, 'example.com/a');
  assert.equal(r.demo, true);
  assert.equal(r.page.visits, 2000);
  assert.equal(r.page.url, 'https://www.example.com/a.html');
  // the index leaves out what follows from the key and what is empty
  const slim = resolvePage({ pages: { 'example.com/c': { visits: 5 } } }, 'www.example.com/c.html').page;
  assert.equal(slim.url, 'https://www.example.com/c');
  assert.equal(slim.site, 'example.com');
  assert.deepEqual(slim.topics, []);
  assert.equal(slim.citations, null);
  assert.deepEqual(resolvePage(DOC, '/nothing'), { key: null, page: null, demo: false });
  assert.equal(resolvePage(DOC, 'https://www.example.com/zzz').page, null);
});

test('state: measured until citations are read', () => {
  const p = DOC.pages['example.com/a'];
  assert.equal(railState(null, false), 'unknown');
  assert.equal(railState(p, true), 'excluded');
  assert.equal(railState(p, false), 'measured');
  assert.equal(railState({ citations: { counts: [0, 3] } }, false), 'cited');
  assert.equal(railState({ citations: { counts: [0, 0] } }, false), 'notCited');
});

test('topics: most asked first, with the saved choice and three leaders', () => {
  const t = topicsOf(DOC.pages['example.com/a'], THEMES, { themes: { talent: 'skip' } }, { jobRule: { Win: 'Take share.' } });
  assert.equal(t[0].jobText, 'Take share.');
  assert.equal(t[0].growth, '');
  assert.deepEqual(t.map((x) => x.id), ['health', 'talent']);
  assert.equal(t[0].choice, 'Focus');
  assert.equal(t[1].choice, 'Skip');
  assert.equal(t[1].leaders.length, 3);
  assert.equal(t[1].how, 'a change is suggested here, visitors land here for it');
});

test('suggestions of the page come with their theme', () => {
  const s = suggestionsOf(DOC.pages['example.com/a'], THEMES);
  assert.equal(s.length, 1);
  assert.equal(s[0].theme.id, 'talent');
  assert.deepEqual(suggestionsOf(DOC.pages['example.com/b'], THEMES), []);
});

test('sources side by side: engaged share only from ten sampled visits', () => {
  const f = sourceFacts({ sources: { google: [1500, 40, 15], chatgpt: [200, 100, 2] } });
  assert.deepEqual(f.map((x) => x.label), ['Google', 'ChatGPT', 'Others']);
  assert.equal(f[0].engaged, 40);
  assert.equal(f[1].engaged, null);
  assert.equal(f[1].few, true);
  assert.deepEqual([f[2].visits, f[2].engaged, f[2].few], [0, null, false]);
  assert.equal(sourceFacts(DOC.pages['example.com/b']), null);
});

test('the index names the file of each site', () => {
  assert.equal(fileOf({ files: { 'example.com': 'pages-example.com.json' } }, 'example.com/a'), 'pages-example.com.json');
  assert.equal(fileOf({ files: {} }, 'example.com/a'), null);
  assert.equal(fileOf({}, null), null);
});

test('peek line and idea prompt', () => {
  const p = DOC.pages['example.com/a'];
  const t = topicsOf(p, THEMES, null);
  assert.equal(peekLine('measured', p, t), 'Feeds Health · 300 visits from ChatGPT');
  assert.equal(peekLine('unknown', null, []), 'No data for this page');
  const text = ideaPrompt(p, t, { brand: 'Example' });
  assert.match(text, /https:\/\/www\.example\.com\/a\.html/);
  assert.match(text, /Health \(Win\): 5\.4k prompts a month, Example named in 6% of brand mentions\./);
  assert.match(text, /named most: A, B, C/);
});

test('excluded pages: add, remove, no duplicates', () => {
  let d = excludedDoc(null, 'x', true);
  d = excludedDoc(d, 'x', true);
  assert.deepEqual(d, { pages: ['x'] });
  assert.equal(isExcluded(d, 'x'), true);
  assert.equal(isExcluded(excludedDoc(d, 'x', false), 'x'), false);
});

test('short key and date label', () => {
  assert.equal(shortKey('example.com/a/b/c/d'), 'example.com/a/…/d');
  assert.equal(shortKey('example.com/a/b'), 'example.com/a/b');
  assert.equal(dateLabel('2026-11-26'), '26 Nov 2026');
  assert.equal(dateLabel('soon'), 'soon');
});

test('page reading: the changes, the visits, the engaged share when the sample allows', () => {
  const p = DOC.pages['example.com/a'];
  // (1500 × 40% + 300 × 67% + 200 × 50%) / 2000 = 45%, from 20 sampled visits
  assert.equal(engagedShare(p), 45);
  assert.equal(pageReading(p, 1), 'One change is suggested here. 2k visits landed on the page, and 45% of them did something on it.');
  assert.equal(pageReading({ visits: 300, sources: { other: [300, 33, 3] } }, 2), 'Two changes are suggested here. 300 visits landed on the page.');
  assert.match(pageReading(DOC.pages['example.com/b'], 0), /^Nothing is suggested for this page yet\. No visits/);
});

test('topic arrivals add up the pages that feed the topic', () => {
  const pages = {
    'example.com/a': DOC.pages['example.com/a'],
    'other.com/x': { topics: [{ id: 'talent' }], sources: { google: [500, 80, 5], other: [1800, 10, 18] } },
    'other.com/y': { topics: [{ id: 'health' }], sources: { google: [900, 10, 9] } },
    'other.com/z': { topics: [{ id: 'talent' }] },
  };
  const a = topicArrivals(pages, 'talent');
  assert.deepEqual([a.pages, a.sites, a.visits], [2, 2, 4300]);
  const read = a.facts.map((f) => [f.visits, f.engaged]);
  assert.deepEqual(read, [[2000, 50], [300, null], [2000, 14]]);
  assert.equal(arrivalReading(a.facts), 'Visitors from Google engage 3.6 times as often as the rest.');
  assert.equal(arrivalReading(topicArrivals(pages, 'health').facts), '');
  assert.equal(topicArrivals(pages, 'nothing'), null);
});

test('named in the answers: leaders, the brand and the peer, most named first', () => {
  const theme = { standing: { mentions: 55, leaders: [['A', 90], ['B', 40]], peer: { name: 'P', mentions: 10 } } };
  assert.deepEqual(
    namedIn(theme, { brand: 'Example', labels: { peer: 'next broker' } }).map((r) => [r.name, !!r.own]),
    [['A', false], ['Example', true], ['B', false], ['P, the next broker', false]],
  );
  assert.deepEqual(namedIn({}, {}), []);
});

test('changes waiting on a topic, with what their page gets', () => {
  const w = waitingOf(THEMES[0], DOC.pages, 'example.com/a');
  assert.equal(w.length, 1);
  assert.equal(w[0].here, true);
  assert.equal(w[0].detail, '2k visits, 1.5k from Google at 40% engaged');
  assert.equal(waitingOf(THEMES[0], {}, null)[0].detail, 'too few visits to say');
});

test('topic reading: who is ahead, and whether the changes have an owner', () => {
  const meta = { brand: 'Example' };
  const t = topicsOf(DOC.pages['example.com/a'], THEMES, null);
  assert.equal(topicReading(t[1], THEMES[0], meta), 'Example is named in 12% of brand mentions, behind A, B and C. One change is waiting, and the topic is not on Focus yet.');
  assert.equal(topicReading(t[0], THEMES[1], meta), 'Example is named in 6% of brand mentions, more than any other name. No change is suggested for the topic.');
  assert.match(topicReading({ choice: 'Focus' }, THEMES[0], meta), /The topic is on Focus: one change is waiting\.$/);
});

test('a page among the pages of its topic: ranked by the visits it was found for', () => {
  const topics = [{ id: 'talent' }];
  const pages = {
    'example.com/a': DOC.pages['example.com/a'],
    'example.com/campaign': { topics, visits: 9000, sources: { other: [9000, 3, 90] } },
    'example.com/top': { topics, visits: 4000, sources: { google: [3000, 50, 30], chatgpt: [200, 50, 2] } },
    'example.com/unseen': { topics },
    'example.com/else': { topics: [{ id: 'health' }], visits: 500, sources: { google: [500, 10, 5] } },
  };
  const st = standingOf(pages, THEMES[0], 'example.com/a');
  assert.deepEqual([st.count, st.found, st.share], [3, 5000, 36]);
  assert.deepEqual(st.rows.map((r) => [r.key, r.rank, r.found, r.waiting]), [
    ['example.com/top', 1, 3200, false], ['example.com/a', 2, 1800, true]]);
  assert.equal(standingReading(st), 'This page is 2nd of the 3 most visited pages of the topic for visits from Google and ChatGPT, with 36% of them.');
  const campaign = standingOf(pages, THEMES[0], 'example.com/campaign');
  assert.equal(campaign.rows.length, 3);
  assert.match(standingReading(campaign), /no sampled visit from Google or ChatGPT/);
  assert.equal(standingReading(standingOf(pages, THEMES[0], 'example.com/unseen')), 'This page is not among the 3 most visited pages of the topic.');
  assert.equal(standingOf(pages, { id: 'nothing' }, null), null);
});

test('the site that carries a topic, and the changes sentence', () => {
  assert.deepEqual(carrierOf({ potential: { bySite: { 'a.com': 100, 'b.com': 300 } } }), {
    site: 'b.com', visits: 300, total: 400, share: 75,
  });
  assert.equal(carrierOf({}), null);
  assert.equal(changesReading(0), 'Nothing is suggested for this page yet.');
  assert.equal(changesReading(2), 'Two changes are suggested here.');
});

test('the page open in the workspace, as a site path', () => {
  assert.equal(workspacePath({ path: '/research/x/index.html' }), '/research/x');
  assert.equal(workspacePath({ path: '/research/x/finding' }), '/research/x/finding');
  assert.equal(workspacePath({ path: '/index' }), '/');
  assert.equal(workspacePath({}), '/');
});

test('drafts: found by the page path, with a status from two fingerprints', async () => {
  assert.equal(sitePath('/research/x/index.html'), '/research/x');
  assert.equal(sitePath('/research/x/?rail'), '/research/x');
  assert.equal(sitePath('/'), '/');
  assert.equal(sitePath('https://www.example.com/x'), null);
  const entry = {
    source: '/research/x/index', draft: '/drafts/brand-visibility/research/x/index', basedOn: 'aa', generated: 'bb', prepared: '2026-11-29',
  };
  const doc = { drafts: { '/research/x': entry } };
  assert.equal(draftOf(doc, '/research/x/').page, '/research/x');
  assert.equal(draftOf(doc, '/research/y'), null);
  assert.equal(draftOf(null, '/research/x'), null);
  assert.equal(plainUrl(entry.draft), '/drafts/brand-visibility/research/x/index.plain.html');
  assert.equal(await fingerprint('<p>a\n  b</p>'), await fingerprint(' <p>a b</p> '));
  assert.notEqual(await fingerprint('<p>a</p>'), await fingerprint('<p>b</p>'));
  assert.equal((await fingerprint('x')).length, 16);
  assert.equal(draftStatus(entry, { page: 'aa', draft: 'bb' }), 'prepared');
  assert.equal(draftStatus(entry, { page: 'aa', draft: 'cc' }), 'edited');
  assert.equal(draftStatus(entry, { page: 'zz', draft: 'bb' }), 'stale');
  assert.equal(draftStatus(entry, { page: 'aa', draft: null }), 'missing');
  assert.match(draftReading('prepared', entry), /prepared on 29 Nov 2026\. Nobody has edited it yet\.$/);
  assert.match(draftReading('edited', entry), /It is theirs now/);
  assert.match(draftReading('stale', entry), /out of date/);
});

test('facts left open in a draft', () => {
  assert.deepEqual(openFacts('<p>Fell 5% [US composite, Q3 2026] and <a href="#">[URL of Q2]</a>, [US composite, Q3 2026]</p>'), ['[US composite, Q3 2026]', '[URL of Q2]']);
  assert.deepEqual(openFacts('<p>None [1] here</p>'), []);
});

test('a draft document leads back to its page, and says what it changes', () => {
  const entry = { source: '/research/x/index', draft: '/drafts/brand-visibility/research/x/index' };
  const doc = { drafts: { '/research/x': entry } };
  assert.equal(draftAt(doc, '/drafts/brand-visibility/research/x').page, '/research/x');
  assert.equal(draftAt(doc, '/drafts/brand-visibility/research/x/index.html').source, '/research/x/index');
  assert.equal(draftAt(doc, '/research/x'), null);
  assert.equal(draftAt(null, '/drafts/brand-visibility/research/x'), null);
  assert.equal(partLabel('data-table#1'), 'Data table');
  assert.equal(partLabel('claim#2'), 'Claim 2');
  assert.equal(partLabel('h2#1'), 'Heading');
  const before = [['claim#1', 'a'], ['data-table#1', 'b'], ['p#1', 'c']];
  const after = [['claim#1', 'A'], ['data-table#1', 'b'], ['p#1', 'c'], ['faq#1', 'd']];
  assert.deepEqual(draftDiff(before, after), { changed: ['Claim'], added: ['Faq'] });
  assert.deepEqual(draftDiff(before, before), { changed: [], added: [] });
  assert.equal(draftDiff(null, after), null);
});

test('Experience Workspace: the address of a document and the preview site', () => {
  const ctx = { org: 'o', site: 's', branch: 'b' };
  assert.equal(workspaceHash(ctx, '/drafts/brand-visibility/research/x/index'), '#/o/s/drafts/brand-visibility/research/x/index');
  assert.equal(workspaceHash({ org: 'o', repo: 's' }, '/a'), '#/o/s/a');
  assert.equal(workspaceHash({}, '/a'), null);
  assert.equal(previewOrigin(ctx), 'https://b--s--o.aem.page');
  assert.equal(previewOrigin({ org: 'o', site: 's' }), 'https://main--s--o.aem.page');
  assert.equal(previewOrigin({}), '');
});
