// Brand Visibility Advisor: the people, the topics they care for and what they did. Pure logic
// (no DOM, no network), so it runs under node --test.
// Two files in the content store, previewed and never published:
//   /brand-visibility/people.json    { updated, people: { <id>: { name, joined } },
//                                      topics: { <topic>: { owner: <id>, contributors: [<id>] } } }
//   /brand-visibility/activity.json  { events: [{ at, by, type, topic, change, to, value }] }
// A person's id is the first 16 hex digits of the SHA-256 of their email in lower case: the
// files can be read by anyone with the preview address, and hold no address.

export async function personId(email) {
  const norm = String(email || '').trim().toLowerCase();
  if (!norm.includes('@')) return null;
  const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(norm));
  return [...new Uint8Array(sum)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const initials = (name) => String(name || '').split(/\s+/).map((w) => w[0]).join('')
  .slice(0, 2)
  .toUpperCase();
export const first = (name) => String(name || '').split(/\s+/)[0];

export const nameOf = (doc, id) => doc?.people?.[id]?.name || null;
// everybody in the file, by name
export const peopleOf = (doc) => Object.entries(doc?.people || {})
  .map(([id, p]) => ({ id, ...p })).sort((a, b) => a.name.localeCompare(b.name));

const stamp = (doc, now) => ({
  people: {}, topics: {}, ...doc, updated: now.toISOString(),
});

export function addPerson(doc, id, name, now = new Date()) {
  const next = stamp(doc, now);
  if (!id || !String(name || '').trim()) return next;
  next.people = {
    ...next.people,
    [id]: { joined: now.toISOString().slice(0, 10), ...next.people[id], name: String(name).trim() },
  };
  return next;
}

const topicOf = (doc, topic) => ({ owner: null, contributors: [], ...doc?.topics?.[topic] });
export const ownerOf = (doc, topic) => {
  const { owner } = topicOf(doc, topic);
  return owner && doc.people?.[owner] ? owner : null;
};
export const contributorsOf = (doc, topic) => topicOf(doc, topic).contributors
  .filter((id) => doc.people?.[id] && id !== ownerOf(doc, topic));

// one owner per topic (null: nobody); the owner is not also a contributor
export function setOwner(doc, topic, id, now = new Date()) {
  const next = stamp(doc, now);
  const t = topicOf(next, topic);
  next.topics = {
    ...next.topics,
    [topic]: { owner: id || null, contributors: t.contributors.filter((c) => c !== id) },
  };
  return next;
}

export function setContributor(doc, topic, id, on, now = new Date()) {
  const next = stamp(doc, now);
  const t = topicOf(next, topic);
  const contributors = t.contributors.filter((c) => c !== id);
  if (on && id !== t.owner) contributors.push(id);
  next.topics = { ...next.topics, [topic]: { owner: t.owner, contributors } };
  return next;
}

// What a person is to a topic: 'owner', 'contributor' or null
export function roleOf(doc, topic, id) {
  if (!id) return null;
  if (ownerOf(doc, topic) === id) return 'owner';
  return contributorsOf(doc, topic).includes(id) ? 'contributor' : null;
}
export const topicsOfPerson = (doc, id, themes) => (themes || [])
  .map((t) => ({ theme: t, role: roleOf(doc, t.id, id) })).filter((x) => x.role);

/* ---------- what people did ---------- */

// choice: Focus, Watch or Skip for a topic. owner, contributor: who cares for a topic.
// asked: a draft of a change was asked for. approved, skipped: what became of a change.
// joined: a person was added.
export const TYPES = ['joined', 'choice', 'owner', 'contributor', 'asked', 'approved', 'skipped'];
export const MAX_EVENTS = 2000;

export function logged(doc, event, now = new Date()) {
  const events = [...(doc?.events || [])];
  if (TYPES.includes(event?.type) && event.by) {
    const clean = Object.fromEntries(Object.entries(event).filter(([, v]) => v != null));
    events.push({ at: now.toISOString(), ...clean });
  }
  return { events: events.slice(-MAX_EVENTS) };
}

const newest = (events) => [...(events || [])].sort((a, b) => (a.at < b.at ? 1 : -1));
export const historyOfPerson = (doc, id) => newest((doc?.events || [])
  .filter((e) => e.by === id || e.to === id));
export const historyOfTopic = (doc, topic) => newest((doc?.events || [])
  .filter((e) => e.topic === topic));
export const historyOfChange = (doc, change) => newest((doc?.events || [])
  .filter((e) => e.change === change));

// How much each person did on a topic, most first: [{ id, count, last }]
export function involvement(doc, topic) {
  const by = {};
  (doc?.events || []).filter((e) => e.topic === topic && e.type !== 'joined').forEach((e) => {
    const p = by[e.by] || (by[e.by] = { id: e.by, count: 0, last: e.at });
    p.count += 1;
    if (e.at > p.last) p.last = e.at;
  });
  return Object.values(by).sort((a, b) => b.count - a.count || (a.last < b.last ? 1 : -1));
}

// For a topic without an owner: the person in the file who did the most on it
export function suggestedOwner(people, activity, topic) {
  if (ownerOf(people, topic)) return null;
  return involvement(activity, topic).find((p) => people?.people?.[p.id])?.id || null;
}

// The state of a suggested change, from its last event:
// open (nobody asked), asked, approved or skipped; with who and when
export function taskOf(activity, change) {
  const last = historyOfChange(activity, change).find((e) => ['asked', 'approved', 'skipped'].includes(e.type));
  if (!last) return { status: 'open', by: null, at: null };
  return { status: last.type, by: last.by, at: last.at };
}

const day = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return m ? `${Number(m[3])} ${mon[m[2] - 1]}` : '';
};
const who = (people, id) => nameOf(people, id) || 'Someone no longer listed';

