/*
 * Where a panel's telemetry comes from: Optel, or synthetic data from the site's
 * fake-data sheet in DA.
 *
 * The sheet is /optel/fake-data in the site's DA content (optel-fake.js sheet, or the
 * optel-fake-data chat skill, writes it). Panels read its DA source with the author's
 * sign-in, so it needs no preview or publish and the numbers stay off the public site.
 *
 * Which data a panel shows, first match wins:
 *   1. ?fake=on|off|<profile url> in the library row URL
 *   2. Optel when the site has Optel data (this browser has a domain key for the host);
 *      no switch is shown then
 *   3. this browser's choice (the switch in the panel header)
 *   4. the sheet's settings tab, data = fake | optel (the switch's "for everyone")
 *   5. auto: the sheet; without one, Optel (the panel asks for the domain key, no switch)
 */

const FAKE = '../../../optel-fake.js';
export const SHEET_PATH = '/optel/fake-data.json';
const MODES = ['fake', 'optel'];

const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* storage blocked */ } };
const modeStore = (project) => `optel-data:${project || 'standalone'}`;

/** This browser's choice for the project: 'fake', 'optel' or null (follow the sheet). */
export const browserMode = (project) => (MODES.includes(read(modeStore(project))) ? read(modeStore(project)) : null);
export const setBrowserMode = (project, mode) => write(modeStore(project), MODES.includes(mode) ? mode : null);

/**
 * Each call starts a load and returns its `stale()`: true once a newer load has started. A
 * panel drops whatever an older load still delivers (the data switch, a saved key, demo data).
 */
export function latest() {
  let gen = 0;
  return () => { gen += 1; const mine = gen; return () => mine !== gen; };
}

/** The sheet's settings.data: 'auto', 'fake' or 'optel' (as optel-fake.js settingsFromSheet). */
export function sheetModeOf(sheet) {
  const t = sheet?.settings;
  const rows = Array.isArray(t) ? t : t?.data || [];
  const row = rows.find((r) => String(r.key ?? '').trim() === 'data');
  const v = String(row?.value ?? '').trim().toLowerCase();
  return ['auto', ...MODES].includes(v) ? v : 'auto';
}

/** DA source URL of a project's file: "org/site", "/optel/fake-data.json" → admin.da.live/source/org/site/… */
export const sourceUrl = (project, path) => `https://admin.da.live/source/${project}${path.startsWith('/') ? '' : '/'}${path}`;

/** fetch with the author's sign-in: the SDK's daFetch, else a bearer token. */
function daFetcher(sdk, token) {
  if (typeof sdk?.actions?.daFetch === 'function') return (url, opts) => sdk.actions.daFetch(url, opts);
  const t = token || sdk?.token;
  return (url, opts = {}) => fetch(url, { ...opts, headers: { ...(opts.headers || {}), ...(t ? { Authorization: `Bearer ${t}` } : {}) } });
}

