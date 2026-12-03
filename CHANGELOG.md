# Changelog

What changed in `optel-client.js` and the `aem-optel` skill, newest first.
The version is `VERSION` in `optel-client.js` and `version` in `package.json`;
each release is tagged `vX.Y.Z`.

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow
[semantic versioning](https://semver.org/). Before 1.0, a minor version can
change report shapes or classification results; read **Changed** before upgrading.

## [Unreleased]

### Brand visibility: the job against the leader
- `panel-data.js`: `jobRule: { by: 'leader' }` gives the job from the firm's mentions against
  the brand named most among the others (Defend at even or more, Win at a third or more, Claim
  below; `defendRatio`, `winRatio`). It reads the same in themes whose answers name many brands
  and few. The panel's map then plots that ratio on a log scale (1 to 10, 1 to 3, even), and the
  table and the topic pane show it.
- `standingFrom()`: `standing.brands` (the rows of a brands query) and `standing.total` are
  counted into share, rank, leaders, leader and ratio. `family` sums the firm's brand names,
  `aliases` merges a rival's variants, and platforms (a built-in list plus `platforms`: Reddit,
  Google, Apple, Visa, …) stay in the leaders, marked, but are never the leader.
- Read 3 in tiers: `tier` (`priority` or `named`) and `wantedPage` per theme. The map rings the
  themes the firm names (solid for a priority, dashed for named), and the pane shows the page.
- `references/reads.md`: how to count the brands tab for a firm with several brands, and the
  tiers.

### Network star
- New skill `network-star`: the star sankey of a brand's sites and apps around one hub (a loyalty
  program, a member account, a marketplace). `pull.js` (raw bundles of every site with Optel),
  `flows.js` (per-site, per-month flows between network hosts only, with sample counts),
  `star.js` (`network.json` and a self-contained `star.html`: the star with a balance mark per
  spoke, site-to-site chords on selection, the smaller spokes on their own scale, by month, and
  the tables), `demo.js` (synthetic bundles, labelled as such). One counting rule: an arrival
  where the destination has Optel, a click at the source where it has none; clicks to hosts that
  redirect to the hub are never added; hub doors without Optel count as the hub; apps are seen
  through their deep-link hosts and `android-app://` packages; a hub's pages inside a brand site
  (`section`) are part of the hub. `references/method.md` explains each case and what the star
  cannot show.

### The brand's own app
- `appHandoverReport()` (`--report app`): the website and the brand's own app. `fromApp`: visits
  from its deep links that fell back to the website (no app on that device, mostly computers) and,
  with `app.packages` / `--app-package`, its Android hand-offs; devices, landing pages and the
  activity ladder against all visits. `banner`: views where the open-in-app banner was seen (a
  floor), share of phone views, tap rate by section. `toApp`: clicks to an app link or an app
  store. `urlMarkers`: URLs that say "in the app". Optel sees the website only; the report says so.
- `RULES.appLinks` (Branch `*.app.link`, Firebase `*.page.link`, AppsFlyer `onelink.me`, Adjust,
  Airship), `RULES.appStores`, `RULES.appBanner`.
- `homepage-cohorts`: the `app` condition (`true | 'link' | 'app'`) and `rules.app`
  (`{ links, packages }`), in the browser and in `size.js` / `review.js`; `appOf()`. A rule on
  `app` is a link signal in the Sankey. `references/rules.md` item 11 rewritten: measure the three
  places first, then two example rules and the hand-off as a goal.
- `optel-fake.js`: scenario `app` (deep-link visits, mostly desktops that leave; Android
  hand-offs; the banner on phones and its taps; store clicks).

### Changed
- `classifyReferrer()`: a deep-link host is `type: 'app'` with a vendor (`branch`, `firebase`,
  `appsflyer`, `adjust`), not `other`. `classifyAcquisition()`: a visit from one is
  `owned:app-link:<vendor>`, not `earned:referral` (the brand made the link). An unknown Android
  app is still a referral.

### Fake data when there is none
- `optel-fake.js`: synthetic bundles in the bundler's shape, from a profile of the site
  (`node optel-fake.js profile --site <url>` reads query-index.json or sitemap.xml and each
  page's blocks and links). Channels, devices, consent, CWV, clicks, dead taps, forms, errors,
  404s, bots, AI referrals and personal agents; seeded, so the same input gives the same
  bundles. Scenarios: `ai-growth`, `cwv-regression`, `dead-click-hotspot`, `broken-link`,
  `campaign`, `agent-surge`, `experiment`.
- Each traffic source behaves in its own way (`BEHAVIOUR` in `optel-fake.js`): its share of
  phones, how many glance and leave, how many click through, and where it lands. Paid social is
  phones that leave, AI referrals are desktops that click through, direct starts on the homepage,
  search lands deeper. The ratios are directional, after the cohort mix sized for a consumer
  brand's homepage; the device mix over all visits stays the profile's. Change a source with
  `profile.behaviour` (sheet: `site` tab, `behaviour`, JSON).
- Email arrives as webmail or the Gmail app without a tag, or tagged without a referrer; most
  search ads carry the click id alone; dead taps land mostly on pictures, on phones; a few
  personal agents browse without a scenario (`profile.agents`).
- `site` may be a bare host (`www.customer.com`); `consent: none` survives the sheet;
  `OPTEL_FAKE=on|off` work as `?fake=on|off` do; a sheet with only a pages table is read.
- `loadBundles({ fake })`, CLI `--fake [profile|url]`, `--scenario`, env `OPTEL_FAKE` and
  `OPTEL_FAKE_SCENARIO`: no key, no network. Bundles carry `fake: true`; CLI output has
  `meta.fake`, `meta.fakeNote` and `meta.scenarios`.
- `site-merge/scripts/pull.js` takes `OPTEL_FAKE` or `OPTEL_FAKE_<ID>` instead of a key.
- `homepage-cohorts/scripts/fake-rollout.js`: tags fake homepage bundles with the cohort rules,
  a 90/10 split and an optional lift, so `review.js` can be tried before a rollout. Refuses
  bundles that are not fake. A goal that no click on the page can reach (a path-only goal) gets
  no lift, and the summary says so.
- Page Insights and Improve Impact take `?fake=on` or `?fake=<profile.json URL>` and
  `?scenario=`: synthetic telemetry in the Experience Workspace canvas without a domain key,
  with a banner, a fake-labelled summary and export, and no explorer link.
- The fake-data sheet: a site's profile as the private DA sheet `/optel/fake-data`
  (`optel-fake.js sheet`, `profileFromSheet`, `settingsFromSheet`; `goals` and `referrers`
  profile fields). Page Insights, Improve Impact and the Cohorts panels read it with the
  author's sign-in and size cohorts in the browser (`homepage-cohorts/scripts/size-core.js`,
  `engine/ew-panel/data.js`).
