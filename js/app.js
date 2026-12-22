// ---------------------------------------------------------------------------
// Palm Hills One: click-driven state machine (no scroll-jacking).
//   location (satellite map, root) → home (masterplan: transition films and living loops)
//   → units (plot map: type → plot → detail with plans and render) · gallery (renders, homes, films)
// ---------------------------------------------------------------------------
import { CONFIG as cfg, generateUnits, money } from './config.js';
import { LocationMap } from './map.js';
import { ICONS } from './icons.js';
import { SPOTS } from './spots.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const wait = ms => new Promise(r => setTimeout(r, ms));
const mobile = () => innerWidth <= 760;

const units = generateUnits(cfg);
const byId = new Map(units.map(u => [u.id, u]));
const priced = units.filter(u => u.price != null).map(u => u.price);
const maxPrice = Math.ceil(Math.max(...priced) / 1e6) * 1e6;
const minPrice = Math.floor(Math.min(...priced) / 1e6) * 1e6;
const TYPE_KEYS = Object.keys(cfg.types);
const typeImg = k => (k === 'sd' ? 'assets/renders/thumb/cam08-front.jpg' : `assets/villas/thumb/${k}.jpg`);
const typeHero = k => (k === 'sd' ? 'assets/renders/cam08-front.jpg' : `assets/villas/${k}.jpg`);
const plotNo = id => id.replace(/^0+(?=\d)/, '');

const S = { mode: 'location', type: null, unit: null, win: false, onlyAvail: false, maxPrice, view: cfg.mainView, viewBusy: false,
  gTab: 'renders', gIdx: 0, tour: false, ready: false, entered: false };
const match = u => (!S.onlyAvail || u.status === 'available') && (u.price == null || u.price <= S.maxPrice);
const avail = list => list.filter(u => u.status === 'available' && match(u));
const ofType = k => units.filter(u => u.typeKey === k);

const loc = new LocationMap($('#map'), cfg);
const HASH = { home: 'masterplan', units: 'residences', gallery: 'gallery', location: 'location' };
const FROM_HASH = Object.fromEntries(Object.entries(HASH).map(([k, v]) => [v, k]));

// ================================================================== masterplan stage
// The masterplan shows the rendered films, never the stills: each camera rests on a frame of its
// transition film (or its living loop), and every camera change plays the films between. Two film
// elements take turns so the next leg can load under the one playing; the loop sits above both.
// The stills underneath are only a fallback if a video fails.
const stage = {
  imgs: [$('#st-a'), $('#st-b')], ia: 0, loop: $('#vd-b'),
  films: [$('#vd-a'), $('#vd-c')], fa: 0, at: '', loads: new Map(),
  spare() { return this.films[1 - this.fa]; },
  // Load src into the spare element (or reuse it if it is already there).
  prep(src) {
    const el = this.spare();
    if (el.getAttribute('src') === src && el.readyState >= 2) return Promise.resolve(el);
    if (this.loads.get(el)?.src === src) return this.loads.get(el).p;
    const p = new Promise(res => {
      const done = ok => { el.onloadeddata = el.onerror = null; this.loads.delete(el); res(ok ? el : null); };
      el.onloadeddata = () => done(true); el.onerror = () => done(false);
      el.src = src; el.load();
    });
    this.loads.set(el, { src, p });
    return p;
  },
  // Put a film element on top of the other one, then hide the one underneath and the loop.
  show(el) {
    const old = this.films[this.fa];
    el.parentNode.insertBefore(el, this.loop);
    el.classList.add('on');
    this.fa = this.films.indexOf(el);
    this.loop.classList.remove('on');
    if (old !== el) setTimeout(() => old.classList.remove('on'), 300);
  },
  seek(el, t) {
    return new Promise(res => {
      const g = setTimeout(res, 3000);
      el.onseeked = () => { el.onseeked = null; clearTimeout(g); res(); };
      el.currentTime = t;
    });
  },
  // Hold one frame of a film: its first frame or its last.
  async hold(src, atEnd) {
    const key = src + (atEnd ? '#end' : '#0');
    if (this.at === key && this.films[this.fa].classList.contains('on')) return true;
    const el = await this.prep(src);
    if (!el) return false;
    el.pause();
    await this.seek(el, atEnd ? Math.max(0, el.duration - 0.04) : 0);
    this.show(el); this.at = key;
    return true;
  },
  // The resting frame of a camera: the top view is the first frame of the film that leaves it.
  rest(i) {
    const v = cfg.views;
    return i === 0 ? this.hold(v[1].film, false) : this.hold(v[i].film, true);
  },
  // Play one film leg to its end and keep its last frame; start loading the next leg meanwhile.
  async play(src, rate = 1, next) {
    const el = await this.prep(src);
    if (!el) return false;
    el.playbackRate = rate;
    if (el.currentTime) await this.seek(el, 0);
    const ok = await el.play().then(() => true, () => false);
    if (!ok) return false;
    this.show(el); this.at = src + '#end';
    if (next) setTimeout(() => this.prep(next), 350);
    await new Promise(res => {
      const g = setTimeout(res, (el.duration / rate) * 1000 + 3000);
      el.onended = () => { el.onended = null; clearTimeout(g); res(); };
    });
    return true;
  },
  still(src) {
    const cur = this.imgs[this.ia], nxt = this.imgs[1 - this.ia];
    if (cur.classList.contains('on') && cur.getAttribute('src') === src) return Promise.resolve();
    return new Promise(res => {
      const show = () => { nxt.classList.add('on'); cur.classList.remove('on'); this.ia = 1 - this.ia; setTimeout(res, 500); };
      nxt.onload = show; nxt.onerror = res;
      if (nxt.getAttribute('src') === src && nxt.complete) show(); else nxt.src = src;
    });
  },
  stopLoop() { this.loop.classList.remove('on'); this.loop.pause(); },
  startLoop(v) {
    this.stopLoop();
    if (!v.loop) return;
    const el = this.loop;
    el.loop = true;
    if (!el.src.endsWith(v.loop)) el.src = v.loop;
    el.currentTime = 0;
    el.onplaying = () => { if (S.mode === 'home' && !S.viewBusy && S.view === cfg.views.indexOf(v)) el.classList.add('on'); };
    el.play().catch(() => {});
  },
  // A video failed: show the camera's still instead.
  async fallback(src) {
    await this.still(src);
    this.films.forEach(f => f.classList.remove('on'));
    this.loop.classList.remove('on');
    this.at = '';
  },
};

