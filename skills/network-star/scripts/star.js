#!/usr/bin/env node
/*
 * Step 2: the star. The hub in the middle, the spokes around it, page views each way.
 *
 *   node star.js --rules network-rules.js --out out/ [--title "…"]
 *   reads out/flows.json → out/network.json (the numbers) + out/star.html (self-contained page)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRules, parseArgs, buildNetwork } from './lib.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = parseArgs(process.argv.slice(2));
if (!args.rules) { console.error('usage: node star.js --rules network-rules.js [--out <dir>] [--title <text>]'); process.exit(1); }
const rules = await loadRules(args.rules);
const out = args.out || '.';
const flows = JSON.parse(fs.readFileSync(path.join(out, 'flows.json'), 'utf8'));
const data = buildNetwork(rules, flows);
if (args.title) data.title = args.title;
fs.writeFileSync(path.join(out, 'network.json'), JSON.stringify(data, null, 1));
const esc = (x) => String(x).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const html = fs.readFileSync(path.join(here, 'star.template.html'), 'utf8')
  .replaceAll('{{TITLE}}', () => esc(data.title))
  .replace('/*DATA*/null', () => JSON.stringify(data).replace(/</g, '\\u003c'));
fs.writeFileSync(path.join(out, 'star.html'), html);
const t = data.totals;
console.error(`wrote ${path.join(out, 'network.json')} and ${path.join(out, 'star.html')}: ${data.period}, hub → spokes ${t.out}, spokes → hub ${t.in}, between spokes ${t.between}${data.fake ? ' (synthetic)' : ''}`);