- `extensions/experience-workspace/shared/data-source.js`: which data a panel shows (`?fake=`,
  then real Optel data when the site has it, then this browser, then the sheet's
  `settings.data`, else the sheet; with no sheet, Optel and the key form) and a switch bar: Synthetic / Optel for this browser, For
  everyone writes the sheet. No bar once the site has Optel data; "No Optel data yet" when
  Optel is picked without any.
- Review fixes: a switch while a panel loads drops the older load; `?fake=off` forces Optel in
  every panel; the Cohorts panel fetches nothing but `cohorts.json` once it is published and
  accepts `?optel-base=` only for the configured origin, the default, localhost or `file:`; a
  bad `site` cell or a failed sheet read shows an error instead of "Loading"; the For everyone
  select reads the sheet like `settingsFromSheet`; a sheet without `:names` is repaired.
- Second review: the Cohorts panel still explains an empty state without a sheet (it has no
  key form); Brand Visibility reads and Improve Impact's demo data no longer land after a newer
  load (`latest()` in `data-source.js`, tested); one reader for the sheet's `settings.data`.
- Page Insights reads no Brand Visibility (live or snapshot) while it shows synthetic data:
  real AI click-throughs no longer sit next to synthetic Optel numbers or in a "SYNTHETIC" export.
- Chat skill `extensions/experience-workspace/skills/optel-fake-data`: asks about the site and
  the demo story, then writes the sheet.

### Docs: what every file is
- `docs/files.md`: the files of this repository, of a customer workspace and of the site
  (code and content store), with what writes and reads each one, why it lives where it does, and
  how to refresh a customer end to end. Linked from the README and the guide.

### Brand visibility: a panel to decide the focus and plan the changes
- `skills/brand-visibility/ew-panel/` is a full-screen Experience Workspace extension
  (`fullsize-dialog`), site-wide. **Decide**: a map of prompts a month against share of answers,
  zoned Claim, Defend, Win, and the topic table; the team marks each topic Focus, Watch or Skip,
  saved to `/brand-visibility/focus.json` in the content store (previewed, never published).
  **Plan**: the changes for the topics on Focus, grouped by job (be seen and preferred, be
  chosen), with page, evidence and an optional page pattern; each change, or the plan, drafts a
  prompt in the chat. The side pane lists every data source with its status (included, partial,
  missing). Spectrum 2 tokens, light and dark.
- `scripts/panel-data.js` builds its data file from `visits-by-theme.json`, `reads.json` (now
  with optional `standing` per theme: share, rank, leaders, closest competitor) and a hand-written
  `plan.json` (`plan.example.json`). The job comes from share and rank (Defend at 10% or top 2,
  Win from 5%, else Claim), or from read 2's state when there is no share. A brand whose own
  name lifts its share on every topic can set `plan.jobRule` to go by rank instead
  (`{ by: 'rank', defendRank, winRank }`); the map then drops its share bands. `--check-urls`
  stops on any suggested page that does not answer 200; for a site that refuses scripted
  fetches, check the pages from a browser instead, keeping the URL's case.
- `references/panel.md`: the data, how to write suggestions and data sources, the install.

### Cohorts panel: a long switcher menu fits the panel
- The menu ended past the bottom of the panel, and the dock (Add section, Review) painted over
  it: the sticky header and the dock shared a stacking level. The header now sits above the
  dock, and the menu ends 8px above the panel's bottom and scrolls inside (`fitMenu`, refitted
  on resize), with the chosen variation scrolled into view.

### Homepage cohorts: a short source label for many paths (#42)
- `size.js`, `review.js` and `pictures.js` write `meta.paths` (every `--path`, trimmed) and a
  short `meta.path`: the path, or "first +N more". New `--label "..."` names the source instead
  (e.g. entry pages, when the homepage sends no Optel).
- The gallery's Cohort data heading, the Cohorts panel source line and the Sankey subtitle and
  footer print `pathLabel(meta)` (`model.js`, with `pathsOf` and `labelFor`); a file written
  before `meta.paths`, with the raw comma list, reads the same way. The gallery heading shows
  the whole list on hover. `holdout.js` carries `paths` into the example review.

### Homepage cohorts: Osano consent
- `consentOf(cookie, osano)` reads Osano as well as OneTrust. Osano's `osano_consentmanager`
  cookie is encrypted and set only once the visitor chooses; the choice comes from
  `Osano.cm.getConsent()` (all choice categories accepted: granted; none: rejected; some, or an
  `OPT_OUT` of `ACCEPT`: customized). Checked on a live Osano banner, November 2026.
- New state `decided`: the cookie is there but Osano has not loaded, so the choice cannot be
  read. It counts as a decision (`when.consent: true`), and like a limited choice nothing is
  remembered (`memoryAllowed`, `remember: false`). `install.md` §4: load Osano before the engine.
- `consentBefore` without a stored time (Osano): a choice already stored on a page entered from
  elsewhere (any source but `internal`). OneTrust keeps using its time.
- `optel-client.js`: the `consent` checkpoint now also carries the decision (`granted`,
  `rejected`); Osano is not reported in it (its banner clicks are, via `classifyConsent`).

### Homepage cohorts: data files on a DA site
- `install.md`: how to upload and preview the data files per content store. DA previews a JSON
  file only in sheet shape: `insights.json` works, `cohorts.json` and `review.json` do not (400).
  On a DA site those stay in the repository (public on the live host) or are left out.
