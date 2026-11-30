#!/usr/bin/env node
// The per-page index of the Brand visibility rail, from what the run measured per page.
//
//   node scripts/pages-data.js --panel out/brand-visibility.json --visits visits-by-site.json \
//     --sites main=www.example.com,careers=careers.example.com [--chosen optel-chosen.json] \
//     [--sources page-sources.json] [--demo demo-pages.json] --out out/
//   → out/pages.json (meta, demo pages, the file of each site) and out/pages-<site>.json
//
// brand-visibility.json  from panel-data.js: the themes and the suggested page of each change
// visits                 read 1 with the top landing pages per site and theme:
//                        { siteId: { themes: { themeId: { top: [[path, visits], …] } } } }
// optel-chosen.json      optional, AI visits per page: { siteId: { topAiPages: [{ url, pt, ai, active, engaged }] } }
// page-sources.json     optional, from page-sources.js: visits per page from Google, ChatGPT and the
//                        rest, each [visits, engaged, sampled]; it also gives every page its visits
// demo-pages.json        optional, pages of a demo site that stand for a real page:
//                        { "/research/x": { "url": "https://www.example.com/…", "topics": ["health"] } }
//
// A page gets only what was measured. Citations per page, pages cited for the same questions and
// content checks are null, with the reason in meta.missing: the rail then says "not measured".
// The output goes beside the panel's data file, previewed and never published.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// "https://www.example.com/en/a/b.html?x#y" and "www.example.com/en/a/b/" → "example.com/en/a/b"
export function pageKey(url) {
  const m = /^(?:https?:\/\/)?([^/?#]+)([^?#]*)/i.exec(String(url || '').trim());
  if (!m) return '';
  const host = m[1].toLowerCase().replace(/^www\./, '');
  const p = m[2].toLowerCase().replace(/\.html?$/, '').replace(/\/+$/, '');
  return `${host}${p || '/'}`;
}

const MISSING = {
  citations: 'Citations by page are not available: no URL-level citation source is connected.',
  coCited: 'Pages cited for the same questions need citations by prompt, which this run does not have.',
  checks: 'Content checks of the page were not part of this run.',
};

// The content store takes JSON up to 100 KB, so a page is written without what the rail can
// fill in: site and url when they follow from the key, and every field that is null or empty.
export function slim(key, p) {
  const out = {};
  Object.entries(p).forEach(([k, v]) => {
    if (v == null || (Array.isArray(v) && !v.length)) return;
    if (k === 'site' || (k === 'url' && v === `https://www.${key}`)) return;
    out[k] = k === 'topics' ? v.map(({ citations, ...t }) => (citations == null ? t : { ...t, citations })) : v;
  });
  return out;
}

// returns { data, problems }
export function pagesData({
  panel, visits = {}, chosen = {}, sites = {}, demo = {}, sources = null,
}) {
  const problems = [];
  const pages = {};
  const themeIds = new Set(panel.themes.map((t) => t.id));
  const page = (key, url) => {
    if (!pages[key]) {
      pages[key] = {
        url: url || `https://www.${key}`,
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
      };
    } else if (url && /^https?:/.test(url)) pages[key].url = url;
    return pages[key];
  };
  const feed = (p, id, by) => {
    const t = p.topics.find((x) => x.id === id);
    if (!t) p.topics.push({ id, by: [by], citations: null });
    else if (!t.by.includes(by)) t.by.push(by);
  };
  const hostOf = (id) => {
    if (!sites[id]) { problems.push(`site "${id}": no host in --sites, its pages are left out`); return null; }
    return sites[id];
  };

  // the suggested changes: one page each
  panel.themes.forEach((t) => (t.suggestions || []).forEach((s) => {
    const p = page(pageKey(s.page), s.page);
    feed(p, t.id, 'suggestion');
    p.suggestions.push(s.id);
  }));

  // read 1: the most visited landing pages of each theme, per site
  Object.entries(visits).forEach(([siteId, S]) => {
    if (!S?.themes) return;
    const host = hostOf(siteId);
    if (!host) return;
    Object.entries(S.themes).forEach(([themeId, T]) => {
      if (!themeIds.has(themeId)) return;
      (T.top || []).forEach(([pth, n]) => {
        const p = page(pageKey(`${host}${pth}`));
        feed(p, themeId, 'landing');
        p.visits = (p.visits || 0) + n;
      });
    });
  });

  // AI visits and what the AI visitor did, for the pages AI visitors land on most
  Object.values(chosen).forEach((S) => (S?.topAiPages || []).forEach((r) => {
    const p = page(pageKey(r.url));
    p.type = r.pt || p.type;
    p.ai = { visits: r.ai, active: r.active ?? null, engaged: r.engaged ?? null };
  }));

  // demo pages: each stands for a real page; a topic set by hand is marked so
  const demoMap = {};
  Object.entries(demo).forEach(([pth, d]) => {
    if (!d?.url) { problems.push(`demo ${pth}: url is required`); return; }
    const key = pageKey(d.url);
    const p = page(key, d.url);
    (d.topics || []).forEach((id) => {
      if (!themeIds.has(id)) problems.push(`demo ${pth}: no such theme "${id}"`);
      else if (!p.topics.some((t) => t.id === id)) feed(p, id, 'set');
    });
    demoMap[pth.replace(/\/+$/, '') || '/'] = key;
  });

  // where the visits of each page come from: [visits, % engaged, sampled] per source
  if (sources) {
    Object.entries(pages).forEach(([key, p]) => {
      const row = sources[key];
      if (!row) return;
      p.sources = Object.fromEntries(Object.entries(row).filter(([, v]) => v[2])
        .map(([k, [w, e, n]]) => [k, [w, Math.round((100 * e) / w), n]]));
      p.visits = Object.values(row).reduce((sum, v) => sum + v[0], 0);
    });
  }

  const data = {
    meta: {
      brand: panel.meta?.brand || '',
      asOf: panel.meta?.asOf || '',
      window: panel.meta?.window || '',
      missing: MISSING,
    },
    demo: demoMap,
    files: {},
  };
  // one file per site: the content store takes JSON up to 100 KB
  const bySite = {};
  Object.entries(pages).sort(([a], [b]) => a.localeCompare(b)).forEach(([k, p]) => {
    (bySite[p.site] ||= {})[k] = slim(k, p);
  });
  Object.keys(bySite).forEach((site) => { data.files[site] = `pages-${site.replace(/[^a-z0-9]+/g, "-")}.json`; });
  return { data, bySite, problems };
}

const args = (argv) => {
  const o = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      o[k] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[(i += 1)] : true;
    }
  }
  return o;
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = args(process.argv.slice(2));
  if (!a.panel || !a.out) {
    console.error('usage: pages-data.js --panel brand-visibility.json [--visits visits-by-site.json'
      + ' --sites id=host,…] [--chosen optel-chosen.json] [--sources page-sources.json] [--demo demo-pages.json] --out <dir>');
    process.exit(2);
  }
  const read = (f) => (f ? JSON.parse(fs.readFileSync(f, 'utf8')) : {});
  const sites = Object.fromEntries(String(a.sites || '').split(',').filter(Boolean).map((s) => s.split('=')));
  const { data, bySite, problems } = pagesData({
    panel: read(a.panel), visits: read(a.visits), chosen: read(a.chosen), demo: read(a.demo), sites,
    sources: a.sources ? read(a.sources) : null,
  });
  problems.forEach((p) => console.error(`! ${p}`));
  fs.mkdirSync(a.out, { recursive: true });
  const write = (name, obj) => {
    const text = `${JSON.stringify(obj)}\n`;
    if (text.length > 100 * 1024) console.error(`! ${name}: ${(text.length / 1024).toFixed(0)} KB, the content store refuses JSON over 100 KB`);
    fs.writeFileSync(path.join(a.out, name), text);
    console.error(`${path.join(a.out, name)}: ${(text.length / 1024).toFixed(0)} KB`);
  };
  write('pages.json', data);
  Object.entries(bySite).forEach(([site, pages]) => write(data.files[site], { pages }));
  const all = Object.values(bySite).flatMap((x) => Object.values(x));
  console.error(`${all.length} pages, ${all.filter((p) => p.visits != null).length} with visits, `
    + `${all.filter((p) => p.ai).length} with AI visits, ${all.filter((p) => p.suggestions?.length).length} with a suggested change, `
    + `${Object.keys(data.demo).length} demo pages`);
}
