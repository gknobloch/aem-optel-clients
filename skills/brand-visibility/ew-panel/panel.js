/* eslint no-use-before-define: ["error", { "functions": false }] */
/*
 * Brand visibility, a full-screen Experience Workspace extension (library experience
 * "fullsize-dialog"). It is site-wide: it does not read the page that is open. Two steps:
 *   1 Decide: a map of demand against share of answers, and the topic table with the data.
 *     The team marks each topic Focus, Watch or Skip; choices are shared in
 *     /brand-visibility/focus.json (Source Bus, previewed and never published).
 *   2 Plan: the changes suggested for the topics on Focus, with their evidence. A change, or the
 *     whole plan, can be drafted in the chat (setPrompt, not sent), or its page opened.
 * The data (/brand-visibility/brand-visibility.json) is written by the skill run.
 * Outside the workspace (opened directly, or with ?path=) choices are not saved.
 * It is the site-wide side of the Brand Visibility Advisor, whose rail (rail/) is about one page,
 * and shows a topic the way the rail does (advisor.js): a reading in one sentence, the path a
 * question takes (asked, named, found, engaged), the changes waiting and the topic's pages
 * ranked, with the notes folded. Found, engaged and the ranking come from the page index
 * (pages.json and its site files). A change whose page has a draft (drafts.json) says so and
 * leads to it.
 *   3 People: who cares for which topic and what each person did (people.js). The people file
 *     and the activity log are saved like the choices. A signed-in person who is not listed can
 *     add themselves; anybody listed can add a colleague by name and address (kept as a hash).
 */
import {
  JOBS, CHOICES, CHOICE_LABEL, choiceOf, filtered, counts, compact, change,
  choicesDoc, shortPage, draftPrompt, sourceTarget, planOf, planPrompt, sortBy, logScale,
  GOALS, goalLabel, byGoal,
} from './model.js';

import {
  topicsOf, topicReading, standingOf, waitingOf, pageKey, dateLabel, draftStatus, fingerprint,
  plainUrl, workspaceHash, previewOrigin,
} from './rail/page-model.js';
import {
  personId, nameOf, peopleOf, addPerson, ownerOf, contributorsOf, setOwner, setContributor,
  topicsOfPerson, historyOfPerson, historyOfTopic, suggestedOwner, taskOf, taskLabel, eventLine,
  forPerson,
} from './people.js';
import { loadTeam, saveDoc } from './store.js';
import {
  h as node, light, avatar, jobBadge, disclosure, topicPath, aboutPath, ownerLine, waitingList,
  rankedPages, RANK_WHY, TASK_CLASS,
} from './advisor.js';

const BASE = '/brand-visibility';
const DATA = `${BASE}/brand-visibility.json`;
const CHOICES_PATH = 'brand-visibility/focus.json';
const params = new URLSearchParams(window.location.search);
const app = document.getElementById('app');
const SVGNS = 'http://www.w3.org/2000/svg';

const state = {
  data: null,
  saved: null,
  view: ['plan', 'people'].includes(params.get('view')) ? params.get('view') : 'decide',
  team: null, // the people file, the activity log and who is signed in (store.js)
  filter: 'all',
  sort: { key: 'prompts', dir: -1 },
  selected: params.get('topic'),
  actions: null,
  token: null,
  target: null,
  save: { status: 'idle', error: null },
  pages: {}, // the page index: key → page, from pages.json and its site files
  pagesMeta: null,
  demo: {}, // the key of a real page → the demo page that stands for it
  drafts: {}, // the id of a change → the draft of its page, with its status
  ctx: null,
};

const h = (tag, cls, ...kids) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  kids.flat().forEach((k) => {
    if (k != null && k !== false) el.append(k instanceof Node ? k : String(k));
  });
  return el;
};
const s = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS(SVGNS, tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  kids.forEach((k) => el.append(k instanceof Node ? k : document.createTextNode(String(k))));
  return el;
};
const btn = (cls, label, onClick, attrs = {}) => {
  const b = h('button', cls, label);
  b.type = 'button';
  Object.entries(attrs).forEach(([k, v]) => b.setAttribute(k, v));
  if (onClick) b.addEventListener('click', onClick);
  return b;
};
const link = (cls, label, href) => {
  const a = h('a', cls, label);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
};
const jobChip = (job) => h('span', `job job-${job.toLowerCase()}`, h('i', 'job-dot'), job);
// in Experience Workspace a link leaves the panel: it names the preview site in full
const onSite = (path) => `${state.actions ? previewOrigin(state.ctx) : ''}${path}`;
// the topic as the rail knows it: its job, the team's choice, why
const topicOf = (t) => topicsOf(
  { topics: [{ id: t.id }] },
  state.data.themes,
  state.saved,
  state.data.meta,
)[0];
const goalTag = (goal) => h('span', `goal-tag goal-tag-${goal || 'seen'}`, goal === 'chosen' ? 'Chosen' : 'Seen');
const canSave = () => !!(state.token && state.target);
const canDraft = () => typeof state.actions?.setPrompt === 'function';
const themeById = (id) => state.data.themes.find((t) => t.id === id);
const draft = (text) => state.actions.setPrompt(text, { autoSend: false });
const select = (id) => { state.selected = state.selected === id ? null : id; render(); };
// Wording that depends on the market: the data file's meta.labels, with these defaults
const LABELS = {
  peer: 'next competitor', peers: 'Competitors', growth: 'Growth area', notes: 'Across the sites',
};
const word = (k) => state.data.meta.labels?.[k] || LABELS[k];
const peerName = (p) => p.name || p.best || '';