// One camera index for both sections: the masterplan uses the four rendered views,
// residences adds the numbered plot plan as a fifth camera.
const CAMS = [...cfg.views, cfg.plan];
const PLAN = CAMS.length - 1;
const camCount = () => (S.mode === 'units' ? CAMS.length : cfg.views.length);

function renderViews() {
  $('#vw-name').textContent = CAMS[S.view].name;
  $('#vw-dots').innerHTML = CAMS.slice(0, camCount()).map((c, i) =>
    `<button data-cam="${i}" class="${i === S.view ? 'on' : ''}" aria-label="${esc(c.name)}" title="${esc(c.name)}"></button>`).join('');
  $('#vw-prev').disabled = $('#vw-next').disabled = S.viewBusy;
}
// Arrows wrap round, so the switch always has somewhere to go.
function stepCam(d) { const n = camCount(); setCam((S.view + d + n) % n); }
function setCam(i) { return S.mode === 'units' ? camTo(i) : goView(i); }

// Every camera change plays the films: forward legs use the rendered transition, backward legs the
// same film reversed (the *-rev.mp4 copies). A jump of several cameras chains the legs, a little faster.
const revFilm = f => f && f.replace(/\.mp4$/, '-rev.mp4');
async function goView(i) {
  if (S.viewBusy || i === S.view || i < 0 || i >= cfg.views.length) return;
  const from = S.view, d = i > from ? 1 : -1, legs = [];
  for (let k = from; k !== i; k += d) legs.push(d > 0 ? cfg.views[k + 1].film : revFilm(cfg.views[k].film));
  S.view = i; S.viewBusy = true;
  renderViews();
  stage.loop.pause();
  const rate = legs.length > 1 ? 1.5 : 1;
  for (let j = 0; j < legs.length; j++) {
    if (!(await stage.play(legs[j], rate, legs[j + 1]))) { await stage.fallback(cfg.views[i].still); break; }
  }
  S.viewBusy = false;
  renderViews();
  if (S.mode === 'home') stage.startLoop(cfg.views[i]);
}

// ================================================================== residences stage (pan / zoom)
// Each camera's still sits in a world the size of the image; every home is a marker at its spot on
// that still (spots.js, PLOTS order), lifted a little towards the roof. Markers keep their size on screen.
units.forEach((u, i) => (u.i = i));
function camPos(cam, u) {
  const s = SPOTS[cam.id];
  if (!s) return [u.x, u.y];                           // the plot plan: positions are native
  return [s[u.i * 2], s[u.i * 2 + 1] - (cam.lift || 0)];
}

