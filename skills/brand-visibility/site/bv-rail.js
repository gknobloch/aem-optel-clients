/*
 * Brand visibility rail around a page, until a proxy injects it: an iframe of
 * /tools/brand-visibility/rail/ for the page that is open. A rail on the right on a wide
 * screen, a bottom sheet on a phone (closed, it shows one line the rail sends; its header is a
 * handle to drag up and down, or to tap).
 * Loaded from loadDelayed() in scripts.js: ?rail turns it on, on localhost and *.aem.page only.
 */
const WIDTH = 460;

// decorateMain: how this site decorates a page, used when the draft of the page is shown
export default function loadRail(decorateMain) {
  if (document.querySelector('.bv-rail')) return;
  const frame = document.createElement('iframe');
  frame.title = 'Brand Visibility Advisor';
  frame.src = `/tools/brand-visibility/rail/index.html?path=${encodeURIComponent(window.location.pathname)}`;
  const peek = document.createElement('button');
  peek.type = 'button';
  peek.className = 'bv-rail-peek';
  peek.textContent = 'Brand Visibility Advisor';
  peek.setAttribute('aria-expanded', 'false');
  const rail = document.createElement('aside');
  rail.className = 'bv-rail';
  rail.setAttribute('aria-label', 'Brand Visibility Advisor');
  rail.append(peek, frame);
  const setOpen = (open) => {
    rail.classList.toggle('open', open);
    peek.setAttribute('aria-expanded', String(open));
  };
  // On a phone the header of the sheet is a handle: drag it up to open, down to close. A tap or
  // the keyboard still toggles it. While dragging, the sheet follows the finger.
  const sheetHeight = () => Math.min(window.innerHeight * 0.78, 720);
  let drag = null;
  let dragged = false;
  peek.addEventListener('click', () => {
    if (dragged) { dragged = false; return; }
    setOpen(!rail.classList.contains('open'));
  });
  peek.addEventListener('pointerdown', (e) => {
    if (window.innerWidth >= 900 || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag = { y: e.clientY, from: frame.getBoundingClientRect().height, moved: false };
    peek.setPointerCapture(e.pointerId);
  });
  peek.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dy = drag.y - e.clientY;
    if (!drag.moved && Math.abs(dy) < 6) return;
    drag.moved = true;
    rail.classList.add('dragging');
    drag.height = Math.max(0, Math.min(sheetHeight(), drag.from + dy));
    frame.style.height = `${drag.height}px`;
  });
  const drop = () => {
    if (!drag) return;
    const { moved, height, from } = drag;
    drag = null;
    rail.classList.remove('dragging');
    frame.style.height = '';
    if (!moved) return;
    dragged = true; // the click that follows a drag is not a tap
    setTimeout(() => { dragged = false; }, 300);
    // it goes the way it was dragged, once it moved a sixth of the way
    const far = Math.abs(height - from) > sheetHeight() / 6;
    setOpen(far ? height > from : from > 0);
  };
  peek.addEventListener('pointerup', drop);
  peek.addEventListener('pointercancel', drop);
  // The Advisor asks for the draft of this page to be shown in the page, or for the page back.
  // It is told what happened, so its button and its text follow.
  const tell = (state) => frame.contentWindow.postMessage({ type: 'bv-draft-state', ...state }, window.location.origin);
  async function draftAsked({ show, source, draft }) {
    try {
      const { showDraft, hideDraft } = await import('./bv-draft.js');
      if (!show) {
        hideDraft();
        tell({ showing: false });
        return;
      }
      const ok = (p) => typeof p === 'string' && /^\/[\w/-]+$/.test(p);
      if (!ok(source) || !ok(draft) || !draft.startsWith('/drafts/')) throw new Error('not a draft path');
      const count = await showDraft({
        source, draft, decorateMain, onBack: () => tell({ showing: false }),
      });
      setOpen(false); // on a phone the sheet gets out of the way of the page
      tell({ showing: true, ...count });
    } catch (err) {
      tell({ showing: false, error: err.message });
    }
  }
  window.addEventListener('message', (e) => {
    if (e.origin !== window.location.origin || e.source !== frame.contentWindow) return;
    if (e.data?.type === 'bv-rail' && e.data.peek) peek.textContent = e.data.peek;
    if (e.data?.type === 'bv-draft') draftAsked(e.data);
  });
  const style = document.createElement('style');
  style.textContent = `
.bv-rail { position: fixed; z-index: 900; background: #f8f8f8; box-shadow: -8px 0 24px rgb(0 0 0 / 8%); }
.bv-rail iframe { display: block; width: 100%; border: 0; }
.bv-rail-peek { display: none; }
@media (width >= 900px) {
  body { margin-right: ${WIDTH}px; }
  .bv-rail { top: 0; right: 0; bottom: 0; width: ${WIDTH}px; border-left: 1px solid #dadada; }
  .bv-rail iframe { height: 100%; }
  .demo-badge { right: ${WIDTH + 16}px; }
}
@media (width < 900px) {
  body { padding-bottom: 56px; }
  .bv-rail { right: 0; bottom: 0; left: 0; border-radius: 16px 16px 0 0; box-shadow: 0 -8px 24px rgb(0 0 0 / 16%); overflow: hidden; }
  .bv-rail-peek { position: relative; display: block; width: 100%; min-height: 56px; padding: 12px 16px 0; border: 0; background: #fff; color: #292929; font: 700 15px/1.3 system-ui, sans-serif; text-align: left; touch-action: none; -webkit-user-select: none; user-select: none; -webkit-tap-highlight-color: transparent; cursor: grab; }
  .bv-rail-peek::before { content: ""; position: absolute; top: 8px; left: 50%; width: 36px; height: 4px; margin-left: -18px; border-radius: 2px; background: #c6c6c6; }
  .bv-rail iframe { height: 0; transition: height 240ms cubic-bezier(0.16, 1, 0.3, 1); }
  .bv-rail.dragging iframe { transition: none; pointer-events: none; }
  @media (prefers-reduced-motion: reduce) { .bv-rail iframe { transition: none; } }
  .bv-rail.open iframe { height: min(78vh, 720px); }
  .demo-badge { bottom: 68px; }
  body:has(.bv-rail.open) .demo-badge { display: none; }
}`;
  document.head.append(style);
  document.body.append(rail);
}
