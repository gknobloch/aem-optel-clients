/*
 * Brand Visibility Advisor: the parts the rail (rail/rail.js) and the full-screen plan (panel.js)
 * share, styled by advisor.css. The topic as the path a question takes (asked, named, found,
 * engaged), the topic's pages ranked, the changes waiting with what became of them, and the
 * people (people.js: who owns a topic, who did what).
 * Built with Spectrum 2 web components (swc-*), which the page loads.
 */
import { compact, change } from './model.js';
import {
  topicArrivals, arrivalReading, namedIn, waitingOf, carrierOf, shortKey, count,
} from './rail/page-model.js';
import {
  initials, ownerOf, nameOf, taskOf, taskLabel,
} from './people.js';

// h('p', { class: 'muted' }, 'text', node): attributes that are null or false are left out
export const h = (tag, attrs, ...kids) => {
  const el = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => {
    if (v != null && v !== false) el.setAttribute(k, v === true ? '' : v);
  });
  kids.flat(Infinity).forEach((k) => {
    if (k != null && k !== false) el.append(k instanceof Node ? k : String(k));
  });
  return el;
};
export const link = (cls, label, href) => h('a', {
  class: `swc-Link ${cls}`, href, target: '_blank', rel: 'noopener',
}, label);
export const light = (variant, label) => h('swc-status-light', { variant, size: 's' }, label);
export const button = (attrs, label, onClick) => {
  const b = h('swc-button', attrs, label);
  b.addEventListener('click', onClick);
  return b;
};