- `content-model.md` to match.

### Homepage cohorts: data files stay off the live site
- `install.md`, `SKILL.md`: `cohorts.json`, `review.json` and `insights.json` are files in the
  content store, previewed and not published (200 on `*.aem.page`, 404 on `*.aem.live`). A copy
  committed to the repository is served on the live host: keep one only with `/cohorts/*` in
  `.hlxignore`.

### Homepage cohorts: loyalty or new, a consent signal, notes by id
- **Relationship split.** `rules.relationship` (groups and signals) and `group` on each rule:
  `relationshipOf()` reads a visitor as loyalty or new from signals of strong, medium or weak
  strength; `matchRule()` returns `group` and `relationship`. No page changes. The demo's visitor
  sheet shows it, and the gallery's Cohort data Sankey gets a Relationship column between device
  and rule (rules sorted by group, a details panel per group). `rules.md`.
- **Consent signal.** `consentOf()` reads the OneTrust cookies (granted, rejected, customized,
  undecided); `when.consent`, `when.consentBefore`, `?consent=` in the demo. **Changed:** no
  on-device memory is read or written for a visitor who rejected or limited cookies.
- **Insight notes by id.** Section Metadata is published with the page, so written notes leaked
  their numbers. `rules.insights.notes` names a notes file (a sheet with `id` and `note`,
  previewed and not published); a section's `Insight` holds the id. `noteFor()`, `notesFrom()`,
  `loadInsightNotes()` in `cohort-insights.js`; Explain sections and the Experience Workspace
  panel look notes up, and the panel's Checks flag a written note with numbers. Written notes
  still show. `content-model.md`.

### Homepage cohorts: gallery tabs Cohort data and Outcome
- The gallery has three tabs: Experiences (the columns), **Cohort data** (`flow.js`, an
  interactive Sankey of how the cohorts came about, from `cohorts.json`, with week by week and
  what to look at again) and **Outcome** (`holdout.js`, each cohort against the holdout from
  `review.json`, grouped as needs attention / working / optimize / waiting; labelled example data
  until review.json exists). `install.md` §7b.

### Homepage cohorts: gallery in Experience Workspace
- New `engine/ew-panel/gallery.html` (`gallery.js`, `gallery.css`): a full-size dialog extension
  (`experience: fullsize-dialog`) that shows the cohort page once per variation, side by side,
  scrolling together, as desktop or phone. Variations come from the live document; a column says
  when the preview lacks edits. A Compare picker (checkboxes, Only, All), × per column and keys
  1-9 / 0 choose the columns without reloading the others; the choice and device are kept.
  Explain shows the section notes. Spectrum 2 tokens, light and dark. `install.md` §7b: files
  and registration for DA and Source Bus sites, and how to try a branch.
- Engine: `?cohort=none` forces the original sections (the gallery's Everyone else);
  an explicit `?cohort=` beats the Cohorts panel's pick in the canvas preview
  (`cohort-preview.js`); `?dock=off` shows the section notes without the presenter dock
  (`cohort-panel.js`).
- Cohorts panel: preview links for an interest variation now carry a campaign value the engine
  reads as that intent (`campaignFor`): the intent id is not always one (a `used` intent
  that matches `second-hand`, not `used`), so those links showed the variation without its intent.
  Group colours move to `model.js` (`groupColor`), shared with the gallery. Tests for both.

### Homepage cohorts: picture stories
- New facet: the pictures per cohort. `references/picture-stories.md` describes the method first
  used on a car maker's site: the large pictures down the page follow each cohort's question, one step per
  picture, taken from the site's own pages and checked on them (AI label, legal lines such as
  WLTP consumption). They are laid out with the existing `Slot` mechanism, with no engine change.