export function taskLabel(task, people) {
  if (task.status === 'asked') return `Draft asked for by ${who(people, task.by)}, ${day(task.at)}`;
  if (task.status === 'approved') return `Approved by ${who(people, task.by)}, ${day(task.at)}`;
  if (task.status === 'skipped') return `Skipped for now by ${who(people, task.by)}, ${day(task.at)}`;
  return 'Nobody has picked this up';
}

// One event as a sentence: "Ada Park put Cyber on Focus, 29 Nov"
export function eventLine(e, people, themes) {
  const theme = (themes || []).find((t) => t.id === e.topic);
  const topic = theme?.label || e.topic || 'a topic';
  const change = theme?.suggestions?.find((s) => s.id === e.change)?.title;
  const what = change ? `“${change}”` : `a change on ${topic}`;
  const to = e.to ? who(people, e.to) : 'nobody';
  const said = {
    joined: e.to && e.to !== e.by ? `added ${to} to the people` : 'joined',
    choice: `put ${topic} on ${{ focus: 'Focus', watch: 'Watch', skip: 'Skip' }[e.value] || e.value}`,
    owner: e.to === e.by ? `took ${topic}` : `made ${to} the owner of ${topic}`,
    contributor: `${e.value === 'off' ? 'removed' : 'added'} ${e.to === e.by ? 'themselves' : to} ${e.value === 'off' ? 'from' : 'to'} ${topic}`,
    asked: `asked for a draft of ${what}`,
    approved: `approved ${what}`,
    skipped: `skipped ${what} for now`,
  }[e.type] || e.type;
  return `${who(people, e.by)} ${said}, ${day(e.at)}`;
}

// What waits on a person: the changes of the topics on Focus they own or contribute to that
// are not approved or skipped. choiceOf is model.js's.
export function forPerson(people, activity, id, themes, saved, choiceOf) {
  if (!id) return [];
  return (themes || []).filter((t) => choiceOf(t, saved) === 'focus' && roleOf(people, t.id, id))
    .flatMap((theme) => (theme.suggestions || []).map((s) => ({
      theme, s, task: taskOf(activity, s.id), role: roleOf(people, theme.id, id),
    }))).filter((x) => ['open', 'asked'].includes(x.task.status));
}
