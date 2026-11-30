/* eslint no-use-before-define: ["error", { "functions": false }] */
/*
 * Brand Visibility Advisor (the rail): one scroll about the topic strategy and what this page
 * adds to it.
 * First the topic the page feeds, for both readers: its job in the plan, where the brand
 * stands in the answers, how people arrive. Then the page among the topic's pages. Last, for
 * the person who owns the content: the change to make and the page's own (small) numbers.
 * It is a panel of Experience Workspace (it asks the workspace which page is open) and also a
 * static page that takes ?path= (a path of this site, or the URL of a real page), so it can be
 * shown beside a page before a proxy injects it. scripts/bv-rail.js puts it in an iframe.
 * Data: /brand-visibility/pages.json and the page files it names, brand-visibility.json (topics)
 * and focus.json (choices), all written elsewhere. The rail writes nothing to the site: "not
 * meant for AI answers" stays in this browser, and a topic is put on Focus in the panel.
 * A page can have a draft (drafts.json): a copy with the suggested changes applied. The rail
 * says what state it is in and what it changes. Beside a page it asks the page to show the
 * draft in place (bv-draft.js); in Experience Workspace it opens the draft, which is a document
 * of its own. Opened on a draft, the rail is about the page the draft is of.
 * The people come from people.json and what they did from activity.json (people.js). In
 * Experience Workspace the signed-in person can ask for, approve or skip a change, which is
 * logged; beside a page nobody is signed in and the rail only shows.
 * Built with Spectrum 2 web components (swc-*), loaded by index.html.
 */
import {
  draftPrompt, compact, goalLabel, choiceOf, sourceTarget,
} from '../model.js';
import {
  resolvePage, fileOf, railState, topicsOf, suggestionsOf, sourceFacts, peekLine, ideaPrompt,
  EXCLUDED_KEY, excludedDoc, isExcluded, shortKey, dateLabel, topicReading, count,
  changesReading, standingOf, pageKey, workspacePath, draftOf, plainUrl, fingerprint, draftStatus,
  openFacts, draftReading, standingReading, draftAt, draftDiff, workspaceHash, previewOrigin,
} from './page-model.js';
import {
  nameOf, ownerOf, taskOf, taskLabel, forPerson, historyOfChange, eventLine, first,
} from '../people.js';
import { loadTeam } from '../store.js';
import {
  h, link, light, button, avatar, avatarSrc, jobBadge, CHOICE_LIGHT, icon, head, TASK_CLASS,
  disclosure, windowLabel, topicPath, aboutPath, ownerLine, waitingList, rankedPages, RANK_WHY,
} from '../advisor.js';

const BASE = '/brand-visibility';
const PANEL = '/tools/brand-visibility/index.html';
const params = new URLSearchParams(window.location.search);
// the page the rail is about: given in the address, or the page open in Experience Workspace
let REF = params.get('path') || params.get('url');
const app = document.getElementById('app');
const state = {
  pages: null,
  data: null,
  saved: null,
  excluded: null,
  tab: 'page',
  team: null,
  token: null,
  actions: null,
  draft: null,
  drafts: null,
  onDraft: false,
  ctx: null,
};
// in Experience Workspace a link leaves the panel: it names the preview site in full
const site = (path) => `${state.actions ? previewOrigin(state.ctx) : ''}${path}`;

// the signed-in person, once they are in the people file
const me = () => (state.team.known
  ? { id: state.team.me.id, name: nameOf(state.team.people, state.team.me.id) } : null);
const mine = () => {
  const { people, activity } = state.team;
  return forPerson(people, activity, me()?.id, state.data.themes, state.saved, choiceOf);
};

const readExcluded = () => {
  try {
    return JSON.parse(localStorage.getItem(EXCLUDED_KEY)) || { pages: [] };
  } catch {
    return { pages: [] };
  }
};
function setExcluded(key, on) {
  state.excluded = excludedDoc(state.excluded, key, on);
  try {
    localStorage.setItem(EXCLUDED_KEY, JSON.stringify(state.excluded));
  } catch { /* private mode: the choice lasts until the page is closed */ }
  render();
}

