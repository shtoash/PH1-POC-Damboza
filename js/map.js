// ---------------------------------------------------------------------------
// Satellite location map (Leaflet + Esri World Imagery), with landmark pins,
// animated driving routes (OSRM), distance / drive-time cards and night mode.
// ---------------------------------------------------------------------------
import { ICONS } from './icons.js';

const SAT = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const LABELS = 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';
const ROUTER = 'https://router.project-osrm.org/route/v1/driving/';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function haversine(a, b) {
  const R = 6371, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

export class LocationMap {
  constructor(el, cfg) {
    this.el = el;
    this.cfg = cfg;
    this.cache = new Map();
    this.cat = 'all';
    this.showPins = true;
    this.ui = {
      card: document.getElementById('loc-card'),
      chips: document.getElementById('loc-chips'),
    };
  }

  init() {
    const L = window.L, cfg = this.cfg;
    const p = (this.home = L.latLng(cfg.location.lat, cfg.location.lng));
    const map = (this.map = L.map(this.el, { zoomControl: false, zoomSnap: 0.25, worldCopyJump: true, attributionControl: true }));
    map.attributionControl.setPrefix(false);
    const sat = L.tileLayer(SAT, { maxZoom: 19, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' }).addTo(map);
    // Where satellite tiles can't load (offline, or a sandbox that blocks outside images),
    // show a drawn grid and a short note instead of a black screen.
    let errors = 0;
    sat.on('tileerror', () => { if (++errors >= 3) this.el.classList.add('no-tiles'); });
    sat.on('tileload', () => { errors = 0; this.el.classList.remove('no-tiles'); });
    this.labels = L.tileLayer(LABELS, { maxZoom: 19, opacity: 0.85 });
    map.setView(p, 17);

    // Project marker
    L.marker(p, {
      zIndexOffset: 1000,
      icon: L.divIcon({ className: '', iconSize: [0, 0],
        html: `<button class="proj-pin" aria-label="Explore ${esc(cfg.name)}"><span class="pulse"></span><b>${esc(cfg.pinMark || cfg.name[0])}</b><em>${esc(cfg.name)}</em><span class="go">Explore project</span></button>` }),
    }).addTo(map).on('click', () => { this.close(); this.onProject?.(); });

    // Landmarks
    this.markers = cfg.landmarks.map(lm => {
      const mk = L.marker([lm.lat, lm.lng], {
        icon: L.divIcon({ className: '', iconSize: [0, 0],
          html: `<button class="lm-pin" data-cat="${esc(lm.cat)}"><span>${esc(lm.name)}</span><i>${ICONS[lm.cat] || ICONS.landmark}</i></button>` }),
      }).addTo(map);
      mk.on('click', () => this.select(lm, mk));
      lm.km = haversine(cfg.location, lm);
      return { lm, mk };
    });

    // Category chips
    const cats = ['all', ...new Set(cfg.landmarks.map(l => l.cat))];
    this.ui.chips.innerHTML = cats.map(c =>
      `<button class="chip${c === 'all' ? ' on' : ''}" data-cat="${c}">${c === 'all' ? 'All places' : esc(cfg.categories[c] || c)}</button>`).join('');
    this.ui.chips.addEventListener('click', e => {
      const b = e.target.closest('[data-cat]');
      if (!b) return;
      this.cat = b.dataset.cat;
      this.ui.chips.querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x === b));
      this.close();
      this.applyFilter();
    });

    document.getElementById('loc-zin').onclick = () => map.zoomIn();
    document.getElementById('loc-zout').onclick = () => map.zoomOut();
    document.getElementById('loc-recenter').onclick = () => { this.close(); this.overview(); };
    document.getElementById('loc-world').onclick = () => this.world();
    document.getElementById('loc-pins').onclick = e => {
      this.showPins = !this.showPins;
      e.currentTarget.classList.toggle('on', !this.showPins);
      e.currentTarget.querySelector('span').textContent = this.showPins ? 'Hide landmarks' : 'Show landmarks';
      this.close();
      this.applyFilter();
    };
    document.getElementById('loc-night').onclick = e => {
      const on = this.el.classList.toggle('night');
      e.currentTarget.classList.toggle('on', on);
    };
    document.getElementById('loc-labels').onclick = e => {
      const on = !map.hasLayer(this.labels);
      on ? this.labels.addTo(map) : map.removeLayer(this.labels);
      e.currentTarget.classList.toggle('on', on);
    };
    this.ui.card.addEventListener('click', e => { if (e.target.closest('[data-close]')) this.close(); });
    map.on('click', () => this.close());
  }

  applyFilter() {
    for (const { lm, mk } of this.markers) {
      const on = this.showPins && (this.cat === 'all' || lm.cat === this.cat);
      mk.getElement()?.classList.toggle('pin-off', !on);
    }
    this.updateEdges();
  }

  // ---- Height cap: the camera never goes above cfg.mapMaxAltitude over the project.
  // Visible ground height = 2 · altitude · tan(fov / 2), with a 60° field of view.
  capZoom() {
    const alt = this.cfg.mapMaxAltitude || 2000;
    const groundH = 2 * alt * Math.tan(Math.PI / 6);
    const mpp = groundH / Math.max(this.el.clientHeight, 300);
    return Math.log2((156543.03392 * Math.cos(this.cfg.location.lat * Math.PI / 180)) / mpp);
  }
  lock() {
    this.locked = true;
    this.map.setMinZoom(this.capZoom());
  }
  unlock() {
    this.locked = false;
    this.map.setMinZoom(0);
  }

  // ---- Landmarks outside the capped view are shown as chips on the screen edge,
  // pointing the way, with their distance from the project.
  buildEdges() {
    const L = window.L;
    this.edgeEl = L.DomUtil.create('div', 'edge-layer', this.map.getContainer());
    for (const m of this.markers) {
      const b = (m.chip = L.DomUtil.create('button', 'edge-chip', this.edgeEl));
      const km = m.lm.km < 10 ? m.lm.km.toFixed(1) : Math.round(m.lm.km);
      b.innerHTML = `<span class="ec-in"><i class="arr">${ICONS.next}</i><b>${esc(m.lm.name)}</b><small>${km} km</small></span>`;
      b.hidden = true;
      L.DomEvent.disableClickPropagation(b);
      b.addEventListener('click', () => this.select(m.lm, m.mk));
    }
    this.map.on('move zoom resize', () => this.updateEdges());
    this.map.on('resize', () => { if (this.locked) this.lock(); });
  }

  updateEdges() {
    if (!this.edgeEl) return;
    const { x: W, y: H } = this.map.getSize();
    const mob = innerWidth <= 760;
    const pad = { l: 14, r: mob ? 66 : 80, t: mob ? 130 : 84, b: mob ? 290 : 172 };
    const cx = W / 2, cy = H / 2, items = [];
    const hidden = this.el.classList.contains('pins-hidden');
    for (const m of this.markers) {
      const on = !hidden && this.showPins && (this.cat === 'all' || m.lm.cat === this.cat);
      const p = this.map.latLngToContainerPoint([m.lm.lat, m.lm.lng]);
      const inside = p.x > 40 && p.x < W - 40 && p.y > 40 && p.y < H - 30;
      m.chip.hidden = !on || inside;
      m.chip.classList.toggle('sel', this.selected === m.lm);
      if (m.chip.hidden) continue;
      const dx = p.x - cx, dy = p.y - cy;
      const tx = dx ? (dx < 0 ? cx - pad.l : W - pad.r - cx) / Math.abs(dx) : Infinity;
      const ty = dy < 0 ? (cy - pad.t) / -dy : dy > 0 ? (H - pad.b - cy) / dy : Infinity;
      const t = Math.min(tx, ty);
      items.push({ m, x: cx + dx * t, y: cy + dy * t, edge: tx < ty ? (dx < 0 ? 'l' : 'r') : (dy < 0 ? 't' : 'b'), ang: Math.atan2(dy, dx) });
    }
    // Spread chips that share an edge so they never overlap
    for (const e of ['l', 'r', 't', 'b']) {
      const g = items.filter(i => i.edge === e), vert = e === 'l' || e === 'r', k = vert ? 'y' : 'x', gap = vert ? 46 : 280;
      g.sort((a, b) => a[k] - b[k]);
      // Bottom chips start right of the welcome card on wide screens
      if (e === 'b' && !mob && g.length) g[0].x = Math.max(g[0].x, 560);
      for (let i = 1; i < g.length; i++) if (g[i][k] - g[i - 1][k] < gap) g[i][k] = g[i - 1][k] + gap;
      // The welcome card covers the lower left on wide screens
      if (e === 'l' && !mob) {
        const max = H - 360;
        for (let i = g.length - 1; i >= 0; i--) { const lim = i === g.length - 1 ? max : g[i + 1].y - gap; if (g[i].y > lim) g[i].y = lim; }
      }
    }
    for (const i of items) {
      i.m.chip.dataset.edge = i.edge;
      i.m.chip.style.transform = `translate(${i.x}px, ${i.y}px)`;
      i.m.chip.querySelector('.arr').style.transform = `rotate(${i.ang}rad)`;
    }
  }

  // Called when the Location view opens. First visit: dive in from the whole globe,
  // then settle at the height cap. Returning from 3D: rise from the site to the cap.
  enter(first) {
    if (!this.map) { this.init(); this.buildEdges(); }
    this.map.invalidateSize();
    this.close();
    this.el.classList.add('pins-hidden');
    clearTimeout(this.t1); clearTimeout(this.t2);
    if (first) this.unlock(); else this.lock();
    this.el.classList.remove('spin');
    this.map.setView(this.home, first ? 3 : this.cfg.siteZoom || 17.5, { animate: false });
    this.t1 = setTimeout(() => {
      this.overview(first ? 5 : 2.6);
      this.t2 = setTimeout(() => { this.lock(); this.el.classList.remove('pins-hidden'); this.applyFilter(); }, first ? 5200 : 2400);
    }, first ? 900 : 400);
  }

  // Dives into the site on the satellite image before the 3D masterplan takes over.
  zoomToSite() {
    if (!this.map) return Promise.resolve();
    clearTimeout(this.t1); clearTimeout(this.t2);
    this.close();
    this.el.classList.add('pins-hidden');
    return new Promise(res => {
      const done = () => { clearTimeout(to); res(); };
      const to = setTimeout(done, 2400);
      this.map.once('moveend', () => setTimeout(done, 500));
      // Turn the map so north matches the renders (CSS rotation; Leaflet itself cannot rotate).
      if (this.cfg.northRotation) {
        this.el.style.setProperty('--north', `${this.cfg.northRotation}deg`);
        this.el.classList.add('spin');
      }
      this.map.flyTo(this.home, this.cfg.siteZoom || 17.5, { duration: 1.8 });
    });
  }

  leave() {
    clearTimeout(this.t1); clearTimeout(this.t2);
    this.close();
  }

  // Default view: the project and its nearby landmarks, never above the altitude cap.
  overview(duration = 2) {
    const near = this.cfg.landmarks.filter(l => haversine(this.cfg.location, l) < 25).map(l => [l.lat, l.lng]);
    const L = window.L, b = L.latLngBounds([this.home, ...near]);
    const wide = innerWidth > 800;
    const z = Math.max(this.capZoom(), Math.min(13.5, this.map.getBoundsZoom(b, false, L.point(wide ? 520 : 80, wide ? 260 : 420))));
    this.map.flyTo(b.getCenter(), z, { duration });
  }

  // Replays the dive from the globe (the cap is lifted only during the flight).
  world() {
    this.close();
    clearTimeout(this.t1); clearTimeout(this.t2);
    this.unlock();
    this.el.classList.add('pins-hidden');
    this.updateEdges();
    this.map.flyTo(this.home, 3.5, { duration: 2.6 });
    this.t1 = setTimeout(() => {
      this.overview(4);
      this.t2 = setTimeout(() => { this.lock(); this.el.classList.remove('pins-hidden'); this.applyFilter(); }, 4200);
    }, 3200);
  }

  async route(lm) {
    const key = lm.name;
    if (this.cache.has(key)) return this.cache.get(key);
    const a = this.cfg.location;
    let res;
    try {
      const ctl = new AbortController();
      const to = setTimeout(() => ctl.abort(), 6000);
      const r = await fetch(`${ROUTER}${a.lng},${a.lat};${lm.lng},${lm.lat}?overview=full&geometries=geojson`, { signal: ctl.signal });
      clearTimeout(to);
      const j = await r.json();
      const rt = j.routes[0];
      res = { line: rt.geometry.coordinates.map(([x, y]) => [y, x]), km: rt.distance / 1000, min: rt.duration / 60, road: true };
    } catch {
      // Offline fallback: a gentle curve and an estimate from straight-line distance.
      const km = haversine(a, lm) * 1.3;
      const line = [];
      const mLat = (a.lat + lm.lat) / 2 + (lm.lng - a.lng) * 0.12, mLng = (a.lng + lm.lng) / 2 - (lm.lat - a.lat) * 0.12;
      for (let t = 0; t <= 1.0001; t += 0.04) {
        const u = 1 - t;
        line.push([u * u * a.lat + 2 * u * t * mLat + t * t * lm.lat, u * u * a.lng + 2 * u * t * mLng + t * t * lm.lng]);
      }
      res = { line, km, min: km / 40 * 60 + 4, road: false };
    }
    this.cache.set(key, res);
    return res;
  }

  async select(lm, mk) {
    this.close(true);
    this.el.classList.add('dim');
    this.selected = lm;
    this.updateEdges();
    this.markers.forEach(x => x.mk.getElement()?.classList.toggle('pin-sel', x.mk === mk));
    const card = this.ui.card;
    card.innerHTML = `
      <div class="lc-head"><i>${ICONS[lm.cat] || ICONS.landmark}</i><div><small>${esc(this.cfg.categories[lm.cat] || lm.cat)}</small><h3>${esc(lm.name)}</h3></div>
      <button class="x" data-close aria-label="Close">${ICONS.close}</button></div>
      <p>${esc(lm.text)}</p>
      <div class="lc-from">From ${esc(this.cfg.name)}</div>
      <div class="lc-stats"><div><small>Distance</small><b data-km>…</b></div><div class="hl"><small>Drive time</small><b data-min>…</b></div></div>
      <div class="lc-note" data-note></div>`;
    card.classList.add('on');
    const seq = (this.seq = (this.seq || 0) + 1);
    const r = await this.route(lm);
    if (seq !== this.seq) return;
    card.querySelector('[data-km]').textContent = r.km < 10 ? `${r.km.toFixed(1)} km` : `${Math.round(r.km)} km`;
    card.querySelector('[data-min]').textContent = r.min < 60 ? `${Math.round(r.min)} min` : `${Math.floor(r.min / 60)} h ${Math.round(r.min % 60)} min`;
    card.querySelector('[data-note]').textContent = r.road ? 'Fastest road route, typical traffic not included.' : 'Estimated — live routing unavailable.';
    this.drawRoute(r.line);
  }

  drawRoute(line) {
    const L = window.L;
    this.clearRoute();
    this.glow = L.polyline(line, { className: 'route-glow', weight: 14, interactive: false }).addTo(this.map);
    this.line = L.polyline(line, { className: 'route-line', weight: 3.5, interactive: false }).addTo(this.map);
    const wide = innerWidth > 800;
    const padTL = L.point(wide ? 440 : 40, 110), padBR = L.point(wide ? 120 : 40, wide ? 150 : 330);
    const b = this.line.getBounds();
    // Fit the whole route if it fits under the height cap; otherwise stay over the
    // project at the cap and let the route run off towards the landmark's edge chip.
    const z = this.map.getMinZoom(), room = this.map.getSize().subtract(padTL).subtract(padBR);
    const a = this.map.project(b.getNorthWest(), z), c = this.map.project(b.getSouthEast(), z);
    if (c.x - a.x <= room.x && c.y - a.y <= room.y)
      this.map.flyToBounds(b, { paddingTopLeft: padTL, paddingBottomRight: padBR, duration: 1.4 });
    else this.map.flyTo(this.home, this.map.getMinZoom(), { duration: 1.4 });
    let ran = false;
    const animate = () => {
      if (ran) return;
      ran = true;
      for (const pl of [this.glow, this.line]) {
        const p = pl?.getElement();
        if (!p) continue;
        const len = p.getTotalLength();
        p.style.transition = 'none';
        p.style.strokeDasharray = len;
        p.style.strokeDashoffset = len;
        p.getBoundingClientRect();
        p.style.transition = 'stroke-dashoffset 1.8s cubic-bezier(.6,0,.2,1)';
        p.style.strokeDashoffset = 0;
        setTimeout(() => { p.style.strokeDasharray = ''; p.style.transition = ''; }, 1900);
      }
    };
    this.map.once('moveend', animate);
    setTimeout(animate, 1600);
  }

  clearRoute() {
    this.glow?.remove(); this.line?.remove();
    this.glow = this.line = null;
  }

  close(keepDim) {
    this.seq = (this.seq || 0) + 1;
    this.clearRoute();
    this.ui.card.classList.remove('on');
    if (!keepDim) this.el.classList.remove('dim');
    this.selected = null;
    this.markers?.forEach(x => x.mk.getElement()?.classList.remove('pin-sel'));
    this.updateEdges();
  }
}
