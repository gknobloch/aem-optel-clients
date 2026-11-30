// Brand visibility rail: pure logic (no DOM), so it runs under node --test.
// The per-page index (/brand-visibility/pages.json) is written by the skill run (pages-data.js).
// A page holds only what was measured; what the run could not read is null.
import { choiceOf, CHOICE_LABEL, compact } from '../model.js';

// "https://www.example.com/en/a/b.html?x#y" and "www.example.com/en/a/b/" → "example.com/en/a/b"
export function pageKey(url) {
  const m = /^(?:https?:\/\/)?([^/?#]+)([^?#]*)/i.exec(String(url || '').trim());
  if (!m) return '';
  const host = m[1].toLowerCase().replace(/^www\./, '');
  const p = m[2].toLowerCase().replace(/\.html?$/, '').replace(/\/+$/, '');
  return `${host}${p || '/'}`;
}

// The index leaves out what follows from the key and what is null or empty
const full = (key, p) => (p ? {
  url: `https://www.${key}`,
  site: key.split('/')[0],
  type: null,
  topics: [],
  visits: null,
  ai: null,
  sources: null,
  suggestions: [],
  citations: null,
  coCited: null,
  changes: [],
  notCited: null,
  ...p,
} : null);

// The index (pages.json) names one file of pages per site
export function fileOf(doc, key) {
  return (key && doc?.files?.[key.split('/')[0]]) || null;
}

// A path of the demo site ("/research/x") stands for a real page; a URL or a key is taken as is.
// returns { key, page, demo } with page null when the index has nothing for it
export function resolvePage(doc, ref) {
  const r = String(ref || '').trim();
  if (!r) return { key: null, page: null, demo: false };
  const pages = doc?.pages || {};
  if (r.startsWith('/')) {
    const key = doc?.demo?.[r.replace(/\.html?$/, '').replace(/\/+$/, '') || '/'] || null;
    return { key, page: full(key, key && pages[key]), demo: !!key };
  }
  const key = pageKey(r);
  return { key, page: full(key, pages[key]), demo: false };
}

// unknown: nothing in the index. excluded: the owner said it is not meant for AI answers.
// cited / notCited: citations were read. measured: only visits and topics were.
export function railState(page, excluded) {
  if (excluded) return 'excluded';
  if (!page) return 'unknown';
  if (!page.citations) return 'measured';
  return (page.citations.counts || []).some((n) => n > 0) ? 'cited' : 'notCited';
}

const BY = {
  landing: 'visitors land here for it',
  suggestion: 'a change is suggested here',
  set: 'set by hand for the demo',
};

// The topics a page feeds, most asked first: the job the topic has in the plan and why, the
// team's choice, whether the firm names it as a growth area, and its standing in the answers
export function topicsOf(page, themes, saved, meta) {
  return (page?.topics || []).map((t) => {
    const theme = (themes || []).find((x) => x.id === t.id);
    if (!theme) return null;
    const st = theme.standing || {};
    return {
      id: theme.id,
      label: theme.label,
      job: theme.job,
      choice: CHOICE_LABEL[choiceOf(theme, saved)],
      jobText: meta?.jobRule?.[theme.job] || '',
      growth: theme.strategy?.named ? theme.strategy.text : '',
      share: st.share ?? null,
      prompts: theme.potential?.prompts || 0,
      how: (t.by || []).map((b) => BY[b]).filter(Boolean).join(', '),
      leaders: (st.leaders || []).slice(0, 3),
      mentions: st.mentions ?? null,
      citations: t.citations ?? null,
    };
  }).filter(Boolean).sort((a, b) => b.prompts - a.prompts);
}

// The suggested changes of a page, each with its theme
export function suggestionsOf(page, themes) {
  const ids = new Set(page?.suggestions || []);
  return (themes || []).flatMap((theme) => (theme.suggestions || [])
    .filter((s) => ids.has(s.id)).map((s) => ({ theme, s })));
}

// Where the page's visits come from, side by side: Google (search and its AI answers cannot be
// told apart), ChatGPT and everything else. A source is [visits, % engaged, sampled visits];
// the engaged share is only given from MIN_SAMPLE sampled visits on.
export const MIN_SAMPLE = 10;
const SOURCE_LABEL = { google: 'Google', chatgpt: 'ChatGPT', other: 'Others' };
export function sourceFacts(page) {
  if (!page?.sources) return null;
  return Object.entries(SOURCE_LABEL).map(([id, label]) => {
    const [visits, engaged, n] = page.sources[id] || [0, null, 0];
    return {
      id, label, visits, engaged: n >= MIN_SAMPLE ? engaged : null, few: n > 0 && n < MIN_SAMPLE,
    };
  });
}

// "Feeds Talent and workforce · 200 visits from ChatGPT": the line the phone sheet shows closed
export function peekLine(state, page, topics) {
  if (state === 'unknown') return 'No data for this page';
  if (state === 'excluded') return 'Not meant for AI answers';
  const parts = [];
  if (topics[0]) parts.push(`Feeds ${topics[0].label}`);
  const chatgpt = page.sources?.chatgpt?.[0];
  if (chatgpt) parts.push(`${compact(chatgpt)} visits from ChatGPT`);
  else if (page.visits != null) parts.push(`${compact(page.visits)} visits`);
  return parts.join(' · ') || 'Brand Visibility Advisor';
}

// The chat prompt for a page without a suggested change. The person sends it; nothing changes
// without them.
export function ideaPrompt(page, topics, meta = {}) {
  const brand = meta.brand || 'the brand';
  const lines = topics.map((t) => `- ${t.label} (${t.job}): ${compact(t.prompts)} prompts a month`
    + `${t.share != null ? `, ${brand} named in ${t.share}% of brand mentions` : ''}`
    + `${t.leaders.length ? `, named most: ${t.leaders.map(([n]) => n).join(', ')}` : ''}.`);
  return [
    `Draft a version of this page that an AI answer could cite: ${page.url}`,
    lines.length ? `Topics it could feed:\n${lines.join('\n')}` : null,
    'Read the live page first. Open with the question a person asks and answer it in the first sentence. Put the facts on the page as text, with their date and source. Name the expert. End with one next step.',
    'Show the new H1, the first screen and any table as text I can paste, and say what you left out.',
  ].filter(Boolean).join('\n\n');
}

// Pages the owner marked "not meant for AI answers", kept in this browser for now
export const EXCLUDED_KEY = 'bv-rail-excluded';
export function excludedDoc(doc, key, on) {
  const pages = (doc?.pages || []).filter((k) => k !== key);
  if (on) pages.push(key);
  return { pages };
}
export const isExcluded = (doc, key) => !!key && (doc?.pages || []).includes(key);

// "example.com/insights/people-strategy/future-of-work/talent-trends"
// → "example.com/insights/…/talent-trends"
export function shortKey(key) {
  const parts = String(key || '').split('/').filter(Boolean);
  return parts.length > 3 ? `${parts[0]}/${parts[1]}/…/${parts[parts.length - 1]}` : parts.join('/');
}

// "2026-11-26" → "26 Nov 2026"
export function dateLabel(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return m ? `${Number(m[3])} ${mon[m[2] - 1]} ${m[1]}` : iso || '';
}

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
export const count = (n) => WORDS[n] || String(n);
const listed = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0] || '');

