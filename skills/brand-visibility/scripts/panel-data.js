#!/usr/bin/env node
// The data file of the Brand visibility panel (ew-panel/), from the three reads and a plan.
//
//   node scripts/panel-data.js --visits out/visits-by-theme.json --reads reads.json \
//     --plan plan.json --out out/brand-visibility.json [--check-urls]
//
// visits-by-theme.json  read 1, from visits-by-theme.js
// reads.json            reads 2 and 3 (references/reads.md); the panel needs `standing`
// plan.json             by hand per run: suggestions, notes, data sources (references/panel.md)
//
// The output goes to the site's content store at /brand-visibility/brand-visibility.json,
// previewed and never published. Nothing here reads keys or calls Optel.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Share of brand mentions in the answers, and rank among the brands named
export const JOB_RULE = { defendShare: 10, defendRank: 2, winShare: 5 };
export const JOB_TEXT = {
  Defend: 'Named in at least 1 of 10 brand mentions in the answer, or in the top 2. Keep what is cited working.',
  Win: 'Named in 5 to 10% of mentions while someone else owns the answer. Take share from the leader.',
  Claim: 'Under 5% of mentions. The answer is being written without the brand. Publish the page it needs.',
};
// by: 'leader': the firm's mentions against the brand named most among the others. Scale-free,
// so a theme whose answers name dozens of brands reads like one that names a handful.
export const LEADER_RULE = { defendRatio: 1, winRatio: 1 / 3 };
export const LEADER_TEXT = {
  Defend: 'Named at least as often as any other brand in the answers. Keep what is cited working.',
  Win: 'Another brand is named more, and the brand has at least a third of its mentions: a race it is in. Take share from the leader.',
  Claim: 'Under a third of the mentions of the brand named most: the answers are about others today. Publish the page they need.',
};
const FROM_STATE = { lead: 'Defend', comp: 'Win', open: 'Claim' };
export const TIERS = ['priority', 'named'];

// Named often in answers, but never the rival a theme is won from: sources, platforms, devices,
// payment networks. Shown in the leaders, skipped when the leader is picked. reads.platforms adds.
export const PLATFORMS = [
  'reddit', 'quora', 'youtube', 'facebook', 'instagram', 'tiktok', 'linkedin', 'x', 'twitter', 'pinterest',
  'whatsapp', 'wikipedia', 'google', 'google maps', 'google play', 'app store', 'apple', 'ios', 'android',
  'iphone', 'samsung', 'microsoft', 'chatgpt', 'openai', 'trustpilot', 'yelp', 'tripadvisor', 'visa',
  'mastercard', 'american express', 'paypal', 'apple pay', 'google pay', 'afterpay', 'klarna', 'stripe',
  'shopify', 'wordpress', 'canva',
];

const norm = (n) => String(n || '').trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Standing from the rows of a brands query: [[name, mentions], …] and the theme's total of brand
 * mentions. The firm is every name in `family` (its brands and their variants), summed; other
 * names are merged through `aliases` (variant → name). The leader is the brand named most that is
 * neither the firm nor a platform.
 */
export function standingFrom({ brands = [], total }, { firm = 'The brand', family = [], aliases = {}, platforms = [] } = {}) {
  const fam = new Set(family.map(norm));
  const alias = Object.fromEntries(Object.entries(aliases).map(([k, v]) => [norm(k), v]));
  const plat = new Set([...PLATFORMS, ...platforms].map(norm));
  let mentions = 0;
  const merged = new Map();
  brands.forEach(([name, m]) => {
    if (fam.has(norm(name))) { mentions += m; return; }
    const shown = alias[norm(name)] || name;
    const k = norm(shown);
    const row = merged.get(k) || { name: shown, mentions: 0, platform: plat.has(k) };
    row.mentions += m;
    merged.set(k, row);
  });
  const others = [...merged.values()].sort((a, b) => b.mentions - a.mentions);
  const sum = total || mentions + others.reduce((a, r) => a + r.mentions, 0);
  const lead = others.find((r) => !r.platform) || null;
  const rows = [{ name: firm, mentions, firm: true }, ...others].sort((a, b) => b.mentions - a.mentions);
  const rivals = rows.filter((r) => !r.platform);
  return {
    share: sum ? Math.round((1000 * mentions) / sum) / 10 : 0,
    rank: rivals.findIndex((r) => r.firm) + 1,
    mentions,
    leaders: rows.slice(0, 6).map((r) => [r.name, r.mentions, ...(r.platform ? ['platform'] : [])]),
    leader: lead ? { name: lead.name, mentions: lead.mentions } : null,
    ratio: lead?.mentions ? mentions / lead.mentions : null,
  };
}

