// Swipe a row sideways for its actions, like a phone app. One action per side: a short swipe shows
// its button, a long one does it. Touch and pen only; every action also has a tap route elsewhere.
// Up and down stays with the browser (touch-action in app.css), and so do swipes from the screen
// edge, which mean "back" on iPhone and Android.
const EDGE = 24, SLOP = 10, BTN = 88;
let drag = null, open = null, quiet = 0;
export const swiping = () => !!(drag?.on || (open && open.el.isConnected));

const place = (r, x, slide) => { r.el.style.transition = slide ? 'transform .18s ease-out' : 'none'; r.el.style.transform = x ? `translateX(${x}px)` : ''; };
function back(r) {
  place(r, 0, true);
  setTimeout(() => { if (open === r || drag === r) return; r.el.classList.remove('sw-on'); r.el.style.transition = ''; r.panel.remove(); }, 190);
}
export function closeSwipe() { const r = open; open = null; if (r) back(r); }

/** `actionsOf(value of data-swipe)` gives {left, right}, each {label, icon, cls, gone, run}. `onUse` runs after a swipe that showed something. */
export function initSwipe(actionsOf, onUse, tick) {
  const start = (r) => {
    r.acts = actionsOf(r.el.dataset.swipe) || {};
    if (!r.acts.left && !r.acts.right) return false;
    r.w = r.el.offsetWidth;
    r.panel = document.createElement('div');
    r.panel.className = 'sw-panel';
    r.panel.setAttribute('aria-hidden', 'true');
    r.panel.style.cssText = `top:${r.el.offsetTop}px;height:${r.el.offsetHeight}px`;
    for (const side of ['right', 'left']) {
      const a = r.acts[side];
      if (!a) continue;
      const b = document.createElement('button');
      b.tabIndex = -1; b.className = `${side} ${a.cls || ''}`; b.innerHTML = `<span>${a.icon}${a.label}</span>`;
      b.onclick = () => act(r, side);
      r.panel.append(b);
    }
    r.el.parentElement.append(r.panel);
    r.el.classList.add('sw-on');
    return true;
  };
  const act = (r, side) => {
    const a = r.acts[side];
    if (open === r) open = null;
    if (a.gone) { place(r, side === 'left' ? -r.w : r.w, true); setTimeout(a.run, 170); } else { back(r); a.run(); }
  };
  const move = (r, x) => {
    const side = x < 0 ? 'left' : 'right';
    if (!r.acts[side]) x /= 6; // nothing on this side: it gives a little and comes back
    const far = !!r.acts[side] && Math.abs(x) > Math.max(BTN * 1.6, r.w * 0.55);
    if (far !== r.far) { r.far = far; r.panel.classList.toggle('far', far); if (far) tick?.(); }
    r.panel.dataset.side = side;
    r.at = x; place(r, x);
  };
  document.addEventListener('pointerdown', (e) => {
    if (open && !open.panel.contains(e.target) && !open.el.contains(e.target)) closeSwipe();
    if (e.pointerType === 'mouse' || !e.isPrimary) return;
    const el = e.target.closest?.('[data-swipe]');
    if (!el || e.clientX < EDGE || e.clientX > innerWidth - EDGE) return;
    drag = open?.el === el ? Object.assign(open, { from: open.at }) : { el, from: 0, at: 0 };
    Object.assign(drag, { x: e.clientX, y: e.clientY, id: e.pointerId, on: false });
  });
  document.addEventListener('pointermove', (e) => {
    const r = drag;
    if (!r || e.pointerId !== r.id) return;
    const dx = e.clientX - r.x, dy = e.clientY - r.y;
    if (!r.on) {
      if (Math.abs(dy) > SLOP && Math.abs(dy) >= Math.abs(dx)) { drag = null; return; }
      if (Math.abs(dx) < SLOP || Math.abs(dx) < Math.abs(dy) * 1.3) return;
      if (open === r) open = null; else if (!start(r)) { drag = null; return; }
      r.on = true;
      try { r.el.setPointerCapture(r.id); } catch {}
    }
    move(r, r.from + dx);
  });
  const end = (e) => {
    const r = drag;
    if (!r || e.pointerId !== r.id) return;
    drag = null;
    if (!r.on) return;
    r.on = false;
    quiet = Date.now() + 400; // the tap that ends a swipe does not open the row
    const side = r.at < 0 ? 'left' : 'right', a = r.acts[side];
    if (e.type === 'pointercancel' || !a || Math.abs(r.at) < BTN / 2) return back(r);
    onUse?.();
    if (r.far) return act(r, side);
    open = r; r.at = side === 'left' ? -BTN : BTN;
    place(r, r.at, true);
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
  document.addEventListener('click', (e) => {
    const onRow = open && open.el.contains(e.target);
    if (!onRow && !(Date.now() < quiet && e.target.closest?.('[data-swipe]'))) return;
    e.preventDefault(); e.stopPropagation();
    if (Date.now() >= quiet) closeSwipe();
  }, true);
  addEventListener('scroll', closeSwipe, { passive: true, capture: true });
}

/** Hold, or right click, on something inside `root`. */
export function onHold(root, selector, run) {
  let t, held = false, until = 0, x, y;
  const fire = () => { held = true; run(); };
  root.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || !e.target.closest(selector)) return;
    clearTimeout(t); held = false; x = e.clientX; y = e.clientY;
    t = setTimeout(fire, 450);
  });
  root.addEventListener('pointermove', (e) => { if (Math.hypot(e.clientX - x, e.clientY - y) > 12) clearTimeout(t); });
  for (const k of ['pointerup', 'pointercancel']) document.addEventListener(k, () => { clearTimeout(t); if (held) until = Date.now() + 300; held = false; });
  root.addEventListener('contextmenu', (e) => { if (!e.target.closest(selector)) return; e.preventDefault(); clearTimeout(t); if (!held && Date.now() > until) fire(); });
  // Lifting the finger can also count as a tap, on whatever has opened under it by then.
  document.addEventListener('click', (e) => { if (Date.now() < until) { e.preventDefault(); e.stopPropagation(); } until = 0; }, true);
}