// Sources of several pages as one: visits and sampled visits add up, the engaged share is
// weighted by visits
function addSources(rows) {
  const tot = {};
  rows.forEach((s) => Object.entries(s || {}).forEach(([k, [v, e, n]]) => {
    const t = tot[k] || (tot[k] = [0, 0, 0]);
    t[0] += v;
    t[1] += (v * (e || 0)) / 100;
    t[2] += n;
  }));
  return Object.fromEntries(Object.entries(tot)
    .map(([k, [v, e, n]]) => [k, [v, v ? Math.round((100 * e) / v) : null, n]]));
}

// The share of all visits of a page that engaged, from MIN_SAMPLE sampled visits on
export function engagedShare(page) {
  if (!page?.sources) return null;
  const all = Object.values(page.sources).reduce((t, [v, e, n]) => [
    t[0] + v, t[1] + (v * (e || 0)) / 100, t[2] + n], [0, 0, 0]);
  return all[2] >= MIN_SAMPLE && all[0] ? Math.round((100 * all[1]) / all[0]) : null;
}

export const changesReading = (n) => (n
  ? `${count(n)} change${n === 1 ? ' is' : 's are'} suggested here.`
  : 'Nothing is suggested for this page yet.');

// For the page owner: what the read says about the page, in one or two sentences
export function pageReading(page, changes) {
  const first = changesReading(changes);
  if (!page?.visits) return `${first} No visits landed on it in the window, or too few to be sampled.`;
  const e = engagedShare(page);
  return `${first} ${compact(page.visits)} visits landed on the page${
    e != null ? `, and ${e}% of them did something on it` : ''}.`;
}

