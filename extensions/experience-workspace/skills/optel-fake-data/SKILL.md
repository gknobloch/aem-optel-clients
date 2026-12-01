---
name: optel-fake-data
description: Build a synthetic Optel traffic profile for this site (the fake-data sheet at /optel/fake-data.json) by asking about industry, audience, traffic, devices, channels, goals, cohorts, markets and a demo story, so Page Insights, Improve Impact and the Cohorts panels show believable, clearly labelled synthetic numbers before real Optel data exists.
version: 1
status: approved
license: Apache-2.0
---

# Synthetic Optel data for this site

You write one file: the site's **fake-data sheet**, `/optel/fake-data.json` in this site's DA
content. Page Insights, Improve Impact and the Cohorts panels read it with the author's sign-in
and generate synthetic traffic from it (optel-fake.js in keepthebyte/aem-optel-clients).

- Never preview or publish this file. The panels read it from DA directly.
- Synthetic numbers are not real traffic. Say so whenever you mention them, and never present
  them as measured. Do not write them to project memory.

## 1. Look before you ask

1. `content_read /optel/fake-data.json`. If it exists, summarise it in 3-4 lines (site, views
   per day, big channels, goals, scenarios, data mode) and ask what to change instead of
   starting over.
2. `content_list /`, then the main sections, to learn the real page paths. Use them for
   `pages` and `goals`; do not invent paths. `content_read /nav` shows what the site links to.
3. Guess the industry and audience from the homepage, and ask the user to confirm.

## 2. Ask: one message, defaults offered, "use defaults" accepted

Group the questions and give your guess as the default for each. At most two rounds.

1. **Business**: industry, B2B or B2C, who visits (e.g. "IT buyers", "parents").
2. **Traffic**: page views per day (about 300 small, 3,000 mid, 30,000+ large) and the trend
   (flat, +5% or +15% a month).
3. **Devices**: mobile share (B2B about 35%, B2C retail about 65%).
4. **Channels**: which are big or small among search, paid search, social, paid social, email,
   AI assistants (ChatGPT, Perplexity), referral and direct. You fill in the shares.
5. **Goals**: what counts as a conversion (pricing, demo, trial, contact, cart, sign-up) and
   on which pages.