// A person as initials in a circle: the people file holds names, no photos
// The Spectrum avatar shows an image, so the initials are drawn as one. The person's name is
// always beside it, which makes the avatar decorative.
const HUES = ['#7a6dff', '#0f8f80', '#c2590a', '#b83f9e', '#5c6f7b'];
export const avatarSrc = (name, you) => {
  const hue = you ? '#4b75ff' : HUES[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % HUES.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="${hue}"/><text x="20" y="21" fill="#fff" font-family="Arial,sans-serif" font-size="16" font-weight="700" text-anchor="middle" dominant-baseline="middle">${initials(name)}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
};
export const avatar = (name, cls) => h('swc-avatar', {
  class: cls || null, src: avatarSrc(name, cls === 'you'), alt: '', decorative: true, size: '100', title: name,
});

// the job of a topic and the team's choice, in the same colours everywhere
export const JOB_BADGE = { Defend: 'orange', Win: 'seafoam', Claim: 'purple' };
export const CHOICE_LIGHT = {
  Focus: ['positive', 'On Focus'],
  Watch: ['neutral', 'On Watch, not on Focus'],
  Skip: ['neutral', 'Skipped'],
};
export const jobBadge = (job, label) => h('swc-badge', { variant: JOB_BADGE[job] || 'neutral', subtle: true }, label || job);

// One icon set, drawn the same way: 24 grid, 1.5 stroke, round joins
const ICONS = {
  topic: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
  asked: '<path d="M4 5h16v11H10l-5 4v-4H4z"/>',
  named: '<path d="M6 16c2 0 3.5-1.5 3.5-4.5V8H5v4h2.5M14.5 16c2 0 3.5-1.5 3.5-4.5V8h-4.5v4H16"/>',
  found: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="M15 15l5 5"/>',
  engaged: '<path d="M8 4v12l3.2-3 2.3 5.2 2-.9-2.3-5.1H18z"/>',
  rank: '<path d="M5 19v-8M12 19V5M19 19v-5"/>',
  edit: '<path d="M4 20l1-4.5L16.5 4l3.5 3.5L8.500 19z"/><path d="M14 6.500l3.500 3.500"/>',
};
export const icon = (name) => {
  const span = h('span', { class: `icon icon-${name}`, 'aria-hidden': 'true' });
  span.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
  return span;
};
export const head = (id, name, title, sub) => h(
  'div',
  { class: 'reader-head' },
  icon(name),
  h('div', null, h('h2', { id }, title), sub && h('p', { class: 'for' }, sub)),
);
// notes and method, folded: [label, ...content] each
export const disclosure = (...items) => h('swc-accordion', {
  class: 'more', quiet: true, size: 's', density: 'compact', level: '3',
}, items.filter(Boolean).map(([label, ...kids]) => h('swc-accordion-item', null, h('span', { slot: 'label' }, label), kids)));

// name, bar, value: one row of a ranked comparison
export const bar = (label, value, max, text, cls) => h(
  'div',
  { class: `bar-row${cls ? ` ${cls}` : ''}` },
  h('span', { class: 'bar-name' }, label),
  h('span', { class: 'bar-track' }, h('span', { class: 'bar-fill', style: `width:${Math.max(1, Math.round((100 * value) / (max || 1)))}%` })),
  h('span', { class: 'bar-value' }, text),
);

// One step of the path from a question to an engaged visit
const step = (name, label, value, what, ...kids) => h(
  'li',
  { class: 'step' },
  icon(name),
  h(
    'div',
    { class: 'step-body' },
    h('h3', null, label, value != null && h('span', { class: 'step-value' }, value), what && h('span', { class: 'step-what' }, what)),
    kids,
  ),
);

// "Optel 14 Sep to 25 Nov 2026; …" → "14 Sep to 25 Nov 2026"
export const windowLabel = (meta) => String(meta?.window || '').split(';')[0].replace(/^Optel\s+/, '');

// The path a question takes on a topic: asked, named, found, engaged. Found and engaged need
// the pages of the index (pages: key → page); without them the path ends at named.
export function topicPath(theme, meta, pages) {
  const named = namedIn(theme, meta);
  const arrivals = topicArrivals(pages, theme.id);
  const max = Math.max(1, ...named.map((r) => r.mentions));
  const prompts = theme.potential?.prompts || 0;
  const moved = change(prompts, theme.potential?.promptsBefore);
  const facts = arrivals?.facts || [];
  const found = facts.filter((f) => f.id !== 'other').reduce((sum, f) => sum + f.visits, 0);
  const reading = arrivalReading(facts);
  const engagedMax = Math.max(1, ...facts.map((f) => f.engaged || 0));
  return h(
    'ol',
    { class: 'path', 'aria-label': 'From a question to an engaged visit' },
    step('asked', 'Asked', compact(prompts), `prompts a month${moved ? `, ${moved < 0 ? 'down' : 'up'} from ${compact(theme.potential.promptsBefore)}` : ''}`),
    named.length ? step(
      'named',
      'Named',
      theme.standing?.share != null ? `${theme.standing.share}%` : null,
      theme.standing?.share != null ? 'of brand mentions in the answers' : 'in the answers',
      h('div', { class: 'bars' }, named.map((r) => bar(r.name, r.mentions, max, r.mentions.toLocaleString('en-US'), r.own && 'own'))),
    ) : null,
    arrivals ? step(
      'found',
      'Found',
      compact(found),
      `of ${compact(arrivals.visits)} visits came from Google or ChatGPT`,
      h('div', { class: 'split', role: 'img', 'aria-label': facts.map((f) => `${f.label} ${compact(f.visits)}`).join(', ') }, facts.map((f) => h('span', { class: `seg seg-${f.id}`, style: `flex-grow:${Math.max(f.visits, arrivals.visits * 0.01)}` }))),
      h('ul', { class: 'legend' }, facts.map((f) => h('li', null, h('i', { class: `dot seg-${f.id}` }), `${f.label} ${f.visits ? compact(f.visits) : '–'}`))),
    ) : null,
    arrivals ? step(
      'engaged',
      'Engaged',
      null,
      'share of visitors who did something on the page',
      h('div', { class: 'bars' }, facts.map((f) => bar(f.label, f.engaged || 0, engagedMax, f.engaged != null ? `${f.engaged}%` : 'too few', `seg-${f.id}`))),
      reading && h('p', { class: 'muted' }, reading),
    ) : null,
  );
}

// What the figures of the path are, for the "About these numbers" disclosure
export function aboutPath(theme, pages, pagesMeta) {
  const arrivals = topicArrivals(pages, theme.id);
  const carrier = carrierOf(theme);
  const queries = theme.standing?.queries || [];
  return [
    h('p', null, `Named: brand mentions in the answers${queries.length ? ` for ${queries.join(', ')}` : ''}.`),
    theme.standing?.tracked && h('p', null, `Tracked prompts: ${theme.standing.tracked}.`),
    arrivals && h('p', null, `Found and engaged: the ${arrivals.pages} most visited pages of the topic on ${arrivals.sites === 1 ? 'one site' : `${arrivals.sites} sites`}, ${compact(arrivals.visits)} visits, sampled 1 in 100, ${windowLabel(pagesMeta)}${carrier ? `. Of all ${compact(carrier.total)} visits of the topic, ${carrier.share}% are on ${carrier.site}` : ''}.`),
    h('p', null, 'Google is search and its AI answers together. Engaged: clicked, filled a form or went to another page.'),
  ];
}

// The owner of a topic, as the line beside the job and the choice. people: the people file
export function ownerLine(theme, people) {
  const name = nameOf(people, ownerOf(people, theme.id));
  return h('span', { class: 'owner' }, name ? [avatar(name), `${name} owns the topic`] : 'No owner yet');
}

// what became of a change, as the class of its line
export const TASK_CLASS = {
  open: 'task-open', asked: 'task-waiting', approved: 'task-approved', skipped: 'task-open',
};

// The changes waiting on a topic, each with what became of it and what its page gets.
// team: { people, activity, me }; hereKey: the page the reader is on, if any;
// extra(w, s): more to say about a change (the draft of its page, a way to open it).
export function waitingList(theme, pages, team, { hereKey = null, extra = null } = {}) {
  const waiting = waitingOf(theme, pages, hereKey);
  if (!waiting.length) return null;
  return [
    h('h3', { class: 'plain' }, `${count(waiting.length)} change${waiting.length === 1 ? '' : 's'} waiting`),
    h('ul', { class: 'waiting' }, waiting.map((w) => {
      const s = theme.suggestions.find((x) => x.id === w.id);
      const task = taskOf(team.activity, s.id);
      const by = nameOf(team.people, task.by);
      return h(
        'li',
        { class: w.here && 'here' },
        by ? avatar(by, task.by === team.me?.id && 'you') : icon('edit'),
        h(
          'div',
          null,
          h('span', { class: 'title' }, w.title),
          h('span', { class: 'muted detail' }, w.here ? 'This page' : link('swc-Link--secondary', shortKey(w.key), w.url), ` · ${w.detail}`),
          h('span', { class: `detail ${TASK_CLASS[task.status]}` }, taskLabel(task, team.people)),
          extra && extra(w, s),
        ),
      );
    })),
  ];
}

// Pages of a topic ranked by the visits they were found for (standingOf): its rows as a list
export function rankedPages(st) {
  const max = Math.max(1, ...(st?.rows || []).map((r) => r.found));
  return h('ol', { class: 'ranked' }, (st?.rows || []).map((r) => h(
    'li',
    { class: `ranked-row${r.here ? ' here' : ''}` },
    h('span', { class: 'rank' }, r.rank || '–'),
    h(
      'div',
      { class: 'ranked-body' },
      h(
        'div',
        { class: 'ranked-line' },
        h('span', { class: 'ranked-name' }, r.here ? 'This page' : link('swc-Link--secondary', shortKey(r.key), `https://www.${r.key}`)),
        h('span', { class: 'bar-value' }, r.found ? compact(r.found) : '–'),
      ),
      h('span', { class: 'bar-track' }, h('span', { class: 'bar-fill', style: `width:${Math.max(1, Math.round((100 * r.found) / max))}%` })),
      r.waiting && h('span', { class: 'muted detail' }, 'A change is waiting'),
    ),
  )));
}
export const RANK_WHY = 'Pages are ranked by visits from Google (search and its AI answers) and from ChatGPT, because the most visited pages of a topic are often campaign landings nobody searched for.';