// How people arrive on a topic: the sources of every page of the index that feeds it
export function topicArrivals(pages, id) {
  const rows = Object.entries(pages || {})
    .filter(([, p]) => p.sources && (p.topics || []).some((t) => t.id === id));
  if (!rows.length) return null;
  const sources = addSources(rows.map(([, p]) => p.sources));
  return {
    facts: sourceFacts({ sources }),
    pages: rows.length,
    sites: new Set(rows.map(([k]) => k.split('/')[0])).size,
    visits: Object.values(sources).reduce((sum, [v]) => sum + v, 0),
  };
}

// "Visitors from Google engage 3.5 times as often as the rest, …": only said when it is so
export function arrivalReading(facts) {
  const rest = (facts || []).find((f) => f.id === 'other')?.engaged;
  if (!rest) return '';
  const more = facts.filter((f) => f.id !== 'other' && f.engaged != null && f.engaged >= 1.5 * rest)
    .map((f) => `visitors from ${f.label} ${(f.engaged / rest).toFixed(1).replace(/\.0$/, '')} times`);
  if (!more.length) return '';
  const [a, ...b] = more;
  return `${a.replace(/^v/, 'V').replace(/ (\S+ times)$/, ' engage $1')} as often as the rest${
    b.length ? `, ${b.join(', ')}` : ''}.`;
}

// Who is named in the answers of a topic, most named first: the leaders, the brand, the peer
export function namedIn(theme, meta = {}) {
  const st = theme?.standing || {};
  const rows = (st.leaders || []).map(([name, mentions]) => ({ name, mentions }));
  if (st.mentions != null) rows.push({ name: meta.brand || 'The brand', mentions: st.mentions, own: true });
  if (st.peer?.mentions != null && !rows.some((r) => r.name === st.peer.name)) {
    rows.push({ name: `${st.peer.name}${meta.labels?.peer ? `, the ${meta.labels.peer}` : ''}`, mentions: st.peer.mentions });
  }
  return rows.sort((a, b) => b.mentions - a.mentions);
}

// The changes waiting on a topic, each with what its page gets: the visits, and the source
// with the most visits whose engaged share can be said
export function waitingOf(theme, pages, hereKey) {
  return (theme?.suggestions || []).map((s) => {
    const key = pageKey(s.page);
    const page = pages?.[key];
    const best = (sourceFacts(page) || []).filter((f) => f.id !== 'other' && f.engaged != null)
      .sort((a, b) => b.visits - a.visits)[0];
    let detail = 'too few visits to say';
    if (page?.visits) {
      detail = `${compact(page.visits)} visits${
        best ? `, ${compact(best.visits)} from ${best.label} at ${best.engaged}% engaged` : ''}`;
    }
    return {
      id: s.id, title: s.title, url: s.page, key, here: key === hereKey, detail,
    };
  });
}

