/*
 * size.js as a function, for Node and the browser (the Cohorts panel sizes synthetic data
 * itself): which share of views each rule would take, what they do today, the Sankey flows.
 * `o` is optel-client.js, `rules` the site's cohort rules, `all` the homepage bundles,
 * `site` (optional) the whole site's bundles for `secondOrder`.
 */
import { labelFor } from '../engine/ew-panel/model.js';
import {
  ruleOf, goalHit, entryOf, ENTRY_LABELS, signalOf, clicks, assumesFirstVisit, cohortViews, agentRuleIds,
} from './core.js';

export function sizeCohorts(o, rules, all, { path = '/', label, site } = {}) {
  // the homepage is not always '/' ('/' may redirect to '/en/home.html'); --path takes a comma list
  // for one rule set over several paths (e.g. two locales with the same audience)
  const pagePath = path || '/';
  const pathList = String(pagePath).split(',').map((p) => p.trim()).filter(Boolean);
  const paths = new Set(pathList.map((p) => o.normalizePath(p)));
  // what views print after the domain: --label, else the path or "first +N more"
  const pathShown = label || labelFor(pathList);
  const agentRules = agentRuleIds(rules);
  const views = cohortViews(o, all, (b) => agentRules.has(ruleOf(o, rules, b).rule)).filter((b) => paths.has(o.pathOf(b)));
  const total = o.weightOf(views);
  if (!views.length) throw new Error(`no human views of ${pathShown}`);

  const rows = views.map((b) => {
    const m = ruleOf(o, rules, b);
    return {
      b, entry: entryOf(o, rules, b), device: o.device(b) === 'mobile' ? 'mobile' : 'desktop', rule: m.rule || 'none', experience: m.experience,
    };
  });

  const ruleList = [...(rules.rules || []), { id: 'none', label: 'No rule matched', experience: 'default' }];
  const expLabels = { default: { label: 'Original homepage', sub: 'Unchanged: the same page as the holdout' }, ...(rules.experiences || {}) };

  // links per stage, keyed source|target|signal, remembering which rules flow through
  const linkMap = new Map();
  const add = (s, t, sig, w, rule) => {
    const k = `${s}|${t}|${sig}`;
    if (!linkMap.has(k)) linkMap.set(k, { s, t, signal: sig, views: 0, rules: new Set() });
    const l = linkMap.get(k); l.views += w; l.rules.add(rule);
  };
  rows.forEach((r) => {
    const sig = signalOf((rules.rules || []).find((x) => x.id === r.rule));
    const w = r.b.weight || 0;
    add(`e:${r.entry}`, `d:${r.device}`, sig, w, r.rule);
    add(`d:${r.device}`, `r:${r.rule}`, sig, w, r.rule);
    add(`r:${r.rule}`, `x:${r.experience}`, sig, w, r.rule);
  });

  const share = (w) => (total ? w / total : 0);
  const sum = (pred) => o.weightOf(rows.filter(pred).map((r) => r.b));
  const entryIds = [...new Set(rows.map((r) => r.entry))].sort((a, b) => sum((r) => r.entry === b) - sum((r) => r.entry === a));
  const sourceLabel = (id) => (rules.sources || []).find((s) => s.id === id)?.label || ENTRY_LABELS[id] || id;

  const columns = [
    { head: 'Entry source', nodes: entryIds.map((id) => ({ id: `e:${id}`, label: sourceLabel(id), views: sum((r) => r.entry === id) })) },
    { head: 'Device', nodes: ['desktop', 'mobile'].map((id) => ({ id: `d:${id}`, label: id === 'mobile' ? 'Mobile' : 'Desktop', views: sum((r) => r.device === id) })).filter((n) => n.views) },
    {
      head: 'Rule that fires · first match wins',
      nodes: ruleList.map((r, i) => ({
        id: `r:${r.id}`, label: r.id === 'none' ? 'No rule matched' : `${i + 1} · ${r.label || r.id}`, sub: r.id === 'none' ? 'Original page' : r.sub || '', signal: signalOf(r.id === 'none' ? null : r), views: sum((x) => x.rule === r.id),
      })).filter((n) => n.views),
    },
    {
      head: 'Homepage experience',
      nodes: [...new Set(ruleList.map((r) => r.experience))].map((id) => ({
        id: `x:${id}`, label: expLabels[id]?.label || id, sub: expLabels[id]?.sub || '', views: sum((r) => r.experience === id),
      })).filter((n) => n.views),
    },
  ];

  // a click without a target opened something on the page (a menu, a search box, a carousel): its
  // key is the element's selector, marked so a reader does not take it for a destination
  const NO_LINK = '\u0000';
  const clickKey = (b, c) => {
    if (!c.target) return `${NO_LINK}${c.source}`;
    try {
      const u = new URL(c.target, b.url);
      return u.host === new URL(b.url).host ? o.normalizePath(u.pathname) : `${u.host}${o.normalizePath(u.pathname)}`;
    } catch { return c.target; }
  };
  const topClicks = (bs) => o.groupBy(bs, (b) => clicks(o, b).map((c) => clickKey(b, c)), { top: 5, total: o.weightOf(bs) })
    .map((g) => {
      const link = !String(g.key).startsWith(NO_LINK);
      return {
        click: link ? g.key : g.key.slice(1), link, share: g.share, bundles: g.bundles,
      };
    });

  const times = views.map((b) => b.time || b.timeSlot).sort();
  const WEEK = 7 * 24 * 3600 * 1000;
  const t0 = Date.parse(times[0]);
  const nWeeks = Math.max(1, Math.ceil((Date.parse(times[times.length - 1]) - t0 + 1) / WEEK));
  const fullWeeks = Math.floor((Date.parse(times[times.length - 1]) - t0 + 1) / WEEK);
  const weeksOf = (bs) => {
    const w = Array(nWeeks).fill(0);
    bs.forEach((b) => { w[Math.min(nWeeks - 1, Math.floor((Date.parse(b.time || b.timeSlot) - t0) / WEEK))] += b.weight || 0; });
    return w;
  };
  const rateOf = (bs, level) => {
    const w = o.weightOf(bs);
    return w ? o.weightOf(bs.filter((b) => o.activityOf(b) === level)) / w : 0;
  };
  const allNothing = rateOf(views, 'nothing');
  const allNavigated = rateOf(views, 'navigated');

  const ruleRows = ruleList.map((r) => {
    const bs = rows.filter((x) => x.rule === r.id).map((x) => x.b);
    const w = o.weightOf(bs);
    const weeks = weeksOf(bs);
    // growth needs two full weeks with enough views in each; the last window is often partial
    const firstW = bs.filter((b) => Date.parse(b.time || b.timeSlot) - t0 < WEEK).length;
    const lastW = bs.filter((b) => Math.floor((Date.parse(b.time || b.timeSlot) - t0) / WEEK) === fullWeeks - 1).length;
    const growth = fullWeeks >= 2 && firstW >= 10 && lastW >= 10 ? weeks[fullWeeks - 1] / weeks[0] : null;
    const navigated = rateOf(bs, 'navigated');
    const nothing = rateOf(bs, 'nothing');
    const vsAll = {
      navigated: allNavigated ? navigated / allNavigated : null,
      didNothing: allNothing ? nothing / allNothing : null,
    };
    // modelled rules are picked by what views click: their engagement is circular
    const standsOut = r.id !== 'none' && !r.model && bs.length >= o.LOW_SAMPLE && share(w) < 0.05
      && ((vsAll.navigated ?? 0) >= 1.5 || (vsAll.didNothing ?? 1) <= 0.6 || (growth ?? 0) >= 2);
    return {
      id: r.id,
      label: r.label || r.id,
      experience: r.experience,
      signal: signalOf(r.id === 'none' ? null : r),
      modelled: !!r.model,
      // visits.max without a model: every view counted as a first visit, the share is an upper bound
      firstVisitAssumed: assumesFirstVisit(r),
      views: w,
      share: share(w),
      bundles: bs.length,
      lowSample: bs.length < o.LOW_SAMPLE,
      today: {
        // a modelled rule's views are picked by the clicks that model its memory: its goal rate today is circular
        goalRate: r.model ? null : (bs.length ? bs.filter((b) => goalHit(o, r.goal, b)).length / bs.length : 0),
        // the secondary action on the homepage: a click to the convincing content (coverage, reviews)
        supportRate: r.model || !r.support ? null : (bs.length ? bs.filter((b) => goalHit(o, r.support, b)).length / bs.length : 0),
        didNothing: bs.length ? nothing : 0,
        navigated,
        vsAll,
        topClicks: topClicks(bs),
      },
      weeks,
      growth,
      standsOut,
    };
  });

  /* Second order: the page after the homepage and the click after that, measured on that page's own
     view (optel-client paths); the pages right before the conversion (assists). Site-wide: a cohort
     detected by referrer or campaign is not on the next view, so only device can be split out. */
  let secondOrder = null;
  if (site) {
    const from = [...paths][0];
    const st = o.realViews(site).map((b) => b.time || b.timeSlot).sort();
    const deviceOf = (b) => (o.device(b) === 'mobile' ? 'mobile' : 'desktop');
    // rules.pathStrip: a regex removed from every path, so /content/<site>/en/x.html and /x.html are one page
    const strip = rules.pathStrip ? new RegExp(rules.pathStrip, 'i') : null;
    const pathFn = strip ? (p) => o.normalizePath(p.replace(strip, '') || '/') : undefined;
    const conv = rules.conversion;
    secondOrder = {
      scope: 'site',
      start: st[0],
      end: st[st.length - 1],
      weeks: Math.max(1, Math.round((Date.parse(st[st.length - 1]) - Date.parse(st[0])) / WEEK)),
      ...o.paths(site, {
        from, top: 10, topNext: 5, pathFn,
      }),
      byDevice: Object.fromEntries(['mobile', 'desktop'].map((d) => [d, o.paths(site, {
        from, top: 5, topNext: 3, filter: (b) => deviceOf(b) === d, pathFn,
      }).first])),
      conversion: conv ? { ...conv, label: conv.label || null } : null,
      assists: conv ? o.assists(site, { goal: (b) => goalHit(o, conv, b), top: 10, pathFn }) : null,
    };
  }

  const out = {
    meta: {
      domain: o.hostOf(views[0]),
      path: pathShown,
      paths: pathList,
      start: times[0],
      end: times[times.length - 1],
      views: total,
      bundles: views.length,
      weeks: nWeeks,
      fullWeeks,
      note: 'Sampled page views, bots and prerenders excluded (personal AI agents count only where a rule asks for them). `weeks[]` are 7-day windows from `start`; the last one is partial when `weeks > fullWeeks`. `growth` is the last full week over the first, null without two full weeks of 10+ bundles each. `today.vsAll` compares a rule with all views (1 = the same; `didNothing` below 1 is better). `standsOut` marks a small rule (under 5% of views) that is clearly more engaged or growing 2x or more: call it out by name. `today.supportRate` is the rule\'s secondary action (`support`) on the homepage. `secondOrder` (with --site) is site-wide: `first[]` = pages people open right after the homepage (share of those arrivals), each with `next[]` = what they click on there; `assists.pages[]` = pages viewed right before the conversion, `lift` against the site rate. Rules with `modelled: true` depend on on-device memory, which Optel cannot see: they are estimated at steady state from what views do today. Rules with `firstVisitAssumed: true` ask for a first visit, which Optel cannot see either: every view counts as one, so their share is an upper bound. `topClicks[].link: false` is a click that opened something on the page (menu, search, carousel) rather than a link: its `click` is the element selector.',
    },
    columns,
    links: [...linkMap.values()].map((l) => ({ ...l, rules: [...l.rules] })),
    rules: ruleRows,
    secondOrder,
    experiences: columns[3].nodes.map((n) => ({ id: n.id.slice(2), label: n.label, views: n.views, share: share(n.views) })),
    today: {
      didNothing: allNothing,
      navigated: allNavigated,
      topClicks: topClicks(views),
      weeks: weeksOf(views),
      devices: o.groupBy(views, o.device),
    },
  };
  return out;
}