// The prompt goes to the clipboard and the line above the button says so; the rail is not
// drawn again, so an open "Why this change" stays open
// about: { topic, change } when the prompt asks for a draft of a change, which is logged
async function copy(text, about) {
  if (about && me()) state.team.record({ type: 'asked', ...about }).catch(() => {});
  const note = app.querySelector('.copied');
  app.querySelector('.prompt-text')?.remove();
  // in Experience Workspace the prompt goes into the chat, for the person to read and send
  if (typeof state.actions?.setPrompt === 'function') {
    state.actions.setPrompt(text, { autoSend: false });
    note.textContent = 'The prompt is in the chat. Read it, then send it.';
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    note.textContent = 'Prompt copied. Paste it into your assistant to draft the change.';
  } catch {
    note.textContent = 'Copy the prompt from here:';
    const ta = h('textarea', { class: 'prompt-text', readonly: true, 'aria-label': 'Draft prompt' });
    ta.value = text;
    note.after(ta);
    ta.select();
  }
}

const say = (text) => {
  const note = app.querySelector('.copied');
  if (note) note.textContent = text;
};

// what the signed-in person did to a change is logged; the rail shows it at once
async function record(event, done) {
  if (!me()) {
    say('Open the Advisor in Experience Workspace and sign in to do this.');
    return;
  }
  const saving = state.team.record(event);
  render();
  try {
    await saving;
    if (done) say(done);
  } catch (e) {
    render();
    say(`Not saved: ${e.message}.`);
  }
}

function header(res) {
  return h(
    'header',
    { class: 'rail-head' },
    h(
      'div',
      { class: 'row' },
      h('h1', null, 'Brand Visibility Advisor'),
      me() && h('swc-action-button', { quiet: true, size: 's', title: `Signed in as ${me().name}` }, h('swc-avatar', {
        slot: 'icon', src: avatarSrc(me().name, true), alt: '', decorative: true,
      }), me().name),
    ),
    h('p', { class: 'muted stands' }, `Data as of ${dateLabel(state.data.meta.asOf)}. `, res.demo && res.page && ['This demo page stands for ', link('swc-Link--secondary', shortKey(res.key), res.page.url), '.']),
  );
}

// Spectrum tabs: the tab list stays, the panel of the selected tab scrolls
const TABS = [['page', 'This page'], ['you', 'For you'], ['task', 'Task']];
function tabsOf(content) {
  const tasks = mine().length;
  const tabs = h(
    'swc-tabs',
    { selected: state.tab, 'accessible-label': 'Brand Visibility Advisor' },
    TABS.map(([id, label]) => h('swc-tab', { 'tab-id': id }, id === 'you' && me() ? `${label} (${tasks})` : label)),
    TABS.map(([id]) => h(
      'swc-tab-panel',
      { slot: 'tab-panel', 'tab-id': id, class: 'rail-body' },
      id === state.tab && content,
    )),
  );
  // on the first draw the panels can be in place before the tabs know them: say which one shows
  customElements.whenDefined('swc-tab-panel').then(() => requestAnimationFrame(() => {
    tabs.querySelectorAll('swc-tab-panel').forEach((panel) => {
      panel.selected = panel.getAttribute('tab-id') === state.tab; // eslint-disable-line no-param-reassign
    });
  }));
  tabs.addEventListener('change', () => {
    if (tabs.selected && tabs.selected !== state.tab) {
      state.tab = tabs.selected;
      render();
    }
  });
  return tabs;
}

// Google, ChatGPT and the rest: visits and the share that engaged
function arrivalsTable(facts) {
  const rows = facts.map((f) => {
    let engaged = '–';
    if (f.engaged != null) engaged = `${f.engaged}%`;
    else if (f.few) engaged = 'too few to say';
    return h(
      'tr',
      null,
      h('th', { scope: 'row' }, f.label),
      h('td', { class: 'num' }, f.visits ? compact(f.visits) : '–'),
      h('td', { class: `num wide${f.engaged == null ? ' muted' : ''}` }, engaged),
    );
  });
  return h(
    'table',
    null,
    h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'From'), h('th', { scope: 'col', class: 'num' }, 'Visits'), h('th', { scope: 'col', class: 'num wide' }, 'Engaged'))),
    h('tbody', null, rows),
  );
}

