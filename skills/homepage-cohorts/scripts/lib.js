/*
 * Shared by size.js and review.js in Node: find optel-client.js, load rules and bundles.
 * The browser-safe part (signals the engine sees, goals, entry sources) is in core.js and
 * re-exported here. optel-client.js holds the data rules (weights, bots, acquisition),
 * engine/cohorts.js the rules themselves.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** optel-client.js: $OPTEL_CLIENT, next to the aem-optel skill, or the repo root. */
export async function loadOptel() {
  const tries = [
    process.env.OPTEL_CLIENT,
    path.join(here, '../../aem-optel/optel-client.js'),
    path.join(here, '../../../optel-client.js'),
  ].filter(Boolean);
  const found = tries.find((p) => fs.existsSync(p));
  if (!found) throw new Error(`optel-client.js not found (tried ${tries.join(', ')}); set OPTEL_CLIENT`);
  return import(pathToFileURL(path.resolve(found)).href);
}

export async function loadRules(file) {
  const m = await import(pathToFileURL(path.resolve(file)).href);
  return m.default || m.rules || m;
}

export function readBundles(file) {
  return fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
}

export function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      out[k] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[(i += 1)] : true;
    }
  }
  return out;
}

export * from './core.js';