const pm = {
  el: $('#plots'), world: $('#pm-world'), img: $('#pm-a'), marks: $('#pm-marks'),
  W: 2560, H: 1440, k: 1, x: 0, y: 0, cam: null, ready: false,
  init() {
    this.marks.innerHTML = units.map(u =>
      `<span class="mk ${u.status}" data-id="${u.id}" style="--c:${cfg.types[u.typeKey].color}"><i></i><b>${esc(plotNo(u.id))}</b></span>`).join('');
    units.forEach(u => (u.el = this.marks.querySelector(`[data-id="${u.id}"]`)));
    this.ready = true;
    return this.load(S.view);
  },
  // Load a camera's still and move every marker onto it.
  load(i) {
    const c = CAMS[i], im = this.img;
    return new Promise(res => {
      const done = () => {
        this.W = im.naturalWidth || this.W; this.H = im.naturalHeight || this.H;
        im.width = this.W; im.height = this.H;
        this.world.style.width = this.W + 'px'; this.world.style.height = this.H + 'px';
        this.cam = c;
        this.el.classList.toggle('plan', !SPOTS[c.id]);
        for (const u of units) {
          const [nx, ny] = camPos(c, u);
          u.px = nx * this.W; u.py = ny * this.H;
          u.el.style.setProperty('--x', u.px.toFixed(1) + 'px');
          u.el.style.setProperty('--y', u.py.toFixed(1) + 'px');
          u.el.style.zIndex = Math.round(u.py);        // nearer homes draw over farther ones
        }
        res();
      };
      if (im.getAttribute('src') === c.still && im.complete && im.naturalWidth) return done();
      im.onload = done; im.onerror = res;
      im.src = c.still;
    });
  },
  // Free screen area: the list panel covers the right, the details window the left (phones: top half).
  area() {
    if (mobile()) return { x: 0, y: 110, w: innerWidth, h: innerHeight * 0.5 - 120 };
    const x = S.win ? 456 : 0;
    return { x, y: 70, w: innerWidth - 460 - x, h: innerHeight - 190 };
  },
  // Aerial stills always fill the screen; the plot plan may sit inside it.
  minK() {
    if (SPOTS[this.cam?.id]) return Math.max(innerWidth / this.W, innerHeight / this.H);
    const a = this.area(); return Math.min(a.w / this.W, a.h / this.H) * 0.92;
  },
  maxK() { return SPOTS[this.cam?.id] ? 1.8 : 1.6; },
  clamp() {
    if (!SPOTS[this.cam?.id]) return;
    this.x = Math.min(0, Math.max(innerWidth - this.W * this.k, this.x));
    this.y = Math.min(0, Math.max(innerHeight - this.H * this.k, this.y));
  },
  apply(ease) {
    this.clamp();
    this.world.classList.toggle('ease', !!ease);
    this.world.style.transform = `translate(${this.x}px, ${this.y}px) scale(${this.k})`;
    this.world.style.setProperty('--ik', (1 / this.k).toFixed(4));
    // Plot numbers appear once zoomed in; a chosen type's numbers appear a little sooner.
    const z = this.k / this.minK();
    this.world.classList.toggle('labels', z >= 2.1);
    this.world.classList.toggle('labels-on', z >= 1.45);
  },
  frame(cx, cy, k, ease = true) {
    const a = this.area();
    this.k = Math.max(this.minK(), Math.min(k, this.maxK()));
    this.x = a.x + a.w / 2 - cx * this.k;
    this.y = a.y + a.h / 2 - cy * this.k;
    this.apply(ease);
  },
  fit(ease = true) { this.fitUnits(units, ease); },
  fitUnits(list, ease = true) {
    if (!list.length) return this.fit(ease);
    const xs = list.map(u => u.px), ys = list.map(u => u.py);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const a = this.area(), pad = 0.06 * this.W;
    const k = Math.min(a.w / (x1 - x0 + pad * 2), a.h / (y1 - y0 + pad * 2));
    this.frame((x0 + x1) / 2, (y0 + y1) / 2, k, ease);
  },
  zoomAt(f, px, py, ease = false) {
    const k = Math.max(this.minK(), Math.min(this.k * f, this.maxK()));
    const wx = (px - this.x) / this.k, wy = (py - this.y) / this.k;
    this.k = k; this.x = px - wx * k; this.y = py - wy * k;
    this.apply(ease);
  },
  // Re-frame whatever is selected (used after a camera switch, a resize or the window opening).
  reframe(ease = true) {
    if (S.unit) focusUnit(byId.get(S.unit), ease);
    else if (S.type) this.fitUnits(ofType(S.type), ease);
    else this.fit(ease);
  },
  bind() {
    const ptrs = new Map();
    let moved = 0, pinch = null;
    this.el.addEventListener('wheel', e => { e.preventDefault(); this.zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); }, { passive: false });
    this.el.addEventListener('pointerdown', e => {
      this.el.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      moved = 0;
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); }
      this.el.classList.add('drag');
    });
    this.el.addEventListener('pointermove', e => {
      if (!ptrs.has(e.pointerId)) { hoverPlot(e); return; }
      const [px, py] = ptrs.get(e.pointerId);
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) this.zoomAt(d / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        pinch = d; moved = 99;
        return;
      }
      moved += Math.abs(e.clientX - px) + Math.abs(e.clientY - py);
      this.x += e.clientX - px; this.y += e.clientY - py;
      this.apply(false);
    });
    const up = e => {
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch = null;
      if (!ptrs.size) this.el.classList.remove('drag');
      if (moved < 6 && e.type === 'pointerup') {
        const m = markAt(e.clientX, e.clientY);
        if (m) selectUnit(m.dataset.id);
      }
    };
    this.el.addEventListener('pointerup', up);
    this.el.addEventListener('pointercancel', up);
    this.el.addEventListener('pointerleave', () => hideTip());
    $('#pm-zin').onclick = () => this.zoomAt(1.5, innerWidth / 2, innerHeight / 2, true);
    $('#pm-zout').onclick = () => this.zoomAt(1 / 1.5, innerWidth / 2, innerHeight / 2, true);
    $('#pm-fit').onclick = () => this.reframe();
    addEventListener('resize', () => { if (this.ready && S.mode === 'units') this.reframe(false); });
  },
};

// The marker under a point, or the nearest one within reach (dots are small on a big aerial).
function markAt(x, y) {
  const hit = document.elementsFromPoint(x, y).find(n => n.closest?.('.mk'))?.closest('.mk');
  if (hit && !hit.classList.contains('dim')) return hit;
  let best = null, bd = 14 * 14;
  for (const u of units) {
    if (u.el.classList.contains('dim')) continue;
    const sx = pm.x + u.px * pm.k, sy = pm.y + u.py * pm.k, d = (sx - x) ** 2 + (sy - y) ** 2;
    if (d < bd) { bd = d; best = u.el; }
  }
  return best;
}

// Switch the residences camera: dip, swap the still, move the markers, frame the selection again.
async function camTo(i) {
  if (S.viewBusy || i === S.view || i < 0 || i >= CAMS.length) return;
  S.view = i; S.viewBusy = true;
  renderViews(); hideTip();
  pm.el.classList.add('swap');
  await wait(300);
  await pm.load(i);
  pm.reframe(false);
  pm.el.classList.remove('swap');
  S.viewBusy = false;
  renderViews();
}

function paintPlots() {
  for (const u of units) {
    if (!u.el) continue;
    const off = (S.type && u.typeKey !== S.type) || !match(u);
    u.el.classList.toggle('dim', off);
    u.el.classList.toggle('on', !!S.type && u.typeKey === S.type);
    u.el.classList.toggle('sel', S.unit === u.id);
  }
  pm.world.classList.toggle('typed', !!S.type);
}