// For the topic owner: where the brand stands in the answers and what is waiting
export function topicReading(topic, theme, meta = {}) {
  const brand = meta.brand || 'The brand';
  const st = theme?.standing || {};
  const ahead = (st.leaders || [])
    .filter(([, n]) => st.mentions == null || n > st.mentions).map(([n]) => n);
  let first = `How often ${brand} is named in the answers was not read.`;
  if (st.share != null) {
    first = `${brand} is named in ${st.share}% of brand mentions${
      ahead.length ? `, behind ${listed(ahead)}` : ', more than any other name'}.`;
  }
  const n = (theme?.suggestions || []).length;
  if (!n) return `${first} No change is suggested for the topic.`;
  const waiting = `${count(n)} change${n === 1 ? ' is' : 's are'} waiting`;
  if (topic.choice === 'Focus') return `${first} The topic is on Focus: ${waiting.toLowerCase()}.`;
  if (topic.choice === 'Skip') return `${first} The topic is skipped, so ${waiting.toLowerCase()} without an owner.`;
  return `${first} ${waiting}, and the topic is not on Focus yet.`;
}

// Visits a page was found for: from Google (search and its AI answers) and from ChatGPT
export const foundVisits = (page) => (page?.sources?.google?.[0] || 0)
  + (page?.sources?.chatgpt?.[0] || 0);

const ordinal = (n) => {
  const t = n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th';
  return `${n}${t}`;
};

// Where a page stands among the pages of the index that feed a topic. They are ranked by the
// visits they were found for, not by all visits: the most visited pages of a topic are often
// campaign landings nobody searched for. Returns the first `top` pages and the page itself.
export function standingOf(pages, theme, hereKey, top = 5) {
  const waiting = new Set((theme?.suggestions || []).map((s) => pageKey(s.page)));
  const all = Object.entries(pages || {})
    .filter(([, p]) => p.visits && (p.topics || []).some((t) => t.id === theme?.id))
    .map(([key, p]) => ({
      key,
      found: foundVisits(p),
      visits: p.visits,
      here: key === hereKey,
      waiting: waiting.has(key),
    }))
    .sort((a, b) => b.found - a.found || b.visits - a.visits)
    .map((r, i) => ({ ...r, rank: r.found ? i + 1 : null }));
  if (!all.length) return null;
  const here = all.find((r) => r.here) || null;
  const found = all.reduce((sum, r) => sum + r.found, 0);
  return {
    count: all.length,
    found,
    here,
    share: here?.found && found ? Math.round((100 * here.found) / found) : null,
    rows: all.filter((r, i) => (i < top && r.found) || r.here),
  };
}

// "This page is 4th of the 53 most visited pages of the topic for visits from Google and …"
export function standingReading(st) {
  if (!st) return 'No page of the topic had sampled visits in the window.';
  const among = `the ${st.count} most visited pages of the topic`;
  if (!st.here) return `This page is not among ${among}.`;
  if (!st.here.rank) return `This page is among ${among}, but no sampled visit from Google or ChatGPT landed on it.`;
  return `This page is ${ordinal(st.here.rank)} of ${among} for visits from Google and ChatGPT${
    st.share ? `, with ${st.share}% of them` : ''}.`;
}

// The site that carries a topic: the one with the most of its visits
export function carrierOf(theme) {
  const by = Object.entries(theme?.potential?.bySite || {}).sort((a, b) => b[1] - a[1]);
  const total = by.reduce((sum, [, n]) => sum + n, 0);
  if (!total) return null;
  return {
    site: by[0][0], visits: by[0][1], total, share: Math.round((100 * by[0][1]) / total),
  };
}

// The page open in Experience Workspace, as the site path the rail looks up:
// "/research/x/index.html" → "/research/x", "/index" → "/"
export function workspacePath(context) {
  const p = String(context?.path || '/').replace(/\.html?$/, '').replace(/\/index$/, '');
  return p.startsWith('/') ? p : `/${p}`;
}

// Drafts. A draft is a copy of a page with its suggested changes applied, kept in the content
// store at /drafts/brand-visibility/<the page's own path>. drafts.json lists them:
//   { meta: { edit }, drafts: { "/research/x": { source, draft, changes, basedOn, generated,
//     prepared, note } } }
// source and draft are document paths without extension ("/research/x/index").

