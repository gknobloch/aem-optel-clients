#!/usr/bin/env node
/*
 * Step 1: each site's bundles → its network flows per month (aggregates only).
 *
 *   node flows.js --rules network-rules.js --data data/ --out out/      # out/flows.json
 *
 * Reads <data>/<id>-site.jsonl for the hub and every spoke with a host. Bots are left out; a page
 * view seen twice (same id and URL) counts once. Only hosts of the network are kept, so flows.json
 * holds no other referrers and no query strings.
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadOptel, loadRules, parseArgs, readBundles, instrumented, networkHosts, tallyBundle, trimTally } from './lib.js';

const args = parseArgs(process.argv.slice(2));
if (!args.rules || !args.data) { console.error('usage: node flows.js --rules network-rules.js --data <dir> [--out <dir>]'); process.exit(1); }
const o = await loadOptel();
const rules = await loadRules(args.rules);
const net = networkHosts(rules);
const out = args.out || '.';
const sites = {};
let fake = false;
for (const site of instrumented(rules)) {
  const file = path.join(args.data, `${site.id}-site.jsonl`);
  if (!fs.existsSync(file)) { console.error(`${file}: missing (run pull.js)`); process.exit(1); }
  const tally = {}; const seen = new Set(); let n = 0;
  for await (const b of readBundles(file)) {
    const k = `${b.id}|${b.url}`;
    if (seen.has(k)) continue;
    seen.add(k); n += 1;
    if (b.fake) fake = true;
    tallyBundle(o, tally, site, b, net);
  }
  sites[site.id] = { host: site.host, bundles: n, months: trimTally(tally) };
  console.error(`${site.host}: ${n} bundles, months ${Object.keys(tally).sort().join(' ')}`);
}
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'flows.json'), JSON.stringify({ fake, sites }, null, 1));
console.error(`wrote ${path.join(out, 'flows.json')}${fake ? ' (synthetic bundles)' : ''}`);