// The change to make: the one tinted block of the rail
function todo({ theme, s }, withButton) {
  const { meta } = state.data;
  const { people, activity } = state.team;
  const task = taskOf(activity, s.id);
  const owner = nameOf(people, ownerOf(people, theme.id));
  const open = h('a', { class: 'swc-Link', href: '#', role: 'button' }, 'Open the task');
  open.addEventListener('click', (e) => {
    e.preventDefault();
    state.tab = 'task';
    render();
  });
  const evidence = h('ul', { class: 'evidence' }, (s.evidence || []).map((e) => h('li', null, h('b', null, `${e.kind}:`), ' ', e.text)));
  return h(
    'div',
    { class: 'todo' },
    h('p', { class: 'asks' }, owner ? avatar(owner) : icon('edit'), h('span', null, owner ? [h('b', null, owner), ' owns the topic'] : 'The topic has no owner yet', ' · ', h('span', { class: TASK_CLASS[task.status] }, taskLabel(task, people)), ' · ', open)),
    h('swc-badge', { variant: 'informative', outline: true }, goalLabel(s.goal, meta.goals)),
    h('h3', null, s.title),
    h('p', null, s.what),
    (s.evidence || []).length ? h('swc-accordion', {
      quiet: true, size: 's', density: 'compact', level: '4',
    }, h('swc-accordion-item', null, h('span', { slot: 'label' }, 'Why this change'), evidence)) : null,
    withButton && button({ variant: 'secondary', 'fill-style': 'outline', size: 's' }, state.actions ? 'Put the draft prompt in the chat' : 'Copy the draft prompt', () => copy(draftPrompt(theme, s, meta), { topic: theme.id, change: s.id })),
  );
}

// First, for both readers: the topic the page contributes to, as the path a question takes
function topicSection(topic, theme, key, others) {
  const { meta } = state.data;
  const { pages } = state.pages;
  const strategy = theme.strategy?.text
    && `${theme.strategy.text}${/[.!?]$/.test(theme.strategy.text) ? '' : '.'}${theme.strategy.source ? ` Source: ${theme.strategy.source}.` : ''}`;
  return h(
    'section',
    { class: 'reader', 'aria-labelledby': 'topic-h' },
    head('topic-h', 'topic', topic.label, 'The topic this page contributes to'),
    h('div', { class: 'state' }, jobBadge(topic.job), light(...CHOICE_LIGHT[topic.choice]), ownerLine(theme, state.team.people)),
    h('p', { class: 'reading' }, topicReading(topic, theme, meta)),
    topicPath(theme, meta, pages),
    waitingList(theme, pages, state.team, { hereKey: key }),
    h('p', { class: 'topic-actions' }, link('swc-Link--standalone', topic.choice === 'Focus' ? 'Open the topic in the plan' : 'Open the topic in the plan to put it on Focus', site(`${PANEL}?view=plan&topic=${encodeURIComponent(topic.id)}`))),
    disclosure(
      [`Why ${topic.job}`, topic.jobText && h('p', null, topic.jobText), strategy && h('p', { class: 'muted' }, strategy)],
      ['About these numbers', aboutPath(theme, pages, state.pages.meta)],
    ),
    others.length ? h('p', { class: 'muted' }, `The page also feeds ${others.map((t) => `${t.label} (${t.job})`).join(', ')}.`) : null,
  );
}

// Second: the page among the pages that feed the topic, ranked by the visits they were found for
function standingSection(theme, key) {
  const st = standingOf(state.pages.pages, theme, key);
  return h(
    'section',
    { class: 'reader', 'aria-labelledby': 'among-h' },
    head('among-h', 'rank', 'This page among the topic’s pages', 'Visits from Google and ChatGPT'),
    h('p', { class: 'reading' }, standingReading(st)),
    st?.rows.length ? [rankedPages(st), disclosure(['Why this ranking', h('p', null, RANK_WHY)])] : null,
  );
}

// Last, for the person who owns the content: what to do here; the page's own numbers stay folded
// The rail sits in a page of this site (not in Experience Workspace, not on its own): that page
// can show the draft in place
const inPage = () => window.parent !== window && !state.actions;
const DRAFT_LIGHT = {
  prepared: ['positive', 'Ready to preview'], edited: ['notice', 'Edited by a person'], stale: ['notice', 'Out of date'], missing: ['neutral', 'Not found'],
};
function toggleDraft() {
  const d = state.draft;
  window.parent.postMessage({
    type: 'bv-draft', show: !d.showing, source: d.source, draft: d.draft,
  }, window.location.origin);
}
// From the page to its draft and back. In Experience Workspace both are documents to open; the
// workspace then starts the Advisor again for the document it shows.
function openDocument(docPath) {
  const hash = workspaceHash(state.ctx, docPath);
  if (hash && typeof state.actions?.setHash === 'function') {
    state.actions.setHash(hash);
    return;
  }
  window.open(docPath.replace(/\/index$/, '/'), inPage() ? '_top' : '_blank', 'noopener');
}

