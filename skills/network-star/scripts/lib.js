/*
 * Network star: shared helpers. Pure functions over Optel bundles and the network rules, so the
 * steps and the tests use the same code.
 *
 * Counts are { v, n }: v the page views (sampled bundles × weight), n the sampled bundles behind
 * them. n decides what is too thin to quote.
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export async function loadOptel() {
  const tries = [process.env.OPTEL_CLIENT, path.join(here, '../../aem-optel/optel-client.js'), path.join(here, '../../../optel-client.js')].filter(Boolean);
  const found = tries.find((p) => fs.existsSync(p));
  if (!found) throw new Error(`optel-client.js not found (tried ${tries.join(', ')}); set OPTEL_CLIENT`);
  return import(pathToFileURL(path.resolve(found)).href);
}

export async function loadRules(file) {
  const m = await import(pathToFileURL(path.resolve(file)).href);
  return checkRules(m.default || m, file);
}

export function checkRules(rules, file = 'rules') {
  const { hub, spokes } = rules;
  if (!hub?.id || !hub?.host) throw new Error(`${file}: \`hub\` needs an id and the host Optel has data for`);
  if (!Array.isArray(spokes) || !spokes.length) throw new Error(`${file}: \`spokes\` is missing or empty`);
  const ids = new Set([hub.id]);
  spokes.forEach((s) => {
    if (!s.id || !s.label) throw new Error(`${file}: every spoke needs an id and a label`);
    if (ids.has(s.id)) throw new Error(`${file}: spoke id \`${s.id}\` is used twice`);
    ids.add(s.id);
    if (!s.host && !(s.hosts || []).length) throw new Error(`${file}: spoke \`${s.id}\` needs a host (it has Optel) or hosts (seen from the other side)`);
  });
  return {
    title: `${hub.label || hub.host} and its network`,
    minSamples: 10,
    ...rules,
    hub: { label: hub.host, doors: [], redirects: [], ...hub },
    spokes: spokes.map((s) => ({ kind: 'site', ...s, hosts: [...new Set([s.host, ...(s.hosts || [])].filter(Boolean))] })),
  };
}

/** Sites with Optel: the hub and every spoke with a host. */
export const instrumented = (rules) => [{ ...rules.hub, label: rules.hub.label }, ...rules.spokes.filter((s) => s.host)];

export function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      out[k] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[(i += 1)] : true;
    }
  }
  return out;
}

export async function* readBundles(file) {
  for await (const line of readline.createInterface({ input: fs.createReadStream(file) })) if (line) yield JSON.parse(line);
}

// ---------------------------------------------------------------------------------------------
// Step 1: tally each site's bundles, per month