// the leader from a hand-written list: the first row that is not the firm or a platform
function leaderOf(st, firmNames, platforms) {
  if (st.leader?.mentions) return st.leader;
  const plat = new Set([...PLATFORMS, ...platforms].map(norm));
  const row = (st.leaders || []).find(([n, , kind]) => kind !== 'platform' && !firmNames.has(norm(n)) && !plat.has(norm(n)));
  return row ? { name: row[0], mentions: row[1] } : null;
}

// The two jobs a page does for AI visibility: be seen and preferred, then be chosen
export const GOALS = {
  seen: {
    label: 'Be seen and preferred',
    text: 'The answer reads the brand’s page and names the brand as the source, not a publisher or a competitor.',
    pages: 'Research, data studies, guides, insight',
    metric: 'Share of answers and citations',
  },
  chosen: {
    label: 'Be chosen',
    text: 'The person clicks the link in the answer, lands on a deep page and can act right away.',
    pages: 'Tools, offers, product and service pages, next steps, contact',
    metric: 'Engaged AI visits and leads',
  },
};
const STATUSES = ['included', 'partial', 'missing'];

// rule.by 'rank' (defendRank, winRank) suits a brand whose own name lifts its share everywhere
export function jobOf(standing, state, rule = JOB_RULE) {
  const share = standing?.share;
  if (rule.by === 'leader') {
    const r = { ...LEADER_RULE, ...rule };
    const ratio = standing?.ratio;
    if (ratio == null) return FROM_STATE[state] || 'Claim';
    if (ratio >= r.defendRatio) return 'Defend';
    return ratio >= r.winRatio ? 'Win' : 'Claim';
  }
  if (rule.by === 'rank' && standing?.rank) {
    if (standing.rank <= rule.defendRank) return 'Defend';
    return standing.rank <= rule.winRank ? 'Win' : 'Claim';
  }
  if (share == null) return FROM_STATE[state] || 'Claim';
  if (share >= rule.defendShare || (standing.rank && standing.rank <= rule.defendRank)) return 'Defend';
  if (share >= rule.winShare) return 'Win';
  return 'Claim';
}

const hostOf = (url) => {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
};

