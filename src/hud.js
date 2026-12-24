// ---------- SVG: broadcast HUD + optical lens flares (no Three.js dependency) ----------
const SVGNS = 'http://www.w3.org/2000/svg';
function el(tag, attrs, parent) {
  const e = document.createElementNS(SVGNS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}
const PHASE_TEXT = [
  ['高速进场', 'APPROACH', '90 km/h · 车底吸附风扇预载'],
  ['冲上 C 形坡道', 'C-RAMP CLIMB', '入弯过载峰值约 6.3 g · 风扇吸附逐步升至 2 g'],
  ['顶部倒置', 'INVERTED', '吸附力 2 g − 重力 1 g · 制动减速'],
  ['倒挂静止', 'INVERTED HOLD', ''],
  ['脱离轨道 · 冷气减速下降', 'RELEASE · COLD-GAS DESCENT', '朝地面一侧喷口持续喷射高压冷气 · 无燃烧'],
  ['冷气脉冲横滚 180°', 'RCS ROLL', '对角喷口短促脉冲形成力偶 · 起转 / 制动各 3 次'],
  ['车底高压气垫缓冲', 'GROUND-EFFECT CUSHION', '车底喷口向下喷气 · 地面效应白雾'],
  ['四轮接地', 'TOUCHDOWN', ''],
];

function buildHUD(hudSvg, flareSvg, nFlares) {
  const H = { hud: hudSvg, flare: flareSvg, w: 1, h: 1, flares: [], phase: -1, phaseT: 0 };
  // ---------- flare defs ----------
  const defs = el('defs', {}, flareSvg);
  const rg = (id, stops, attrs = {}) => {
    const g = el('radialGradient', Object.assign({ id, cx: '0', cy: '0', r: '1', gradientUnits: 'userSpaceOnUse' }, attrs), defs);
    for (const [o, c, a] of stops) el('stop', { offset: o, 'stop-color': c, 'stop-opacity': a }, g);
  };
  rg('fHalo', [[0, '#ffffff', 1], [0.08, '#fff6e8', 0.85], [0.3, '#ffd9a8', 0.22], [1, '#ff9a50', 0]]);
  rg('fSpike', [[0, '#ffffff', 1], [0.35, '#f2f6ff', 0.45], [1, '#cfe0ff', 0]]);
  rg('fGhostA', [[0, '#7dffb0', 0.0], [0.75, '#6dffa8', 0.12], [0.95, '#b8ffd6', 0.22], [1, '#ffffff', 0]]);
  rg('fGhostB', [[0, '#c48bff', 0.10], [0.8, '#9a6bff', 0.06], [1, '#ffffff', 0]]);
  rg('fGhostC', [[0, '#ffb070', 0.18], [1, '#ff7040', 0]]);
  const lg = el('linearGradient', { id: 'fStreak', x1: '-1', y1: '0', x2: '1', y2: '0', gradientUnits: 'userSpaceOnUse' }, defs);
  for (const [o, a] of [[0, 0], [0.42, 0.18], [0.5, 0.85], [0.58, 0.18], [1, 0]]) el('stop', { offset: o, 'stop-color': '#a9c8ff', 'stop-opacity': a }, lg);
  // 9-blade aperture -> 18-point star
  let d = '';
  for (let i = 0; i < 18; i++) {
    const a = i / 18 * Math.PI * 2, L = i % 2 ? 0.62 : 1.0, w = 0.012;
    const p = (r, aa) => `${(Math.cos(aa) * r).toFixed(4)},${(Math.sin(aa) * r).toFixed(4)}`;
    d += `M${p(0.03, a - Math.PI / 2)}L${p(L, a)}L${p(0.03, a + Math.PI / 2)}Z`;
  }
  const hexPath = Array.from({ length: 9 }, (_, i) => { const a = i / 9 * Math.PI * 2 + 0.2; return `${i ? 'L' : 'M'}${Math.cos(a).toFixed(4)},${Math.sin(a).toFixed(4)}`; }).join('') + 'Z';
  for (let i = 0; i < nFlares; i++) {
    const g = el('g', { opacity: 0 }, flareSvg);
    const halo = el('circle', { r: 1, fill: 'url(#fHalo)' }, g);
    const streak = el('ellipse', { rx: 1, ry: 0.012, fill: 'url(#fStreak)' }, g);
    const star = el('path', { d, fill: 'url(#fSpike)' }, g);
    const ghosts = [];
    const gdef = [[-0.45, 0.06, 'fGhostA'], [-0.8, 0.11, 'fGhostB'], [0.35, 0.035, 'fGhostC'], [-1.25, 0.18, 'fGhostA'], [0.7, 0.05, 'fGhostB'], [-0.2, 0.02, 'fGhostC']];
    for (const [k, s, f] of gdef) ghosts.push({ k, s, e: el('path', { d: hexPath, fill: `url(#${f})` }, g) });
    H.flares.push({ g, halo, streak, star, ghosts, vis: 0 });
  }

  // ---------- HUD ----------
  const mono = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  const sans = '"Helvetica Neue", Inter, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Source Han Sans SC", Arial, sans-serif';
  const T = (parent, x, y, txt, size, attrs = {}) => { const t = el('text', Object.assign({ x, y, 'font-size': size, fill: '#f4f6f8', 'font-family': sans }, attrs), parent); t.textContent = txt; return t; };
  const root = el('g', {}, hudSvg);
  H.root = root;
  // top-left bug
  const tl = el('g', {}, root); H.tl = tl;
  el('rect', { x: 0, y: 0, width: 64, height: 22, rx: 3, fill: '#d8102a' }, tl);
  H.liveDot = el('circle', { cx: 11, cy: 11, r: 4, fill: '#fff' }, tl);
  T(tl, 20, 16, 'LIVE', 13, { 'font-weight': 700, 'letter-spacing': 1.5 });
  T(tl, 76, 16, 'SPACEX ROCKET DEVELOPMENT FACILITY · McGREGOR, TEXAS', 11.5, { 'letter-spacing': 1.6, opacity: 0.85 });
  T(tl, 0, 48, 'TESLA ROADSTER — INVERTED C-RAMP RUN', 19, { 'font-weight': 700, 'letter-spacing': 0.6 });
  T(tl, 0, 70, '新款 Roadster · 倒挂 C 形坡道 · 冷气推进器回正着陆', 13, { opacity: 0.85 });
  // top-right camera block
  const tr = el('g', {}, root); H.tr = tr;
  T(tr, 0, 16, 'CAM 4 · HANDHELD · 8K UHD 7680×4320 · 59.94p', 11.5, { 'text-anchor': 'end', 'font-family': mono, opacity: 0.9 });
  H.lens = T(tr, 0, 36, '', 13, { 'text-anchor': 'end', 'font-family': mono });
  H.tc = T(tr, 0, 56, '', 13, { 'text-anchor': 'end', 'font-family': mono });
  H.recDot = el('circle', { cx: -178, cy: 51.5, r: 5, fill: '#ff2a3a' }, tr);
  // telemetry panel
  const tp = el('g', {}, root); H.tp = tp;
  el('rect', { x: 0, y: 0, width: 258, height: 176, rx: 6, fill: 'rgba(6,9,14,0.52)', stroke: 'rgba(255,255,255,0.12)' }, tp);
  T(tp, 14, 22, 'TELEMETRY', 10.5, { 'letter-spacing': 2.2, opacity: 0.6, 'font-family': mono });
  const rowsY = [46, 68, 90, 112];
  H.vals = ['SPEED', 'ALTITUDE', 'G-LOAD', 'ATTITUDE'].map((lab, i) => {
    T(tp, 14, rowsY[i], lab, 11, { opacity: 0.65, 'font-family': mono });
    return T(tp, 244, rowsY[i], '', 15, { 'text-anchor': 'end', 'font-family': mono, 'font-weight': 600 });
  });
  T(tp, 14, 136, 'FAN SUCTION', 10.5, { opacity: 0.65, 'font-family': mono });
  el('rect', { x: 110, y: 128, width: 134, height: 7, rx: 2, fill: 'rgba(255,255,255,0.12)' }, tp);
  H.fanBar = el('rect', { x: 110, y: 128, width: 0, height: 7, rx: 2, fill: '#7fd3ff' }, tp);
  T(tp, 14, 158, 'AIR TANK', 10.5, { opacity: 0.65, 'font-family': mono });
  el('rect', { x: 110, y: 150, width: 134, height: 7, rx: 2, fill: 'rgba(255,255,255,0.12)' }, tp);
  H.tankBar = el('rect', { x: 110, y: 150, width: 134, height: 7, rx: 2, fill: '#e9edf2' }, tp);
  H.tankTxt = T(tp, 244, 172, '', 9.5, { 'text-anchor': 'end', 'font-family': mono, opacity: 0.7 });
  // lower-third phase caption
  const lt = el('g', {}, root); H.lt = lt;
  H.ltBar = el('rect', { x: 0, y: 0, width: 4, height: 50, fill: '#e31937' }, lt);
  H.ltMain = T(lt, 16, 22, '', 22, { 'font-weight': 700 });
  H.ltEn = T(lt, 16, 42, '', 11.5, { 'letter-spacing': 2.4, opacity: 0.75, 'font-family': mono });
  H.ltSub = T(lt, 16, 64, '', 12.5, { opacity: 0.8 });
  // RCS attitude indicator
  const at = el('g', {}, root); H.at = at;
  el('circle', { cx: 0, cy: 0, r: 64, fill: 'rgba(6,9,14,0.5)', stroke: 'rgba(255,255,255,0.18)' }, at);
  el('line', { x1: -64, y1: 0, x2: 64, y2: 0, stroke: 'rgba(255,255,255,0.18)' }, at);
  for (let i = 0; i < 36; i++) { const a = i / 36 * Math.PI * 2, r0 = i % 9 ? 60 : 55; el('line', { x1: Math.cos(a) * r0, y1: Math.sin(a) * r0, x2: Math.cos(a) * 64, y2: Math.sin(a) * 64, stroke: 'rgba(255,255,255,0.3)' }, at); }
  H.atCar = el('g', {}, at);
  // rear view of the car, scale: 1 m = 36 px (y up -> svg y down)
  const s = 36, P = (z, y) => `${(z * s).toFixed(1)},${(-(y - 0.55) * s).toFixed(1)}`;
  el('path', { d: `M${P(-0.98, 0.14)}L${P(-0.98, 0.86)}L${P(-0.70, 0.92)}L${P(-0.5, 1.08)}L${P(0.5, 1.08)}L${P(0.70, 0.92)}L${P(0.98, 0.86)}L${P(0.98, 0.14)}Z`, fill: 'rgba(235,238,242,0.9)' }, H.atCar);
  el('rect', { x: -1.0 * s, y: -(0.36 + 0.36 - 0.55) * s, width: 0.28 * s, height: 0.72 * s, rx: 3, fill: '#111', transform: `translate(${0.02 * s},0)` }, H.atCar);
  el('rect', { x: 0.72 * s, y: -(0.36 + 0.36 - 0.55) * s, width: 0.28 * s, height: 0.72 * s, rx: 3, fill: '#111' }, H.atCar);
  el('line', { x1: -0.9 * s, y1: -(0.79 - 0.55) * s, x2: 0.9 * s, y2: -(0.79 - 0.55) * s, stroke: '#ff2a2a', 'stroke-width': 2 }, H.atCar);
  // thruster plumes in the indicator: dorsal (up), ventral (down), lateral (out)
  H.atJets = [];
  const jet = (z, y, dz, dy) => {
    const len = 26, x0 = z * s, y0 = -(y - 0.55) * s, x1 = x0 + dz * len, y1 = y0 - dy * len;
    const e = el('path', { d: `M${x0 - dy * 3},${y0 - dz * 3}L${x1 - dy * 8},${y1 - dz * 8}L${x1 + dy * 8},${y1 + dz * 8}L${x0 + dy * 3},${y0 + dz * 3}Z`, fill: 'rgba(255,255,255,0.95)', opacity: 0 }, H.atCar);
    H.atJets.push(e); return e;
  };
  // group order: V right, V left, D right, D left, L right, L left (rear view: +z (right) drawn on the right)
  jet(0.80, 0.14, 0, -1); jet(-0.80, 0.14, 0, -1); jet(0.80, 0.92, 0, 1); jet(-0.80, 0.92, 0, 1); jet(0.99, 0.48, 1, 0); jet(-0.99, 0.48, -1, 0);
  H.atTxt = T(at, 0, 86, 'RCS · 16 × COLD GAS', 10, { 'text-anchor': 'middle', 'font-family': mono, opacity: 0.7 });
  T(at, 0, 100, 'NO COMBUSTION', 10, { 'text-anchor': 'middle', 'font-family': mono, opacity: 0.5 });
  H.atDeg = T(at, 0, -72, '', 12, { 'text-anchor': 'middle', 'font-family': mono });
  // AF tracking brackets
  H.af = el('path', { d: '', fill: 'none', stroke: 'rgba(255,255,255,0.85)', 'stroke-width': 1.4 }, root);
  H.afTxt = T(root, 0, 0, 'AF-C > TRACK', 10, { 'font-family': mono, opacity: 0.8 });
  H.afBox = null;
  return H;
}

function hudResize(H, w, h) {
  H.w = w; H.h = h;
  for (const s of [H.hud, H.flare]) { s.setAttribute('viewBox', `0 0 ${w} ${h}`); s.setAttribute('width', w); s.setAttribute('height', h); }
  const m = Math.max(18, Math.min(w, h) * 0.035), small = w < 760;
  H.tl.setAttribute('transform', `translate(${m},${m}) scale(${small ? 0.78 : 1})`);
  H.tr.setAttribute('transform', `translate(${w - m},${m}) scale(${small ? 0.78 : 1})`);
  H.tp.setAttribute('transform', `translate(${m},${h - m - 176 * (small ? 0.75 : 1)}) scale(${small ? 0.75 : 1})`);
  H.at.setAttribute('transform', `translate(${w - m - 70 * (small ? 0.75 : 1)},${h - m - 110 * (small ? 0.75 : 1)}) scale(${small ? 0.75 : 1})`);
  H.lt.setAttribute('transform', `translate(${small ? m : w * 0.5 - 210},${h - m - (small ? 260 : 92)})`);
}

const fmt = (v, d) => (v < 0 ? '−' : '') + Math.abs(v).toFixed(d);
function hudUpdate(H, s) {
  // s: {t, speed, alt, g, roll, fan, tank, phase, focal, holdT, compress, thr[], afBox, live}
  H.liveDot.setAttribute('opacity', (Math.floor(s.wall * 1.6) % 2) ? 0.35 : 1);
  H.recDot.setAttribute('opacity', (Math.floor(s.wall * 1.2) % 2) ? 0.25 : 1);
  H.lens.textContent = `${Math.round(s.focal)}mm  f/2.8  1/120  ISO 6400`;
  const T0 = 21 * 3600 + 47 * 60 + 3, tt = T0 + s.t, fr = Math.floor((tt % 1) * 60);
  const pad = (n) => String(Math.floor(n)).padStart(2, '0');
  H.tc.textContent = `TC ${pad(tt / 3600)}:${pad((tt / 60) % 60)}:${pad(tt % 60)}:${pad(fr)}`;
  H.vals[0].textContent = `${Math.round(s.speed * 3.6)} km/h`;
  H.vals[1].textContent = `${s.alt.toFixed(1)} m`;
  H.vals[2].textContent = `${fmt(s.g, 2)} g`;
  H.vals[3].textContent = `${s.roll.toFixed(1)}°`;
  H.fanBar.setAttribute('width', (134 * s.fan).toFixed(1));
  H.tankBar.setAttribute('width', (134 * s.tank / 379.2).toFixed(1));
  H.tankTxt.textContent = `${Math.round(s.tank)} bar · ${Math.round(s.tank * 14.504)} psi`;
  // phase caption
  if (s.phase !== H.phase || s.phaseKey !== H.phaseKey) { H.phase = s.phase; H.phaseKey = s.phaseKey; H.phaseT = s.wall; }
  const P = PHASE_TEXT[s.phase] || PHASE_TEXT[0];
  let main = P[0], en = P[1], sub = P[2];
  if (s.phase === 4 && s.afterRoll) { main = '回正 · 继续减速下降'; en = 'UPRIGHT · DESCENT'; sub = '车底喷口接管垂直推力'; }
  if (s.phase === 3) sub = `${Math.min(1, s.holdT).toFixed(2)} / 1.00 s · 吸附风扇 2 g`;
  if (s.phase === 7) sub = `避震最大压缩 ${Math.round(s.compress * 1000)} mm · 回弹`;
  H.ltMain.textContent = main; H.ltEn.textContent = en; H.ltSub.textContent = sub;
  const k = Math.min(1, (s.wall - H.phaseT) * 4);
  H.lt.setAttribute('opacity', (0.2 + 0.8 * k).toFixed(2));
  // attitude indicator: 0 deg upright; rotate the car silhouette by the true roll angle
  H.atCar.setAttribute('transform', `rotate(${s.rollSigned.toFixed(1)})`);
  H.atDeg.textContent = `ROLL ${s.roll.toFixed(0)}°`;
  const th = s.thr, mx = (a, b) => Math.max(th[a], th[b]);
  const levels = [mx(0, 2), mx(1, 3), mx(4, 6), mx(5, 7), mx(8, 9), mx(10, 11)];
  levels.forEach((v, i) => H.atJets[i].setAttribute('opacity', Math.min(1, v * 1.3).toFixed(2)));
  // AF brackets
  if (s.afBox) {
    const [x0, y0, x1, y1] = s.afBox, L = Math.max(8, Math.min(22, (x1 - x0) * 0.18));
    H.af.setAttribute('d', `M${x0},${y0 + L}V${y0}H${x0 + L}M${x1 - L},${y0}H${x1}V${y0 + L}M${x1},${y1 - L}V${y1}H${x1 - L}M${x0 + L},${y1}H${x0}V${y1 - L}`);
    H.afTxt.setAttribute('x', x0); H.afTxt.setAttribute('y', y0 - 6);
    H.af.setAttribute('opacity', 1); H.afTxt.setAttribute('opacity', 0.8);
  } else { H.af.setAttribute('opacity', 0); H.afTxt.setAttribute('opacity', 0); }
}

// one floodlight flare: x,y in px, k = 0..1 intensity
function hudFlare(H, i, x, y, k, size) {
  const F = H.flares[i];
  if (k < 0.003) { F.g.setAttribute('opacity', 0); return; }
  F.g.setAttribute('opacity', Math.min(1, k).toFixed(3));
  const S = size;
  F.halo.setAttribute('transform', `translate(${x},${y}) scale(${(S * 0.55).toFixed(1)})`);
  F.star.setAttribute('transform', `translate(${x},${y}) rotate(${(8 + x * 0.004).toFixed(2)}) scale(${(S * 1.25).toFixed(1)})`);
  F.streak.setAttribute('transform', `translate(${x},${y}) scale(${(S * 3.2).toFixed(1)},${(S * 1.0).toFixed(1)})`);
  const cx = H.w / 2, cy = H.h / 2, vx = x - cx, vy = y - cy;
  for (const g of F.ghosts) {
    const gx = cx + vx * g.k, gy = cy + vy * g.k, r = g.s * Math.min(H.w, H.h) * (0.7 + 0.3 * k);
    g.e.setAttribute('transform', `translate(${gx.toFixed(1)},${gy.toFixed(1)}) scale(${r.toFixed(1)})`);
  }
}
