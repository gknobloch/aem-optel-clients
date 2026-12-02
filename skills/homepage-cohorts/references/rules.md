# Writing cohort rules

`scripts/cohort-rules.js` is plain data, read by the browser (to decide) and by
`size.js` / `review.js` (to size and measure). Start from `engine/cohort-rules.js`.

## Fields

| Field | Meaning |
| --- | --- |
| `experiment` | the homepage's `Experiment` metadata value, as a class name |
| `intents` | `[[id, regex], ...]`: interests named by campaign tags and paths visited, first match wins |
| `memory` | `storeKey`, `sessionGapMs`, `requireConsent`, `signIn` (CSS selector of sign-in controls) |
| `experiences` | `{ id: { label, sub } }`: what each experience is (Sankey, review, video, demo panel) |
| `sources` | named entry sources for the Sankey: `{ id, label, referrer: [hosts] }` |
| `app` | the brand's own app, for the `app` condition: `{ links: ['brand.app.link'], packages: ['com.brand.app'] }`. `links` narrows deep links to the brand's own (default: any deep-link host); `packages` are the app's Android ids, so its hand-offs count as the app |
| `rules` | ordered; first match wins (below) |
| `scenarios` | demo panel visitors: `[label, urlParams, memory?]` |
| `pocPath` | the cohort page, default `/new` |

A rule:

```js
{
  id: 'ai-referred',              // stable: it is the `audience` checkpoint source; renaming breaks month-over-month
  label: 'Sent by an AI assistant',
  experience: 'prospect',         // Section Metadata `Cohorts` key
  intent: 'utm',                  // 'utm' | 'memory' | false; default: campaign tags, else top interest
  when: { source: 'ai' },         // conditions, all must hold
  goal: { click: 'pricing|quote' }, // what success means for THIS cohort (review.js)
  support: { click: 'features|customers' }, // the secondary action: the convincing content (optional)
  model: { click: 'login' },      // only for memory rules: how size.js estimates them from Optel
}
```

`when` conditions (all must hold; an array means "any of"):