- New `scripts/pictures.js`: on the same rules as `size.js`, which pictures each rule's views have
  in view on the homepage (`share`, `vsAll`, `position`, `leansTo`), how many pictures down the
  page each cohort gets (`depth`: on that site 69% of views reached a second picture, 22% a third),
  and with `--site` the pictures where the same group lands elsewhere (`landing`, with each
  picture's page) and on the pages opened right after the homepage (`afterHome`). `--match`
  keeps the site's pictures, `--kinds` groups them. Smart-crop suffixes and renditions are one
  picture.
- `optel-client.js` exports `mediaKey` (one key per image across its renditions).
- SKILL.md: step 3.6 (picture stories), a monthly-review check that each cohort reaches its own
  closing picture; `content-model.md` points to the new reference.

## [0.7.0] - 2026-11-20

### Homepage cohorts: Experience Workspace panel
- New layout for the side panel: a one-line variation switcher with a share strip replaces the
  grid of cards (365px to about 56px), Everyone else first as the baseline; Page, Overview and
  Checks tabs; the issue count in the header; rows open in place from the canvas cursor or a click.
- Row actions for the picked variation (hide, remove, move up, show, delete, draft a version),
  sent to the Experience Workspace assistant as one exact Section Metadata request and confirmed
  in the live document, with Undo and a copy fallback. New `edits.js`, with tests. Add a section
  by dragging it into the page (`makeDraggable`) or at the cursor; Review opens the comparison
  against live; actions follow the `editable` flag.
- Spectrum 2 tokens (`@adobe/spectrum-wc` `tokens.css`, pinned) with fallbacks, including the
  size-scale setup the tokens need; no text below 12px. Focus and open sections survive live
  updates; rows and tabs work with the keyboard; headings keep the space at a `<br>`.
- Removed the `actions.scrollTo` call: the SDK has no such action.
- Shares under 0.1% read `<0.1%` instead of `0.0%`; the status label (now `Published`) and the
  issue count do not wrap in a narrow panel.

### Data report
- New skill `data-report`: the follow-up PDF after a brand visibility session, findings only. The
  funnel and RoBV, a coverage page that marks each stage Collected, Directional, Partial or Not in
  this read, the merged sankey, one page per read, the theme-by-theme table, one cohort page per
  `cohorts.json` and the notes. `scripts/build.js` reduces the inputs named in `report.json`
  (dropping the plan and the proposed experiences), prints with headless Chrome and fails on an
  overflowing page, a script error or a missing logo. `scripts/fetch-join.js` joins a Brand
  Visibility agentic-traffic export with Optel visits per page and section. Pages without data
  drop out.

### Demo guide
- New skill `demo-guide`: a self-paced guide (PDF) to send a customer with the link to a demo site.
  `templates/guide.html` is the layout (cover, stops, arrivals grid, side-by-side, cheat sheet) with
  the brand in a few CSS variables; `scripts/build.js` prints it with headless Chrome and fails on a
  page that overflows, an image that did not load, a placeholder left in or a link that does not
  answer 200. Screenshots come from `capture.js` of `homepage-cohorts-video`.
- `demo-guide` after a second guide: a light cover (`cover light`) for sites whose first screen is
  dark; crops and scaling with ffmpeg (the `sips` crop was wrong); full-page captures first, to find
  where an arrival differs before choosing the shot; an arrival that looks like the default is not a
  stop; a note for states behind several clicks and for demos without run sheets.

### Docs
- `docs/guide.md`: the whole sequence step by step, from setup and a domain key to the traffic
  picture, the brand visibility plan, the cohort homepage, the video and the monthly review. The
  README installs all skills by linking them.

### Brand visibility
- `brand-visibility-video`: optional scenes for the fourth read (`fetch`), the human side (`human`,
  `cohorts`), a pivot variation of the story, and `templates/deck-extras.css` (four-up columns and
  cards, tight bars).
- The three-reads picture takes an optional fourth read, what assistants fetch: `attempts` and
  `fetched` per theme, `fetchedNote` and `title` in `reads.json`. `references/reads.md` says how to
  pull citation attempts (agents ending in `-User`) and join them with visits.
- New skill `brand-visibility`: three reads of a firm merged by client theme. Read 1, who arrives:
  `scripts/visits-by-theme.js` reads the theme of every topical visit from the words of its
  landing page (`theme-rules.js`: whole words, first match wins, exclusions counted), on the
  rules and bundles of `site-merge`. Reads 2 and 3 (prompt and search demand per theme and who
  is named, from Adobe Brand Visibility prompt research or Semrush; the firm's public
  statements) are written into `reads.json`; `references/reads.md` has the calls and the rules.
  Each theme gets a job (claim, defend, win), an experience and a tracking line.
  `scripts/three-reads.js` draws the picture, one read at a time with `?show=`.
- New skill `brand-visibility-video`: storyboard and captures templates for the explainer of
  that plan, on the `homepage-cohorts-video` scripts.

- `brand-visibility`: a per-site `scope` (path pattern) for a read of one market or section, a
  one-theme site (`sites` in the theme rules), and homepage visits take the theme of their
  first themed click.

### Video
- Scene types `brands`, `bars`, `pillars`, `strip` and `space` (`references/storyboard.md`).
- `render.js --hq 1` draws the stage at 2x and scales down; `tts.js --final 1` uses
  `voice.final`, so a draft voice and the final voice live in one storyboard.
- `capture.js`: `consent` accepts the cookie banner of a site you do not control, `image`
  registers an existing screenshot, `width` / `height` set the window, top-level `hq` captures
  at 2x. A `click` is followed by a scroll back to the top.
- A slide template over the stage: `storyboard.css` (a stylesheet), `storyboard.deck` (logo and
  footer on every scene) and a `cls` per scene.

## [0.6.0] - 2026-11-14

### Site merge
- New skill `site-merge`, for several sites that become one. Step 1 reads each site on its own:
  visits by need (the page they land on; a homepage visit takes the need of its first click).
  Step 2 merges the cohorts that share a need into the audiences of the new site, each with what
  it keeps after the redirect, what it gains, and today's cross-site rate as the baseline. Step 3
  draws the Sankey: sites on the left, audiences on the right, at each site's own scale or real
  volume, one traffic layer at a time (all, SEO, GEO, or any acquisition channel).
  - `scripts/pull.js` loads every site with one key per site from `OPTEL_DOMAIN_KEY_<ID>`.
  - `scripts/as-redirected.js` and `references/runtime.md`: arrivals from the old sites on the new
    one with `homepage-cohorts` (`?from=<id>`, `from-<id>` rules), sized before a redirect exists.

### Fixed
- `homepage-cohorts`: the demo panel and section notes read `growth` in `cohorts.json` as a change,
  but `size.js` writes a ratio (the last full week over the first). A rule at 0.7x showed as
  "+70%"; it now shows as "−30%", and a steady rule (1.0x) no longer shows as "+100%".

### Cohort demo panel and engine
- `homepage-cohorts`: the demo panel (`?demo`) is redesigned in Spectrum 2 (light), with its tokens
  inlined in `cohort-panel.css`. It looks the same on every site; the section notes keep the
  site's `--cohort-*` theme. `--cohort-dark` is gone; `--cohort-ink-2` and `--cohort-rule` are new.
- `homepage-cohorts`: `runCohorts` takes `signals`, so `scripts.js` can add a signal of its own
  before the rules resolve, and `runsCohorts()` says whether a page runs cohorts. A
  `when: { partner: true | false }` condition reads `signals.partner`.
- `homepage-cohorts`: when two interests are viewed equally often, the one viewed last wins
  (`memory.lastInterest`).

### Muse UTM tag
- `utm_source=l.metamuse.ai`, the tag the Muse mobile apps started adding in November 2026, is AI
  traffic: `earned:ai:muse` (`RULES.aiUtm`, `vendorOf`, and `homepage-cohorts` `sourceOf`).
  `metamuse.ai` is also an AI referrer host. `utm_source=meta` alone stays a Meta ad, not AI.
  Field data and lab runs: https://attribution.now/labs/meta-ai

### Personal AI agents
- Personal AI agents, the assistants that drive a browser for one person. Optel labels them
  `bot:ai:chatgpt-agent`, `claude-agent`, `google-agent`, `manus-user` and `meta-agent`.
  - `optel-client.js`: `PERSONAL_AGENTS`, `personalAgentOf(bundle)`, `isPersonalAgent(bundle)`
    and `personalAgentReport()` (`--report agents`): views next to human views, per agent, pages,
    click and form rates, weekly. They stay bots: `isBot` is true and no human report counts them.
  - `homepage-cohorts`: a `when: { agent: true | [names] }` condition, an `agent` signal
    (`agentOf`), and a `personal-agent` rule with an `agent` experience in the rules template.
  - `homepage-cohorts`: `references/agent-experience.md`, how to design and build the page an
    agent gets and what must not change, and `scripts/agent-check.js`, which loads the page as
    an agent and reports what it would trip over.
    An agent matches only rules that ask for one, so the other rules stay human. `size.js` and
    `review.js` count agent views only for those rules; the Sankey shows them as their own entry
    source and flow colour. `?agent=<name>` simulates one, also from the demo panel.
  - Claude, Google and Manus agents are recognised by user agent. ChatGPT and Meta agents send
    an ordinary Chrome user agent and a `Signature-Agent` request header, which a page cannot
    read: the CDN has to pass it on as `Server-Timing: agent;desc=...` (`references/install.md` §8).
- `homepage-cohorts` engine: `Hide For` on a `Slot` section now leaves the slot empty for that
  experience when that section would be the one shown (before, slot sections ignored it).
- `l.meta.ai`, the link wrapper behind links clicked in a Meta AI answer, is covered by the
  `meta.ai` rule (`earned:ai:meta-ai`, `source: 'ai'` in cohorts) and now has tests.

### optel-client.js
- **Added** `paths(bundles, { from })`: second-order journeys, the page right after `from`
  and the click on that page, both measured on that page's own view (CLI: `--report paths
  --from /`, load the whole site). `assists(bundles, { goal })`: pages viewed right before a
  goal, with the goal rate of views coming from each and `lift` against the site rate (CLI:
  `--report assists --goal <regex>`). Helpers `previousPage(b)` (same-host navigate source)
  and `nextPages(b)`.

### homepage-cohorts: the second action
- Rules: `support` (the secondary action, the convincing content) beside `goal`, with
  `supportLabel`; top-level `conversion` for the whole site; goals take `path` and count any
  of click / path.
- `size.js --site site.jsonl`: `secondOrder` (first page after the homepage with its next
  clicks, a device split, assists for the conversion) and `today.supportRate` per rule.
- `review.js`: the supporting step against the holdout, a "promising" verdict when it moves
  before the goal does, and a column in the markdown.
- Insights: Section Metadata `Insight Path` generates a section's findings from
  `secondOrder` (`pathFacts`); the panel shows the supporting step next to the goal.
- Docs: rules.md item 6b "design for the second step", SKILL.md steps 1 and 2.

### homepage-cohorts
- `size.js`: per rule, views per 7-day window (`weeks`, plus `meta.weeks` / `meta.fullWeeks`),
  `growth` (last full week over the first, null without two full weeks of 10+ bundles),
  `today.navigated` and `today.vsAll` (engagement against all views), and `standsOut`: a rule
  under 5% of views that is clearly more engaged or growing 2× or more. The log marks them.
  Small, valuable audiences (AI-referred visits) no longer get lost in a share-sized Sankey.
- `references/rules.md` item 11: the site's own app (app → web tags and deep-link hosts,
  web → app clicks, and account tasks on phones as the size of an app prompt).
- `references/content-model.md`: reused images on new backgrounds (transparent brand graphics
  vanish on a brand-colour card); size media by aspect ratio, not `height: 100%`, which
  stretches in the Experience Workspace preview; every page is also served as `{path}.md`.
- `references/install.md` §7: hard-reload the canvas after a code push.

### homepage-cohorts-video
- `stage.html`: a page `url` that starts with a host is shown as it is, so rebuilt and cohort
  pages can show their delivery host while live-site captures keep the brand's.
- `capture.js`: text responses (`.md`, `.txt`) are captured a window wide, unwrapped and
  readable; the longest line no longer sets the page width.
- Pitch template: optional `standout` (audience call-out from `standsOut`) and `agents`
  (the page, then its `.md`) scenes. SKILL.md: Experience Workspace frames as full-resolution
  screenshots, and no lines about the platform a team is leaving.

## [0.5.0] - 2026-11-03

### homepage-cohorts: Cohorts panel
- The canvas Layout view follows the page variation picked in the panel: it reloads as that
  variation (or interest), so an author can switch between them while editing. New
  `engine/cohort-preview.js` and a `force` option on `runCohorts()`; only inside the
  Experience Workspace preview iframe, never for visitors. Wiring in `references/install.md`
  §3 and §7.
- "Page variations", ordered by share of visitors; the largest is picked first, and the matrix
  and the "Shown to" chips follow the same order.
- Interest variants explained: where an interest comes from (the link they came in on, or pages
  from an earlier visit, with the rules behind each) and what each one swaps on the page.
- A section dot means one thing: made for this variation (legend under the heading). Audience
  tags read as words ("Prospect (Pricing or no interest), Mobile").
- In live mode, page metadata (`Cohorts: on`, `Experiment`) comes from the published page head:
  the editor's document has none, so the panel warned "no Cohorts: on" on a page that has it.

### Experience Workspace panels
- Header, nav and footer are not page content: they are left out of reach (a header logo made
  the reach cliff on a large homepage, "87% see the first image" was the logo) and out of the
  link Improve Impact names as the next step (`clicks.pageNavigations`).
- Improve Impact on a page with no sampled views shows why instead of "100% never touch" and
  "100% of visits start as search or a direct visit".
- A cohort page (`/new`) explains that its views are recorded on `/`, with buttons to read `/`
  and to open the Cohorts panel (`?cohorts-panel=`).
- Cohort-aware: `cohortSplit()` (rule × arm from the `audience` checkpoint, engagement against
  the holdout, low-sample flags) as a Page Insights chapter; Improve Impact's cohort tags name
  the dominant rule (`dominantRule()`).
- Page Insights paces partial results by the cost of an analysis (`partialPacer()`): on a page
  with 32k sampled views a week, load went from 16 s to under 5 s and main-thread blocking from
  3.5 s to 1.1 s. Improve Impact shows the hour being loaded.
- README: the `?ref=local` canvas dev loop and the SDK source, per the current EW docs.

### Changed
- AI attribution matches Optel / `@adobe/rum-distiller` after
  [adobe/rum-distiller#145](https://github.com/adobe/rum-distiller/pull/145):
  - `copilot`, `gemini`, `claude` and `anthropic` count as AI only as whole words, in tags and in
    `vendorOf`. `utm_source=capgemini` or `eventcopilot.ai` used to be `earned:ai:*`.
  - In `classifyAcquisition`, an AI referrer beats every utm tag (an ad click id still wins). A
    ChatGPT referrer with `utm_medium=newsletter` is `earned:ai:chatgpt`, no longer
    `owned:email:chatgpt`.
  - `openai.com` and `anthropic.com` are no longer AI referrers: a customer story on the OpenAI
    blog is a referral. `chatgpt.com`, `chat.openai.com` and `claude.ai` still are.
  - `muse.ai` (Muse, Meta's personal AI agent) is an AI referrer: `earned:ai:muse`.
  - `homepage-cohorts` `sourceOf`: any ad click id makes a visit not `ai`, not only ChatGPT ads.
    Facebook, Google and DV360 ads tagged `utm_source=chatgpt.com` exist (about 0.25% of AI-tagged
    visits, Oct 22–28 2026).

### Fixed
- `homepage-cohorts` engine: in-app referrers are classified like Optel's reports. `SIGNALS.apps`
  is now the same table as `RULES.androidApps` (a test keeps them equal), and the new `refHostOf()`
  turns `android-app://<package>/` into the app's site for the browser and for `size.js` /
  `review.js`. Before, the Facebook, Instagram and LinkedIn apps were `other` instead of `social`,
  the YouTube app was `search` (`com.google.android.youtube` matched `google.*`), and `referrer`
  conditions never matched an app. An unknown package is not a host (`direct`), as in the client.
- `homepage-cohorts` engine passes the boilerplate's airbnb lint as `install.md` says (indent in
  `browserSignals`).