/** Host of a URL, or the package of an Android app referrer (android-app://com.example.app/). */
export function hostOfUrl(u) {
  const s = String(u || '');
  const app = s.match(/^android-app:\/\/([^/?#]+)/i);
  if (app) return app[1].toLowerCase();
  try { return new URL(s.includes('://') ? s : `https://${s}`).hostname.toLowerCase(); } catch { return ''; }
}
const pathOfUrl = (u) => { try { return new URL(u).pathname; } catch { return ''; } };
const ASSET = /\.(png|jpe?g|svg|gif|webp|avif|pdf|css|js|json|xml|txt)$/i;

/** Every host that belongs to the network: the hub, its doors, every spoke host and app id. */
export function networkHosts(rules) {
  return new Set([rules.hub.host, ...rules.hub.doors, ...rules.hub.redirects, ...rules.spokes.flatMap((s) => s.hosts)].map((h) => h.toLowerCase()));
}

const bump = (obj, key, w) => { const c = (obj[key] ||= { v: 0, n: 0 }); c.v += w; c.n += 1; };
export const emptyMonth = () => ({ views: { v: 0, n: 0 }, inbound: {}, outbound: {}, section: { views: { v: 0, n: 0 }, in: { v: 0, n: 0 }, out: { v: 0, n: 0 }, pages: {}, inTargets: {}, outTargets: {} } });

/**
 * Add one bundle (one page view) of `site` to its tally.
 *   inbound[host]   page views that arrived from another network host (the enter checkpoint's source)
 *   outbound[host]  page views with a click to another network host
 *   section         the program's own pages on this site (site.section), if any: their views, clicks
 *                   from the rest of the site into them (in) and from them to the rest (out)
 */
export function tallyBundle(o, tally, site, b, net) {
  if (o.isBot(b)) return;
  const month = String(b.time || b.timeSlot || '').slice(0, 7);
  if (!month) return;
  const m = (tally[month] ||= emptyMonth());
  const w = b.weight || 1;
  const own = site.host.toLowerCase();
  const p = pathOfUrl(b.url);
  const sec = site.section ? new RegExp(site.section, 'i') : null;
  const isSec = (x) => !!(sec && x && !ASSET.test(x) && sec.test(x));
  bump(m, 'views', w);
  const here = isSec(p);
  if (here) { bump(m.section, 'views', w); bump(m.section.pages, p, w); }
  const ins = new Set(); const outs = new Set(); let cin = null; let cout = null;
  (b.events || []).forEach((e) => {
    if (e.checkpoint === 'enter') { const h = hostOfUrl(e.source); if (h && h !== own && net.has(h)) ins.add(h); }
    if (e.checkpoint === 'click' && typeof e.target === 'string' && /^https?:/.test(e.target)) {
      const h = hostOfUrl(e.target);
      if (h && h !== own && net.has(h)) outs.add(h);
      if (sec && h === own) {
        const tp = pathOfUrl(e.target);
        if (tp && tp !== p && !ASSET.test(tp)) { if (!here && isSec(tp)) cin = tp; if (here && !isSec(tp)) cout = tp; }
      }
    }
  });
  ins.forEach((h) => bump(m.inbound, h, w));
  outs.forEach((h) => bump(m.outbound, h, w));
  if (cin) { bump(m.section, 'in', w); bump(m.section.inTargets, cin, w); }
  if (cout) { bump(m.section, 'out', w); bump(m.section.outTargets, cout, w); }
}

/** Keep the top n entries of a { key: {v,n} } map. */
export const topOf = (obj, k = 25) => Object.fromEntries(Object.entries(obj).sort((a, b) => b[1].v - a[1].v).slice(0, k));

export function trimTally(tally) {
  Object.values(tally).forEach((m) => { ['pages', 'inTargets', 'outTargets'].forEach((k) => { m.section[k] = topOf(m.section[k]); }); });
  return tally;
}

// ---------------------------------------------------------------------------------------------
// Step 2: the star

const Z = () => ({ v: 0, n: 0 });
const plus = (a, b) => ({ v: a.v + (b?.v || 0), n: a.n + (b?.n || 0) });
const total = (parts) => parts.reduce((s, p) => plus(s, p.c), Z());
const sortParts = (parts) => parts.sort((a, b) => b.c.v - a.c.v).map(({ text, c, kind }) => [text, c.v, kind, c.n]);

/** Merge the months of one site's tally into one month. */
export function mergeMonths(tally, months) {
  const t = emptyMonth();
  const addMap = (into, from) => Object.entries(from || {}).forEach(([k, c]) => { into[k] = plus(into[k] || Z(), c); });
  months.forEach((mo) => {
    const m = tally?.[mo]; if (!m) return;
    t.views = plus(t.views, m.views);
    addMap(t.inbound, m.inbound); addMap(t.outbound, m.outbound);
    ['views', 'in', 'out'].forEach((k) => { t.section[k] = plus(t.section[k], m.section[k]); });
    ['pages', 'inTargets', 'outTargets'].forEach((k) => addMap(t.section[k], m.section[k]));
  });
  return t;
}

/**
 * The flows between the hub and each spoke, and between spokes. One rule, so nothing is counted
 * twice: a flow is an arrival (a page view whose referrer is the other side) where the
 * destination has Optel, and a click at the source only where it has none.
 * @param T  { siteId: merged month } for every instrumented site
 */
export function computeStar(rules, T) {
  const { hub } = rules;
  const H = T[hub.id] || emptyMonth();
  const hubHosts = [hub.host, ...hub.doors];
  const redirects = new Set(hub.redirects);
  const at = (t, k, h) => t?.[k]?.[h];

  const links = rules.spokes.map((s) => {
    const S = s.host ? T[s.id] : null;
    const to = []; const from = [];
    // spoke → hub: arrivals on the hub from any of the spoke's hosts
    s.hosts.forEach((h) => { const c = at(H, 'inbound', h); if (c) to.push({ text: `${h} → ${hub.host}`, c, kind: 'arrival' }); });
    if (S) {
      // spoke → hub: clicks to hub doors without Optel (sign-in, activation). A door that redirects to
      // the hub is already an arrival there: the page that was clicked stays the referrer.
      hub.doors.filter((h) => !redirects.has(h)).forEach((h) => { const c = at(S, 'outbound', h); if (c) to.push({ text: `${s.host} → ${h}`, c, kind: 'click' }); });
      // hub → spoke: arrivals on the spoke from any hub host
      hubHosts.forEach((h) => { const c = at(S, 'inbound', h); if (c) from.push({ text: `${h} → ${s.host}`, c, kind: 'arrival' }); });
      // hub → spoke hosts without Optel (a second domain of the spoke)
      s.hosts.filter((h) => h !== s.host).forEach((h) => { const c = at(H, 'outbound', h); if (c) from.push({ text: `${hub.host} → ${h}`, c, kind: 'click' }); });
    } else {
      s.hosts.forEach((h) => { const c = at(H, 'outbound', h); if (c) from.push({ text: `${hub.host} → ${h}`, c, kind: 'click' }); });
    }
    const sec = S && s.section ? S.section : null;
    const toHub = total(to); const fromHub = total(from);
    return {
      id: s.id, label: s.label, kind: s.kind, site: s.host || null,
      views: S ? S.views.v : null,
      toHub: toHub.v, toHubN: toHub.n, fromHub: fromHub.v, fromHubN: fromHub.n,
      toHubParts: sortParts(to), fromHubParts: sortParts(from),
      insideIn: sec ? sec.in.v : 0, insideInN: sec ? sec.in.n : 0,
      insideOut: sec ? sec.out.v : 0, insideOutN: sec ? sec.out.n : 0,
      insideInParts: sec ? Object.entries(topOf(sec.inTargets, 6)).map(([p, c]) => [p, c.v, 'click', c.n]) : [],
      insideOutParts: sec ? Object.entries(topOf(sec.outTargets, 6)).map(([p, c]) => [p, c.v, 'click', c.n]) : [],
      sectionViews: sec ? sec.views.v : 0,
      sectionPages: sec ? Object.entries(topOf(sec.pages, 10)).map(([p, c]) => [p, c.v]) : [],
    };
  });

  // between spokes: the same rule
  const pairs = [];
  rules.spokes.forEach((a) => rules.spokes.forEach((b) => {
    if (a === b) return;
    const A = a.host ? T[a.id] : null; const B = b.host ? T[b.id] : null;
    const parts = [];
    if (B) {
      a.hosts.forEach((h) => { const c = at(B, 'inbound', h); if (c) parts.push({ text: `${h} → ${b.host}`, c, kind: 'arrival' }); });
      if (A) b.hosts.filter((h) => h !== b.host).forEach((h) => { const c = at(A, 'outbound', h); if (c) parts.push({ text: `${a.host} → ${h}`, c, kind: 'click' }); });
    } else if (A) {
      b.hosts.forEach((h) => { const c = at(A, 'outbound', h); if (c) parts.push({ text: `${a.host} → ${h}`, c, kind: 'click' }); });
    }
    if (parts.length) {
      const t = total(parts);
      pairs.push({ from: a.id, to: b.id, fromLabel: a.label, toLabel: b.label, v: t.v, n: t.n, parts: sortParts(parts) });
    }
  }));
  pairs.sort((x, y) => y.v - x.v);

  // where the program is viewed: its own site, and its pages inside the brand sites
  const hubParts = [[hub.label, H.views.v], ...links.filter((l) => l.sectionViews).map((l) => [`On ${l.label}`, l.sectionViews])];
  // what moves between the hub and its own doors (sign-in and the like)
  const doors = hub.doors.map((h) => [h, at(H, 'inbound', h)?.v || 0]).filter(([, v]) => v).sort((x, y) => y[1] - x[1]);
  return { links, pairs, hubParts, doors };
}

/** The whole picture: totals, per-month series and the data the page draws. */
export function buildNetwork(rules, flows) {
  const months = [...new Set(Object.values(flows.sites).flatMap((s) => Object.keys(s.months || {})))].sort();
  const T = (ms) => Object.fromEntries(Object.entries(flows.sites).map(([id, s]) => [id, mergeMonths(s.months, ms)]));
  const all = computeStar(rules, T(months));
  const name = (m) => new Date(`${m}-01T00:00:00Z`).toLocaleString('en', { month: 'short', timeZone: 'UTC' });
  const series = months.map((m) => ({ m, label: name(m), ...computeStar(rules, T([m])) }));
  all.links.forEach((l, i) => {
    l.monthly = series.map((x) => ({ m: x.label, out: x.links[i].fromHub + x.links[i].insideOut, in: x.links[i].toHub + x.links[i].insideIn }));
  });
  const monthly = series.map((x) => ({
    m: x.label,
    out: x.links.reduce((s, l) => s + l.fromHub, 0), in: x.links.reduce((s, l) => s + l.toHub, 0),
    insideOut: x.links.reduce((s, l) => s + l.insideOut, 0), insideIn: x.links.reduce((s, l) => s + l.insideIn, 0),
    between: x.pairs.reduce((s, p) => s + p.v, 0), hubViews: x.hubParts[0][1],
  }));
  const period = months.length ? (months.length === 1 ? `${name(months[0])} ${months[0].slice(0, 4)}` : `${name(months[0])}–${name(months.at(-1))} ${months.at(-1).slice(0, 4)}`) : '';
  return {
    title: rules.title,
    hub: { id: rules.hub.id, label: rules.hub.label, host: rules.hub.host },
    period, months, minSamples: rules.minSamples, fake: !!flows.fake,
    ...all, monthly,
    totals: {
      out: all.links.reduce((s, l) => s + l.fromHub, 0), in: all.links.reduce((s, l) => s + l.toHub, 0),
      insideOut: all.links.reduce((s, l) => s + l.insideOut, 0), insideIn: all.links.reduce((s, l) => s + l.insideIn, 0),
      between: all.pairs.reduce((s, p) => s + p.v, 0),
    },
  };
}
