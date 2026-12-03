# How the star counts

Optel lives on each site separately. A move from site A to site B can leave two traces: a click on
A (if A has Optel and the link was tracked) and an arrival on B (if B has Optel and the browser
sent a referrer). Adding both would count the same person twice; using only one side would miss
every site without Optel. The star uses one rule for every pair.

## One rule

| A (leaves) | B (arrives) | counted as |
|---|---|---|
| Optel | Optel | arrival on B from A's hosts |
| no Optel | Optel | arrival on B from A's hosts |
| Optel | no Optel | click on A to B's hosts |
| no Optel | no Optel | not seen |

Arrivals are preferred because they are page views that happened. A click can be cancelled, open
in a new tab and never load, or go to a host that redirects elsewhere.

## The hub's extra hosts

- **Doors**: sign-in, account and activation hosts that belong to the hub and have no Optel. A
  click from a spoke to a door is a flow to the hub (nobody sees the arrival). Arrivals on the hub
  *from* its doors are the hub talking to itself; they are listed (`doors` in `network.json`) but
  not drawn.
- **Redirects**: old domains and doors that answer with a redirect to the hub. The page that was
  clicked stays the referrer through the redirect, so the arrival on the hub already has the right
  source. A click to them is never added.

Check each door before you trust the star: `curl -sI https://<door>/`. A door that redirects only
some paths (sign-in on one path, a page on another) needs judgement; list it as a door and not a
redirect if most clicks land on pages without Optel.

## A spoke with two domains

`host` is the domain with Optel; `hosts` are its other domains (a second brand, a sign-in host). An
arrival on the hub from any of them is the spoke. Hub → spoke is an arrival on `host`, plus clicks
from the hub to the other hosts (they have no Optel of their own).

## Apps

A native app has no Optel. What the websites see of it:

- **Web → app**: a click to the app's deep-link host (Branch `*.app.link`, Firebase `*.page.link`,
  AppsFlyer `onelink.me`, Adjust `adj.st`). It opens the app where it is installed, the store or
  the website where it is not.
- **App → web**: a page view whose referrer is the deep-link host (the link fell back to the
  website, mostly on computers) or `android-app://<package>` (an Android app opened the page).
  The iOS app usually sends no referrer: those visits count as direct and are not on the star.

Put the link hosts and the package names in the app spoke's `hosts`.

## The program inside a brand site

A loyalty program often has pages on the shop itself (`/rewards`, `/my-account/points`). They are
the program, read on another site. `section` (a path regex per spoke) makes them part of the hub:

- their page views go into the hub's bar ("where it is viewed");
- clicks from the rest of the site into them, and from them to the rest, are drawn as the lighter
  bands. They are moves inside one site, not between domains, so they are counted from clicks
  (both pages are on the same site and an internal referrer is not always sent).

Leave assets out (the pattern only sees page paths, and images and PDFs are skipped) and check
`section.pages` in `flows.json`: a recipe or campaign that mentions the program is not it.

## What it cannot show

- Flows between two hosts without Optel.
- Visits handed over from an iOS app (no referrer).
- Clicks that Optel does not record (some single-page navigation, buttons without a URL).
- Anything about who the people are: these are page views, not people. One person can be in
  several bands.

## Sampling

Optel keeps one page view in a sample (the `weight`, usually 100) and reports it with that weight.
Every number is sampled views × weight. `n` beside every count is the number of sampled page views
behind it; below `minSamples` (default 10) the band is dashed and the tables say so. Use those as a
direction only.