### Added
- `homepage-cohorts` `size.js`: `firstVisitAssumed: true` on rules with `visits: { max }` and no
  `model`. Optel cannot see visit counts, so every view counts as a first visit and the share is an
  upper bound (a "first visit on a phone" rule took 52% of a large homepage, returning phones
  included). Printed in the summary, explained in `meta.note`.
- `homepage-cohorts` `size.js`: `today.topClicks[].link`. `false` marks a click with no target (a
  menu, search box or carousel control); its `click` is the element selector, not a destination.
- `homepage-cohorts` Experience Workspace panel (`engine/ew-panel/`, install into `tools/cohorts/`):
  which section each experience sees, live while editing (SDK `subscribeLiveDocument`), who the
  section under the cursor is for, a section × experience matrix, metadata checks and the holdout
  check (default view = the homepage). Runs the site's own `apply()` and rules (`install.md` §7).

### Documentation
- `homepage-cohorts`, from a large-brand homepage POC: read a paid rule's top clicks before
  calling it a prospect (brand search ads behave like customers); count tagged views before
  designing per-intent heroes; weak and first-visit rules are upper bounds; in-app referrers
  (`rules.md`). Block variants before new blocks, cohort changes to the shared header through
  `body[data-experience]`, cohort designs from Stardust in their own workspace
  (`content-model.md`). Boilerplate setup and loader lint fixes, rule tests on `.rule`
  (`install.md`). Writing `/new` on a Source Bus site (`rollout.md`).

