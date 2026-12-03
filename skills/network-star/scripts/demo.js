#!/usr/bin/env node
/*
 * No keys yet: synthetic bundles for every site with Optel in the rules, so the whole pipeline
 * runs (flows.js, star.js) and the page can be shown. Every bundle says `fake: true`, and the
 * page says so too. The sizes are invented; only the shape is realistic.
 *
 *   node demo.js --rules network-rules.js --data data/ [--months 6] [--per-month 4000] [--seed 7]
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadRules, parseArgs, instrumented } from './lib.js';

const args = parseArgs(process.argv.slice(2));
if (!args.rules || !args.data) { console.error('usage: node demo.js --rules network-rules.js --data <dir> [--months 6] [--per-month 4000] [--seed 7]'); process.exit(1); }
const rules = await loadRules(args.rules);
let s = Number(args.seed || 7) >>> 0;
const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (list) => { const tot = list.reduce((a, [, w]) => a + w, 0); let r = rnd() * tot; for (const [x, w] of list) { r -= w; if (r <= 0) return x; } return list[0][0]; };
const MONTHS = Number(args.months || 6); const PER = Number(args['per-month'] || 4000);
const now = new Date(); const months = Array.from({ length: MONTHS }, (_, i) => { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - MONTHS + i, 1)); return d.toISOString().slice(0, 7); });

const { hub } = rules; const spokes = rules.spokes;
const urlOf = (h) => (/\./.test(h) && !/^com\.|^au\.|^de\./.test(h) ? `https://${h}/` : `android-app://${h}/`);
const linkHost = (sp) => sp.hosts.find((h) => !/^com\./.test(h)) || sp.hosts[0];
// how strongly each spoke is tied to the hub: earlier spokes more, apps in between
const tie = (i, sp) => (sp.kind === 'app' ? 0.6 : 1) * (1 / (1 + i * 0.7));
const sites = instrumented(rules);
fs.mkdirSync(args.data, { recursive: true });
sites.forEach((site, si) => {
  const isHub = site.id === hub.id;
  const lines = [];
  const size = isHub ? 1 : spokes.findIndex((x) => x.id === site.id) === 0 ? 6 : 0.5;
  months.forEach((m, mi) => {
    const growth = 1 + mi * 0.04;
    const n = Math.round(PER * size * growth);
    for (let k = 0; k < n; k += 1) {
      const day = String(1 + Math.floor(rnd() * 28)).padStart(2, '0');
      const inSection = site.section && rnd() < 0.06;
      const p = inSection ? `/${site.section.match(/[a-z]+/)?.[0] || 'rewards'}/${pick([['offers', 3], ['points', 2], ['join', 1]])}` : pick([['/', 5], ['/offers', 2], ['/help', 1], ['/about', 1]]);
      const events = [];
      let ref = rnd() < 0.5 ? '' : 'https://www.google.com/';
      if (isHub) {
        if (rnd() < 0.09) { const i = Math.floor(rnd() * spokes.length); const sp = spokes[i]; if (rnd() < tie(i, sp)) ref = urlOf(linkHost(sp)); }
        if (rnd() < 0.03) ref = `https://${hub.doors[0] || hub.host}/`;
      } else if (rnd() < 0.05 * tie(0, {})) ref = `https://${pick([[hub.host, 6], ...hub.doors.map((d) => [d, 1])])}/`;
      else if (rnd() < 0.01) { const sp = spokes[Math.floor(rnd() * spokes.length)]; if (sp.id !== site.id) ref = urlOf(linkHost(sp)); }
      events.push({ checkpoint: 'enter', source: ref, timeDelta: 0 });
      if (isHub && rnd() < 0.05) { const i = Math.floor(rnd() * spokes.length); const sp = spokes[i]; if (rnd() < tie(i, sp)) events.push({ checkpoint: 'click', target: `https://${linkHost(sp)}/`, timeDelta: 4000 }); }
      if (!isHub && rnd() < 0.03) events.push({ checkpoint: 'click', target: `https://${pick([[hub.host, 3], ...hub.doors.map((d) => [d, 1])])}/`, timeDelta: 5000 });
      if (site.section && !inSection && rnd() < 0.02) events.push({ checkpoint: 'click', target: `https://${site.host}/${site.section.match(/[a-z]+/)?.[0] || 'rewards'}/offers`, timeDelta: 3000 });
      if (inSection && rnd() < 0.15) events.push({ checkpoint: 'click', target: `https://${site.host}/offers`, timeDelta: 3000 });
      lines.push(JSON.stringify({ id: `d${si}-${m}-${k}`, url: `https://${site.host}${p}`, host: site.host, userAgent: pick([['mobile:ios', 5], ['desktop:windows', 3], ['mobile:android', 3]]), weight: 100, time: `${m}-${day}T10:00:00.000Z`, events, fake: true }));
    }
  });
  const file = path.join(args.data, `${site.id}-site.jsonl`);
  fs.writeFileSync(file, `${lines.join('\n')}\n`);
  console.error(`${site.host}: ${lines.length} synthetic bundles → ${file}`);
});
