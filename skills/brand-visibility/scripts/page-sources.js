#!/usr/bin/env node
// Where the visits of each landing page come from, and how many of them do something there.
//
//   node scripts/page-sources.js --data data/ --sites main,careers --out out/page-sources.json
//
// Reads <data>/<id>-site.jsonl (the pull of the site-merge skill). Per page, three sources side
// by side: Google (unpaid; search and its AI answers cannot be told apart), ChatGPT, and
// everything else. Each is [visits, engaged, sampled]: engaged are the visits that clicked,
// filled a form or went on to another page. Paid visits count as "other".
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pageKey } from './pages-data.js';

export const SOURCES = ['google', 'chatgpt', 'other'];

export function sourceOf(acq) {
  if (!acq || acq.type === 'paid') return 'other';
  const v = String(acq.vendor || '').toLowerCase();
  if (acq.channel === 'ai' && /chatgpt|openai/.test(v)) return 'chatgpt';
  if (acq.channel === 'search' && /google/.test(v)) return 'google';
  return 'other';
}

const args = (argv) => {
  const o = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      o[k] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[(i += 1)] : true;
    }
  }
  return o;
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = args(process.argv.slice(2));
  if (!a.data || !a.sites || !a.out) {
    console.error('usage: page-sources.js --data <dir with <id>-site.jsonl> --sites id,id --out page-sources.json');
    process.exit(2);
  }
  const here = path.dirname(fileURLToPath(import.meta.url));
  const client = [process.env.OPTEL_CLIENT, path.join(here, '../../aem-optel/optel-client.js'), path.join(here, '../../../optel-client.js')]
    .filter(Boolean).find((p) => fs.existsSync(p));
  const o = await import(pathToFileURL(client).href);
  const pages = {};
  const totals = Object.fromEntries(SOURCES.map((s) => [s, 0]));
  for (const id of a.sites.split(',')) {
    const rl = readline.createInterface({ input: fs.createReadStream(path.join(a.data, `${id}-site.jsonl`)), crlfDelay: Infinity });
    for await (const line of rl) {
      if (!line) continue;
      let b; try { b = JSON.parse(line); } catch { continue; }
      if (!o.isHumanView(b) || !o.isVisit(b)) continue;
      if (/\/content\/experience-fragments\//.test(b.url || '')) continue;
      const src = sourceOf(o.classifyAcquisition(b));
      const act = o.activityOf(b);
      const w = b.weight || 1;
      const key = pageKey(`${o.hostOf(b)}${o.pathOf(b)}`);
      const p = (pages[key] ||= Object.fromEntries(SOURCES.map((s) => [s, [0, 0, 0]])));
      p[src][0] += w;
      if (act === 'interacted' || act === 'navigated') p[src][1] += w;
      p[src][2] += 1;
      totals[src] += w;
    }
  }
  fs.writeFileSync(a.out, `${JSON.stringify(pages)}\n`);
  console.error(`${a.out}: ${Object.keys(pages).length} pages; visits ${SOURCES.map((s) => `${s} ${totals[s]}`).join(', ')}`);
}