// The draft of this page: its state, what it carries, what is left open, where to edit it
function draftCard(items) {
  const d = state.draft;
  const [variant, ready] = DRAFT_LIGHT[d.status];
  // "preview" is what the page around the rail does; elsewhere the draft is read as a document
  const label = d.status === 'prepared' && !inPage() ? 'Ready to review' : ready;
  const carried = items.filter((it) => (d.changes || []).includes(it.s.id)).map((it) => it.s.title);
  const n = d.open.length;
  const marked = [d.changed && `${count(d.changed).toLowerCase()} block${d.changed === 1 ? '' : 's'} changed`, d.added && `${count(d.added).toLowerCase()} new`].filter(Boolean).join(', ');
  const { edit } = state.drafts.meta || {};
  const diff = d.diff && [d.diff.changed.length && `Changed against the page: ${d.diff.changed.join(', ')}.`, d.diff.added.length && `New: ${d.diff.added.join(', ')}.`].filter(Boolean).join(' ');
  return h(
    'div',
    { class: 'draft' },
    h('div', { class: 'state' }, h('h3', null, state.onDraft ? 'You are looking at the draft' : 'The draft of this page'), light(variant, label)),
    h('p', null, draftReading(d.status, d)),
    carried.length ? h('p', { class: 'muted' }, `It carries: ${carried.join('; ')}.`) : null,
    diff ? h('p', { class: 'muted' }, diff) : null,
    d.diff && !diff ? h('p', { class: 'muted' }, 'It says what the page says: nothing is changed.') : null,
    n ? h('p', { class: 'muted' }, `${count(n)} fact${n === 1 ? ' is' : 's are'} left open for the owner, in [brackets]: the page does not have ${n === 1 ? 'it' : 'them'}.`) : null,
    d.note ? h('p', { class: 'muted' }, d.note) : null,
    d.showing ? h('p', { class: 'showing' }, `Showing in the page now${marked ? `: ${marked}` : ''}.`) : null,
    d.error ? h('p', { class: 'muted' }, `The page could not show it: ${d.error}.`) : null,
    d.status === 'missing' ? null : h(
      'p',
      { class: 'links' },
      edit && !state.actions ? link('', 'Edit the draft', `${edit}${d.draft}`) : null,
      state.onDraft && !state.actions ? null : link('', state.actions ? 'Open the draft on the preview site' : 'Open the draft on its own', site(d.draft.replace(/\/index$/, '/'))),
    ),
  );
}

function pageSection(page, items) {
  const facts = sourceFacts(page);
  const { missing } = state.pages.meta;
  const { pattern, goals } = state.data.meta;
  const numbers = facts ? [
    arrivalsTable(facts),
    h('p', { class: 'muted note' }, `Small numbers: read them with the topic’s, not alone. Visits are sampled 1 in 100, ${windowLabel(state.pages.meta)}.`),
  ] : h('p', { class: 'muted' }, page.visits != null
    ? `${compact(page.visits)} visits landed here. Where they came from was not read for this page.`
    : 'No visits landed on this page in the window, or too few to be sampled.');
  const byGoal = (goal) => (pattern?.parts || []).filter((part) => part.goal === goal);
  return h(
    'section',
    { class: 'reader', 'aria-labelledby': 'page-h' },
    head('page-h', 'edit', 'What to do on this page', 'For the person who owns its content'),
    h('p', { class: 'reading' }, changesReading(items.length)),
    items.map((it) => todo(it, items.length > 1)),
    state.draft ? draftCard(items) : null,
    !items.length && pattern?.parts?.length ? ['seen', 'chosen'].filter((g) => byGoal(g).length).map((goal) => h(
      'div',
      { class: 'checklist' },
      h('swc-badge', { variant: 'informative', outline: true }, goalLabel(goal, goals)),
      h('ul', null, byGoal(goal).map((part) => h('li', null, h('b', null, part.name), h('span', { class: 'muted detail' }, part.text)))),
    )) : null,
    h('div', { class: 'cited' }, light('neutral', 'Cited in AI answers: not measured yet')),
    disclosure(
      ['This page’s own numbers', numbers],
      ['Why citations are not measured', h('p', null, missing?.citations || 'No source of citations by page is connected.')],
    ),
  );
}