let hovEl = null;
function hoverPlot(e) {
  const m = markAt(e.clientX, e.clientY);
  if (hovEl && hovEl !== m) hovEl.classList.remove('hov');
  hovEl = m;
  if (!m) { hideTip(); return; }
  m.classList.add('hov');
  const u = byId.get(m.dataset.id);
  showTip(`<b>Plot ${esc(plotNo(u.id))}</b><span>${esc(u.type)}${u.land ? ` · ${u.land} m² land` : ''}</span><span class="st ${u.status}">${STATUS[u.status]}${u.status !== 'sold' ? ' · ' + money(u.price, cfg) : ''}</span>`, e.clientX, e.clientY);
}

// ================================================================== static UI
function fillStatic() {
  document.querySelectorAll('[data-district]').forEach(e => (e.textContent = cfg.district));
  document.querySelectorAll('[data-icon]').forEach(e => (e.innerHTML = ICONS[e.dataset.icon] || ''));
  $('#vw-prev').onclick = () => stepCam(-1);
  $('#vw-next').onclick = () => stepCam(1);
  $('#vw-dots').addEventListener('click', e => { const b = e.target.closest('[data-cam]'); if (b) setCam(+b.dataset.cam); });
  $('#pm-legend').innerHTML = `<span><i class="available"></i>Available</span><span><i class="reserved"></i>Reserved</span><span><i class="sold"></i>Sold</span><span class="note">Colour = home type</span>`;

  $('#f-status').addEventListener('click', e => {
    const b = e.target.closest('[data-s]'); if (!b) return;
    S.onlyAvail = b.dataset.s === 'available';
    $('#f-status').querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === b));
    filtersChanged();
  });
  const pr = $('#f-price');
  Object.assign(pr, { min: minPrice, max: maxPrice, step: 500000, value: maxPrice });
  pr.addEventListener('input', () => { S.maxPrice = +pr.value; filtersChanged(); });
  $('#f-price-v').textContent = money(maxPrice, cfg);

  // Gallery
  $('#gal-tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { stopTour(); setGalTab(b.dataset.tab); } });
  $('#gal-cards').addEventListener('click', e => {
    const c = e.target.closest('[data-i]'); if (!c) return;
    stopTour();
    const i = +c.dataset.i;
    if (S.gTab === 'films' || i === S.gIdx) openLightbox(galItems(), i); else showGal(i);
  });
  $('#gal-prev').onclick = () => { stopTour(); showGal((S.gIdx - 1 + galItems().length) % galItems().length); };
  $('#gal-next').onclick = () => { stopTour(); showGal((S.gIdx + 1) % galItems().length); };
  $('#gal-tour').onclick = () => (S.tour ? stopTour() : startTour());
  $('#gal-bg').addEventListener('click', () => S.gTab !== 'films' && openLightbox(galItems(), S.gIdx));

  // Navigation
  document.addEventListener('click', e => {
    const g = e.target.closest('[data-go]');
    if (g) { e.preventDefault(); go(g.dataset.go); }
    if (e.target.closest('[data-enquire]')) openEnquire();
  });
  $('#back').onclick = back;
  $('#fs').onclick = () => { try { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); } catch { /* not allowed */ } };
  addEventListener('keydown', e => {
    if (e.target.closest('input,textarea,select')) return;
    const lb = $('#lightbox').classList.contains('on');
    if (e.key === 'Escape') { if ($('#enquire').classList.contains('on')) closeEnquire(); else if (lb) closeLightbox(); else back(); }
    if (lb && e.key === 'ArrowRight') return $('#lb-next').click();
    if (lb && e.key === 'ArrowLeft') return $('#lb-prev').click();
    if (S.mode === 'gallery' && e.key === 'ArrowRight') $('#gal-next').click();
    if (S.mode === 'gallery' && e.key === 'ArrowLeft') $('#gal-prev').click();
    if ((S.mode === 'home' || S.mode === 'units') && e.key === 'ArrowRight') stepCam(1);
    if ((S.mode === 'home' || S.mode === 'units') && e.key === 'ArrowLeft') stepCam(-1);
  });
  addEventListener('hashchange', () => { const m = FROM_HASH[location.hash.slice(1)]; if (S.ready && m && m !== S.mode) go(m); });

  // Lightbox
  $('#lightbox').addEventListener('click', e => { if (e.target === e.currentTarget || e.target.closest('[data-close]')) closeLightbox(); });
  $('#lb-prev').onclick = () => lbShow(LB.i - 1);
  $('#lb-next').onclick = () => lbShow(LB.i + 1);

  // Enquiry
  $('#enquire').addEventListener('click', e => { if (e.target === e.currentTarget || e.target.closest('[data-close]')) closeEnquire(); });
  $('#enq-form').addEventListener('submit', e => {
    e.preventDefault();
    // Connect the CRM here (e.g. POST new FormData(e.target) to the sales endpoint).
    $('#enq-form').hidden = true;
    $('#enq-done').hidden = false;
  });
}

// ================================================================== state machine
function syncChrome() {
  document.body.dataset.mode = S.mode;
  document.querySelectorAll('#dock [data-go]').forEach(b => b.classList.toggle('on', b.dataset.go === S.mode));
  const on = $('#dock [data-go].on'), pill = $('#dock .pill');
  if (on) { pill.style.width = on.offsetWidth + 'px'; pill.style.transform = `translateX(${on.offsetLeft}px)`; }
  $('#back').classList.toggle('on', S.mode !== 'location');
  renderCrumbs();
  if (location.hash.slice(1) !== HASH[S.mode]) history.replaceState(null, '', '#' + HASH[S.mode]);
}

