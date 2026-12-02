/*
 * The browser-safe part of lib.js: turn a bundle into the signals the browser engine sees,
 * evaluate goals, name entry sources. `o` is optel-client.js (Node or browser).
 */
import {
  matchRule, sourceOf, intentFrom, refHostOf, appOf,
} from '../engine/cohorts.js';

const rx = (s) => new RegExp(s, 'i');

/** Clicks that are not the cookie banner, with their selector and target as one string. */
export function clicks(o, b) {
  const page = b.url || '';
  return o.events(b, 'click').filter((e) => o.classifyClick(e, page) !== 'consent').map((e) => ({ ...e, text: `${e.source || ''} ${e.target || ''}` }));
}

/**
 * The signals the browser would have built for this view.
 * Memory is not in Optel: rules with `model` estimate it from what the view does today
 * (steady state: today's sign-in clickers are recognised next time). `{ modelled: false }`
 * leaves memory empty, as on a first visit.
 */
export function signalsFromBundle(o, rules, b, { modelled = true } = {}) {
  const utmRaw = o.utmOf(b);
  const utm = Object.fromEntries(['source', 'medium', 'campaign', 'content', 'term'].map((k) => [k, (utmRaw[`utm_${k}`] || '').toLowerCase()]));
  const siteHost = (o.hostOf(b) || '').replace(/^www\./, '');
  const ref = o.referrerOf(b);
  const refHost = refHostOf(ref);
  const visit = o.isVisit(b);
  const memory = { visits: 1, interests: {} };
  const cl = clicks(o, b);
  (rules.rules || []).forEach((r) => {
    if (!r.model || !modelled) return;
    if (r.model.click && cl.some((c) => rx(r.model.click).test(c.text))) {
      if (r.when.signedIn) memory.signedIn = true;
      if (r.when.visits?.min) memory.visits = Math.max(memory.visits, r.when.visits.min);
      // an interest rule modelled from a click: the click is the evidence of that interest
      [].concat(r.when.interest || []).forEach((i) => { memory.interests[i] = 1; });
    }
    if (r.model.clickIntent) {
      const i = cl.map((c) => intentFrom(rules, c.target || '')).find(Boolean);
      if (i) { memory.interests[i] = 1; memory.visits = Math.max(memory.visits, r.when.visits?.min || 2); }
    }
  });
  const paid = [...new Set(o.events(b, 'paid').map((e) => e.source).filter(Boolean))];
  return {
    refHost,
    // a view without `enter` came from another page of the site
    source: visit ? sourceOf(refHost, siteHost, utm, paid) : 'internal',
    utm,
    paid,
    app: visit ? appOf(ref, rules) : null,
    device: o.device(b) === 'mobile' ? 'mobile' : 'desktop',
    // Optel files personal agents under bots (bot:ai:<name>); cohortViews() keeps them
    agent: o.personalAgentOf(b),
    bot: false, // cohortViews() already removed the other bots
    memory,
    path: o.pathOf(b),
  };
}

/** Ids of the rules written for personal AI agents (`when.agent`). */
export const agentRuleIds = (rules) => new Set((rules.rules || []).filter((r) => r.when && r.when.agent).map((r) => r.id));

/**
 * The views the rules are sized and reviewed on: human views, plus the personal-agent views
 * that `claims(b)` says an agent rule takes. Agents no rule asks for stay out, like every bot.
 */
export function cohortViews(o, bundles, claims) {
  return bundles.filter((b) => (o.isPersonalAgent(b) ? o.isPageView(b) && claims(b) : o.isHumanView(b)));
}

/**
 * The rule this view would get. Modelled memory is an overlay on what no observable rule claims:
 * memory is modelled from this view's own clicks, so letting it take views from referrer, tag or
 * device rules would move exactly the views that reached a goal into the memory rules (their goal
 * rate becomes ~100%, the other rules' ~0%). Views an observable rule matches keep that rule.
 */
export function ruleOf(o, rules, b) {
  const observed = matchRule(rules, signalsFromBundle(o, rules, b, { modelled: false }));
  if (observed.rule) return observed;
  return { ...matchRule(rules, signalsFromBundle(o, rules, b)), modelled: true };
}

/** goal: any of { click: regex, path: regex } | { navigate: true } | { checkpoint: 'formsubmit' }; default: any non-consent click */
export function goalHit(o, goal, b) {
  const cl = clicks(o, b);
  if (!goal) return cl.length > 0;
  // any of the keys given: { click, path } counts a quote click or arriving on the quote page
  const tests = [];
  if (goal.click) tests.push(() => cl.some((c) => rx(goal.click).test(c.text)));
  if (goal.path) tests.push(() => rx(goal.path).test(o.pathOf(b)));
  if (goal.navigate) tests.push(() => o.events(b, 'click').some((e) => o.isNavigation(e, b.url)));
  if (goal.checkpoint) tests.push(() => o.has(b, goal.checkpoint));
  return tests.length ? tests.some((t) => t()) : cl.length > 0;
}

/** Entry column of the Sankey: a named source from rules.sources, else Optel's acquisition channel. */
export function entryOf(o, rules, b) {
  const ref = o.referrerOf(b) || '';
  const host = refHostOf(ref);
  const named = (rules.sources || []).find((s) => (s.referrer || []).some((h) => host === h || host.endsWith(`.${h}`)));
  if (named) return named.id;
  if (!o.isVisit(b)) return 'internal';
  if (o.isPersonalAgent(b)) return 'agent';
  const a = o.classifyAcquisition(b);
  if (!a) return 'internal';
  if (a.channel === 'ai') return 'ai';
  if (a.type === 'paid') return 'paid';
  if (a.channel === 'direct') return 'direct';
  if (a.channel === 'search') return 'search';
  if (a.channel === 'social') return 'social';
  if (a.channel === 'email' || a.type === 'owned') return 'owned';
  return 'referral';
}

export const ENTRY_LABELS = {
  direct: 'Direct', search: 'Search', internal: 'Internal navigation', paid: 'Paid', social: 'Social', ai: 'AI assistants', agent: 'Personal AI agents', owned: 'Email & owned campaigns', referral: 'Other referrers',
};

/**
 * A rule that asks for a first visit (`visits: { max }`) without a `model`. Optel cannot see
 * visit counts, so size.js counts every view as a first visit: the rule's share is an upper bound
 * (returning visitors would fall through to later rules or to the original page).
 */
export function assumesFirstVisit(rule) {
  const walk = (w) => !!w && (w.visits?.max != null || [].concat(w.any || []).some(walk));
  return !!rule && !rule.model && walk(rule.when);
}

/** Which kind of signal decides a rule (Sankey flow colour). */
export function signalOf(rule) {
  if (!rule) return 'none';
  const keys = JSON.stringify(rule.when || {});
  if (/"agent"/.test(keys)) return 'agent';
  // the app's deep link is in the referrer: a link signal, even with a device beside it
  if (/"app"/.test(keys)) return 'link';
  if (/"device"/.test(keys)) return 'device';
  if (/"signedIn"|"visits"|"interest"/.test(keys)) return 'memory';
  return 'link';
}
