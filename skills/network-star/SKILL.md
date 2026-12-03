---
name: network-star
description: Draw the network of a brand's sites and apps as a star sankey from AEM Operational Telemetry (Optel). One site sits in the middle (a loyalty program, member account or marketplace), the brand's other sites and apps around it, and bands show the page views moving each way between the hub and every spoke, plus site-to-site flows that bypass the hub. Counts every flow once (an arrival where the destination has Optel, a click at the source where it has none). It handles sites without Optel, native apps seen through their deep links, sign-in doors and redirects, and the program's pages that live inside a brand site. Use when asked how traffic moves between a group's sites and apps, which sites feed or draw on a loyalty or account site, where the app hand-offs are, or for a "network", "star" or "hub and spoke" view of several domains.
---

# Network star

A brand rarely has one site. A loyalty program, a member account or a marketplace sits in the
middle; the shop, the corporate site, insurance, mobile, the apps sit around it. People move
between them all the time. The star shows how much, and which way.

- **The hub** in the middle, with a bar of where it is viewed: its own site, and its pages that
  live inside the brand sites (`/rewards` on the shop).
- **A spoke** per site or app, sized by its page views (an app is a phone: it has none of its own).
- **Two bands per spoke**: hub → site and site → hub. A lighter band beside them is the same move
  inside one brand site, between its program pages and the rest of it.
- **A balance mark** per spoke: does it send the hub more than it gets back, or draw on it?
- **Grey chords** between spokes, shown when one is selected: flows that never touch the hub.
- **Own scale**: mirrored bars of the smaller spokes, so they stay readable next to the largest.
- **By month**, and the tables behind every number, with how each was counted.

## The counting rule

Every flow is counted once, from the side that can see it:

- Where the **destination has Optel**: an *arrival*, a page view there whose referrer is the other
  side (the `enter` checkpoint's source).
- Where it has **none**: a *click* on the page that leaves, to a host of the destination.
- A click to a hub host that **redirects** to the hub is never added: the clicked page stays the
  referrer through a redirect, so the arrival is already counted.
- **Doors** (sign-in, account, activation hosts of the hub without Optel) count as the hub: a
  click to one is a flow to the hub.
- **Apps** have no Optel inside them. They are seen through their links: clicks to the deep-link
  host (`*.app.link`, `*.page.link`, `onelink.me`), and page views that arrive from it or from
  `android-app://<package>`. A hand-off from the iOS app usually has no referrer and is invisible.

`references/method.md` explains each case and what the star cannot show.

## Run it

Copy `network-rules.js` next to the project and edit it: the hub, its doors and redirects, the
spokes (with Optel: `host`; without: `hosts`; apps: `kind: 'app'` with link hosts and package
names), and the program's pages inside a spoke (`section`). Keys come from the environment, one per
site with Optel (`OPTEL_DOMAIN_KEY_<ID>`); treat them like passwords (see the `aem-optel` skill).
Raw bundles stay out of the repository.

```bash
node scripts/pull.js  --rules network-rules.js --start 2026-06-01 --end 2026-11-30 --data data/
node scripts/flows.js --rules network-rules.js --data data/ --out out/     # out/flows.json
node scripts/star.js  --rules network-rules.js --out out/                  # out/network.json + out/star.html
```

No keys yet: `node scripts/demo.js --rules network-rules.js --data data/` writes synthetic bundles
for the same sites (`fake: true`); the page then says it is synthetic. Never present it as data.

Use whole months, the same for every site, and at least three: flows between small sites are thin.

## Before you read it

1. **Find the hosts.** Every host that belongs to a spoke or the hub must be in the rules, or its
   traffic is invisible. List the network hosts that actually appear: referrers on each site and
   click targets (`optel-client.js --report checkpoint:enter` for referrer hosts, `--report clicks`
   for click targets, `--report app` for the app links). Group them
   by owner, not by domain name (a sign-in host belongs to its site).
2. **Check the doors.** `curl -sI https://<door>/` for every hub host: a 30x to the hub goes into
   `redirects` as well as `doors`.
3. **Check the section pattern.** `flows.json` lists the top program pages per site
   (`section.pages`). Campaign pages and asset paths that only mention the program are not it.
4. **Hosts without Optel on both ends.** A flow between two sites that both lack Optel is not
   seen at all. Say so if it matters.

## Read the result

- **Which spokes feed the hub and which draw on it** (the balance mark). A shop that sends many
  people to the program and gets few back is where the program is joined; a site that only
  receives is where members spend it.
- **The share of the hub that lives inside other sites** (the bar in the hub). A program read
  mostly on the shop's pages is a different program from one read on its own site.
- **App hand-offs.** App-link page views on a computer, where the app cannot open, are visits the
  app link sends to the website instead (see `--report app` in the client).
- **Chords that bypass the hub**: the network also works without it. Big ones are worth a look.
- Dashed bands have fewer than `minSamples` sampled page views (default 10): a direction, not a
  number to quote. Optel is sampled; every number is an estimate.

## Publishing

`flows.json`, `network.json` and `star.html` hold aggregated telemetry of every site in the
network (hosts and page paths, no query strings, no keys). Share them where the site owners agreed.