| Condition | Example | From |
| --- | --- | --- |
| `source` | `'ai'`, `['search', 'social']` | referrer class: `direct internal search social ai other`. `ai` = an AI referrer or `utm_source`, unless a search referrer (organic search) or an ad click id (`paid`, e.g. ChatGPT ads `['openai']`) |
| `referrer` | `['portal.example.com']` | referrer host or a parent domain |
| `utm` | `{ medium: '^(paid|cpc)$', any: 'spring' }` | regex per tag; `any` = campaign, content or term |
| `paid` | `true`, `['google', 'openai']` | ad click ids on the URL (gclid, fbclid, msclkid, oppref, ...) |
| `device` | `'mobile'` | user agent, `userAgentData.mobile`, or width < 600 px |
| `app` | `true`, `'link'`, `'app'`, `false` | came from the brand's own app. `link`: its deep link (`*.app.link`, `*.page.link`, `onelink.me`, ...) fell back to the website because the app is not on that device, mostly a computer. `app`: the app handed over, an Android referrer in `app.packages`. iOS hand-offs carry no referrer: tag them in the app and use `utm` |
| `agent` | `true`, `['chatgpt-agent', 'claude-agent']` | a personal AI agent is browsing: `chatgpt-agent claude-agent google-agent manus-user meta-agent` (Optel's `bot:ai:<name>`). From the user agent, or from the CDN for ChatGPT and Meta (`install.md` §8) |
| `signedIn` | `true` | memory: this browser clicked a `memory.signIn` control |
| `visits` | `{ min: 2 }`, `{ max: 1 }` | memory: visits including this one |
| `interest` | `true`, `['pricing']` | memory: top interest from pages visited |
| `intent` | `['pricing']` | intent from campaign tags, else top interest |
| `consent` | `true`, `'granted'`, `['rejected', 'customized']` | the stored cookie decision, read from the consent manager (OneTrust cookies; Osano's cookie and `Osano.cm`): `granted rejected customized undecided`, and `decided` when a choice was made that the engine cannot read; `true` = any decision. Not in size.js yet |
| `consentBefore` | `true` | that decision is older than this visit: the visitor has been here before, whatever they decided. OneTrust stores the time; Osano does not, so there it means a decision already stored on a page entered from elsewhere |
| `any` | `[{ paid: true }, { utm: { medium: 'email' } }]` | at least one nested clause |

Unknown conditions never match (a typo turns a rule off; the tests catch it).

## Loyalty or new: the relationship split

`relationship` (optional) is the first split of the optimisation, on top of the cohorts. It
changes no page: cohorts still decide what a visitor gets. It says how to think about them.

- **Loyalty**: some evidence that the visitor knows us (a customer, a known prospect, someone
  who came back). **New or unknown**: nothing says so, and the request is all there is.
- Every rule names its `group` (`loyalty` or `new`). The cohorts of a group are optimised against
  each other, on the group's goal (`relationship.groups.<id>.goalLabel`).
- `relationship.signals` say which group a *visitor* is in: `{ id, label, strength, when }` with
  the same `when` as a rule and `strength` `strong`, `medium` or `weak`. Every signal that holds
  is evidence; the strongest sets the strength; one weak signal is enough.
- `matchRule()` returns `group` (the rule's) and `relationship` (`{ group, strength, evidence,
  remember }`, the visitor's). They can differ: a customer who clicks an acquisition ad is a
  loyal visitor in a new-visitor cohort.
- **Consent**: a cookie decision made on an earlier visit (`consentBefore`) is evidence of a
  return, also when the decision was a rejection. Such a visitor is loyalty and `remember` is
  false: the engine reads and writes no on-device memory for a visitor who rejected or limited
  cookies. OneTrust and Osano are read; on other consent managers the signal is absent and the
  split rests on the other signals (weaker). Osano's cookie is encrypted and only set once the
  visitor chooses: the choice comes from `Osano.cm.getConsent()`, so load Osano before the
  engine. With the cookie and no Osano yet the state is `decided` and nothing is remembered.
  Osano keeps no time of the choice, so `consentBefore` there means the page was entered from
  elsewhere with the choice already stored (a choice made earlier in the same visit, then a
  new tab typed in by hand, also counts). `?consent=<state>` simulates it in the demo.
- The gallery's Cohort data Sankey shows the split as a column between device and rule. It
  takes a view's group from the rule that fired (cohorts.json has no visitor-level signal), so
  its loyalty share is a floor.

`goal`: `{ click: regex }` on click selector + target, `{ path: regex }` (arrived on a page:
for a site-wide goal), `{ navigate: true }` (clicked through to another page), or
`{ checkpoint: 'formsubmit' }`; with click and path, either counts. Default: any click that is
not the cookie banner. `goalLabel` names it in plain words for the demo panel.

`support`: the rule's **secondary action**, same shape as `goal`: the click to the content that
convinces this cohort before it acts (coverage, reviews, pricing, how to cancel). size.js
reports it per rule (`today.supportRate`), review.js tests it against the holdout next to the
goal, and the demo panel shows it. `supportLabel` names it.

`conversion` (top level, beside `rules`): the site's conversion anywhere on the site, e.g.
`{ click: 'quote|enroll', path: '^/quote', label: 'start a quote' }`. With `size.js --site`
it lists the pages viewed right before it (`secondOrder.assists`).

`pathStrip` (top level, optional): a regex removed from every path before the second order
counts it, when one page is reachable under two paths (AEM `/content/<site>/en/x.html` and
`/x.html`). `insights.pages` names paths for the generated notes.

## Personal AI agents

A personal agent is an assistant driving a browser for one person: it reads the page, clicks
and fills forms to finish that person's task. It is not a crawler and not a referral (`source:
'ai'` is a person who clicked a link in an answer).

- An agent matches **only** rules with `when.agent`. Portal, campaign, memory and device rules
  never fire for it, so their sizes and goal rates stay human. Without an agent rule an agent
  gets the original page, like every bot.
- Put the agent rule first. Its experience is a layout an agent can read and act on in one
  pass; `intent: 'utm'` still lets a tagged link pick the product. How to design and build
  that page, and how to check it: `agent-experience.md`.
- Sizing: Optel files agents under bots, and the bundler keeps only part of the bot traffic.
  `size.js` and `--report agents` give a floor, and the share is small today (tracking started
  in late 2026). This is the exception to "drop cohorts under 2%": keep it if the layout is
  cheap, and expect `review.js` to say "not enough data yet" for a long time.
- ChatGPT and Meta agents are only recognised once the CDN passes `Signature-Agent` on
  (`install.md` §8). The signal is self-declared, like a user agent: use it to choose a layout,
  never to show different facts, prices or access.
- Try it with `?agent=chatgpt-agent` (or the demo panel scenario).

## Designing the set

1. **Start from what Optel shows on the homepage** (`--path / --report page`): who comes
   (channels, devices), what they click, how many do nothing. Typical findings: most clicks
   go to one small link (sign-in); a third do nothing; campaign and AI traffic land on deep
   pages, not the homepage (then those cohorts are small; say so).
2. **Order by certainty, then value.** Explicit signals (came from the portal, an ad, an AI
   assistant) before memory (signed in before, returning with an interest) before weak
   signals (device). A visitor who matches several rules gets the most certain one.
3. **Few experiences, more rules.** Several rules can share an experience (portal and
   signed-in-before both get `customer`). Rules stay separate so each is measured.
4. **Size before building** (`size.js`). Drop or merge cohorts under ~2% of views unless
   they are high value (prospects shopping); they cost content and won't reach significance.
5. **Modelled rules are estimates.** Memory is on the device; Optel cannot see it. `model`
   says which of today's views would be recognised next visit. Never model with the page's
   main action: on a site where "Menu" is what everyone clicks, "clicked a product page"
   puts half the traffic into "returning with an interest". Report modelled shares as
   ranges and replace them with measured ones after the first month (review.js measures
   what the rules actually matched).
   size.js applies modelled memory only to views no referrer, tag or device rule matches:
   memory is modelled from the view's own clicks, so letting it take other rules' views would
   move exactly the views that reached a goal (a searcher who clicked a service page) into the
   memory rule, leaving the search rule at ~0%. For the same reason a modelled rule has no
   goal rate today (`today.goalRate: null`): its views were chosen by clicking.
   `model.click` also sets the rule's `when.interest`, so interest rules can be modelled from
   a click pattern as well as from `clickIntent`.
6. **One goal per rule, the cohort's own job**: sign-in for customers, quote or contact for
   prospects, any navigation for mobile explorers. Not "any click" everywhere.
6b. **And a secondary action: design for the second step, not only the first.** Most visitors
   are not ready to act on the homepage; they go and check something first. `size.js --site`
   shows what: `secondOrder.first[]` (the page right after the homepage) with `next[]` (what
   they click there), and `secondOrder.assists` (pages right before the conversion, with
   `lift`). Pages with high lift are the convincing content: bring them onto the cohort's
   homepage (a coverage summary, the cancel policy, reviews), point the rule's `support` at
   them, and give each such section an `Insight Path` so the demo explains it with the numbers.
   A goal that does not move yet with a support step that does is a promising experience,
   not a failed one (review.js says so). Optel cannot follow a referrer- or campaign-detected
   cohort to its next page: the second order is site-wide (device split only), so present it as
   what visitors do, not what one cohort does.
7. **Read `today.topClicks` before you pick a rule's experience.** "Clicked an ad" is not
   "prospect" on a well-known brand: brand search ads (`gclid` with no product or offer tag) are
   largely customers typing the brand to sign in. On one telco homepage the brand-search
   cohort's top clicks were the account menu and the login link, like the portal cohort's. Split
   paid rules by what the tags say (an offer or product campaign → prospect; no tag → look at the
   clicks), and give a customer-shaped paid rule a goal that counts both sign-in and shopping.
8. **Check how many views carry the tags an intent rule needs.** Large advertisers often land
   paid traffic on deep pages and send the homepage only untagged brand clicks: a
   `utm: { any: 'phone|plan|switch' }` rule sized at 0.1% on a homepage with 12% ad clicks. Before
   you design per-intent heroes (`experience:intent` sections), count the views with tags
   (`--report checkpoint:utm`). When few do, get the intent from on-device interest instead.
9. **Weak signals last, and read their size as an upper bound.** A `device` or first-visit rule
   catches everything that is left; `size.js` marks first-visit rules `firstVisitAssumed` (Optel
   cannot see visit counts, so every view is a first visit). A rule that takes half the page is
   "the rest of mobile", not a cohort: say so, or split it by what those views click.
10. **In-app referrers** (`android-app://com.google.android.googlequicksearchbox/` is the Google
   app, not your own app) are mapped to the app's site by `refHostOf()`, so write
   `referrer: ['facebook.com']`, not the package name. Look at the raw `enter` sources before
   naming a referrer after a guess.
11. **The site's own app.** The website meets the app in three places, and `--report app`
   (`aem-optel` skill) measures all three before any rule is written:
   - **App to web.** The brand's deep links (in emails, ads, the app's share button) open the
     app where it is installed and fall back to the website where it is not. On a computer the
     app can never open, so these visits are mostly desktop, often land on the homepage, and
     many do nothing: the link promised something the homepage does not show. `fromApp`
     gives the share, `desktopShare`, the landing pages and `didNothing` against all visits.
     The app's own hand-offs (help, account, pages the app does not have) arrive on Android
     as `android-app://<package>/`; pass `--app-package` to count them.
   - **Web to app.** The "open in the app" banner (`banner`: views where it was seen, a floor,
     and its tap rate by section) and clicks to the app link or the stores (`toApp`).
   - **Inside the app.** Pages shown in the app's webview are tagged in the URL if at all
     (`urlMarkers`). Zero is an answer: the app does not show the website, or does not say so.

   Two rules follow from it, written with the `app` condition:

   ```js
   app: { links: ['brand.app.link'], packages: ['com.brand.app'] },
   rules: [
     // the link promised something; on a computer the website is all they get: show it
     { id: 'app-link-desktop', label: 'Sent by the app link, on a computer', experience: 'app-link',
       when: { app: 'link', device: 'desktop' }, goal: { navigate: true } },
     // already app users: skip the app prompt, finish the task they came for
     { id: 'from-the-app', label: 'Handed over by the app', experience: 'app-user',
       when: { app: 'app' }, goal: { navigate: true } },
   ]
   ```

   A rule that promotes the app takes the hand-off as its goal:
   `goal: { click: 'app\\.link|apps\\.apple\\.com|play\\.google\\.com' }`, after a moment
   that earns it (just registered, just ordered), not on every phone view. Phone views whose
   clicks go to sign-in, bill pay or the account dashboard are the tasks an account app does
   better; their share sizes such a prompt. Present it as a proposal with that number until
   the holdout has measured it. Coming from the app is also strong evidence for `relationship`
   (the visitor is a customer). Optel sees only the website: what happens in the app is in the
   app's own analytics.

## Privacy

Everything is first-party and on the device: referrer, URL tags, user agent, and a small
`localStorage` record (visit count, interest counts, signed-in flag). Nothing personal is
stored or sent; Optel receives only the rule id and the arm. Where consent is required
for on-device storage (GDPR, Quebec Law 25, ...), there are two levels:

- `memory.requireConsent: true`: memory is read and written only after the plugin's
  experimentation consent (`updateUserConsent(true)` from the CMP). Without it, memory rules
  never match; referrer, campaign and device rules still work.
- `Experiment Requires Consent: true` on the homepage: without consent the plugin serves
  the original homepage, no cohorts at all, and fires no experiment checkpoint.

Wire the CMP as in the plugin README ("Consent Management"). The site's privacy team decides
which level applies; record the decision in the PR.
