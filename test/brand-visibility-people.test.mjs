import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  personId, addPerson, setOwner, setContributor, ownerOf, contributorsOf, roleOf, peopleOf,
  topicsOfPerson, logged, involvement, suggestedOwner, taskOf, taskLabel, eventLine, forPerson,
  historyOfPerson, initials, MAX_EVENTS,
} from '../skills/brand-visibility/ew-panel/people.js';

const NOW = new Date('2026-11-29T10:00:00Z');
const at = (h) => new Date(`2026-11-29T${String(h).padStart(2, '0')}:00:00Z`);
const THEMES = [
  {
    id: 'cyber', label: 'Cyber', focus: 'focus', suggestions: [{ id: 'cyber-1', title: 'Answer the buying question' }, { id: 'cyber-2', title: 'Claims as text' }],
  },
  {
    id: 'health', label: 'Health', focus: 'watch', suggestions: [{ id: 'health-1', title: 'Number in the headline' }],
  },
];
const choiceOf = (t, saved) => saved?.themes?.[t.id] || t.focus;

test('a person is known by a hash of their address, not the address', async () => {
  const id = await personId(' Ada@Example.com ');
  assert.equal(id, await personId('ada@example.com'));
  assert.match(id, /^[0-9a-f]{16}$/);
  assert.notEqual(id, await personId('bob@example.com'));
  assert.equal(await personId('not an address'), null);
  assert.equal(initials('Ada Lovelace King'), 'AL');
});

test('people, owners and contributors', () => {
  let doc = addPerson(null, 'a1', ' Ada ', NOW);
  doc = addPerson(doc, 'b2', 'Bob', NOW);
  assert.deepEqual(peopleOf(doc).map((p) => p.name), ['Ada', 'Bob']);
  assert.equal(doc.people.a1.joined, '2026-11-29');
  assert.equal(addPerson(doc, null, 'X', NOW).people.a1.name, 'Ada');
  doc = setContributor(doc, 'cyber', 'a1', true, NOW);
  doc = setOwner(doc, 'cyber', 'a1', NOW);
  assert.equal(ownerOf(doc, 'cyber'), 'a1');
  assert.deepEqual(contributorsOf(doc, 'cyber'), []); // the owner is not also a contributor
  doc = setContributor(doc, 'cyber', 'b2', true, NOW);
  doc = setContributor(doc, 'cyber', 'a1', true, NOW);
  assert.deepEqual(contributorsOf(doc, 'cyber'), ['b2']);
  assert.equal(roleOf(doc, 'cyber', 'b2'), 'contributor');
  assert.equal(roleOf(doc, 'health', 'b2'), null);
  assert.deepEqual(topicsOfPerson(doc, 'a1', THEMES).map((x) => [x.theme.id, x.role]), [['cyber', 'owner']]);
  doc = setOwner(doc, 'cyber', null, NOW);
  assert.equal(ownerOf(doc, 'cyber'), null);
  // somebody who is no longer in the file owns nothing
  assert.equal(ownerOf({ people: {}, topics: { cyber: { owner: 'gone' } } }, 'cyber'), null);
});

test('the log: what a change became, who did most on a topic, what waits on a person', () => {
  let people = addPerson(addPerson(null, 'a1', 'Ada', NOW), 'b2', 'Bob', NOW);
  let log = logged(null, {
    by: 'a1', type: 'choice', topic: 'cyber', value: 'focus',
  }, at(1));
  log = logged(log, {
    by: 'b2', type: 'asked', topic: 'cyber', change: 'cyber-1',
  }, at(2));
  log = logged(log, {
    by: 'b2', type: 'approved', topic: 'cyber', change: 'cyber-1',
  }, at(3));
  log = logged(log, {
    by: 'b2', type: 'asked', topic: 'cyber', change: 'cyber-2', to: null,
  }, at(4));
  assert.equal(logged(log, { by: 'a1', type: 'nonsense' }, NOW).events.length, 4);
  assert.equal(logged(log, { type: 'asked' }, NOW).events.length, 4);
  assert.ok(!('to' in log.events[3]));
  assert.deepEqual(taskOf(log, 'cyber-1'), { status: 'approved', by: 'b2', at: at(3).toISOString() });
  assert.equal(taskOf(log, 'health-1').status, 'open');
  assert.equal(taskLabel(taskOf(log, 'cyber-1'), people), 'Approved by Bob, 29 Nov');
  assert.equal(taskLabel(taskOf(log, 'health-1'), people), 'Nobody has picked this up');
  assert.deepEqual(involvement(log, 'cyber').map((p) => [p.id, p.count]), [['b2', 3], ['a1', 1]]);
  assert.equal(suggestedOwner(people, log, 'cyber'), 'b2');
  assert.equal(suggestedOwner(people, log, 'health'), null);
  people = setOwner(people, 'cyber', 'a1', NOW);
  assert.equal(suggestedOwner(people, log, 'cyber'), null);
  assert.equal(eventLine(log.events[0], people, THEMES), 'Ada put Cyber on Focus, 29 Nov');
  assert.equal(eventLine(log.events[2], people, THEMES), 'Bob approved “Answer the buying question”, 29 Nov');
  assert.equal(eventLine({
    by: 'zz', type: 'owner', topic: 'cyber', to: 'a1', at: at(5).toISOString(),
  }, people, THEMES), 'Someone no longer listed made Ada the owner of Cyber, 29 Nov');
  assert.equal(historyOfPerson(log, 'b2')[0].change, 'cyber-2');
  const joined = { by: 'a1', type: 'joined', at: at(6).toISOString() };
  assert.equal(eventLine(joined, people, THEMES), 'Ada joined, 29 Nov');
  assert.equal(eventLine({ ...joined, to: 'b2' }, people, THEMES), 'Ada added Bob to the people, 29 Nov');
  // Ada owns Cyber, on Focus: the change that is not approved waits on her; Health is on Watch
  people = setOwner(people, 'health', 'a1', NOW);
  assert.deepEqual(forPerson(people, log, 'a1', THEMES, null, choiceOf).map((x) => x.s.id), ['cyber-2']);
  assert.deepEqual(forPerson(people, log, 'b2', THEMES, null, choiceOf), []);
  assert.deepEqual(forPerson(people, log, null, THEMES, null, choiceOf), []);
  let long = null;
  for (let i = 0; i < MAX_EVENTS + 5; i += 1) {
    long = logged(long, {
      by: 'a1', type: 'choice', topic: 'cyber', value: 'watch',
    }, NOW);
  }
  assert.equal(long.events.length, MAX_EVENTS);
});