async function go(mode, { first = false } = {}) {
  const prev = S.mode;
  if (mode === prev && !first) return;
  stopTour();
  hideTip();
  closeLightbox();
  if (mode !== 'home') stage.stopLoop();
  if (mode !== 'units') closeWin();
  S.mode = mode;
  if (mode !== 'units') Object.assign(S, { type: null, unit: null });
  if (mode === 'home' && S.view >= cfg.views.length) S.view = cfg.mainView;   // the plot plan is residences-only

  if (mode === 'location') {
    syncChrome();
    document.body.classList.add('map-on');
    loc.enter(first);
    return;
  }

  // Leaving the map: dive to the site, turn north to match the renders, then crossfade.
  if (prev === 'location') {
    if (!S.entered && !(await stage.rest(0))) await stage.fallback(cfg.views[0].still);
    document.body.classList.add('transit');
    await loc.zoomToSite();
    syncChrome();
    document.body.classList.remove('map-on', 'transit');
    loc.leave();
  } else syncChrome();
  if (S.mode !== mode) return;

  if (mode === 'home') {
    if (!S.entered) {
      S.entered = true;
      S.view = 0;
      renderViews();
      await wait(1100);
      if (S.mode === 'home') goView(cfg.mainView);   // fly in to the home camera, Aerial view 1
    } else {
      renderViews();
      if (!S.viewBusy && !(await stage.rest(S.view))) await stage.fallback(cfg.views[S.view].still);
      if (S.mode === 'home' && !S.viewBusy) stage.startLoop(cfg.views[S.view]);
    }
  } else if (mode === 'units') {
    S.view = Math.min(S.view, PLAN);
    renderViews();
    if (pm.cam !== CAMS[S.view]) await pm.load(S.view);
    renderUnits(); paintPlots();
    pm.fit(false);
  } else if (mode === 'gallery') {
    setGalTab(S.gTab);
  }
}

function back() {
  if ($('#lightbox').classList.contains('on')) return closeLightbox();
  if (S.mode === 'units') {
    if (S.unit) return selectType(S.type, { win: false });
    if (S.type) return clearType();
  }
  if (S.mode === 'home') go('location');
  else if (S.mode !== 'location') go('home');
}

// ================================================================== residences
const STATUS = { available: 'Available', reserved: 'Reserved', sold: 'Sold' };
const byNo = (a, b) => parseInt(a.id) - parseInt(b.id) || a.id.localeCompare(b.id);
const curKey = () => (S.unit ? byId.get(S.unit).typeKey : S.type);
const defFloor = t => (S.planFloor && t.floors.includes(S.planFloor) ? S.planFloor : t.floors[t.floors.length > 1 ? 1 : 0]);

// ---- details window (a type, or one plot of it)
function openWin() { S.win = true; document.body.classList.add('win'); renderWin(); $('#tw').classList.remove('min'); $('#p-units').classList.remove('up'); $('#tw').classList.add('on'); $('#tw-body').scrollTop = 0; }
function closeWin() {
  if (!S.win) return;
  S.win = false;
  document.body.classList.remove('win');
  $('#tw').classList.remove('on');
  if (S.mode === 'units') pm.reframe();
}
function renderWin() {
  if (!S.win) return;
  $('#tw-body').innerHTML = S.unit ? unitDetail(byId.get(S.unit)) : S.type ? typeDetail(S.type) : '';
}