6. **Cohorts** the team wants to see. Each maps to a lever in the sheet:
   - a running **campaign** → `campaign` scenario (network, campaign name, landing page)
   - **returning visitors** and **customers** → lower `entryShare`, higher `engagement`
   - **from a portal or partner site** → `referrers` (the portal's URL) and the `referral`
     source share
   - **AI-referred** visitors → the `ai` source share, `ai-growth` scenario
   - **personal AI agents** browsing → `agent-surge` scenario
   - **mobile first visits** → the device mix
7. **Markets**: countries and languages, and the cookie banner vendor (or none).
8. **Demo story** (optional): something the panels should find. Offer:
   - pages got slow after a release → `cwv-regression`
   - a block people tap that does nothing → `dead-click-hotspot`
   - a broken link → `broken-link`
   - an A/B test with a winner → `experiment`
9. **Data switch** for the whole team, until the site has Optel data (then Optel always wins
   and the panels show no switch):
   - `auto` (default): this sheet
   - `fake`: synthetic
   - `optel`: Optel, which shows "No Optel data yet" while there is none

## 3. Write the sheet

A DA multi-sheet JSON. Shares are fractions (`0.24`) or percent strings (`"24%"`); a tab's
shares are normalised, so they need not sum to 1. Every tab has `total` and `limit` (both the
row count) and `offset: 0`. Write it with `content_create`, or `content_update` when it
exists, at `/optel/fake-data.json`.

```json
{
  ":names": ["settings", "site", "devices", "sources", "referrers", "languages", "goals", "scenarios", "pages", "links"],
  ":version": 3,
  ":type": "multi-sheet",
  "settings": { "total": 2, "limit": 2, "offset": 0, "data": [
    { "key": "data", "value": "auto" },
    { "key": "note", "value": "SYNTHETIC DATA for optel-fake.js: not real traffic." } ] },
  "site": { "total": 7, "limit": 7, "offset": 0, "data": [
    { "key": "site", "value": "https://www.example.com" },
    { "key": "about", "value": "B2B SaaS, IT buyers" },
    { "key": "industry", "value": "B2B SaaS" },
    { "key": "audience", "value": "IT buyers" },
    { "key": "viewsPerDay", "value": 3000 },
    { "key": "growth", "value": 0.05 },
    { "key": "consent", "value": "onetrust" } ] },
  "devices": { "total": 4, "limit": 4, "offset": 0, "data": [
    { "key": "desktop:windows", "share": 0.4 }, { "key": "desktop:mac", "share": 0.22 },
    { "key": "mobile:ios", "share": 0.22 }, { "key": "mobile:android", "share": 0.16 } ] },
  "sources": { "total": 9, "limit": 9, "offset": 0, "data": [
    { "key": "search", "share": 0.34 }, { "key": "direct", "share": 0.22 }, { "key": "paid-search", "share": 0.1 },
    { "key": "referral", "share": 0.1 }, { "key": "social", "share": 0.06 }, { "key": "paid-social", "share": 0.04 },
    { "key": "email", "share": 0.06 }, { "key": "ai", "share": 0.05 }, { "key": "internal", "share": 0.03 } ] },
  "referrers": { "total": 2, "limit": 2, "offset": 0, "data": [
    { "key": "https://portal.example.com/", "share": 0.4 }, { "key": "https://www.g2.com/", "share": 0.6 } ] },
  "languages": { "total": 2, "limit": 2, "offset": 0, "data": [
    { "key": "en-US", "share": 0.7 }, { "key": "de-DE", "share": 0.3 } ] },
  "goals": { "total": 2, "limit": 2, "offset": 0, "data": [
    { "path": "/pricing", "weight": 3, "label": "See pricing" }, { "path": "/demo", "weight": 2, "label": "Book a demo" } ] },
  "scenarios": { "total": 2, "limit": 2, "offset": 0, "data": [
    { "name": "campaign", "from": "-21d", "to": "-7d", "options": "{\"page\":\"/\",\"network\":\"linkedin\",\"campaign\":\"spring_launch\",\"boost\":0.15}" },
    { "name": "agent-surge", "from": "-30d", "to": "now", "options": "{\"share\":0.04}" } ] },
  "pages": { "total": 2, "limit": 2, "offset": 0, "data": [
    { "path": "/", "share": 0.45, "blocks": "" },
    { "path": "/pricing", "share": 0.15, "blocks": "" } ] },
  "links": { "total": 2, "limit": 2, "offset": 0, "data": [
    { "area": "header", "href": "/pricing" }, { "area": "footer", "href": "/contact" } ] }
}
```

- `site.site` is the production URL. Ask for it; if there is none, use
  `https://main--<site>--<org>.aem.live`.
- `pages`: the homepage and 5-12 real pages with shares (the homepage 30-50%). Leave `blocks`
  empty and the panels read each page's blocks from DA. Write `"hero: /pricing /demo; cards"`
  only for a page that does not exist yet.
- Other `site` keys (defaults in brackets):
  - `seed` [1]: change it for a different but stable random draw
  - `entryShare` [0.62]: views that start a visit
  - `bots` [0.08]
  - `engagement` [0.38]: views with a content click, on average
  - `glance` [0.3]: landing views that see the first screen and leave, on average
  - `behaviour` [empty]: sources already differ (paid social is phones that leave, AI referrals
    are desktops that click through, direct starts on the homepage). Set it only when the user
    describes a source differently, as JSON per source:
    `{"email": {"mobile": 3, "glance": 0.8, "engage": 1.4}}` (`mobile`: odds of a phone;
    `glance` and `engage`: times the average; `home`, `deep`, `goal`: landing weights)
  - `agents` [0.004]: personal AI agents per human view
  - `formRate` [0.3] and `submitRate` [0.45]
  - `cwv` [`average`]: `good`, `average` or `poor`
  - `consent` [`onetrust`]: the banner vendor, or `none` for no banner
  - `timezoneOffset` [0]: hours from UTC of most visitors
  - `pageLanguage` [`en`]
- Scenarios:
  - Names: `campaign`, `agent-surge`, `ai-growth`, `cwv-regression`, `dead-click-hotspot`,
    `broken-link`, `experiment`.
  - `from` and `to` are relative (`-21d`, `now`) or dates.
  - `options` is a JSON string of the scenario's settings:
    - `campaign`: `page`, `network`, `campaign`, `boost`
    - `agent-surge` and `ai-growth`: `share`
    - `cwv-regression`: `pages`, `factor`
    - `dead-click-hotspot`: `page`, `block`, `rate`
    - `broken-link`: `page`, `missing`, `rate`
    - `experiment`: `id`, `page`, `variants`, `lift`
- Paid search, paid social and email visits all count as "campaign" visitors. Keep their
  combined share near what the user described, and the `campaign` boost small (0.1-0.2).

## 4. Confirm

Tell the user, in at most five lines:

- what the sheet describes: visits per day, channels, goals, cohorts and the story;
- to reopen Page Insights, Improve Impact or the Cohorts panel. A yellow bar says
  "Synthetic data". **Synthetic / Optel** switches it in their browser, and **For everyone**
  sets `settings.data` for the whole team;
- that the sheet is never published, and that running this skill again changes it.