/* ---------- saving choices ---------- */

async function saveChoice(id, choice) {
  const prev = state.saved;
  state.saved = choicesDoc(state.saved, id, choice);
  state.save = { status: canSave() ? 'saving' : 'local', error: null };
  render();
  if (!canSave()) return;
  try {
    // the file as the store has it now, with this one choice changed
    const edit = (doc) => choicesDoc(doc, id, choice);
    state.saved = await saveDoc(state.target, state.token, CHOICES_PATH, edit);
    await state.team.record({ type: 'choice', topic: id, value: choice });
    state.save = { status: 'saved', error: null };
  } catch (e) {
    state.saved = prev;
    state.save = { status: 'error', error: e.message };
  }
  render();
}

// A change to the people file, shown at once and then saved, with the event it is logged as
async function saveTeam(edit, event) {
  state.save = { status: 'saving', error: null };
  const saving = state.team.update(edit, event);
  render();
  try {
    await saving;
    state.save = { status: 'saved', error: null };
  } catch (e) {
    state.save = { status: 'error', error: e.message };
  }
  render();
}
const me = () => (state.team.known ? state.team.me.id : null);
const canEditTeam = () => state.team.canSave && state.team.known;

function choiceControl(theme) {
  const cur = choiceOf(theme, state.saved);
  const group = h('div', 'choice');
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-label', `${theme.label}: decision`);
  CHOICES.forEach((c) => {
    group.append(btn(`opt opt-${c}${c === cur ? ' on' : ''}`, CHOICE_LABEL[c], (ev) => {
      ev.stopPropagation();
      if (c !== cur) saveChoice(theme.id, c);
    }, { role: 'radio', 'aria-checked': String(c === cur) }));
  });
  return group;
}

function saveStatus() {
  const st = state.save;
  if (!canSave()) return h('span', 'save muted', 'Not saved here: open in Experience Workspace to save');
  if (st.status === 'saving') return h('span', 'save muted', 'Saving…');
  if (st.status === 'error') return h('span', 'save error', `Not saved: ${st.error}`);
  if (st.status === 'saved') return h('span', 'save ok', 'Saved for everyone');
  return h('span', 'save muted', state.saved?.updated ? `Decisions saved ${state.saved.updated.slice(0, 10)}` : 'Defaults: nothing decided yet');
}

/* ---------- header ---------- */

// who is looking: their name, or the way to get on the list
function viewer() {
  const { team } = state;
  if (team.known) {
    const name = nameOf(team.people, team.me.id);
    return node('span', { class: 'owner viewer', title: `Signed in as ${name}` }, avatar(name, 'you'), name);
  }
  if (team.canSave) {
    return btn('secondary', `Add me (${team.me.name})`, () => saveTeam((doc) => addPerson(doc, team.me.id, team.me.name), { type: 'joined' }));
  }
  return null;
}

function header() {
  const focus = planOf(state.data.themes, state.saved);
  const n = focus.reduce((a, t) => a + (t.suggestions?.length || 0), 0);
  const tab = (id, num, label, extra) => btn(`tab${state.view === id ? ' on' : ''}`, [h('span', 'tab-num', num), label, extra ? h('span', 'count', extra) : null], () => {
    state.view = id;
    render();
  }, { role: 'tab', 'aria-selected': String(state.view === id) });
  const tabs = h('nav', 'tabs', tab('decide', '1', 'Decide', `${focus.length} on Focus`), tab('plan', '2', 'Plan', `${n} changes`), tab('people', '3', 'People', `${peopleOf(state.team.people).length}`));
  tabs.setAttribute('role', 'tablist');
  return h(
    'header',
    'top',
    h('div', 'top-title', h('h1', null, 'Brand Visibility Advisor'), h('p', 'intro muted', `Choose which topics to claim, defend or win. Data as of ${dateLabel(state.data.meta.asOf)}.`)),
    tabs,
    saveStatus(),
    viewer(),
  );
}

/* ---------- 1 Decide: the map ---------- */

const W = 720;
const H = 300;
const M = {
  l: 44, r: 12, t: 14, b: 38,
};

function tip(p) {
  const el = app.querySelector('.tip');
  if (!el) return;
  if (!p) { el.hidden = true; return; }
  const svg = app.querySelector('.map');
  const k = svg.getBoundingClientRect().width / W;
  el.replaceChildren(
    h('b', null, p.t.label),
    h('span', null, `${compact(p.t.potential.prompts)} prompts a month`),
    h('span', null, `${p.t.standing.share}% of answers`),
    h('span', null, `${compact(p.t.potential.aiVisits)} AI visits`),
  );
  el.style.left = `${p.px * k}px`;
  el.style.top = `${p.py * k}px`;
  el.hidden = false;
}

