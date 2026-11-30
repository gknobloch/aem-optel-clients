/*
 * Brand Visibility Advisor: who is signed in, and saving the files people change (people.json,
 * activity.json, focus.json) to the content store of this site (Source Bus, api.aem.live).
 * A file is previewed after it is saved and never published. Saving needs the token Experience
 * Workspace gives its panels; without it nothing is written.
 */
import { personId, logged } from './people.js';

const API = 'https://api.aem.live';
const PROFILE = 'https://ims-na1.adobelogin.com/ims/profile/v1';

// The signed-in person: { id, name } or null. The address is hashed here and not kept.
export async function whoAmI(token) {
  if (!token) return null;
  try {
    const res = await fetch(PROFILE, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return null;
    const p = await res.json();
    const id = await personId(p.email);
    const name = p.displayName || p.name || [p.first_name, p.last_name].filter(Boolean).join(' ');
    return id ? { id, name: name || 'Unnamed' } : null;
  } catch {
    return null;
  }
}

// Read the file as the store has it now, change it, save it and preview it. Reading first keeps
// what somebody else saved a moment ago; two saves in the same second can still lose one.
// target: { org, site }; path: "brand-visibility/people.json"; change: (doc) => doc
export async function saveDoc(target, token, path, change) {
  const base = `${API}/${target.org}/sites/${target.site}`;
  const auth = { Authorization: `Bearer ${token}` };
  const got = await fetch(`${base}/source/${path}`, { headers: auth, cache: 'no-store' });
  if (!got.ok && got.status !== 404) throw new Error(`reading returned ${got.status}`);
  const next = change(got.ok ? await got.json().catch(() => null) : null);
  const put = await fetch(`${base}/source/${path}`, {
    method: 'PUT',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify(next, null, 1),
  });
  if (!put.ok) throw new Error(`saving returned ${put.status}`);
  const pre = await fetch(`${base}/preview/${path}`, { method: 'POST', headers: auth });
  if (!pre.ok) throw new Error(`preview returned ${pre.status}`);
  return next;
}

// The team as this page knows it: the people file, the activity log and who is looking.
// { people, activity, me, known, canSave, update(change, event), record(event) }
//   me: { id, name } of the signed-in person, known: whether they are in the people file.
//   update: change the people file and log the event; record: log an event.
// Both show at once and are then saved; when saving fails, what was there comes back and the
// error is thrown. Without a sign-in nothing can be changed.
export async function loadTeam({ token, target, base = '/brand-visibility' } = {}) {
  const get = (f) => fetch(`${base}/${f}`, { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [people, activity, me] = await Promise.all([
    get('people.json'), get('activity.json'), whoAmI(token),
  ]);
  const team = {
    people: people || { people: {}, topics: {} },
    activity: activity || { events: [] },
    me,
    get known() { return !!(me && team.people.people?.[me.id]); },
    get canSave() { return !!(token && target && me); },
    async record(event) {
      if (!team.canSave || !team.known) return;
      const full = { by: me.id, ...event };
      const before = team.activity;
      team.activity = logged(before, full);
      try {
        team.activity = await saveDoc(target, token, 'brand-visibility/activity.json', (doc) => logged(doc, full));
      } catch (e) {
        team.activity = before;
        throw e;
      }
    },
    async update(change, event) {
      if (!team.canSave) throw new Error('sign in through Experience Workspace to change this');
      const before = team.people;
      team.people = change(before);
      try {
        team.people = await saveDoc(target, token, 'brand-visibility/people.json', change);
      } catch (e) {
        team.people = before;
        throw e;
      }
      if (event) await team.record(event);
    },
  };
  return team;
}
