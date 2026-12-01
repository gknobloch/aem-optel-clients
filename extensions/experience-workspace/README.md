# Experience Workspace extensions

Tool panels for the Experience Workspace canvas that read the open page's
Optel telemetry. They work for any site whose domain key you have.

| Panel | Folder | What it does |
| --- | --- | --- |
| **Page Insights** | [`page-insights/`](page-insights/) | A week of the page's telemetry told as a story: views and devices, the engagement funnel, taps and dead taps, where visitors came from and how much they wanted the page, redirect cost, language, scroll reach, the consent dialog. |
| **Improve Impact** | [`improve-impact/`](improve-impact/) | What to do about it. **Fix in Experience Workspace**: ranked changes an author can make with what the page already has (text, images, links, anchors, block order), each tagged with the visitor cohort it affects most, with "Ask chat to resolve". **Redesign with Stardust**: changes to a block's design that the editor cannot make yet, each with a brief to paste into Claude Code for the [Stardust skill](https://github.com/adobe/skills/tree/main/plugins/stardust). Plus talking points for other teams and context. |

A third panel, **Cohorts** (which section each visitor cohort sees, while you edit a cohort
page), ships with the `homepage-cohorts` skill in
[`skills/homepage-cohorts/engine/ew-panel/`](../../skills/homepage-cohorts/engine/ew-panel/). It
runs the site's own cohort engine and rules, so it is installed into the site
(`tools/cohorts/`) rather than served from here: see
[`install.md` §7](../../skills/homepage-cohorts/references/install.md).

`shared/analyze.js` is the analysis both panels use (labels, intent ladder,
findings) over [`optel-client.js`](../../optel-client.js) at the repo root;
`shared/site.js` resolves the per-site settings below.

## Add them to a site

The panels are served from GitHub Pages:

```
https://keepthebyte.github.io/aem-optel-clients/extensions/experience-workspace/page-insights/index.html
https://keepthebyte.github.io/aem-optel-clients/extensions/experience-workspace/improve-impact/index.html
```

Add one `library` row per panel to the site's DA config (`title`, `path` with
the absolute URL above plus settings). Experience Workspace names the panel
after its title, lowercased with hyphens: a row titled "Page Insights" is the
`page-insights` panel, which is what Improve Impact's "Open Page Insights"
link switches to.