## [0.4.0] - 2026-10-29

### Changed
- AI assistant attribution follows https://attribution.now/reclaim-direct-traffic, in
  `classifyAcquisition` and the `homepage-cohorts` engine (`sourceOf`):
  - A `utm_source` like `chatgpt.com` behind a search referrer is organic search (a search
    result linking a tagged URL), not AI.
  - The ChatGPT Android app referrer `android-app://com.openai.chatgpt/` is ChatGPT.
  - Copilot referrers `copilot.com`, `copilot.cloud.microsoft` and
    `m365copilotapp.svc.cloud.microsoft` are AI.
  - `sourceOf` takes the view's ad networks: a ChatGPT ad click (`oppref`/`olref`) is no
    longer `source: 'ai'`. Match it with `paid: ['openai']`.

### Fixed
- `homepage-cohorts-video` render: each scene's narration is levelled to the same loudness
  before the mix. Scenes are voiced one request each and came back up to 12 dB apart; only
  the whole track was normalised, so quiet scenes stayed quiet.
- `homepage-cohorts-video` stage: the dim behind stat cards fades out with them; rings work
  on marks in the header; the ring glow and background shade follow the brand colours; the
  web fonts are loaded before the first frame; the holdout label wraps instead of clipping.
- `classifyConsent`: the Osano Cookie Manager (`osano-cm-*`, `osano-manage-cookies`) is a
  cookie banner. Before, its accept/deny/manage clicks counted as content clicks and topped
  homepage click lists and cohort goals on a site using it.
- `classifyAcquisition`: links from Dynamics 365 Customer Insights marketing email
  (`marketingusercontent.com`, `mkt.dynamics.com`) are owned email, not referrals.
- `homepage-cohorts` sizing:
  - Modelled memory now applies only to views no referrer, tag or device rule matches.
    Modelled from the view's own clicks, it used to move the views that reached a goal into
    the memory rules (one search rule read 0% instead of 27%).
  - Modelled rules report no goal rate today, since their views are chosen by clicking.
  - `model.click` sets the rule's `when.interest`, so interest rules can be modelled from a
    click pattern.
  - External click targets keep their host in `topClicks`: a jobs site is no longer listed
    as `/`.
  - `verify.js` reads Section Metadata delivered as `data-*` attributes on the section
    (as `.plain.html` serves it on Source Bus sites), not only as a block. Before, every
    section looked unlabelled there and the check reported a false mismatch.
  - The engine (`cohorts.js`, `cohort-panel.js`, `cohort-rules.js`) passes the
    boilerplate's airbnb lint, so sites no longer need to lint-ignore it.