const calm = (title, text) => h('section', { class: 'reader' }, h('h2', null, title), h('p', { class: 'reading' }, text));

// "For you": what waits on the person looking, on the topics on Focus they own or contribute to
function forYou() {
  if (!me()) {
    const signedIn = state.team.me;
    return calm('Nothing to show for you yet', signedIn
      ? `You are signed in as ${signedIn.name}, but not in the list of people yet. Add yourself in the plan (the People step).`
      : 'Nobody is signed in here. Open the Advisor in Experience Workspace to see the changes that wait on you.');
  }
  const { people } = state.team;
  const demo = Object.fromEntries(Object.entries(state.pages.demo || {}).map(([p, k]) => [k, p]));
  const tasks = mine();
  return h(
    'section',
    { class: 'reader' },
    h('h2', null, `${count(tasks.length)} change${tasks.length === 1 ? '' : 's'} wait${tasks.length === 1 ? 's' : ''} on you, ${first(me().name)}`),
    h('p', { class: 'for' }, 'On the topics on Focus that you own or contribute to'),
    h('ul', { class: 'tasks' }, tasks.map(({
      theme, s, task, role,
    }) => {
      const key = pageKey(s.page);
      const here = demo[key];
      const to = h('a', {
        class: 'swc-Link swc-Link--secondary', href: here ? site(`${here}/?rail`) : s.page, target: here && !state.actions ? '_top' : '_blank', rel: 'noopener',
      }, here ? 'Open the demo page' : shortKey(key));
      return h(
        'li',
        null,
        avatar(me().name, 'you'),
        h(
          'div',
          null,
          h('span', { class: 'title' }, s.title),
          h('span', { class: 'muted detail' }, `${theme.label} · you are its ${role} · ${taskLabel(task, people)}`),
          h('span', { class: 'detail' }, to),
        ),
      );
    })),
  );
}

// "Task": the change suggested on this page, and what people did about it so far
function taskTab(items) {
  if (!items.length) {
    return calm('No task on this page', 'No change is suggested here. If you see one, bring it to the person who owns the topic.');
  }
  const { theme, s } = items[0];
  const { people, activity } = state.team;
  const task = taskOf(activity, s.id);
  const owner = nameOf(people, ownerOf(people, theme.id));
  const history = historyOfChange(activity, s.id);
  const evidence = (s.evidence || []).find((e) => /data/i.test(e.kind)) || (s.evidence || [])[0];
  return h(
    'section',
    { class: 'reader' },
    h('p', { class: 'asks' }, owner ? avatar(owner) : icon('edit'), h('span', null, owner ? [h('b', null, owner), ' owns the topic'] : 'The topic has no owner yet')),
    h('h2', null, s.title),
    h('div', { class: 'state' }, h('swc-badge', { variant: 'informative', outline: true }, goalLabel(s.goal, state.data.meta.goals)), jobBadge(theme.job, `${theme.label} · ${theme.job}`)),
    h('p', { class: TASK_CLASS[task.status] }, taskLabel(task, people)),
    evidence && h('p', { class: 'reading' }, evidence.text),
    h('h3', null, 'The change'),
    h('p', null, s.what),
    h('h3', null, 'So far'),
    history.length
      ? h('ol', { class: 'activity' }, history.map((e) => h('li', null, nameOf(people, e.by) ? avatar(nameOf(people, e.by), e.by === me()?.id && 'you') : icon('edit'), h('span', null, eventLine(e, people, state.data.themes)))))
      : h('p', { class: 'muted' }, 'Nothing yet: nobody has asked for a draft, approved or skipped it.'),
  );
}

function taskFoot(foot, items) {
  if (!items.length) return;
  const { theme, s } = items[0];
  const about = { topic: theme.id, change: s.id };
  if (!me()) {
    foot.append(h('p', { class: 'muted' }, 'To approve or skip, open the Advisor in Experience Workspace and sign in.'));
    return;
  }
  foot.append(
    button({ variant: 'accent', size: 'l', justified: true }, 'Approve', () => record({ type: 'approved', ...about }, 'Approved and logged. Nothing was published.')),
    h(
      'swc-button-group',
      { class: 'foot-row', size: 'm' },
      button({ variant: 'secondary', 'fill-style': 'outline', size: 'm' }, 'Tweak', () => copy(draftPrompt(theme, s, state.data.meta), about)),
      button({ variant: 'secondary', 'fill-style': 'outline', size: 'm' }, 'Skip for now', () => record({ type: 'skipped', ...about }, 'Skipped for now and logged.')),
    ),
  );
}