| Setting | Meaning |
| --- | --- |
| `domain` | The hostname visitors see, the one the domain key is for (`www.example.com`). Experience Workspace tells a panel the project and the page path, not the production host. |
| `domainkey` | The Optel domain key for that host. See the [repo README](../../README.md#getting-a-domain-key). |
| `paid-medium` | Optional. `utm_medium` values that mean paid on this site, on top of the client's rule, e.g. `video\|social\|ctv\|ott`. |
| `ai` | Optional, off by default. `on` shows the AI-surface section (Adobe Brand Visibility); needs `site-id` and the workspace token. Off while the panel shows synthetic data, so real and synthetic numbers never mix. Work in progress. |
| `insights-panel` | Optional, Improve Impact only. The Page Insights panel name when its row has another title. |
| `autosend` | Optional, Improve Impact only. `0` leaves the chat prompt for review instead of sending it. |
| `cohorts-panel` | Optional. The name of the site's cohort panel (default `cohorts`, a row titled "Cohorts"), opened from a cohort page with no traffic and from Page Insights' cohort chapter. |
| `fake` | Optional, usually not needed: the [fake-data sheet](#no-optel-data-yet-the-fake-data-sheet) does this for the whole site. `on` forces synthetic data; `off` forces Optel. `on` shows synthetic telemetry from [`optel-fake.js`](../../optel-fake.js) for a generic site, or the URL of a `profile.json` (`node optel-fake.js profile --site …`, served with CORS, e.g. a raw gist) to make it look like the site. No domain key is needed and every panel says the numbers are synthetic. |
| `scenario` | Optional, with `fake`. Comma-separated optel-fake.js scenarios: `ai-growth`, `cwv-regression`, `dead-click-hotspot`, `broken-link`, `campaign`, `agent-surge`, `experiment`. |

Whatever the URL leaves out the panel asks for once: the domain is remembered
per project, the key per host, both in this browser. A key in the row URL is
visible to everyone who can read the site's config; leave it out to have
each author enter it.

## No Optel data yet: the fake-data sheet

A site without traffic (or without a domain key yet) can show believable, clearly labelled
synthetic numbers in Page Insights, Improve Impact and the homepage-cohorts panels. The
profile lives in the site's own DA content, as the sheet `/optel/fake-data`:

- **Make it** with the `optel-fake-data` chat skill ([`skills/optel-fake-data/SKILL.md`](skills/optel-fake-data/SKILL.md)):
  it asks about the industry, traffic, devices, channels, goals, cohorts, markets and a demo
  story, and writes the sheet. Or from a terminal: `node optel-fake.js sheet --from profile.json > fake-data.json`
  (`node optel-fake.js profile --site https://… > profile.json` reads a site's pages first) and
  upload it to `https://admin.da.live/source/{org}/{site}/optel/fake-data.json` (multipart field `data`).
- **Never publish it.** The panels read the DA source with the author's sign-in, so the sheet
  needs no preview and stays off the public site.
- Pages listed without blocks get theirs from the DA source of the page (and `/nav`,
  `/footer`), and the page open in the editor is always included.

**Which data a panel shows**, first match wins:

1. `fake=` in the library row URL (`on`, `off`, or a profile URL);
2. Optel, when the site has Optel data: this browser has a domain key for the host (for the
   cohorts panels: `/cohorts/cohorts.json` is published). The panels then show no switch;
3. this browser's choice: the bar at the top of each panel says "Synthetic data" (yellow), or
   "No Optel data yet" (grey) and why, with **Synthetic / Optel** buttons and **Follow the site**;
4. the sheet's `settings` tab, `data` = `fake` or `optel`: the bar's **For everyone** select
   writes it back to the sheet;
5. `auto`: the sheet; without one, Optel: the panel asks for the domain key and shows no bar,
   as before there was fake data. `fake=on` (or the bar's Synthetic, once shown) gives a
   generic synthetic site.

A panel that switches while it loads drops the older load. The Cohorts panel loads the
generator from `rules.fakeData.base`; `?optel-base=` may override it only with that origin,
the default one, `localhost` or `file:` (pin a release by pointing `fakeData.base` at a
tagged copy). With `cohorts.json` published it fetches nothing else.

Every synthetic number is labelled as such. Never present it as measured.

**Going live with real data:** enter the domain key in a panel (or put `domainkey` in the row
URL) and, for the cohorts panels, publish `/cohorts/cohorts.json` from `size.js`. The panels
then show Optel for everyone, whatever the sheet or anyone's switch says, and the switch goes
away. Delete the sheet when you no longer need it.

**Install the chat skill** on a site: open the Skills Editor
(`https://da.live/apps/skills#/{org}/{site}`) and paste `SKILL.md`, or write it to
`/.da/skills/optel-fake-data.md` and add a row `optel-fake-data` (key, content, status
`approved`) to the `skills` sheet of the site's DA config.

## Pages with cohorts

On a site running the `homepage-cohorts` skill, the homepage's views carry an `audience`
checkpoint (rule id × arm). Page Insights then adds a chapter that reads each rule against its
own holdout, with the sampled views behind every number, and Improve Impact names the rule
most of a finding's group carried ("phone visitors, 62% of views (mostly cohort
mobile-first-visit)").

The cohort page itself (`/new`, metadata `Cohorts: on`) has no traffic at its own URL once it
is promoted: the experimentation plugin serves it on `/`. Both panels say so instead of
reporting empty numbers, with a button to read `/` and one to open the Cohorts panel.

Header, nav and footer (selectors starting `header`, `nav`, `footer`) are left out of reach
and of "the link visitors follow most": a header logo is the first image on every view and an
account link is a site task, not the page's next step.

## Develop against a canvas

The panels import the Experience Workspace SDK from `https://da.live/nx/utils/sdk.js`
([Developing apps & plugins](https://www.aem.live/docs/ew/developing/apps-plugins)); `?nx=<branch>`
imports it from a da-nx branch instead. To work on a panel inside the canvas:

- point the library row at your fork's GitHub Pages URL, or
- keep the row's path relative to the site (`/tools/...`), run `aem up`, and open the canvas
  with `?ref=local`: Experience Workspace then iframes the panel from `http://localhost:3000`.

The panels read telemetry from `bundles.aem.page` with the domain key; they make no DA calls,
so they do not need the SDK's token (`actions.daFetch` is for panels that read or write DA
content, like the cohort panel).

## Try them standalone

Serve the repo (`npx http-server .` or any static server) and open:

- `page-insights/index.html?domain=emigrationbrewing.com&domainkey=open&path=/`, the public demo site
- `improve-impact/index.html?fixture=demo-product-page`, synthetic demo data that triggers every rule
- either panel without parameters asks for the site; Improve Impact also offers the demo data

Paths are the page paths on the live site. A site whose content paths differ
from its public URLs is not handled yet.

## Improve Impact: rules and research output

Rules are in `improve-impact/rules.js` (`deriveFindings`): dead taps, reach
cliff, no-touch bounce and translation for the Experience Workspace queue;
first screen and tap affordance for redesigns; redirects and consent as talking
points. Thresholds are blunt and meant to be tuned. The queue is ranked
cheapest effort first, then share of views affected. The next step a card
suggests is named after the link visitors follow most on the page.

`stardustBrief` builds the redesign prompt: it starts `/stardust:stardust`
with the page URL and area, then the evidence, the cohorts it has to work
for, design goals, what must not change (the content; Edge Delivery blocks
shipped through `stardust:deploy`), the numbers to watch, and the content
fixes already queued.

The panel logs what gets opened, copied and clicked in `sessionStorage`
(download from the methodology footer). A/B flags: `?order=actions-first|working-first`,
`?framing=stakes|plain`, `?variant=random`.
