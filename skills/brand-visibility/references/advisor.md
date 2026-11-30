# The Brand Visibility Advisor: the plan beside the page, and the people who run it

The panel (`references/panel.md`) is where a team decides. The Advisor is where the person who
edits a page meets that decision: a side panel for the page that is open, with the page's topic,
its place among the topic's pages, and the one change asked of it. Both read the same files and
share their parts (`ew-panel/advisor.js`, `advisor.css`), so a topic looks the same in both.

| Surface | File | Where it runs |
| --- | --- | --- |
| The plan: Decide, Plan, People | `ew-panel/index.html` | Full-screen extension; standalone with `?path=/` |
| The Advisor | `ew-panel/rail/index.html` | Side panel in Experience Workspace; beside a previewed page with `?rail`; standalone with `?path=/a/page` |

## What the Advisor shows

- **This page**: the topic the page contributes to, read along the path of a question (asked,
  named, found, engaged), with the job, the decision and the owner. Then the page among the
  topic's pages by visits from search and AI, the change suggested for it, and its draft.
- **For you**: the changes waiting on the signed-in person, across the topics they own or
  contribute to.
- **Task**: the change on this page: open, asked, approved or skipped, by whom and when.

A page gets only what was measured. What was not (citations per page, on most setups) is shown
as "not measured" with the reason from `meta.missing`, never as zero.

## Build the page index

```bash
node scripts/page-sources.js --data data/ --sites main,careers --out out/page-sources.json
node scripts/pages-data.js --panel out/brand-visibility.json --visits visits-by-site.json \
  --sites main=www.example.com,careers=careers.example.com \
  --sources out/page-sources.json [--chosen optel-chosen.json] [--demo demo-pages.json] --out out/
```

- `page-sources.js` reads the per-site pull of the `site-merge` skill and gives every landing
  page its visits from Google, ChatGPT and the rest, each with how many engaged.
- `pages-data.js` writes `pages.json` (meta and the file of each site) and one
  `pages-<site>.json` per site: per page its topics, visits, rank and the changes that name it.
- `--demo` maps the pages of a demo site to the real page each stands for. The Advisor then says
  so in its header.

## Drafts

A draft is a copy of a page with its suggested change applied, kept as a document of its own at
`/drafts/brand-visibility/<the page's path>`. It is previewed and never published.

```bash
node scripts/drafts-data.js --origin https://main--site--org.aem.page \
  --pages /research/x/index=change-1 --prepared 2026-01-31 --out out/
```

`drafts.json` keeps a fingerprint of the page and of the draft as prepared. From those the
Advisor tells four states apart: ready to review, edited by a person (it is then theirs and is
not regenerated), out of date (the page changed under it), and listed but not found. It also
names the parts that differ from the page.

- In Experience Workspace the first button opens the draft as a document to edit.
- Beside a previewed page it shows the draft in the page's place, with every changed block
  marked and its new text underlined (`site/bv-draft.js`). The address does not change, and
  showing the page again puts its own content back.
- Write a draft only from what the page already says. Leave a fact the page does not have open
  in [brackets] for its owner, and say in `--note` how the draft was prepared.

## People

Topics cut across teams, so the plan names who answers for each one.

| File | Holds |
| --- | --- |
| `/brand-visibility/people.json` | `{ people: { <id>: { name, joined } }, topics: { <topicId>: { owner, contributors[] } } }` |
| `/brand-visibility/activity.json` | `{ events: [{ at, by, type, topic, change, to, value }] }`; types `joined`, `choice`, `owner`, `contributor`, `asked`, `approved`, `skipped` |

- A person's id is the first 16 hex characters of the SHA-256 of their lowercased sign-in
  address. The files are readable by anyone who can open the preview, so they hold names and
  that hash, never an address.
- The signed-in person is read from their IMS profile with the token Experience Workspace
  hands the panel. Someone not listed yet gets an "Add me" button; a colleague is added by name
  and address on the People step.
- Owner and contributors are set by hand in a topic's side pane. A topic without an owner gets
  a suggestion: the person with the most logged involvement in it.
- Approve and skip are logged, and change nothing on the site. Outside Experience Workspace
  nothing can be saved, and the panels say so.
- Saving reads the file, applies one change and writes it back (PUT, then preview). Two people
  saving in the same second can lose one change.

Seed `people.json` with the team (`{ "people": {}, "topics": {} }` is enough) and
`activity.json` with `{ "events": [] }`.

## Install on a site

Add to the install of `references/panel.md`:

| From | To |
| --- | --- |
| `ew-panel/advisor.js`, `advisor.css`, `people.js`, `store.js`, `rail/` | `tools/brand-visibility/` |
| `site/bv-rail.js`, `site/bv-draft.js` | `scripts/` |

1. Add `/drafts/*` to `.hlxignore` beside `/brand-visibility/*`.
2. Upload and preview, never publish: `pages.json`, each `pages-<site>.json`, `drafts.json`,
   `people.json` and `activity.json` under `/brand-visibility/`, and each draft document.
3. Register a second `library` row, without `experience`, so it opens as a side panel:

   | title | path |
   | --- | --- |
   | Brand Visibility Advisor | `/tools/brand-visibility/rail/index.html` |

   Use the site-relative path. A full URL to a branch host keeps serving that branch after it
   is merged.
4. For the Advisor beside a previewed page, load `bv-rail.js` from the site's delayed script,
   on preview hosts only, and hand it the function that decorates a page:

   ```js
   const { hostname, search } = window.location;
   if (hostname === 'localhost' || hostname.endsWith('.aem.page')) {
     if (new URLSearchParams(search).has('rail')) sessionStorage.setItem('bv-rail', '1');
     if (sessionStorage.getItem('bv-rail')) import('./bv-rail.js').then((m) => m.default(decorateMain));
   }
   ```

   `?rail` then keeps the Advisor on for the rest of the visit: a rail on a wide screen, a
   sheet to pull up on a phone.

- **Deep links** of the plan: `?view=plan`, `?view=people`, `?topic=<id>`.
- Tests: `test/brand-visibility-page-model.test.mjs`, `test/brand-visibility-people.test.mjs`.
