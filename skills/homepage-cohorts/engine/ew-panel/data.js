/*
 * Where the Cohorts panel's numbers come from.
 *
 *   optel  /cohorts/cohorts.json, published from size.js on Optel data
 *   fake   synthetic: the site's fake-data sheet in DA (/optel/fake-data, read with the author's
 *          sign-in, never published) turned into bundles by optel-fake.js and sized here, in
 *          the browser, with size.js's own code
 *
 * Which one, first match wins: ?fake=on|off, cohorts.json when it is published (no switch
 * then, and nothing else is fetched), this browser's switch, the sheet's settings.data
 * (fake | optel), else the sheet.
 *
 * The generator and the sizing code are imported from aem-optel-clients on GitHub Pages:
 * rules.fakeData.base (default below). ?optel-base= may override it only with the same
 * origin, the default's, or localhost / file: for development: the panel runs with the
 * author's DA sign-in, so a link must not be able to load code from anywhere. Pin a release
 * by pointing rules.fakeData.base at a tagged copy. Synthetic numbers are labelled on screen
 * (the switch bar, cohorts.meta.fake) and never written to the site.
 */
/* eslint-disable no-bitwise */
export const OPTEL_BASE = 'https://keepthebyte.github.io/aem-optel-clients/';
const DAYS = 56;

const params = new URLSearchParams(window.location.search);
const slash = (b) => (b.endsWith('/') ? b : `${b}/`);
const originOf = (u) => { try { return new URL(u).origin; } catch { return null; } };
/** Whether ?optel-base= may replace the configured base (see the header). */
export function allowedBase(url, configured) {
  let u;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol === 'file:') return true;
  if (['localhost', '127.0.0.1'].includes(u.hostname)) return true;
  return u.protocol === 'https:' && [originOf(configured), originOf(OPTEL_BASE)].includes(u.origin);
}
export const baseOf = (rules, override = params.get('optel-base')) => {
  const configured = rules.fakeData?.base || OPTEL_BASE;
  if (override && allowedBase(override, configured)) return slash(override);
  if (override) console.warn('[cohorts] ?optel-base= ignored: not the configured origin, localhost or file:', override);
  return slash(configured);
};
const remote = (rules, p) => import(`${baseOf(rules)}${p}`);

/** "org/site" from the SDK handshake, or '' standalone. */
export function projectOf(sdk) {
  const ctx = sdk?.context || {}; const p = sdk?.project || {};
  const org = ctx.org || p.org || p.owner || '';
  const site = ctx.repo || ctx.site || p.repo || p.site || '';
  return org && site ? `${org}/${site}` : '';
}

async function published() {
  try {
    const res = await fetch('/cohorts/cohorts.json', { cache: 'no-store' });
    return res.ok ? await res.json() : null;
  } catch { return null; }
}

const hash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
};

/** cohorts.json sized in the browser from the fake-data sheet; cached per sheet and day. */
export async function fakeCohorts({
  rules, sheet, sdk, project, now = new Date(),
}) {
  const day = now.toISOString().slice(0, 10);
  const id = hash(JSON.stringify(sheet) + JSON.stringify(rules.rules || []));
  const key = `cohorts-fake:${project}:${id}:${day}`;
  try {
    const hit = sessionStorage.getItem(key);
    if (hit) return JSON.parse(hit);
  } catch { /* no storage */ }
  const [optel, fake, ds, { sizeCohorts }] = await Promise.all([
    remote(rules, 'optel-client.js'),
    remote(rules, 'optel-fake.js'),
    remote(rules, 'extensions/experience-workspace/shared/data-source.js'),
    remote(rules, 'skills/homepage-cohorts/scripts/size-core.js'),
  ]);
  const paths = [].concat(rules.paths || '/');
  const profile = await ds.completeProfile(fake.profileFromSheet(sheet), {
    sdk, project, path: paths[0],
  });
  const domain = (() => { try { return new URL(profile.site).hostname; } catch { return 'www.example.com'; } })();
  const end = new Date(now); const start = new Date(now.getTime() - DAYS * 86400000);
  const { bundles } = await optel.loadBundles({
    domain, start, end, granularity: 'day', fake: profile,
  });
  const out = sizeCohorts(optel, rules, bundles, { path: paths.join(','), site: bundles });
  out.meta = {
    ...out.meta, fake: true, synthetic: true, fakeNote: fake.FAKE_NOTE, source: 'fake-data sheet (/optel/fake-data)',
  };
  try { sessionStorage.setItem(key, JSON.stringify(out)); } catch { /* too large or blocked */ }
  return out;
}

/**
 * The cohorts.json to show and how it was chosen. Draws the switch bar (Synthetic ⇄ Optel)
 * when the page has a body; `onChange` defaults to reloading the panel.
 * @returns {Promise<{ cohortsJson: object|null, mode: 'fake'|'optel', decision: object|null }>}
 */
export async function loadCohortsJson({
  rules, sdk, onChange = () => window.location.reload(), bar = true,
}) {
  const project = projectOf(sdk);
  const fakeParam = (params.get('fake') || '').toLowerCase();
  const urlOff = ['0', 'off', 'false', 'no'].includes(fakeParam);
  const urlFake = fakeParam && !urlOff ? fakeParam : null;
  const live = await published();
  if (!project || urlOff) return { cohortsJson: live, mode: 'optel', decision: null };
  // real numbers win: no switch, no remote code, no DA read
  if (live && !urlFake) return { cohortsJson: live, mode: 'optel', decision: { mode: 'optel', source: 'data', why: 'cohorts.json is published' } };
  let ds;
  try { ds = await remote(rules, 'extensions/experience-workspace/shared/data-source.js'); } catch { return { cohortsJson: live, mode: 'optel', decision: null }; }
  const sheet = await ds.readFakeSheet({ sdk, project });
  const decision = ds.dataMode({
    urlFake,
    browser: ds.browserMode(project),
    sheetMode: sheet ? ds.sheetModeOf(sheet) : null,
    hasKey: !!live,
    hasSheet: !!sheet,
  });
  if (decision.source === 'auto') {
    decision.why = `/cohorts/cohorts.json is not published${sheet ? ': using the fake-data sheet' : ' and there is no fake-data sheet (/optel/fake-data)'}`;
  } else if (decision.mode === 'optel') decision.why = `${decision.why}; /cohorts/cohorts.json is not published`;
  if (decision.mode === 'optel') decision.empty = true;
  if (bar && document.body) {
    // this panel has no key form: without a sheet the bar still says why it is empty
    ds.showDataSwitch({
      decision, sheet, sdk, project, onChange, explain: true,
    });
  }
  if (decision.mode === 'optel') return { cohortsJson: live, mode: 'optel', decision };
  if (!sheet) return { cohortsJson: null, mode: 'fake', decision };
  return {
    cohortsJson: await fakeCohorts({
      rules, sheet, sdk, project,
    }),
    mode: 'fake',
    decision,
  };
}