/** The project's fake-data sheet (DA multi-sheet JSON), or null when there is none or it cannot be read. */
export async function readFakeSheet({ sdk, token, project, fetch: f = daFetcher(sdk, token) }) {
  if (!project) return null;
  try {
    const res = await f(sourceUrl(project, SHEET_PATH));
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

/**
 * Which data to show, and why.
 * @returns {{ mode: 'fake'|'optel', source: 'url'|'data'|'browser'|'sheet'|'auto', why: string, fake: string|true|null }}
 *   `fake` is the ?fake= value (url), or true when the sheet (or a generic site) supplies the data.
 */
export function dataMode({
  urlFake, urlOff, browser, sheetMode, hasKey, hasSheet,
}) {
  if (urlFake) return { mode: 'fake', source: 'url', why: 'the library row URL has ?fake=', fake: urlFake };
  const fake = (source, why) => ({ mode: 'fake', source, why, fake: true });
  const optel = (source, why) => ({ mode: 'optel', source, why, fake: null });
  if (urlOff) return optel('url', 'the library row URL has ?fake=off');
  // real data wins: once it is there, nobody can switch a panel back to synthetic numbers
  if (hasKey) return optel('data', 'this site has Optel data');
  if (browser === 'fake') return fake('browser', 'switched to synthetic in this browser');
  if (browser === 'optel') return optel('browser', 'switched to Optel in this browser');
  if (sheetMode === 'fake') return fake('sheet', 'the fake-data sheet says data = fake');
  if (sheetMode === 'optel') return optel('sheet', 'the fake-data sheet says data = optel');
  // no sheet: the site never opted into synthetic data, so the panel asks for the domain key
  return hasSheet ? fake('auto', 'no domain key yet: using the fake-data sheet') : optel('auto', 'no fake-data sheet');
}

/**
 * Settle a panel's site settings (shared/site.js) on Optel or fake data.
 * @returns {Promise<{ S: object, decision: object, sheet: object|null, profile: object|null }>}
 *   S.fake is then a profile object (sheet), the ?fake= value, or null for Optel.
 */
export async function resolveData({
  S, sdk, token, params, path = '/', fetch: f,
}) {
  const urlFake = S.fake && S.fake !== true ? S.fake : null;
  const hasKey = !!(S.domainKey && S.domainKey !== 'fake');
  // a site with Optel data shows it whatever the sheet says: no DA read, no generator to load
  const sheet = hasKey && !urlFake ? null : await readFakeSheet({
    sdk, token, project: S.project, ...(f ? { fetch: f } : {}),
  });
  const sheetMode = sheet ? sheetModeOf(sheet) : null;
  const decision = dataMode({
    urlFake,
    urlOff: !!S.fakeOff,
    browser: browserMode(S.project),
    sheetMode,
    hasKey,
    hasSheet: !!sheet,
  });
  if (decision.mode === 'optel') {
    if (!S.domainKey || S.domainKey === 'fake') {
      decision.empty = true;
      decision.why = `${decision.why}; no domain key for this site`;
    }
    return {
      S: { ...S, fake: null, scenario: '' }, decision, sheet, profile: null,
    };
  }
  let profile = null;
  if (decision.source !== 'url' && sheet) {
    const { profileFromSheet } = await import(FAKE);
    profile = await completeProfile(profileFromSheet(sheet), {
      sdk, token, project: S.project, path, ...(f ? { fetch: f } : {}),
    });
  }
  const host = (() => { try { return profile?.site ? new URL(profile.site).hostname : ''; } catch { return ''; } })();
  return {
    S: {
      ...S,
      fake: profile || decision.fake,
      scenario: params?.get('scenario') || S.scenario || '',
      domain: S.domain || host || 'www.example.com',
      domainKey: 'fake',
    },
    decision,
    sheet,
    profile,
  };
}

/**
 * Pages of the sheet without blocks (and the open page, when the sheet lacks it) get their
 * blocks from the DA source; header and footer links from /nav and /footer.
 */
export async function completeProfile(profile, {
  sdk, token, project, path = '/', fetch: f = daFetcher(sdk, token), maxPages = 12,
}) {
  const { fillPages } = await import(FAKE);
  const open = path.replace(/\/index$/, '/') || '/';
  const pages = [...(profile.pages || [])];
  if (pages.length && !pages.some((pg) => pg.path === open)) pages.push({ path: open, share: 0.05, blocks: [] });
  const readPage = async (p) => {
    const res = await f(sourceUrl(project, `${p === '/' ? '/index' : p.replace(/\/$/, '/index')}.html`));
    return res.ok ? res.text() : null;
  };
  return fillPages({ ...profile, pages }, {
    read: readPage, origin: profile.site || 'https://www.example.com', maxPages, first: [open],
  });
}

/**
 * Change the sheet's settings.data (the switch's "for everyone"): read, modify, write the DA
 * source. The read is the latest copy, right before the write, and every other tab and row is
 * written back as read; an edit saved in between those two requests would still be lost.
 */
export async function setSheetMode({
  sdk, token, project, mode, fetch: f = daFetcher(sdk, token),
}) {
  if (!['auto', ...MODES].includes(mode)) throw new Error(`data mode ${mode}: use auto, fake or optel`);
  const url = sourceUrl(project, SHEET_PATH);
  const res = await f(url);
  if (!res.ok) throw new Error(`no fake-data sheet at ${SHEET_PATH} (HTTP ${res.status})`);
  const sheet = await res.json();
  const multi = sheet[':type'] === 'multi-sheet';
  const settings = multi ? (sheet.settings ||= { total: 0, limit: 0, offset: 0, data: [] }) : null;
  if (!settings) throw new Error('the fake-data sheet has no settings tab');
  if (!Array.isArray(sheet[':names'])) sheet[':names'] = Object.keys(sheet).filter((k) => !k.startsWith(':'));
  if (!sheet[':names'].includes('settings')) sheet[':names'].unshift('settings');
  const rows = settings.data;
  const row = rows.find((r) => String(r.key ?? '').trim() === 'data');
  if (row) row.value = mode; else rows.unshift({ key: 'data', value: mode });
  settings.total = rows.length; settings.limit = rows.length;
  const body = new FormData();
  body.append('data', new Blob([JSON.stringify(sheet)], { type: 'application/json' }));
  const put = await f(url, { method: 'PUT', body });
  if (!put.ok) throw new Error(`saving the fake-data sheet failed (HTTP ${put.status})`);
  return sheet;
}

const SWITCH_CSS = `
.optel-data{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0;padding:6px 10px;font:600 12px/1.4 system-ui,sans-serif;border-bottom:1px solid;position:sticky;top:0;z-index:10}
.optel-data[data-mode=fake]{background:#fff3cd;color:#664d03;border-color:#e6c766}
.optel-data[data-mode=optel]{background:#eef5ff;color:#0b3d91;border-color:#b7cff5}
.optel-data[data-empty=true]{background:#f3f3f3;color:#444;border-color:#ccc}
.optel-data .t{flex:1;min-width:180px}
.optel-data .why{font-weight:400;opacity:.8}
.optel-data button,.optel-data select{font:inherit;font-weight:600;padding:2px 8px;border-radius:6px;border:1px solid currentColor;background:#fff;color:inherit;cursor:pointer}
.optel-data button[aria-pressed=true]{background:currentColor}
.optel-data button[aria-pressed=true] span{color:#fff}
`;

/**
 * The switch at the top of a panel: what it shows and why, Synthetic ⇄ Optel for this
 * browser, and (when there is a sheet) the same for everyone. `onChange(mode)` re-runs the panel.
 */
export function dataSwitch({
  decision, sheet, sdk, token, project, onChange, explain = false, doc = document,
}) {
  if (!doc.getElementById('optel-data-css')) {
    const st = doc.createElement('style'); st.id = 'optel-data-css'; st.textContent = SWITCH_CSS; doc.head.append(st);
  }
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const bar = el('div', 'optel-data'); bar.setAttribute('role', 'note'); bar.dataset.mode = decision.mode;
  if (decision.empty) bar.dataset.empty = 'true';
  const t = el('span', 't', decision.mode === 'fake'
    ? 'Synthetic data (optel-fake.js): not real traffic. Never present these numbers as measured. '
    : (decision.empty
      ? 'No Optel data yet: nothing here is measured traffic. '
      : 'Optel data: sampled real traffic. '));
  t.append(el('span', 'why', `(${decision.why})`));
  bar.append(t);
  // ?fake= decided, or only an explanation (`explain`: nothing to switch to)
  if (decision.source === 'url' || explain) return bar;
  const btn = (mode, label) => {
    const b = el('button'); b.type = 'button'; b.append(el('span', '', label));
    b.setAttribute('aria-pressed', String(decision.mode === mode));
    b.title = mode === 'fake' ? 'Show synthetic data in this browser' : 'Show Optel data in this browser';
    b.addEventListener('click', () => { if (decision.mode !== mode) { setBrowserMode(project, mode); onChange(mode); } });
    return b;
  };
  bar.append(btn('fake', 'Synthetic'), btn('optel', 'Optel'));
  if (decision.source === 'browser') {
    const reset = el('button', '', 'Follow the site'); reset.type = 'button';
    reset.title = 'Forget this browser\'s choice and use the site default';
    reset.addEventListener('click', () => { setBrowserMode(project, null); onChange(null); });
    bar.append(reset);
  }
  if (sheet && project) {
    const sel = el('select'); sel.setAttribute('aria-label', 'Data for everyone on this site');
    [['auto', 'For everyone: auto'], ['fake', 'For everyone: synthetic'], ['optel', 'For everyone: Optel']].forEach(([v, label]) => {
      const o = el('option', '', label); o.value = v; sel.append(o);
    });
    sel.value = sheetModeOf(sheet);
    sel.addEventListener('change', async () => {
      sel.disabled = true;
      try {
        await setSheetMode({
          sdk, token, project, mode: sel.value,
        });
        setBrowserMode(project, null);
        onChange(sel.value);
      } catch (e) { sel.disabled = false; t.lastChild.textContent = `(${e.message})`; }
    });
    bar.append(sel);
  }
  return bar;
}

/**
 * Put the switch at the top of the page, replacing the previous one. None when the site has
 * Optel data, nor on a site without a fake-data sheet that nobody switched (it looks as before),
 * unless `explain`: then the bar only says why there is nothing (a panel without a key form).
 */
export function showDataSwitch(opts) {
  const doc = opts.doc || document;
  doc.querySelector('.optel-data')?.remove();
  if (opts.decision.source === 'data') return null;
  const bare = opts.decision.source === 'auto' && !opts.sheet;
  if (bare && !opts.explain) return null;
  const bar = dataSwitch({ ...opts, explain: bare });
  doc.body.prepend(bar);
  return bar;
}