function render() {
  const res = resolvePage(state.pages, REF);
  const excluded = isExcluded(state.excluded, res.key);
  const mode = railState(res.page, excluded);
  const topics = topicsOf(res.page, state.data.themes, state.saved, state.data.meta);
  const items = mode === 'unknown' || mode === 'excluded' ? [] : suggestionsOf(res.page, state.data.themes);
  const body = document.createDocumentFragment();
  const foot = h('footer', { class: 'rail-foot' }, h('p', { class: 'muted copied', role: 'status' }));

  if (state.tab === 'you') {
    body.append(forYou());
  } else if (state.tab === 'task') {
    body.append(...[taskTab(items)].flat());
    taskFoot(foot, items);
  } else if (mode === 'unknown') {
    body.append(calm('No data for this page', 'The last read has nothing for this page. Most pages will not contribute to AI answers, and that is fine.'));
  } else if (mode === 'excluded') {
    body.append(calm('Not meant for AI answers', 'This page is marked as not meant for AI answers, so nothing is suggested for it. The mark is kept in this browser only.'));
    foot.append(button({
      variant: 'secondary', 'fill-style': 'outline', size: 'l', justified: true,
    }, 'Suggest for this page again', () => setExcluded(res.key, false)));
  } else {
    // the topic first: a page alone has small numbers, the topic is what the plan is about
    const theme = topics[0] && state.data.themes.find((t) => t.id === topics[0].id);
    if (theme) {
      body.append(topicSection(topics[0], theme, res.key, topics.slice(1)), h('swc-divider', { size: 'm' }), standingSection(theme, res.key), h('swc-divider', { size: 'm' }));
    }
    body.append(pageSection(res.page, items));
    let label = 'Draft a version AI could cite';
    let prompt = () => ideaPrompt(res.page, topics, state.data.meta);
    if (items.length) {
      label = items.length === 1 ? 'Draft the change for this page' : 'Draft the first change';
      prompt = () => draftPrompt(items[0].theme, items[0].s, state.data.meta);
    }
    const about = items.length ? { topic: items[0].theme.id, change: items[0].s.id } : null;
    const skip = h('a', { class: 'swc-Link swc-Link--standalone swc-Link--secondary swc-Link--quiet', href: '#', role: 'button' }, 'This page isn’t meant for AI answers');
    skip.addEventListener('click', (e) => {
      e.preventDefault();
      setExcluded(res.key, true);
    });
    const d = state.draft && state.draft.status !== 'missing' ? state.draft : null;
    if (d && (inPage() || state.actions || state.onDraft)) {
      // the draft is there: the first thing to do is to look at it, in the page or as the
      // document it is
      const again = h('a', { class: 'swc-Link swc-Link--standalone swc-Link--secondary swc-Link--quiet', href: '#', role: 'button' }, 'Ask for a different draft');
      again.addEventListener('click', (e) => {
        e.preventDefault();
        copy(`${prompt()}\n\n${state.onDraft && state.actions ? 'The document that is open is the draft of that page. Revise this document, not the page.' : `A draft exists at ${d.draft}. Revise that document.`}`, about);
      });
      let look = button({ variant: d.showing ? 'secondary' : 'accent', size: 'l', justified: true }, d.showing ? 'Show the page as it is' : 'Preview the change in the page', toggleDraft);
      if (state.onDraft) look = button({ variant: 'secondary', size: 'l', justified: true }, 'Back to the page', () => openDocument(d.source));
      else if (state.actions) look = button({ variant: 'accent', size: 'l', justified: true }, 'Open the draft', () => openDocument(d.draft));
      foot.append(look, again);
    } else {
      foot.append(button({ variant: 'accent', size: 'l', justified: true }, label, () => copy(prompt(), about)), skip);
    }
  }
  app.replaceChildren(header(res), h('main', { class: 'rail-main' }, tabsOf(body)), foot);
  // the page around the rail shows this line on a phone, where the rail is a sheet
  if (window.parent !== window) {
    window.parent.postMessage({ type: 'bv-rail', peek: peekLine(mode, res.page, topics) }, window.location.origin);
  }
}