function clearType() {
  Object.assign(S, { type: null, unit: null });
  closeWin();
  renderUnits(); paintPlots(); renderCrumbs();
  pm.fit();
}
function selectType(k, { win = true } = {}) {
  Object.assign(S, { type: k, unit: null });
  renderUnits(); paintPlots(); renderCrumbs();
  if (win) openWin(); else renderWin();
  pm.fitUnits(ofType(k));
}
function focusUnit(u, ease = true) { pm.frame(u.px, u.py, Math.max(pm.k, pm.minK() * 2.6), ease); }
function selectUnit(id) {
  const u = byId.get(id);
  if (!u) return;
  if (S.mode !== 'units') { go('units').then(() => selectUnit(id)); return; }
  Object.assign(S, { unit: id, type: u.typeKey });
  renderUnits(); paintPlots(); renderCrumbs();
  openWin();
  focusUnit(u);
  hideTip();
  $('#u-list').querySelector(`[data-unit="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function filtersChanged() {
  $('#f-price-v').textContent = money(S.maxPrice, cfg);
  paintPlots();
  renderUnitList();
}

function renderUnits() {
  const T = S.type && cfg.types[S.type];
  let eyebrow = 'Residences', title = 'Choose a home type',
    sum = `${units.length} homes across ${TYPE_KEYS.length} types, marked on every camera. Zoom in to read the plot numbers; pick a type or a home to open its details.`;
  if (T) {
    eyebrow = 'Residences · ' + T.name;
    title = 'Choose a plot';
    const n = ofType(S.type).length;
    sum = T.spec.length ? `${n} plots · ${T.spec.map(([k, v]) => `${k.toLowerCase()} ${v} m²`).slice(0, 2).join(' · ')} · ${T.beds} bedrooms` : `${n} plots, each designed individually.`;
  }
  $('#u-eyebrow').textContent = eyebrow;
  $('#u-title').textContent = title;
  $('#u-sum').textContent = sum;
  renderUnitList();
}

function renderUnitList() {
  const box = $('#u-list');
  if (!S.type) {
    box.innerHTML = TYPE_KEYS.map(k => {
      const t = cfg.types[k], all = ofType(k), av = avail(all);
      const prices = av.map(u => u.price).filter(v => v != null);
      const from = t.onRequest ? 'Price on request' : prices.length ? 'from ' + money(Math.min(...prices), cfg) : 'none in budget';
      return `<button class="row type${av.length ? '' : ' none'}" data-type="${k}">
        <span class="sw" style="--k:${t.color}"><img src="${typeImg(k)}" alt="" loading="lazy"></span>
        <span class="grow"><b>${esc(t.name)}</b><small>${all.length} plots · ${esc(from)}</small>
        <span class="meter"><i style="width:${(av.length / all.length) * 100}%"></i></span></span>
        <span class="n"><b>${av.length}</b><small>available</small></span></button>`;
    }).join('');
  } else {
    const t = cfg.types[S.type];
    const list = ofType(S.type).sort(byNo);
    box.innerHTML = `<button class="row type-head" data-act="win"><span class="sw" style="--k:${t.color}"><img src="${typeImg(S.type)}" alt=""></span>
        <span class="grow"><b>${esc(t.name)}</b><small>Plans, areas and renders</small></span><span class="go">${ICONS.next}</span></button>
      <div class="legend"><span><i class="available"></i>Available</span><span><i class="reserved"></i>Reserved</span><span><i class="sold"></i>Sold</span></div>` +
      list.map(u => `<button class="row plot${u.status !== 'available' ? ' na' : ''}${u.status === 'available' && !match(u) ? ' nm' : ''}${u.id === S.unit ? ' on' : ''}" data-unit="${u.id}">
        <span class="no">${esc(plotNo(u.id))}</span>
        <span class="grow"><b>Plot ${esc(plotNo(u.id))}</b><small>${esc(u.type)}${u.land ? ` · ${u.land} m² land` : ''}</small></span>
        <span class="n"><b>${u.status === 'sold' ? '—' : money(u.price, cfg)}</b><small class="st ${u.status}">${STATUS[u.status]}</small></span></button>`).join('');
  }
}

function typeStats(t) {
  const stats = t.spec.map(([k, v]) => [k, `${v.toLocaleString()} m²`]);
  if (t.beds) stats.push(['Bedrooms', `${t.beds} + ${t.staff} staff`], ['Bathrooms', t.baths]);
  return stats.length ? `<dl class="stats">${stats.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`
    : '<p class="ud-type">A one-off home designed for its plot. Plans on request.</p>';
}
function typePlans(k) {
  const t = cfg.types[k];
  if (!t.floors.length) return '';
  const floor = defFloor(t);
  return `<div class="plans">
      <div class="tabs">${t.floors.map(f => `<button class="chip${f === floor ? ' on' : ''}" data-floor="${f}">${esc(cfg.floorNames[f])}</button>`).join('')}</div>
      <button class="plan-img" data-act="plan" aria-label="Open the ${esc(cfg.floorNames[floor])} plan"><img src="assets/plans/${k}-${floor}.jpg" alt="${esc(t.name)} ${esc(cfg.floorNames[floor])} plan"></button>
    </div>`;
}

function typeDetail(k) {
  const t = cfg.types[k], all = ofType(k), av = all.filter(u => u.status === 'available');
  const prices = av.map(u => u.price).filter(v => v != null);
  const from = t.onRequest ? 'Price on request' : prices.length ? `From <b>${money(Math.min(...prices), cfg)}</b>` : 'None available';
  return `<div class="ud">
    <div class="ud-hero"><img src="${typeHero(k)}" alt="${esc(t.name)} render"><button data-act="hero" aria-label="Open the render"></button></div>
    <div class="ud-top"><h2>${esc(t.name)}</h2></div>
    <p class="ud-type"><b>${all.length} plots</b> · ${av.length} available · ${from}</p>
    ${typeStats(t)}
    ${typePlans(k)}
    <div class="acts">
      <button class="btn sand" data-act="see">See the ${all.length} plots</button>
      <button class="btn" data-enquire>Enquire</button>
    </div>
    <button class="btn wide" data-act="gallery">${ICONS.image}<span>${esc(t.short)} in the gallery</span></button>
  </div>`;
}

function unitDetail(u) {
  const t = cfg.types[u.typeKey];
  const list = ofType(u.typeKey).sort(byNo);
  const i = list.indexOf(u);
  const warn = u.mapType ? `<p class="warn">To confirm with the client: the CAD says ${esc(t.name)}, the masterplan colour says ${esc(cfg.types[u.mapType]?.name || u.mapType)}.</p>` : '';
  return `<div class="ud">
    <div class="ud-hero"><img src="${typeHero(u.typeKey)}" alt="${esc(t.name)} render"><button data-act="hero" aria-label="Open the render"></button></div>
    <div class="ud-top"><h2>Plot ${esc(plotNo(u.id))}</h2><span class="st ${u.status}">${STATUS[u.status]}</span></div>
    <p class="ud-type"><button class="lnk" data-act="type"><b>${esc(t.name)}</b></button> · Palm Hills One</p>
    ${warn}
    ${typeStats(t)}
    ${typePlans(u.typeKey)}
    <div class="price"><div><small>${u.status === 'sold' ? 'Sold' : 'Price (sample)'}</small><b>${u.status === 'sold' ? '—' : money(u.price, cfg)}</b></div>
      ${u.price && u.bua ? `<small>${cfg.currency} ${Math.round(u.price / u.bua).toLocaleString()} per m² BUA</small>` : ''}</div>
    <div class="acts">
      <button class="btn sand" data-enquire>Enquire</button>
      <button class="btn" data-act="gallery">${ICONS.image}<span>Gallery</span></button>
    </div>
    <div class="sib">
      <button class="icon-btn" data-unit="${list[(i - 1 + list.length) % list.length].id}" aria-label="Previous plot">${ICONS.back}</button>
      <span>${esc(t.short)} ${i + 1} of ${list.length}</span>
      <button class="icon-btn" data-unit="${list[(i + 1) % list.length].id}" aria-label="Next plot">${ICONS.next}</button>
    </div></div>`;
}

function onUnitsClick(e) {
  const b = e.target.closest('[data-type],[data-unit],[data-floor],[data-act]');
  if (!b) return;
  const k = curKey();
  if (b.dataset.type) selectType(b.dataset.type);
  else if (b.dataset.unit) selectUnit(b.dataset.unit);
  else if (b.dataset.floor) { S.planFloor = b.dataset.floor; renderWin(); }
  else if (b.dataset.act === 'win') { S.unit = null; renderUnitList(); paintPlots(); renderCrumbs(); openWin(); pm.fitUnits(ofType(S.type)); }
  else if (b.dataset.act === 'type') { selectType(k); }
  else if (b.dataset.act === 'see') { closeWin(); }
  else if (b.dataset.act === 'hero') openLightbox([{ src: typeHero(k), cap: cfg.types[k].name }], 0);
  else if (b.dataset.act === 'plan') {
    const t = cfg.types[k];
    const items = t.floors.map(f => ({ src: `assets/plans/${k}-${f}.jpg`, cap: `${t.name} · ${cfg.floorNames[f]}`, plan: true }));
    openLightbox(items, Math.max(0, t.floors.indexOf(defFloor(t))));
  } else if (b.dataset.act === 'gallery') { S.gTab = 'homes'; S.gIdx = Math.max(0, TYPE_KEYS.indexOf(k)); go('gallery'); }
}

// A pull-up sheet: `up` on the list = expanded; `min` on the details window = tucked down.
function sheet(el, grab, head) {
  const isTw = el.id === 'tw';
  const set = up => el.classList.toggle(isTw ? 'min' : 'up', isTw ? !up : up);
  const isUp = () => (isTw ? !el.classList.contains('min') : el.classList.contains('up'));
  let y0 = null;
  [grab, head].filter(Boolean).forEach(h => {
    h.addEventListener('pointerdown', e => { y0 = e.clientY; });
    h.addEventListener('pointerup', e => {
      if (y0 === null) return;
      const dy = e.clientY - y0; y0 = null;
      if (Math.abs(dy) > 24) set(dy < 0); else set(!isUp());
    });
  });
}

function bindUnitsPanel() {
  const box = $('#u-list');
  box.addEventListener('click', onUnitsClick);
  $('#tw-body').addEventListener('click', onUnitsClick);
  $('#tw-x').onclick = closeWin;
  // Phone: the list and the details window are pull-up sheets. Tap the handle (or the list's title) or swipe it.
  sheet($('#p-units'), $('#u-grab'), $('#p-units .ph'));
  // Desktop: minimise the list to its title bar; the button (or the title) brings it back.
  const pu = $('#p-units'), umin = $('#u-min');
  const setMin = on => {
    pu.classList.toggle('min', on);
    umin.innerHTML = ICONS[on ? 'plus' : 'minus'];
    umin.setAttribute('aria-label', on ? 'Expand the list' : 'Minimise the list');
    umin.title = on ? 'Expand' : 'Minimise';
  };
  umin.onclick = () => setMin(!pu.classList.contains('min'));
  $('#p-units .ph').addEventListener('click', () => { if (pu.classList.contains('min') && innerWidth > 760) setMin(false); });
  sheet($('#tw'), $('#tw-grab'), null);
  // Touching the map tucks the sheets away so the plots stay in view.
  $('#plots').addEventListener('pointerdown', () => { $('#p-units').classList.remove('up'); $('#tw').classList.add('min'); });
  box.addEventListener('pointerover', e => {
    const b = e.target.closest('[data-unit],[data-type]');
    units.forEach(u => u.el?.classList.remove('hov'));
    if (b?.dataset.unit) byId.get(b.dataset.unit)?.el?.classList.add('hov');
    if (b?.dataset.type && !S.type) ofType(b.dataset.type).forEach(u => u.el?.classList.add('hov'));
  });
  box.addEventListener('pointerleave', () => units.forEach(u => u.el?.classList.remove('hov')));
}

// ================================================================== gallery
function galItems() {
  if (S.gTab === 'films') return cfg.films.map(([f, name, s]) => ({ video: `assets/video/${f}.mp4`, thumb: 'assets/views/bird1.jpg', cap: name, dur: s }));
  if (S.gTab === 'homes') return TYPE_KEYS.filter(k => k !== 'sd').map(k => ({ src: `assets/villas/${k}.jpg`, thumb: `assets/villas/thumb/${k}.jpg`, cap: cfg.types[k].name }));
  return cfg.renders.map(([f, name]) => ({ src: `assets/renders/${f}.jpg`, thumb: `assets/renders/thumb/${f}.jpg`, cap: name }));
}
const GAL_TITLE = { renders: 'Set in green', homes: 'The homes', films: 'Films' };
function setGalTab(tab) {
  if (tab !== S.gTab) S.gIdx = 0;
  S.gTab = tab;
  $('#gal-tabs').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $('#gal-title').textContent = GAL_TITLE[tab];
  $('#gal-tour').hidden = tab === 'films';
  const items = galItems();
  $('#gal-cards').innerHTML = items.map((it, i) => `<button class="gcard" data-i="${i}">
    <span class="th"><img src="${it.thumb}" alt="" loading="lazy">${it.video ? `<i>${ICONS.play}</i><em>0:${String(it.dur).padStart(2, '0')}</em>` : ''}</span>
    <b>${esc(it.cap)}</b></button>`).join('');
  stopTour();
  showGal(Math.min(S.gIdx, items.length - 1));
}
const galBg = { imgs: [$('#gb-a'), $('#gb-b')], i: 0 };
function showGal(i) {
  const items = galItems();
  S.gIdx = i;
  document.querySelectorAll('.gcard').forEach((c, j) => c.classList.toggle('on', j === i));
  document.querySelectorAll('.gcard')[i]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  $('#gal-count').textContent = `${i + 1} of ${items.length}`;
  const src = items[i].src || 'assets/views/bird2.jpg';
  const cur = galBg.imgs[galBg.i], nxt = galBg.imgs[1 - galBg.i];
  if (cur.getAttribute('src') === src) return;
  nxt.onload = () => { nxt.classList.add('on'); cur.classList.remove('on'); galBg.i = 1 - galBg.i; };
  nxt.classList.remove('on');
  nxt.src = src;
}
function startTour() {
  S.tour = true;
  $('#gal-tour').classList.add('on');
  $('#gal-tour').innerHTML = `${ICONS.pause}<span>Pause</span>`;
  const step = () => { S.tourT = setTimeout(() => { if (!S.tour) return; showGal((S.gIdx + 1) % galItems().length); step(); }, 5000); };
  step();
}
function stopTour() {
  S.tour = false;
  clearTimeout(S.tourT);
  const b = $('#gal-tour');
  b.classList.remove('on');
  b.innerHTML = `${ICONS.play}<span>Slideshow</span>`;
}

// ================================================================== lightbox
const LB = { items: [], i: 0 };
function openLightbox(items, i) {
  LB.items = items;
  $('#lightbox').classList.toggle('single', items.length < 2);
  $('#lightbox').classList.add('on');
  stage.stopLoop();
  lbShow(i);
}
function lbShow(i) {
  const n = LB.items.length;
  LB.i = (i + n) % n;
  const it = LB.items[LB.i];
  $('#lb-fig').innerHTML = (it.video
    ? `<video src="${it.video}" controls autoplay playsinline></video>`
    : `<img class="${it.plan ? 'plan' : ''}" src="${it.src}" alt="${esc(it.cap)}">`) + `<figcaption>${esc(it.cap)}${n > 1 ? ` · ${LB.i + 1} of ${n}` : ''}</figcaption>`;
}
function closeLightbox() {
  const lb = $('#lightbox');
  if (!lb.classList.contains('on')) return;
  lb.classList.remove('on');
  $('#lb-fig').innerHTML = '';
  if (S.mode === 'home' && !S.viewBusy) stage.startLoop(cfg.views[S.view]);
}

// ================================================================== tip, crumbs, enquiry
const tip = $('#tip');
function showTip(html, x, y) {
  tip.innerHTML = html;
  const w = tip.offsetWidth || 200;
  tip.style.transform = `translate(${Math.min(x + 16, innerWidth - w - 12)}px, ${y + 14}px)`;
  tip.classList.add('on');
  document.body.style.cursor = 'pointer';
}
function hideTip() { tip.classList.remove('on'); document.body.style.cursor = ''; }

function renderCrumbs() {
  const c = [];
  const names = { units: 'Residences', gallery: 'Gallery' };
  c.push(['Location', S.mode !== 'location' ? () => go('location') : null]);
  if (S.mode !== 'location') c.push(['Masterplan', S.mode !== 'home' ? () => go('home') : null]);
  if (names[S.mode]) c.push([names[S.mode], S.mode === 'units' && S.type ? clearType : null]);
  if (S.mode === 'units' && S.type) c.push([cfg.types[S.type].name, S.unit ? () => selectType(S.type) : null]);
  if (S.mode === 'units' && S.unit) c.push([`Plot ${plotNo(S.unit)}`, null]);
  const nav = $('#crumbs');
  nav.innerHTML = '';
  c.forEach(([t, fn], i) => {
    const el = document.createElement(fn ? 'button' : 'span');
    el.textContent = t;
    if (fn) el.onclick = fn;
    if (i === c.length - 1) el.className = 'cur';
    nav.appendChild(el);
  });
}

function openEnquire() {
  const opts = ['General enquiry', ...TYPE_KEYS.map(k => cfg.types[k].name)];
  if (S.unit) opts.unshift(`Plot ${plotNo(S.unit)} · ${byId.get(S.unit).type}`);
  $('#enq-interest').innerHTML = opts.map(o => `<option>${esc(o)}</option>`).join('');
  $('#enq-form').hidden = false;
  $('#enq-done').hidden = true;
  $('#enquire').classList.add('on');
  setTimeout(() => $('#enq-name').focus(), 50);
}
function closeEnquire() { $('#enquire').classList.remove('on'); }

// ================================================================== boot
const startMode = FROM_HASH[location.hash.slice(1)] || 'location';
fillStatic();
bindUnitsPanel();
pm.bind();
renderViews();
syncChrome();
loc.onProject = () => go('home');

window.experience = { go, back, goView, selectType, selectUnit, clearType, openLightbox, map: loc, units, state: S };

// The loader waits for the first film frame and the plot map.
const pre = src => new Promise(r => { const i = new Image(); i.onload = i.onerror = r; i.src = src; });
Promise.all([pm.init(), stage.rest(0)]).then(() => window.__loader?.done());
stage.loop.preload = 'auto';

$('#enter').onclick = () => {
  document.body.classList.add('entering');
  setTimeout(() => $('#loader')?.remove(), 1400);
  S.ready = true;
  document.body.classList.add('ready');
  if (startMode === 'location') go('location', { first: true });
  else { S.mode = 'location'; go(startMode); }
};
