#!/usr/bin/env node
// The index of page drafts for the Brand Visibility Advisor.
//
//   node scripts/drafts-data.js --origin https://main--site--org.aem.page \
//     --pages /research/x/index=change-1,change-2 [--pages …] [--prepared 2026-11-29] \
//     [--edit https://da.live/edit#/org/site] [--note "…"] --out out/
//   → out/drafts.json
//
// A draft is a copy of a page with its suggested changes applied, kept in the content store at
// /drafts/brand-visibility/<the page's document path>. This reads the page and its draft as the
// preview serves them (<path>.plain.html) and keeps a fingerprint of each: the Advisor compares
// them with what it finds later, to say whether a person edited the draft (it is then theirs
// and is not regenerated) or the page changed under it (the draft is out of date).
// Run it again after re-uploading the drafts to put a demo back to "prepared".
// The output goes beside the panel's data file, previewed and never published.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DRAFTS = '/drafts/brand-visibility';

// the same fingerprint as the Advisor's page-model.js
export async function fingerprint(text) {
  const norm = String(text).replace(/\s+/g, ' ').trim();
  const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(norm));
  return [...new Uint8Array(sum)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// "/research/x/index" → "/research/x": the path the Advisor looks a page up by
export const sitePath = (doc) => doc.replace(/\/index$/, '') || '/';

// pages: [{ source, changes }]; read(path) → the text of <path>.plain.html, or null
export async function draftsData({
  pages, read, prepared = '', edit = '', note = '',
}) {
  const problems = [];
  const drafts = {};
  await Promise.all(pages.map(async ({ source, changes }) => {
    const draft = `${DRAFTS}${source}`;
    const [page, copy] = await Promise.all([read(source), read(draft)]);
    if (page == null) { problems.push(`${source}: the page is not previewed`); return; }
    if (copy == null) { problems.push(`${draft}: the draft is not previewed`); return; }
    drafts[sitePath(source)] = {
      source,
      draft,
      changes,
      basedOn: await fingerprint(page),
      generated: await fingerprint(copy),
      ...(prepared && { prepared }),
      ...(note && { note }),
    };
  }));
  return { data: { meta: { ...(edit && { edit }) }, drafts }, problems };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = { pages: [] };
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i].replace(/^--/, '');
    if (k === 'pages') a.pages.push(argv[i + 1]); else a[k] = argv[i + 1];
  }
  if (!a.origin || !a.pages.length || !a.out) {
    console.error('usage: drafts-data.js --origin <preview origin> --pages <doc path>=<change,…> … --out <dir>');
    process.exit(2);
  }
  const read = (p) => fetch(`${a.origin}${p}.plain.html`, { cache: 'no-store' }).then((r) => (r.ok ? r.text() : null));
  const pages = a.pages.map((p) => {
    const [source, ids = ''] = p.split('=');
    return { source, changes: ids.split(',').filter(Boolean) };
  });
  const { data, problems } = await draftsData({
    pages, read, prepared: a.prepared, edit: a.edit, note: a.note,
  });
  problems.forEach((p) => console.error(`! ${p}`));
  fs.mkdirSync(a.out, { recursive: true });
  fs.writeFileSync(path.join(a.out, 'drafts.json'), `${JSON.stringify(data, null, 1)}\n`);
  console.error(`${path.join(a.out, 'drafts.json')}: ${Object.keys(data.drafts).length} drafts`);
  if (problems.length) process.exit(1);
}