async function init() {
  const get = (f, need) => fetch(`${BASE}/${f}`, { cache: 'no-store' }).then((r) => {
    if (r.ok) return r.json();
    if (need) throw new Error(`${BASE}/${f} returned ${r.status}`);
    return null;
  });
  try {
    [state.pages, state.data, state.saved, state.drafts] = await Promise.all([
      get('pages.json', true), get('brand-visibility.json', true), get('focus.json').catch(() => null),
      get('drafts.json').catch(() => null),
    ]);
    // opened on a draft, the Advisor is about the page the draft is of
    const at = draftAt(state.drafts, REF);
    if (at) {
      state.onDraft = true;
      REF = at.page;
    }
    // the pages of each site are a file of their own; the page's own site is needed, the
    // others add to what is said about the topic
    const own = fileOf(state.pages, resolvePage(state.pages, REF).key);
    const files = await Promise.all(Object.values(state.pages.files || {})
      .map((f) => (f === own ? get(f, true) : get(f).catch(() => null))));
    state.pages.pages = Object.assign({}, ...files.map((f) => f?.pages || {}));
  } catch (e) {
    app.replaceChildren(h('p', { class: 'status-line' }, `The rail has no data: ${e.message}.`));
    return;
  }
  state.team = await loadTeam({
    token: state.token, target: sourceTarget(state.ctx, window.location.hostname),
  });
  state.excluded = readExcluded();
  await loadDraft();
  render();
}

// The draft of this page, if one is listed, with its state: the fingerprints of the page and
// of the draft as they are now, against those kept when the draft was made
async function loadDraft() {
  const entry = draftOf(state.drafts, REF);
  if (!entry) return;
  const text = (path) => fetch(plainUrl(path), { cache: 'no-store' })
    .then((r) => (r.ok ? r.text() : null)).catch(() => null);
  const [page, draft] = await Promise.all([text(entry.source), text(entry.draft)]);
  const print = (t) => (t == null ? null : fingerprint(t));
  const prints = { page: await print(page), draft: await print(draft) };
  state.draft = {
    ...entry,
    status: draftStatus(entry, prints),
    open: openFacts(draft),
    showing: false,
    diff: draftDiff(partsOf(page), partsOf(draft)),
  };
}

// the blocks and the default content of a document (.plain.html), each with a key that says
// which one it is and what it says: as the page marks them when it shows the draft (bv-draft.js)
function partsOf(html) {
  if (html == null) return null;
  const doc = new DOMParser().parseFromString(`<main>${html}</main>`, 'text/html');
  const seen = {};
  return [...doc.querySelectorAll('main > div')].flatMap((section) => [...section.children]).map((el) => {
    const name = el.tagName === 'DIV' && el.classList.length ? el.classList[0] : el.tagName.toLowerCase();
    if (name === 'metadata' || name === 'section-metadata') return null;
    seen[name] = (seen[name] || 0) + 1;
    return [`${name}#${seen[name]}`, el.innerHTML.replace(/\s+/g, ' ').trim()];
  }).filter(Boolean);
}

// the page around the rail says whether it shows the draft
window.addEventListener('message', (e) => {
  if (e.origin !== window.location.origin || e.source !== window.parent) return;
  if (e.data?.type !== 'bv-draft-state' || !state.draft) return;
  const {
    showing, changed = 0, added = 0, error = null,
  } = e.data;
  Object.assign(state.draft, {
    showing: !!showing, changed, added, error,
  });
  render();
});

// As a panel of Experience Workspace (registered in the site's editor config), the rail asks
// the workspace which page is open. With ?path= or outside a frame it runs on its own.
// ?nx=<branch> imports the SDK from that da-nx branch.
async function boot() {
  if (window.parent !== window && !REF) {
    const nx = params.get('nx') ? `https://${params.get('nx')}--da-nx--adobe.aem.live` : 'https://da.live';
    const timer = setTimeout(() => {
      app.append(h('p', { class: 'status-line' }, 'No answer from Experience Workspace after 8 seconds: close and open the Advisor again.'));
    }, 8000);
    const { default: DA_SDK } = await import(`${nx}/nx/utils/sdk.js`);
    const sdk = await DA_SDK;
    clearTimeout(timer);
    state.actions = sdk.actions;
    state.ctx = sdk.context || sdk.project || {};
    state.token = sdk.token;
    REF = workspacePath(state.ctx);
  }
  await init();
}

boot().catch((e) => {
  app.replaceChildren(h('p', { class: 'status-line' }, `Could not load: ${e.message}`));
});