function map(themes) {
  const prompts = themes.map((t) => t.potential.prompts);
  const x = logScale([Math.min(...prompts) * 0.8, Math.max(...prompts) * 1.25], [M.l, W - M.r]);
  const yMax = Math.max(16, ...themes.map((t) => t.standing.share + 2));
  const y = (v) => H - M.b - (v / yMax) * (H - M.t - M.b);
  const svg = s('svg', {
    viewBox: `0 0 ${W} ${H}`, class: 'map', role: 'img', 'aria-label': 'Topics by prompts a month and share of answers',
  });
  // zones by the job rule; a rule by rank has no share bands, the dots carry the job
  const zones = state.data.meta.jobBy === 'rank' ? [] : [[10, yMax, 'Defend'], [5, 10, 'Win'], [0, 5, 'Claim']];
  zones.forEach(([a, b, job]) => {
    svg.append(s('rect', {
      x: M.l, y: y(b), width: W - M.l - M.r, height: y(a) - y(b), class: `zone zone-${job.toLowerCase()}`,
    }));
    svg.append(s('text', { x: M.l + 8, y: y(b) + 16, class: 'zone-label' }, job));
  });
  [0, 5, 10, 15].filter((v) => v <= yMax).forEach((v) => {
    svg.append(s('line', {
      x1: M.l, x2: W - M.r, y1: y(v), y2: y(v), class: v ? 'grid' : 'axis',
    }));
    svg.append(s('text', {
      x: M.l - 6, y: y(v) + 4, class: 'tick', 'text-anchor': 'end',
    }, `${v}%`));
  });
  [5e5, 1e6, 2e6, 5e6].forEach((v) => {
    const px = x(v);
    if (px < M.l || px > W - M.r) return;
    svg.append(s('text', {
      x: px, y: H - M.b + 16, class: 'tick', 'text-anchor': 'middle',
    }, compact(v)));
  });
  svg.append(s('text', {
    x: (M.l + W - M.r) / 2, y: H - 4, class: 'axis-title', 'text-anchor': 'middle',
  }, 'Prompts a month (log scale)'));
  const mid = (M.t + H - M.b) / 2;
  svg.append(s('text', {
    x: 12, y: mid, class: 'axis-title', 'text-anchor': 'middle', transform: `rotate(-90 12 ${mid})`,
  }, 'Share of answers'));
  // points, then labels: each takes the first spot (right, left, above, below, then right-aligned
  // above or below) that stays in the plot and clear of the dots and the labels already placed;
  // about 6px a character at 12px
  const pts = themes.map((t) => ({ t, px: x(t.potential.prompts), py: y(t.standing.share) }));
  const boxes = pts.map((p) => [p.px - 8, p.py - 8, p.px + 8, p.py + 8]);
  zones.forEach(([, b]) => boxes.push([M.l, y(b), M.l + 60, y(b) + 20]));
  const hits = (b) => boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
  pts.forEach((p) => {
    const w = p.t.label.length * 6;
    const spots = [
      [p.px + 12, p.py + 4, 'start', [p.px + 11, p.py - 8, p.px + 12 + w, p.py + 7]],
      [p.px - 12, p.py + 4, 'end', [p.px - 12 - w, p.py - 8, p.px - 11, p.py + 7]],
      [p.px, p.py - 13, 'middle', [p.px - w / 2, p.py - 25, p.px + w / 2, p.py - 10]],
      [p.px, p.py + 22, 'middle', [p.px - w / 2, p.py + 10, p.px + w / 2, p.py + 25]],
      [p.px + 8, p.py - 13, 'end', [p.px + 8 - w, p.py - 25, p.px + 8, p.py - 10]],
      [p.px + 8, p.py + 22, 'end', [p.px + 8 - w, p.py + 10, p.px + 8, p.py + 25]],
    ];
    const fits = (b) => b[0] >= M.l && b[2] <= W - M.r && b[1] >= 0 && b[3] <= H - M.b;
    p.label = spots.find(([, , , b]) => fits(b) && !hits(b))
      || spots.find(([, , , b]) => fits(b)) || spots[0];
    boxes.push(p.label[3]);
  });
  pts.forEach((p) => {
    const choice = choiceOf(p.t, state.saved);
    const g = s('g', {
      class: `pt job-${p.t.job.toLowerCase()} is-${choice}${state.selected === p.t.id ? ' sel' : ''}`,
      tabindex: 0,
      role: 'button',
      'aria-label': [
        p.t.label, `${compact(p.t.potential.prompts)} prompts a month`, `${p.t.standing.share}% of answers`, p.t.job, CHOICE_LABEL[choice],
      ].join(', '),
    });
    g.append(s('circle', {
      cx: p.px, cy: p.py, r: 14, class: 'hit',
    }));
    g.append(s('circle', {
      cx: p.px, cy: p.py, r: 7, class: 'mark',
    }));
    g.append(s('text', {
      x: p.label[0], y: p.label[1], 'text-anchor': p.label[2], class: 'pt-label',
    }, p.t.label));
    g.addEventListener('click', () => select(p.t.id));
    g.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); select(p.t.id); }
    });
    g.addEventListener('mouseenter', () => tip(p));
    g.addEventListener('mouseleave', () => tip(null));
    svg.append(g);
  });
  const legend = h(
    'div',
    'map-legend',
    JOBS.map((j) => jobChip(j)),
    h('span', 'key', h('i', 'k-focus'), 'Focus'),
    h('span', 'key', h('i', 'k-watch'), 'Watch'),
    h('span', 'key', h('i', 'k-skip'), 'Skip'),
  );
  const tipEl = h('div', 'tip');
  tipEl.hidden = true;
  return h(
    'section',
    'card map-card',
    h('div', 'card-head', h('h2', null, 'Where the questions are, and how often the brand is named'), legend),
    h('div', 'map-wrap', svg, tipEl),
    h('p', 'muted caption', 'Right is more demand; up is a larger share of the brand mentions in AI answers. Pick a topic to see its data and suggested changes.'),
  );
}