- `homepage-cohorts` install: the `experiment-loader.js` preload carries the CSP nonce
  (`nonce="aem"`); without it the boilerplate's policy blocks it.

### Added
- `homepage-cohorts-video`:
  - `capture.js`: `session` / `local` storage set before page scripts run, to dismiss a demo
    or consent dialog in every shot. Pages that never go network-idle are captured after load.
  - Stage: `accentInk` brand variable for a light accent on white; per-phone `scroll` in
    `phones` scenes.
- `homepage-cohorts` install: wiring a consent manager (Osano, OneTrust) to the plugin's
  consent, and what consent means for demos of memory rules (`?cohort=`).
- `homepage-cohorts`:
  - `size.js` and `review.js` take a comma list in `--path`, for one rule set across locales
    with the same audience.
  - SKILL.md says to find the homepage's real path (`/` often redirects), compare locales
    before writing one rule set, check that the cookie banner is recognised, and name email
    tools and Wi-Fi portals as sources.

### Changed
- `aem-optel` skill: sample-size guidance measured on a second, mid-size site. Daily and
  monthly files are thinned subsets of the hourly ones, by 1.4x to ~50x for one page
  depending on traffic (monthly ~11x on the mid-size site), so the factor is measured, not
  assumed. Per-page, cohort and experiment work always loads hourly files; a load with
  failed files is reloaded before reporting.
- `homepage-cohorts` skill: always hourly files, ~100 s per month; the holdout arm is the
  sample bottleneck, so small rules are judged on pooled months.

### Added
- `skills/homepage-cohorts`: optimise an EDS homepage for the cohorts in its traffic.
  First-match rules in one file (`cohort-rules.js`) are sized on Optel bundles
  (`size.js` → `cohorts.json`), drawn as a Sankey (`sankey.js`), served by a
  dependency-free engine (`engine/cohorts.js`, Section Metadata picks the sections) and
  reviewed monthly against the holdout (`review.js`: lift and p per rule, an A/A check
  on unmatched views, the biggest unmatched groups). POC on `/new` or a branch; promotion
  is a 90/10 experiment with the AEM Experimentation plugin, rolled back by authors with
  `Experiment Status: off`. `verify.js` checks the cohort page with no rule matched is
  the homepage. The engine fires an `audience` checkpoint (rule id, arm) on every view.
- `skills/homepage-cohorts-video`: a narrated video of that work, for the pitch and the
  monthly update. `capture.js` (pages and marked elements; hides automation so the engine
  does not serve the bot default; collapses scroll-driven sticky sections), `tts.js`
  (ElevenLabs with timestamps, `say`, or silent; cached per scene), `stage.html` (scene
  types: browser, Sankey reveal and paths, phones, results, facts, holdout) and
  `render.js` (stills at every cue, or the MP4).
- `extensions/experience-workspace/`: two Experience Workspace tool panels for any
  site, served from GitHub Pages. **Page Insights** reads a week of a page's
  telemetry and tells its story (taps, reach, intent, redirects, language, consent).
  **Improve Impact** ranks what an author can fix in Experience Workspace (each with
  the visitor cohort it affects) and what needs a redesign, with a ready-to-paste
  brief for the Stardust skill. Site, key and campaign conventions come from the
  extension URL or are asked once; the AI-surface section is off unless `?ai=on`.
  The panels import `optel-client.js` from this repo, so they ship with the client.

## [0.3.1] - 2026-10-04

Paid-visit attribution and media reach fixes, found by porting an Experience Workspace
panel onto the client and comparing its old numbers with the client's. Paid visits are
labelled differently, so `paid:*` labels move: on one large brand site 11.6% of visits
changed label (all of them paid), on a B2B site 0.01%.

### Fixed
- `mediaReach()` named every item after the most-seen media of the whole page instead of
  the item's own media, so all rows carried the same image (the logo, typically).
- Paid visits ignored `utm_source_platform` (the buying platform the marketer declared)
  and fell back to the ad server they passed through: Trade Desk buys landing through
  Amazon's ad server were `paid:display:amazon`. The platform now counts, after the source
  tag and a social referrer (an Instagram referrer stays Instagram when the platform is "Meta").
- Paid visits ignored the channel named in the source tag: `utm_source=display_p` with a
  doubleclick click id and no medium was `paid:search:google`. The source tag and then
  `utm_content` (`video`, `image`) now set the channel, after the medium and the referrer.
- A doubleclick or DV360 click id without tags is display, not search. Google Ads click ids
  (`gclid`) without tags stay search.

### Added
- Vendor `tradedesk` (The Trade Desk: `THETRADE`, `ttd`, `adsrvr.org`). Untagged visits
  from `adsrvr.org` count as paid display, like other ad-server referrers.
- Short source names `yt` (YouTube) and `snap` (Snapchat): `utm_source=yt_p` is YouTube
  whatever the platform (DV360) or the click id (Google) says.
- `mediaReach()` groups an image's renditions (`…/image.png/width750.png`,
  `…/width1280.png`) under one media URL.

## [0.3.0] - 2026-10-03

Classification fixes from testing on small sites and more consent banners. Before
upgrading, note that consent clicks, referrer channels (messaging, dev, intranet) and
code-block clicks are classified differently, so those numbers move compared with 0.2.0.

### Added
- Cookie banners from Tealium and Osano (cookieconsent) count as consent clicks, plus a
  fallback for other banners: a cookie, consent or gdpr name inside a `dialog`, or next to a
  banner word (`cookie-banner`, `consent-notice`). A cookie word alone is not enough, so
  `a.cookie-dough` on a food site stays a content click. Before this, a Tealium banner's clicks
  counted as content interaction on about 20% of one site's homepage views. (#2)
- Small samples are flagged: `lowSample: true` on grouped rows under 30 bundles (`LOW_SAMPLE`)
  in `activityReport`, `aiReferralReport` segments, `redirectReport` groups and `deadClickReport`.