// "/research/x/", "/research/x/index.html" → "/research/x"; a full URL has no draft
export function sitePath(ref) {
  const r = String(ref || '');
  if (!r.startsWith('/')) return null;
  return r.replace(/[?#].*$/, '').replace(/\.html?$/, '').replace(/\/index$/, '').replace(/\/+$/, '') || '/';
}

export function draftOf(doc, ref) {
  const page = sitePath(ref);
  const entry = page && doc?.drafts?.[page];
  return entry?.draft && entry?.source ? { page, ...entry } : null;
}

export const plainUrl = (docPath) => `${docPath}.plain.html`;

// what a document says, whatever its line breaks: the first 16 hex digits of its SHA-256
export async function fingerprint(text) {
  const norm = String(text).replace(/\s+/g, ' ').trim();
  const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(norm));
  return [...new Uint8Array(sum)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// prints: { page, draft } as they are now; the entry holds them as they were when it was made.
// A draft a person edited is theirs; a draft of a page that changed since is out of date.
export function draftStatus(entry, prints) {
  if (!prints?.draft) return 'missing';
  if (prints.draft !== entry.generated) return 'edited';
  if (prints.page !== entry.basedOn) return 'stale';
  return 'prepared';
}

// facts the page does not have are left open in the draft as "[what is missing]"
export function openFacts(html) {
  const text = String(html || '').replace(/<[^>]+>/g, ' ');
  return [...new Set(text.match(/\[[^\][]{3,80}\]/g) || [])];
}

export function draftReading(status, entry) {
  const on = entry?.prepared ? ` on ${dateLabel(entry.prepared)}` : '';
  if (status === 'edited') return `A draft was prepared${on} and a person has edited it since. It is theirs now: it is not regenerated.`;
  if (status === 'stale') return `A draft was prepared${on}, but the page has changed since. The draft is out of date.`;
  if (status === 'missing') return 'A draft is listed for this page, but the document is not there.';
  return `A draft of this page was prepared${on}. Nobody has edited it yet.`;
}

// The draft a document is: "/drafts/brand-visibility/research/x/index" → the entry of
// "/research/x". The Advisor opened on a draft is about the page the draft is of.
export function draftAt(doc, ref) {
  const at = sitePath(ref);
  if (!at) return null;
  const hit = Object.entries(doc?.drafts || {})
    .find(([, e]) => e?.source && e?.draft && sitePath(e.draft) === at);
  return hit ? { page: hit[0], ...hit[1] } : null;
}

// What a draft changes. A part is [key, what it says]: a block or a piece of default content
// with its number in the document ("claim#1", "h2#2"). → { changed, added } as labels.
const PART_LABEL = {
  h1: 'Heading', h2: 'Heading', h3: 'Heading', h4: 'Heading', p: 'Text', ul: 'List', ol: 'List',
};
export function partLabel(key) {
  const [name, n] = String(key).split('#');
  const label = PART_LABEL[name] || `${name[0].toUpperCase()}${name.slice(1).replace(/-/g, ' ')}`;
  return Number(n) > 1 ? `${label} ${n}` : label;
}
export function draftDiff(before, after) {
  if (!before || !after) return null;
  const was = new Map(before);
  const out = { changed: [], added: [] };
  after.forEach(([key, says]) => {
    if (was.get(key) === says) return;
    out[was.has(key) ? 'changed' : 'added'].push(partLabel(key));
  });
  return out;
}

// Experience Workspace: the address of a document in it, and the preview site beside it
const orgSite = (ctx) => [ctx?.org || ctx?.owner, ctx?.site || ctx?.repo];
export function workspaceHash(ctx, docPath) {
  const [org, site] = orgSite(ctx);
  return org && site && String(docPath || '').startsWith('/') ? `#/${org}/${site}${docPath}` : null;
}
export function previewOrigin(ctx) {
  const [org, site] = orgSite(ctx);
  return org && site ? `https://${ctx.branch || 'main'}--${site}--${org}.aem.page` : '';
}