// returns { data, problems }; problems are strings, data is null when a problem blocks the build
export function panelData({ visits, reads, plan }, { today = new Date() } = {}) {
  const problems = [];
  const rule = { ...JOB_RULE, ...(plan.jobRule || {}) };
  const siteName = Object.fromEntries((visits.sites || []).map((s) => [s.id, s.name || s.id]));
  const vt = visits.themes || {};
  const suggestions = plan.suggestions || {};
  const ids = new Set(reads.themes.map((t) => t.id));
  Object.keys(suggestions).filter((id) => !ids.has(id))
    .forEach((id) => problems.push(`plan.suggestions.${id}: no such theme in reads.json`));

  const firm = plan.brand || reads.firm || 'The brand';
  const family = reads.family || [];
  const platforms = reads.platforms || [];
  const firmNames = new Set([firm, ...family].map(norm));
  const themes = reads.themes.map((r) => {
    const v = vt[r.id] || {};
    // rows of a brands query are counted here; fields written by hand win over them
    const raw = r.standing || {};
    const st = raw.brands ? { ...standingFrom(raw, { firm, family, aliases: reads.aliases, platforms }), ...Object.fromEntries(Object.entries(raw).filter(([k]) => !['brands', 'total'].includes(k))) } : { ...raw };
    st.leader = leaderOf(st, firmNames, platforms);
    if (st.ratio == null && st.leader?.mentions && st.mentions != null) st.ratio = st.mentions / st.leader.mentions;
    if (st.share == null) problems.push(`${r.id}: standing.share is missing (the map plots it)`);
    if (rule.by === 'leader' && st.ratio == null) problems.push(`${r.id}: no leader to compare with (standing.brands, standing.leader or standing.leaders)`);
    if (r.tier && !TIERS.includes(r.tier)) problems.push(`${r.id}: tier "${r.tier}" is not ${TIERS.join(' or ')}`);
    if (!vt[r.id]) problems.push(`${r.id}: not in visits-by-theme.json (visits count as 0)`);
    const ratio = st.peer?.mentions && st.mentions != null
      ? Math.round((10 * st.mentions) / st.peer.mentions) / 10 : null;
    const peer = ratio != null ? { name: st.peer.name, mentions: st.peer.mentions, ratio } : null;
    const named = !!r.wanted;
    const list = (suggestions[r.id] || []).map((s, i) => {
      const id = `${r.id}-${i + 1}`;
      if (!s.title || !s.page) problems.push(`${id}: title and page are required`);
      if (s.goal && !GOALS[s.goal]) problems.push(`${id}: goal "${s.goal}" is not seen or chosen`);
      return {
        id,
        goal: s.goal || 'seen',
        title: s.title,
        page: s.page,
        site: s.site || hostOf(s.page),
        what: s.what || '',
        evidence: s.evidence || [],
        ...(s.pattern ? { pattern: true } : {}),
      };
    });
    return {
      id: r.id,
      label: r.label || v.label || r.id,
      job: plan.jobs?.[r.id] || jobOf(st, r.state, rule),
      potential: {
        prompts: r.prompts || 0,
        promptsBefore: r.promptsBefore ?? null,
        changeLikeForLike: r.likeForLike ?? null,
        visits: v.visits || 0,
        aiVisits: v.ai || 0,
        bySite: Object.fromEntries(Object.entries(v.sites || {})
          .map(([k, n]) => [siteName[k] || k, n])),
      },
      standing: {
        share: st.share ?? null,
        rank: st.rank ?? null,
        mentions: st.mentions ?? null,
        leaders: st.leaders || [],
        leader: st.leader || null,
        ratio: st.ratio ?? null,
        peer,
        tracked: st.tracked || null,
        queries: st.queries || [],
      },
      strategy: {
        named,
        // priority: named as a priority or growth pillar; named: in the strategy, not as a priority
        tier: named ? (r.tier || 'named') : null,
        text: named ? r.wanted : 'Not named as a growth area in public statements.',
        source: named ? (r.wantedSource || reads.wantedSource || null) : null,
        page: named ? (r.wantedPage ?? null) : null,
      },
      focus: plan.focus?.[r.id] || (named ? 'focus' : 'watch'),
      suggestions: list,
    };
  });

  (plan.dataSources || []).forEach((d, i) => {
    if (!STATUSES.includes(d.status)) {
      problems.push(`dataSources[${i}] (${d.name}): status must be ${STATUSES.join(', ')}`);
    }
  });
  const blocking = problems.some((p) => /share is missing|no leader|is not priority|required|no such theme|status must/.test(p));
  const data = blocking ? null : {
    meta: {
      brand: plan.brand || reads.firm || '',
      asOf: plan.asOf || today.toISOString().slice(0, 10),
      window: plan.window || reads.scope || '',
      jobRule: { ...(rule.by === 'leader' ? LEADER_TEXT : JOB_TEXT), ...(plan.jobText || {}) },
      ...(rule.by ? { jobBy: rule.by } : {}),
      ...(plan.study ? { study: plan.study } : {}),
      goals: Object.fromEntries(Object.keys(GOALS)
        .map((g) => [g, { ...GOALS[g], ...(plan.goals?.[g] || {}) }])),
      ...(plan.pattern ? { pattern: plan.pattern } : {}),
      labels: plan.labels || {},
      dataSources: plan.dataSources || [],
    },
    notes: plan.notes || [],
    themes,
  };
  return { data, problems };
}

// every suggested page should answer 200 before it is shown
export async function checkUrls(data, fetchImpl = fetch) {
  const all = data.themes.flatMap((t) => t.suggestions);
  const out = await Promise.all(all.map(async (s) => {
    try {
      const r = await fetchImpl(s.page, { method: 'GET', redirect: 'manual' });
      return r.status === 200 ? null : `${s.id}: ${r.status} ${s.page}`;
    } catch (e) {
      return `${s.id}: ${e.message} ${s.page}`;
    }
  }));
  return out.filter(Boolean);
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
  if (!a.visits || !a.reads || !a.plan || !a.out) {
    console.error('usage: panel-data.js --visits visits-by-theme.json --reads reads.json --plan plan.json'
      + ' --out brand-visibility.json [--check-urls]');
    process.exit(2);
  }
  const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  const input = { visits: read(a.visits), reads: read(a.reads), plan: read(a.plan) };
  const { data, problems } = panelData(input);
  problems.forEach((p) => console.error(`! ${p}`));
  if (!data) process.exit(1);
  if (a['check-urls']) {
    const bad = await checkUrls(data);
    bad.forEach((b) => console.error(`! not 200: ${b}`));
    if (bad.length) process.exit(1);
  }
  fs.writeFileSync(a.out, `${JSON.stringify(data, null, 1)}\n`);
  const n = data.themes.reduce((k, t) => k + t.suggestions.length, 0);
  console.error(`${a.out}: ${data.themes.length} themes, ${n} suggestions`);
}
