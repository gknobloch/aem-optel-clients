#!/usr/bin/env node
/*
 * Size the cohort rules on real homepage traffic: which share of views each rule would take
 * (first match wins), what those views do today, and the flows for the Sankey.
 *
 *   node optel-client.js --domain www.example.com --path / --last 30d --granularity hour --report raw --out home.jsonl
 *   node size.js --rules scripts/cohort-rules.js --bundles home.jsonl --out cohorts.json
 *   [--site site.jsonl]   the whole site over the same weeks (optel-client.js without --path):
 *                         adds `secondOrder`, where people go after the homepage and what they do
 *                         there, and which pages come right before the conversion (rules.conversion)
 *
 * Output: cohorts.json { meta, columns, links, rules, experiences } (read by sankey.js, review.js and the video skill).
 * Per rule: share, what its views do today (against all views in `vsAll`), views per 7-day
 * window (`weeks`, growth from the first to the last full week) and `standsOut`: a small rule
 * whose views are clearly more engaged than the page, or growing fast. Those are the
 * audiences to call out by name: in a share-sized Sankey they are a sliver.
 */
import fs from 'node:fs';
import {
  loadOptel, loadRules, readBundles, parseArgs,
} from './lib.js';
import { sizeCohorts } from './size-core.js';

const args = parseArgs(process.argv.slice(2));
if (!args.rules || !args.bundles) {
  console.error('usage: node size.js --rules cohort-rules.js --bundles home.jsonl [--site site.jsonl] [--path /[,/b...]] [--label "..."] [--out cohorts.json]');
  process.exit(1);
}
const o = await loadOptel();
const rules = await loadRules(args.rules);
let out;
try {
  out = sizeCohorts(o, rules, readBundles(args.bundles), { path: args.path, label: args.label, site: args.site ? readBundles(args.site) : null });
} catch (e) { console.error(`${e.message} in ${args.bundles}`); process.exit(1); }
const { secondOrder, rules: ruleRows } = out;
const { path: pathShown, fullWeeks, bundles, views: total } = out.meta;

const json = JSON.stringify(out, null, 1);
if (secondOrder) {
  const top = secondOrder.first.slice(0, 3).map((f) => `${f.path} ${(f.share * 100).toFixed(0)}%${f.next[0] ? ` → ${f.next[0].key}` : ''}`).join(', ');
  console.error(`second order (${secondOrder.bundles} views arriving from ${secondOrder.from}): ${top}`);
}
if (args.out) fs.writeFileSync(args.out, json); else process.stdout.write(`${json}\n`);
const pct = (x) => `${(x * 100).toFixed(1)}%`;
console.error(`${out.meta.domain}${pathShown}: ${bundles} bundles, ~${Math.round(total).toLocaleString()} views`);
ruleRows.forEach((r) => console.error(`  ${r.id.padEnd(22)} ${pct(r.share).padStart(6)}  ${String(r.bundles).padStart(5)} bundles${r.lowSample ? '  (low sample)' : ''}${r.modelled ? '  (modelled)' : ''}${r.firstVisitAssumed ? '  (upper bound: every view counted as a first visit)' : ''}${r.growth ? `  ${r.growth.toFixed(1)}x week 1 → ${fullWeeks}` : ''}${r.standsOut ? `  ← stands out: ${(r.today.vsAll.navigated ?? 0).toFixed(1)}x as likely to go on to another page, ${(r.today.vsAll.didNothing ?? 0).toFixed(2)}x the no-click rate` : ''}`));