- `clickResolution(selector)`: `element` or `block`. Dead-tap rows carry it, and
  `deadClickReport` adds `elementDeadViewShare`. On a developer docs site, 11% of views had a
  "dead tap", 2% at element level; the rest were clicks on text and section wrappers.
- `classifyClick` returns `text` for clicks in code blocks (`pre`, `code`, `.hljs`, Prism
  `.language-*`): text selection, not dead taps. Only whole classes match, so `.pre-order`
  and `.code-of-conduct` stay dead taps.
- Referrer types `messaging` (Teams, Slack, Discord, Telegram, WhatsApp web), `dev`
  (localhost, `127.x`, `.test`) and `intranet` (private IP ranges, `.local`, `.internal`,
  `.corp`, `.lan`). Visits become `earned:messaging`, `owned:dev` and `earned:intranet`
  instead of `earned:referral`. Teams was 3.6% of visits on a developer site. Intranet
  referrers are a company's internal systems (ERP, service portals) linking to the site:
  a real audience on B2B sites, so they count as earned, not as developer traffic.
- `CHECKPOINTS.cwv`: the value-less marker older script versions send.
- Skill: small-site guidance (sample sizes, mixed weights, bot and prerender shares).

### Changed
- CWV values are rounded where they are read (`cwvOf`): whole ms, CLS to 4 places.
  p75s no longer print as `134.69999999995343`.

### Fixed
- `flows()` listed clicks on images and files (a logo `.svg`) as next pages. (#2)
- Google's Android app referrer was reported as `www.google.com` next to `google.com`.
- JS errors without a message or location were labelled `" @ undefined error"`; now
  `(no message) @ ...`.

## [0.2.0] - 2026-10-03

Use-case reports. Tested on two production domains and cross-checked against an
independent count for the same 28 days: visits within 0.2%, raw page views within
0.5%, ChatGPT-tagged entries identical. (#1)

### Added
- Reports, in the library and the CLI:
  - `activity`: what each visit did (nothing, consent banner only, scrolled,
    interacted, navigated), per channel or any key. Use it instead of bounce.
  - `ai`: AI assistant visits split into organic citations and ChatGPT ads,
    compared with search, with landing pages, a weekly trend and an automation flag.
  - `redirects`: redirect chains per ad network, time lost, TTFB and LCP,
    engagement by delay.
  - `dead-clicks`: dead taps per component and page, repeat taps.
  - `segments`: behaviour per user agent, for spotting bots and AI agents.
  - `page`: everything about one page in one call.
  - `compare --vs previous`: key rates against the previous period, with p-values.
- Helpers: `activityOf`, `scrolled`, `msSinceStart`, `timeTo`, `normalizeSelector`,
  `registrableDomain`, `weekOf`, `comparePeriods`, `acquisitionKey`.
- CLI options `--checkpoints` (keep fewer events while loading, but always the ones
  the report needs), `--normalize`, `--by week`.
- Skill: a recipe per use case, and a section on what bundles cannot answer
  (cross-domain benchmarks, geo and IP, sessions, bot volumes).

### Changed
- Ranges: a bare `--end` date includes that whole day, and loads are trimmed to
  `[start, end)` UTC, so hourly and daily loads of the same dates cover the same
  views. `--last 3m` now ends exactly three months back instead of loading whole
  calendar months.
- Acquisition:
  - ChatGPT ads are `paid:ai:chatgpt`.
  - A Facebook ad that also carries a DV360 click id is Facebook, not Google.
  - YouTube ads are `paid:video:youtube`.
  - A referrer on the brand's own domain (an SSO or market subdomain) is `owned:internal`.
- Campaign tags ending in `_p`, `_o` or `_e` count as paid, owned or earned
  (`RULES.typeSuffix`). This is on for every site; set it to `null` to turn it off.
- `reach` falls back to `viewmedia` on sites that send no `viewblock` (AEM Cloud Service).

### Fixed
- A file the bundler refuses as too large (413, over 6 MB) is loaded as its days
  or hours instead of being dropped.

## [0.1.0] - 2026-10-03

First release: one dependency-free client plus an agent skill.

### Added
- `optel-client.js`, for the browser, Node 18+ and the command line:
  - `loadBundles`: hourly, daily and monthly files; filtering and event pruning
    while loading; retries; and an immediate error with the key redacted when a
    domain key is rejected.
  - `CHECKPOINTS`: what each event's source and target mean, checked against
    helix-rum-js 2.17 and helix-rum-enhancer 2.50.
  - Classifiers: referrers, acquisition (paid, owned, earned), clicks, cookie
    banner clicks, redirects. Rules live in `RULES` so a site can override them.
  - Aggregation: `groupBy`, `percentile`, `timeSeries`, `marginOfError`,
    `compareProportions`.
  - Reports: summary, pages, sources, clicks, cwv, errors, forms, reach, flows,
    experiments, checkpoints.
- `skills/aem-optel/SKILL.md`: getting and protecting a key, which command answers
  which question, the data model, and rules for reading sampled data.
- How to get a domain key, and the public demo domain (`emigrationbrewing.com`,
  key `open`) for trying the client without one.
- `npm run test:live`: a smoke test against the demo domain.

### Fixed
- `clickReport` took each element's link targets from every click in the same
  views, so a dead element could show up as a link. Targets are now counted per element.
- OneTrust buttons that report as `dialog button#close-pc-btn-handler`, with no
  `onetrust` in the selector, count as cookie-banner clicks.
- Journeys label back/forward and reload views instead of "(unknown)".

[Unreleased]: https://github.com/keepthebyte/aem-optel-clients/compare/v0.7.0...HEAD
[0.7.0]: https://github.com/keepthebyte/aem-optel-clients/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/keepthebyte/aem-optel-clients/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/keepthebyte/aem-optel-clients/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/keepthebyte/aem-optel-clients/compare/v0.3.1...v0.4.0
[0.3.1]: https://github.com/keepthebyte/aem-optel-clients/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/keepthebyte/aem-optel-clients/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/keepthebyte/aem-optel-clients/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/keepthebyte/aem-optel-clients/releases/tag/v0.1.0
