/*
 * The draft of a page, shown in the page: the Brand Visibility Advisor asks for it (bv-rail.js).
 * The draft is a document of its own at /drafts/brand-visibility/<the page's path>. Its content
 * takes the place of the page's, decorated like any page, with every block that differs from
 * the page marked and its new text underlined. The address does not change, and showing the
 * page again puts the page's own content back as it was.
 */
import { loadSections } from './aem.js';

const STYLE = `
[data-bv-draft] { position: relative; outline: 3px solid #ffb000; outline-offset: -3px; scroll-margin-top: 96px; }
[data-bv-text] { text-decoration: underline 3px #ffb000; text-underline-offset: 0.18em; }
.bv-draft-mark { position: absolute; z-index: 5; top: 0; left: 0; margin: 0; padding: 2px 10px; border-radius: 0 0 4px; background: #ffb000; color: #1f1f1f; font: 700 12px/1.6 system-ui, sans-serif; letter-spacing: 0; text-transform: none; white-space: nowrap; }
.bv-draft-flag { position: fixed; z-index: 890; bottom: 16px; left: 16px; display: flex; align-items: center; gap: 10px; max-width: calc(100vw - 32px); padding: 6px 6px 6px 14px; border-radius: 999px; background: #1f1f1f; color: #fff; font: 600 14px/1.3 system-ui, sans-serif; box-shadow: 0 4px 16px rgb(0 0 0 / 24%); }
.bv-draft-flag button { min-height: 32px; padding: 0 14px; border: 0; border-radius: 999px; background: #fff; color: #1f1f1f; font: inherit; cursor: pointer; }
.bv-draft-flag button:focus-visible { outline: 2px solid #ffb000; outline-offset: 2px; }
@media (width < 900px) { .bv-draft-flag { bottom: 124px; } }`;

let page = null; // the page's own <main>, kept while the draft shows
let flag = null;

const norm = (el) => el.innerHTML.replace(/\s+/g, ' ').trim();
const SKIP = ['metadata', 'section-metadata'];

// every block and every piece of default content, with a key that says which one it is:
// "claim#1", "data-table#2", "h2#1"
function parts(main) {
  const seen = {};
  return [...main.querySelectorAll(':scope > div')].flatMap((section) => [...section.children])
    .map((el) => {
      const name = el.tagName === 'DIV' && el.classList.length ? el.classList[0] : el.tagName.toLowerCase();
      if (SKIP.includes(name)) return null;
      seen[name] = (seen[name] || 0) + 1;
      return [`${name}#${seen[name]}`, el];
    }).filter(Boolean);
}

// the headings, paragraphs and list items of a block that hold text themselves
const LEAVES = 'h1, h2, h3, h4, p, li';
const leaves = (el) => [...el.querySelectorAll(LEAVES)].filter((x) => !x.querySelector(LEAVES));

const parse = (html) => {
  const main = document.createElement('main');
  main.innerHTML = html;
  return main;
};

async function get(path) {
  const res = await fetch(`${path}.plain.html`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${path} returned ${res.status}`);
  return res.text();
}

export function hideDraft() {
  if (!page) return;
  document.querySelector('main').replaceWith(page);
  page = null;
  flag?.remove();
  flag = null;
}

// → { changed, added } blocks. decorateMain is the site's own; onBack is called when the
// page's own button ends the preview.
export async function showDraft({
  source, draft, decorateMain, onBack,
}) {
  hideDraft();
  const [before, after] = await Promise.all([get(source), get(draft)]);
  const old = parts(parse(before));
  const was = Object.fromEntries(old.map(([key, el]) => [key, norm(el)]));
  const said = Object.fromEntries(old.map(([key, el]) => [key, new Set(leaves(el).map(norm))]));
  const next = parse(after);
  // media of the draft sits beside the draft, not beside this page
  next.querySelectorAll('img[src^="./"], source[srcset^="./"]').forEach((el) => {
    const attr = el.tagName === 'IMG' ? 'src' : 'srcset';
    el.setAttribute(attr, new URL(el.getAttribute(attr), new URL(`${draft}.plain.html`, window.location.origin)).pathname);
  });
  const count = { changed: 0, added: 0 };
  parts(next).forEach(([key, el]) => {
    if (was[key] === norm(el)) return;
    const kind = key in was ? 'changed' : 'added';
    count[kind] += 1;
    el.dataset.bvDraft = kind;
    // in a changed block, the text that is not in the page's block is underlined where the
    // block keeps its elements
    if (kind === 'changed') {
      leaves(el).filter((x) => !said[key].has(norm(x))).forEach((x) => { x.dataset.bvText = ''; });
    }
  });
  if (!document.querySelector('style[data-bv-draft-style]')) {
    const style = document.createElement('style');
    style.dataset.bvDraftStyle = '';
    style.textContent = STYLE;
    document.head.append(style);
  }
  decorateMain(next);
  page = document.querySelector('main');
  page.replaceWith(next);
  await loadSections(next);
  next.querySelectorAll('[data-bv-draft]').forEach((el) => {
    const mark = document.createElement('p');
    mark.className = 'bv-draft-mark';
    mark.textContent = el.dataset.bvDraft === 'added' ? 'New in the draft' : 'Changed in the draft';
    el.prepend(mark);
  });
  flag = document.createElement('div');
  flag.className = 'bv-draft-flag';
  flag.setAttribute('role', 'status');
  const back = document.createElement('button');
  back.type = 'button';
  back.textContent = 'Show the page';
  back.addEventListener('click', () => {
    hideDraft();
    onBack();
  });
  flag.append('Draft, not published', back);
  document.body.append(flag);
  next.querySelector('[data-bv-draft]')?.scrollIntoView({ block: 'start', behavior: 'auto' });
  return count;
}