/* ---------- 1 Decide: the table ---------- */

function table(themes) {
  const c = counts(state.data.themes, state.saved);
  const chips = h('div', 'chips');
  [['all', 'All'], ...JOBS.map((j) => [j, j]), ['focus', 'Focus']].forEach(([id, label]) => {
    chips.append(btn(`chip${state.filter === id ? ' on' : ''}`, `${label} ${c[id]}`, () => {
      state.filter = id;
      render();
    }, { 'aria-pressed': String(state.filter === id) }));
  });
  const th = (label, key, cls = '') => {
    const cell = h('th', cls);
    if (!key) { cell.append(label); return cell; }
    const on = state.sort.key === key;
    const down = state.sort.dir < 0;
    let aria = 'none';
    let arrow = '';
    if (on) {
      aria = down ? 'descending' : 'ascending';
      arrow = down ? ' ↓' : ' ↑';
    }
    cell.setAttribute('aria-sort', aria);
    cell.append(btn(`sort${on ? ' on' : ''}`, [label, arrow], () => {
      state.sort = { key, dir: on ? -state.sort.dir : -1 };
      render();
    }));
    return cell;
  };
  const maxShare = Math.max(...state.data.themes.map((t) => t.standing.share));
  const rows = sortBy(filtered(themes, state.saved, state.filter), state.sort.key, state.sort.dir);
  const tbody = h('tbody');
  rows.forEach((t) => {
    const choice = choiceOf(t, state.saved);
    const tr = h('tr', `is-${choice}${state.selected === t.id ? ' sel' : ''}`);
    tr.addEventListener('click', () => select(t.id));
    const name = btn('name', t.label, (ev) => { ev.stopPropagation(); select(t.id); });
    const bar = h('span', 'bar');
    bar.style.setProperty('--w', `${(100 * t.standing.share) / maxShare}%`);
    tr.append(
      h('td', 'topic', name, t.strategy.named ? h('span', 'tag', word('growth')) : null),
      h('td', null, jobBadge(t.job)),
      h('td', 'num', compact(t.potential.prompts)),
      h('td', null, h('div', 'share', h('span', 'num', `${t.standing.share}%`), bar)),
      h('td', 'num', t.standing.peer?.ratio ? `${t.standing.peer.ratio}×` : '–'),
      h('td', 'num', compact(t.potential.visits)),
      h('td', 'num', compact(t.potential.aiVisits)),
      h('td', 'decision', choiceControl(t)),
    );
    tbody.append(tr);
  });
  if (!rows.length) {
    const td = h('td', 'empty', 'No topics here.');
    td.colSpan = 8;
    tbody.append(h('tr', null, td));
  }
  const thead = h('thead', null, h(
    'tr',
    null,
    th('Topic'),
    th('Job'),
    th('Prompts a month', 'prompts', 'num'),
    th('Share of answers', 'share'),
    th(`vs ${word('peer')}`, 'peer', 'num'),
    th('Site visits', 'visits', 'num'),
    th('AI visits', 'ai', 'num'),
    th('Decision'),
  ));
  return h(
    'section',
    'card',
    h('div', 'card-head', h('h2', null, 'Topics'), chips),
    h('div', 'table-wrap', h('table', 'topics', thead, tbody)),
  );
}

/* ---------- 1 Decide: the side pane ---------- */

// The figures the path does not show, folded under it
function facts(t) {
  const { potential: p, standing: st, strategy } = t;
  // topic volumes step month to month: the raw change can mislead, so a like-for-like one wins
  const d = p.changeLikeForLike ?? change(p.prompts, p.promptsBefore);
  const since = p.changeLikeForLike != null ? 'on the topics both reads share' : 'since the last read, raw';
  return h(
    'dl',
    'facts',
    d != null ? h('dt', null, 'Asked') : null,
    d != null ? h('dd', null, `${d > 0 ? '+' : ''}${d}% ${since}`) : null,
    h('dt', null, 'Visits'),
    h('dd', null, `${compact(p.visits)} on the sites, ${compact(p.aiVisits)} from AI assistants`),
    h('dt', null, 'By site'),
    h('dd', null, Object.entries(p.bySite).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k} ${compact(v)}`)
      .join(' · ')),
    st.rank ? h('dt', null, 'In answers') : null,
    st.rank ? h('dd', null, `Rank ${st.rank} by brand mentions`) : null,
    h('dt', null, word('peers')),
    h('dd', null, st.peer?.ratio ? `${st.peer.ratio}× the ${word('peer')} (${peerName(st.peer)})` : '–'),
    h('dt', null, 'Strategy'),
    h('dd', null, strategy.text, strategy.source ? h('span', 'muted', ` · ${strategy.source}`) : null),
  );
}

// Every source the run used or looked for, with what it feeds and whether it was included
const STATUS = { included: 'Included', partial: 'Partial', missing: 'Missing' };
function dataSources() {
  const list = state.data.meta.dataSources;
  if (!list?.length) return null;
  const n = (k) => list.filter((x) => x.status === k).length;
  const order = Object.keys(STATUS);
  const summary = order.filter((k) => n(k)).map((k) => `${n(k)} ${STATUS[k].toLowerCase()}`).join(' · ');
  const sorted = [...list].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  const rows = sorted.map((x) => h(
    'li',
    `source source-${x.status}`,
    h('div', 'source-head', h('span', `status status-${x.status}`, h('i', 'status-icon'), STATUS[x.status] || x.status), h('b', null, x.name)),
    h('p', 'source-used', x.used),
    h('p', 'muted', x.detail),
  ));
  return [`Data sources: ${summary}`, h('section', 'sources', h('ul', null, rows))];
}

// A change in a list: the draft of its page, if there is one, and the way to it
function draftLine(x) {
  const d = state.drafts[x.id];
  const demo = state.demo[pageKey(x.page)];
  if (!d && !demo) return null;
  const to = (label, href) => node('a', {
    class: 'swc-Link', href: onSite(href), target: '_blank', rel: 'noopener',
  }, label);
  if (!d) return h('p', 'draft-line', to('Open the demo page with the Advisor', `${demo}/?rail`));
  const [variant, label] = {
    prepared: ['positive', 'A draft is ready'], edited: ['notice', 'A draft, edited by a person'], stale: ['notice', 'A draft, out of date'], missing: ['neutral', 'A draft is listed, not found'],
  }[d.status];
  let open = to('Preview the change in the page', `${d.page}/?rail`);
  // in the workspace the draft is a document to open; the panel closes to show it
  const hash = workspaceHash(state.ctx, d.draft);
  if (hash && typeof state.actions?.setHash === 'function') {
    open = node('a', { class: 'swc-Link', href: '#', role: 'button' }, 'Open the draft');
    open.addEventListener('click', (ev) => {
      ev.preventDefault();
      state.actions.setHash(hash);
      state.actions.closeLibrary?.();
    });
  }
  return h('p', 'draft-line', light(variant, label), d.status === 'missing' ? null : open);
}

// events, newest first, each as a sentence
function historyList(events) {
  const { people } = state.team;
  return node('ol', { class: 'activity' }, events.map((e) => node('li', null, nameOf(people, e.by) ? avatar(nameOf(people, e.by), e.by === me() && 'you') : null, node('span', null, eventLine(e, people, state.data.themes)))));
}

// Who cares for a topic: its owner and the people who contribute. Listed people can change it.
function careRow(t) {
  const { people, activity } = state.team;
  const list = peopleOf(people);
  const owner = ownerOf(people, t.id);
  if (!list.length) return h('p', 'muted care', 'Nobody is listed yet. Add people in the People step.');
  if (!canEditTeam()) {
    const names = contributorsOf(people, t.id).map((id) => nameOf(people, id));
    return h('p', 'muted care', names.length ? `Contributing: ${names.join(', ')}.` : 'Nobody contributes yet.', state.team.canSave ? ' Add yourself to change who cares for this topic.' : ' Sign in through Experience Workspace to change this.');
  }
  const pick = node('select', { 'aria-label': `${t.label}: owner` }, node('option', { value: '' }, 'No owner'), list.map((p) => node('option', { value: p.id, selected: p.id === owner }, p.name)));
  pick.addEventListener('change', () => {
    const to = pick.value || null;
    saveTeam((doc) => setOwner(doc, t.id, to), { type: 'owner', topic: t.id, to });
  });
  const suggested = suggestedOwner(people, activity, t.id);
  const helps = contributorsOf(people, t.id);
  const boxes = list.filter((p) => p.id !== owner).map((p) => {
    const box = node('input', { type: 'checkbox', checked: helps.includes(p.id) });
    box.addEventListener('change', () => saveTeam((doc) => setContributor(doc, t.id, p.id, box.checked), {
      type: 'contributor', topic: t.id, to: p.id, value: box.checked ? 'on' : 'off',
    }));
    return node('label', null, box, p.name);
  });
  return h(
    'div',
    'care',
    h('div', 'decide-row', h('span', null, 'Owner'), pick),
    suggested ? h('p', 'muted', `${nameOf(people, suggested)} did the most on this topic so far.`) : null,
    boxes.length ? h('div', 'decide-row helps', h('span', null, 'Contributing'), h('div', 'boxes', boxes)) : null,
  );
}

function side() {
  const t = state.selected && themeById(state.selected);
  if (!t) {
    const rules = h('dl', 'facts rules');
    JOBS.forEach((j) => rules.append(h('dt', null, jobBadge(j)), h('dd', null, state.data.meta.jobRule?.[j] || '')));
    const notes = h('div', 'notes');
    state.data.notes.forEach((n) => notes.append(h('div', 'note', h('h3', null, n.title), h('p', null, n.text))));
    const sources = dataSources();
    return h('aside', 'side', h('h2', null, 'How to read this'), rules, h('h2', null, word('notes')), notes, sources && disclosure(sources));
  }
  const { meta } = state.data;
  const choice = choiceOf(t, state.saved);
  const st = standingOf(state.pages, t, null);
  const strategy = t.strategy?.text && `${t.strategy.text}${/[.!?]$/.test(t.strategy.text) ? '' : '.'}${t.strategy.source ? ` Source: ${t.strategy.source}.` : ''}`;
  return h(
    'aside',
    'side',
    h(
      'div',
      'reader',
      h('div', 'side-head', h('h2', null, t.label), btn('close', '×', () => select(null), { 'aria-label': 'Close topic' })),
      h('div', 'state', jobBadge(t.job), ownerLine(t, state.team.people)),
      h('p', 'reading', topicReading(topicOf(t), t, meta)),
      h('div', 'decide-row', h('span', null, 'Decision'), choiceControl(t)),
      careRow(t),
      topicPath(t, meta, state.pages),
      waitingList(t, state.pages, state.team, { extra: (w, x) => draftLine(x) }),
      t.suggestions?.length ? h(
        'p',
        'to-plan',
        choice === 'focus'
          ? btn('secondary', 'See them in the plan', () => {
            state.view = 'plan';
            render();
            document.getElementById(`plan-${t.id}`)?.scrollIntoView();
          })
          : h('span', 'muted', 'Put the topic on Focus to add these changes to the plan.'),
      ) : null,
      st?.rows.length ? [
        h('h3', 'plain', 'The topic’s pages, by visits from Google and ChatGPT'),
        rankedPages(st),
      ] : null,
      disclosure(
        [`Why ${t.job}`, h('p', null, meta.jobRule?.[t.job] || ''), strategy && h('p', 'muted', strategy)],
        ['About these numbers', aboutPath(t, state.pages, state.pagesMeta)],
        st?.rows.length ? ['Why this ranking', h('p', null, RANK_WHY)] : null,
        ['More figures', facts(t)],
        historyOfTopic(state.team.activity, t.id).length ? ['What people did on this topic', historyList(historyOfTopic(state.team.activity, t.id).slice(0, 12))] : null,
      ),
    ),
  );
}

function decide() {
  const { themes } = state.data;
  return h('main', 'decide', h('div', 'col', map(themes), table(themes)), side());
}

/* ---------- 2 Plan ---------- */

function evidence(items) {
  const ul = h('ul', 'why');
  items.forEach((e) => ul.append(h('li', null, h('span', `kind kind-${e.kind.toLowerCase().replace(/\s+/g, '-')}`, e.kind), ' ', e.text)));
  return ul;
}

function changeCard(t, x) {
  const actions = h('div', 'actions');
  if (canDraft()) {
    actions.append(btn('primary', 'Draft in chat', () => {
      draft(draftPrompt(t, x, state.data.meta));
      state.team.record({ type: 'asked', topic: t.id, change: x.id }).then(render, () => {});
    }));
  }
  actions.append(link('secondary', 'Open page', x.page));
  // what became of the change, and what its page gets now
  const { people, activity } = state.team;
  const task = taskOf(activity, x.id);
  const by = nameOf(people, task.by);
  const gets = waitingOf({ suggestions: [x] }, state.pages, null)[0].detail;
  return h(
    'article',
    'change',
    node('p', { class: 'asks' }, by ? avatar(by, task.by === me() && 'you') : null, node('span', { class: TASK_CLASS[task.status] }, taskLabel(task, people))),
    h('h4', null, x.title),
    h('p', 'page', shortPage(x)),
    h('p', 'muted gets', `The page now: ${gets}.`),
    h('p', 'what', x.what),
    patternList(x),
    evidence(x.evidence || []),
    draftLine(x),
    actions,
  );
}

// Where the pattern fits a change: what else the page needs, by job
function patternList(x) {
  const pattern = x.pattern && state.data.meta.pattern;
  if (!pattern) return null;
  return h(
    'div',
    'pattern',
    h('p', 'pattern-title', pattern.title),
    h('ul', null, pattern.parts.map((p) => h('li', null, goalTag(p.goal), h('b', null, p.name), ' ', p.text))),
  );
}

// The study's two jobs
function goalsCard() {
  const { goals } = state.data.meta;
  if (!goals) return null;
  const col = (g) => h(
    'div',
    `goal goal-${g}`,
    h('h3', null, goalTag(g), goals[g].label),
    h('p', null, goals[g].text),
    h('dl', 'goal-facts', h('dt', null, 'Pages'), h('dd', null, goals[g].pages), h('dt', null, 'Measured by'), h('dd', null, goals[g].metric)),
  );
  return h(
    'section',
    'card goals',
    h('div', 'goal-cols', GOALS.filter((g) => goals[g]).map(col)),
    h('p', 'muted', 'A page seen but never chosen builds awareness and loses the visit; a page built to be chosen but never seen never gets the visit.'),
  );
}

function plan() {
  const focus = planOf(state.data.themes, state.saved);
  const watching = state.data.themes.filter((t) => choiceOf(t, state.saved) === 'watch');
  const skipped = state.data.themes.filter((t) => choiceOf(t, state.saved) === 'skip');
  const n = focus.reduce((a, t) => a + (t.suggestions?.length || 0), 0);
  const nav = h('nav', 'plan-nav', h('h3', null, 'On Focus'));
  focus.forEach((t) => nav.append(btn('nav-item', [h('span', 'nav-name', t.label), jobChip(t.job), h('span', 'count', t.suggestions.length)], () => document.getElementById(`plan-${t.id}`)?.scrollIntoView({ behavior: 'smooth' }))));
  const others = (label, list) => (list.length ? h('div', 'others', h('h3', null, label), h('p', 'muted', list.map((t) => t.label).join(' · '))) : null);
  [others('Watching', watching), others('Skipped', skipped)].filter(Boolean).forEach((el) => nav.append(el));
  const body = h('div', 'plan-body');
  body.append(h(
    'div',
    'plan-head',
    h('div', null, h('h2', null, `${n} changes for ${focus.length} topics on Focus`), h('p', 'muted', 'Each change names a page, what to change, and why, grouped by the job it does. Drafting puts a prompt in the chat, ready to review and send.')),
    canDraft() && focus.length ? btn('primary', 'Draft the plan in chat', () => draft(planPrompt(focus, state.data.meta))) : null,
  ));
  const goals = goalsCard();
  if (goals) body.append(goals);
  if (!focus.length) {
    body.append(h('div', 'card empty-plan', h('p', null, 'No topic is on Focus yet.'), btn('secondary', 'Go to Decide', () => { state.view = 'decide'; render(); })));
  }
  focus.forEach((t) => {
    const sec = h(
      'section',
      'card plan-topic',
      h('div', 'card-head', h('div', 'plan-title', h('h3', null, t.label), jobBadge(t.job), h('span', 'muted', `${compact(t.potential.prompts)} prompts a month · ${t.standing.share}% of answers`), ownerLine(t, state.team.people)), choiceControl(t)),
      byGoal(t.suggestions).map((g) => h(
        'div',
        'goal-group',
        h('h4', 'goal-head', goalTag(g.goal), goalLabel(g.goal, state.data.meta.goals), h('span', 'muted', `${g.items.length} · ${state.data.meta.goals?.[g.goal]?.metric || ''}`)),
        h('div', 'changes', g.items.map((x) => changeCard(t, x))),
      )),
    );
    sec.id = `plan-${t.id}`;
    body.append(sec);
  });
  const { study } = state.data.meta;
  if (study?.url) body.append(h('p', 'muted foot', 'Study: ', link(null, study.title || study.url, study.url)));
  return h('main', 'plan', nav, body);
}

/* ---------- 3 People ---------- */

// A colleague is added by name and address; the address is hashed here and not kept
function addForm() {
  const name = node('input', {
    type: 'text', placeholder: 'Name', 'aria-label': 'Name', required: true,
  });
  const email = node('input', {
    type: 'email', placeholder: 'Address they sign in with', 'aria-label': 'Address', required: true,
  });
  const form = node('form', { class: 'add-person' }, name, email, node('button', { type: 'submit', class: 'secondary' }, 'Add'));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const id = await personId(email.value);
    if (!id || !name.value.trim()) return;
    const label = name.value;
    saveTeam((doc) => addPerson(doc, id, label), { type: 'joined', to: id });
  });
  return form;
}

function peopleView() {
  const { team } = state;
  const { themes } = state.data;
  const list = peopleOf(team.people);
  const cards = list.map((p) => {
    const topics = topicsOfPerson(team.people, p.id, themes);
    const waits = forPerson(team.people, team.activity, p.id, themes, state.saved, choiceOf).length;
    const history = historyOfPerson(team.activity, p.id);
    const row = (role) => {
      const mine = topics.filter((x) => x.role === role);
      return mine.length ? h('p', null, h('b', null, role === 'owner' ? 'Owns ' : 'Contributes to '), mine.flatMap((x, i) => [i ? ', ' : '', btn('name', x.theme.label, () => { state.view = 'decide'; state.selected = x.theme.id; render(); })])) : null;
    };
    return h(
      'section',
      'card person',
      h('div', 'card-head', node('span', { class: 'owner who' }, avatar(p.name, p.id === me() && 'you'), h('h3', null, p.name), p.id === me() ? h('span', 'muted', 'you') : null), h('span', 'muted', `${waits} change${waits === 1 ? '' : 's'} waiting · listed since ${dateLabel(p.joined)}`)),
      row('owner'),
      row('contributor'),
      topics.length ? null : h('p', 'muted', 'No topic yet. Open a topic in Decide to make them its owner or a contributor.'),
      h('h4', null, 'Involvement'),
      history.length ? historyList(history.slice(0, 8)) : h('p', 'muted', 'Nothing logged yet.'),
      history.length > 8 ? h('p', 'muted', `And ${history.length - 8} earlier.`) : null,
    );
  });
  const open = themes.filter((t) => !ownerOf(team.people, t.id));
  let how = 'Sign in through Experience Workspace to add people or change who cares for a topic.';
  if (canEditTeam()) how = 'Add a colleague by name and the address they sign in with. The address is kept as a hash, never as text.';
  else if (team.canSave) how = 'You are signed in but not listed. Use “Add me” at the top right, then you can add others.';
  return h(
    'main',
    'people',
    h(
      'div',
      'people-body',
      h('div', 'plan-head', h('div', null, h('h2', null, `${list.length} ${list.length === 1 ? 'person' : 'people'}, ${themes.length - open.length} of ${themes.length} topics with an owner`), h('p', 'muted', how)), canEditTeam() ? addForm() : null),
      open.length ? h('p', 'muted', `Without an owner: ${open.map((t) => t.label).join(' · ')}.`) : null,
      h('div', 'people-grid', cards),
      list.length ? null : h('div', 'card', h('p', null, 'Nobody is listed yet.')),
    ),
  );
}

/* ---------- boot ---------- */

function render() {
  if (!state.data) return;
  const keep = [...app.querySelectorAll('[data-scroll]')].map((el) => [el.dataset.scroll, el.scrollTop]);
  const views = { plan, people: peopleView };
  app.replaceChildren(header(), (views[state.view] || decide)());
  const areas = app.querySelectorAll('main > *');
  areas.forEach((el, i) => { el.dataset.scroll = `${state.view}-${i}`; });
  keep.forEach(([k, top]) => {
    const el = app.querySelector(`[data-scroll="${k}"]`);
    if (el) el.scrollTop = top;
  });
}

// The page index and the drafts add to what is said about a topic; the panel works without them
async function loadPages(get) {
  const index = await get('pages.json');
  if (!index) return;
  const files = await Promise.all(Object.values(index.files || {}).map((f) => get(f)));
  state.pages = Object.assign({}, ...files.map((f) => f?.pages || {}));
  state.pagesMeta = index.meta;
  state.demo = Object.fromEntries(Object.entries(index.demo || {})
    .map(([path, key]) => [key, path]));
}

// Each draft with its status, from the fingerprints of the page and the draft as they are now
async function loadDrafts(get) {
  const doc = await get('drafts.json');
  const print = (path) => fetch(plainUrl(path), { cache: 'no-store' })
    .then((r) => (r.ok ? r.text() : null)).then((text) => (text == null ? null : fingerprint(text)))
    .catch(() => null);
  await Promise.all(Object.entries(doc?.drafts || {}).map(async ([page, entry]) => {
    if (!entry?.draft || !entry?.source) return;
    const [now, draftNow] = await Promise.all([print(entry.source), print(entry.draft)]);
    const d = { page, ...entry, status: draftStatus(entry, { page: now, draft: draftNow }) };
    (entry.changes || []).forEach((id) => { state.drafts[id] = d; });
  }));
}

async function load() {
  const get = (f) => fetch(`${BASE}/${f}`, { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [data, saved, team] = await Promise.all([
    fetch(DATA, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${DATA} returned ${r.status}`)))),
    get('focus.json'),
    loadTeam({ token: state.token, target: state.target, base: BASE }),
    loadPages(get),
    loadDrafts(get),
  ]);
  state.data = data;
  state.saved = saved;
  state.team = team;
  if (state.selected && !themeById(state.selected)) state.selected = null;
  render();
  // a link from the rail names the topic: in the plan, start at it
  if (state.view === 'plan' && state.selected) document.getElementById(`plan-${state.selected}`)?.scrollIntoView();
}

async function boot() {
  const inFrame = window.parent !== window;
  if (!inFrame || params.has('path')) { await load(); return; }
  const nx = params.get('nx') ? `https://${params.get('nx')}--da-nx--adobe.aem.live` : 'https://da.live';
  const timer = setTimeout(() => {
    app.append(h('p', 'save error', 'No answer from Experience Workspace after 8 seconds: close and open Brand visibility again.'));
  }, 8000);
  const { default: DA_SDK } = await import(`${nx}/nx/utils/sdk.js`);
  const sdk = await DA_SDK;
  clearTimeout(timer);
  state.actions = sdk.actions;
  state.token = sdk.token;
  state.ctx = sdk.context || sdk.project || {};
  state.target = sourceTarget(sdk.context, window.location.hostname);
  await load();
}

boot().catch((e) => {
  app.replaceChildren(h('p', 'save error', `Could not load: ${e.message}`));
});
