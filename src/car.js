// ---------- 2026 Roadster (procedural): angular wedge, faceted hood with V valley, raised fender planes,
// forward canopy, black lower body, full-width light bars, rear wing, four rear nozzles, fan floor ----------
function lerpTable(tab, x) {           // tab sorted by x descending: [[x, v...], ...]
  if (x >= tab[0][0]) return tab[0].slice(1);
  for (let i = 0; i < tab.length - 1; i++) {
    const a = tab[i], b = tab[i + 1];
    if (x <= a[0] && x >= b[0]) { const u = (a[0] - x) / (a[0] - b[0]); return a.slice(1).map((v, k) => v + (b[k + 1] - v) * u); }
  }
  return tab[tab.length - 1].slice(1);
}

function buildCar(scene) {
  const P = RoadsterSim.P;
  const XF = 2.29, XR = -2.29, ZS = 0.985;
  const BELT = [[2.29, 0.44], [2.10, 0.62], [1.80, 0.80], [1.375, 0.89], [1.0, 0.86], [0.60, 0.82], [-0.10, 0.83], [-0.80, 0.88], [-1.375, 0.92], [-1.95, 0.89], [-2.29, 0.84]];
  const FLOOR = [[2.29, 0.17], [1.9, 0.13], [-1.8, 0.13], [-2.29, 0.30]];
  // x: yC, z8,y8, z9,y9, z10,y10, y11, yT
  const TOP = [
    [2.29, 0.445, 0.55, 0.44, 0.40, 0.435, 0.26, 0.43, 0.425, 0.42],
    [2.05, 0.62, 0.56, 0.585, 0.42, 0.57, 0.28, 0.56, 0.552, 0.545],
    [1.70, 0.77, 0.56, 0.715, 0.42, 0.695, 0.28, 0.685, 0.676, 0.67],
    [1.30, 0.84, 0.56, 0.775, 0.42, 0.755, 0.28, 0.745, 0.736, 0.73],
    [1.00, 0.85, 0.58, 0.805, 0.44, 0.79, 0.30, 0.783, 0.778, 0.775],
    [0.55, 0.86, 0.66, 0.94, 0.52, 0.99, 0.34, 1.015, 1.022, 1.025],
    [0.05, 0.87, 0.69, 1.02, 0.56, 1.09, 0.38, 1.12, 1.13, 1.133],
    [-0.45, 0.88, 0.70, 1.03, 0.57, 1.10, 0.38, 1.13, 1.14, 1.142],
    [-0.95, 0.90, 0.70, 0.99, 0.55, 1.04, 0.36, 1.06, 1.068, 1.07],
    [-1.45, 0.935, 0.66, 0.95, 0.50, 0.965, 0.32, 0.975, 0.98, 0.982],
    [-1.95, 0.905, 0.60, 0.91, 0.45, 0.915, 0.30, 0.918, 0.92, 0.92],
    [-2.29, 0.85, 0.60, 0.855, 0.45, 0.858, 0.30, 0.86, 0.86, 0.86],
  ];
  const archLip = (x) => {
    let y = 0.30;
    for (const xc of [P.AXLE, -P.AXLE]) {
      const d = Math.abs(x - xc);
      if (d < 0.5) y = Math.max(y, d >= 0.44 ? 0.30 + (0.5 - d) / 0.06 * 0.28 : d >= 0.26 ? 0.58 + (0.44 - d) / 0.18 * 0.22 : 0.80);
    }
    return y;
  };
  const profile = (x) => {
    const yB = lerpTable(BELT, x)[0], yF = lerpTable(FLOOR, x)[0];
    const [yC, z8, y8, z9, y9, z10, y10, y11, yT] = lerpTable(TOP, x);
    const yL = archLip(x), a = Math.min(1, Math.max(0, (yL - 0.30) / 0.28));
    return [
      [0, yF], [0.90 + (0.62 - 0.90) * a, yF], [0.96 + (0.64 - 0.96) * a, (yF + 0.08) + (yL - (yF + 0.08)) * a],
      [ZS, yL], [ZS, Math.max(yL, 0.42)], [ZS, yB], [0.94, yB + 0.025], [0.74, yC],
      [z8, y8], [z9, y9], [z10, y10], [0.14, y11], [0, yT],
    ];
  };
  const xs = new Set(TOP.map(r => r[0]).concat(BELT.map(r => r[0])));
  for (const xc of [P.AXLE, -P.AXLE]) for (const d of [-0.5, -0.44, -0.35, -0.26, -0.13, 0, 0.13, 0.26, 0.35, 0.44, 0.5]) xs.add(+(xc + d).toFixed(4));
  const stations = [...xs].filter(x => x <= XF && x >= XR).sort((a, b) => b - a);
  const rings = stations.map(x => {
    const p = profile(x), r = [];
    r.push([x, p[0][1], 0]);
    for (let j = 1; j <= 11; j++) r.push([x, p[j][1], p[j][0]]);
    r.push([x, p[12][1], 0]);
    for (let j = 11; j >= 1; j--) r.push([x, p[j][1], -p[j][0]]);
    return r;
  });
  const segOf = (k) => (k <= 11 ? k : 23 - k);
  const buckets = { paint: [], black: [], glass: [] };
  const matFor = (j, xa, xb) => {
    if (j <= 3) return 'black';
    const xm = (xa + xb) / 2;
    if (j >= 7 && xm < 1.0 && xm > -1.45) return 'glass';
    return 'paint';
  };
  const pushTri = (arr, a, b, c) => {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(n[0], n[1], n[2]); if (l < 1e-9) return; n = n.map(v => v / l);
    arr.push([a, n], [b, n], [c, n]);
  };
  for (let i = 0; i < rings.length - 1; i++) {
    const A = rings[i], B = rings[i + 1];
    for (let k = 0; k < 24; k++) {
      const k2 = (k + 1) % 24, m = buckets[matFor(segOf(k), stations[i], stations[i + 1])];
      pushTri(m, A[k], A[k2], B[k]); pushTri(m, A[k2], B[k2], B[k]);
    }
  }
  const cap = (ring, front) => {
    const c = ring.reduce((s, p) => [s[0] + p[0] / 24, s[1] + p[1] / 24, s[2] + p[2] / 24], [0, 0, 0]);
    for (let k = 0; k < 24; k++) { const a = ring[k], b = ring[(k + 1) % 24]; if (front) pushTri(buckets.black, c, b, a); else pushTri(buckets.black, c, a, b); }
  };
  cap(rings[0], true); cap(rings[rings.length - 1], false);
  const toGeo = (arr) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr.flatMap(v => v[0]), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(arr.flatMap(v => v[1]), 3));
    g.computeBoundingSphere();
    return g;
  };

  const M = {
    paint: new THREE.MeshPhysicalMaterial({ color: col(0.86, 0.87, 0.885), roughness: 0.3, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.045, envMapIntensity: 1.0 }),
    black: new THREE.MeshStandardMaterial({ color: col(0.018, 0.019, 0.021), roughness: 0.55, metalness: 0.3, envMapIntensity: 0.8 }),
    glass: new THREE.MeshPhysicalMaterial({ color: col(0.008, 0.01, 0.013), roughness: 0.03, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.7 }),
    metal: new THREE.MeshStandardMaterial({ color: col(0.55, 0.56, 0.58), roughness: 0.28, metalness: 1.0 }),
    graphite: new THREE.MeshStandardMaterial({ color: col(0.07, 0.072, 0.078), roughness: 0.32, metalness: 0.9 }),
    rubber: new THREE.MeshStandardMaterial({ color: col(0.018, 0.018, 0.019), roughness: 0.86, metalness: 0 }),
    hole: new THREE.MeshBasicMaterial({ color: col(0, 0, 0) }),
    led: new THREE.MeshBasicMaterial({ color: col(0.82, 0.9, 1.0, 2600) }),
    tail: new THREE.MeshBasicMaterial({ color: col(1.0, 0.02, 0.01, 1500) }),
  };

  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const meshes = [];
  for (const k of ['paint', 'black', 'glass']) {
    const m = new THREE.Mesh(toGeo(buckets[k]), M[k]); m.castShadow = true; m.receiveShadow = true; body.add(m); meshes.push(m);
  }
  const box = (w, h, d, mat, x, y, z, parent = body, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    m.castShadow = true; parent.add(m); return m;
  };
  // front light bar + lower splitter
  box(0.012, 0.022, 1.62, M.led, XF + 0.004, 0.395, 0);
  box(0.16, 0.03, 1.86, M.black, XF - 0.02, 0.165, 0);
  // pop-down quad projector headlights at the front corners
  for (const s of [1, -1]) {
    const pod = box(0.09, 0.07, 0.27, M.black, 2.14, 0.595, 0.80 * s, body, 0, 0, -0.55);
    for (let i = 0; i < 4; i++) box(0.012, 0.03, 0.04, M.led, 0.047, 0.0, (i - 1.5) * 0.06, pod);
  }
  // rear: full-width light bar, four nozzles under it, diffuser fins
  box(0.012, 0.032, 1.84, M.tail, XR - 0.004, 0.792, 0);
  const nozGeo = new THREE.CylinderGeometry(0.052, 0.046, 0.1, 20, 1, true);
  for (const z of [0.62, 0.30, -0.30, -0.62]) {
    const n = new THREE.Mesh(nozGeo, M.metal); n.rotation.z = Math.PI / 2; n.position.set(XR - 0.03, 0.52, z); body.add(n);
    const h = new THREE.Mesh(new THREE.CircleGeometry(0.046, 20), M.hole); h.rotation.y = -Math.PI / 2; h.position.set(XR - 0.02, 0.52, z); body.add(h);
  }
  for (let i = -3; i <= 3; i++) box(0.36, 0.15, 0.012, M.black, XR + 0.16, 0.21, i * 0.22);
  // rear wing on swan-neck pylons, with endplates
  const wing = box(0.32, 0.035, 1.76, M.paint, -2.08, 1.13, 0, body, 0, 0, 0.07);
  for (const s of [1, -1]) { box(0.36, 0.2, 0.012, M.black, -2.08, 1.07, 0.885 * s); box(0.07, 0.24, 0.025, M.black, -2.02, 1.01, 0.42 * s, body, 0, 0, -0.25); }
  // side blade intakes (F-35 cue)
  for (const s of [1, -1]) box(0.5, 0.18, 0.012, M.black, -1.0, 0.6, 0.99 * s, body, 0, 0, 0.12);
  // cold-gas ports on the body (match sim nozzle positions)
  const portGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.02, 16);
  for (const n of RoadsterSim.NOZ) {
    if (n.g === 'R') continue;
    const m = new THREE.Mesh(portGeo, M.hole);
    m.position.set(n.p[0], n.p[1], n.p[2]);
    if (n.g === 'L') m.rotation.x = Math.PI / 2;
    body.add(m);
  }
  // fan floor: 4 suction fans + drop-down skirts
  const fans = [];
  const bladeGeo = new THREE.BoxGeometry(0.2, 0.01, 0.05);
  for (const [x, z] of [[0.95, 0.38], [0.95, -0.38], [-0.95, 0.38], [-0.95, -0.38]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.02, 6, 28), M.graphite); ring.rotation.x = Math.PI / 2; ring.position.set(x, 0.12, z); body.add(ring);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.22, 28), M.hole); disc.rotation.x = Math.PI / 2; disc.position.set(x, 0.125, z); body.add(disc);
    const rotor = new THREE.Group(); rotor.position.set(x, 0.115, z); body.add(rotor);
    for (let i = 0; i < 7; i++) { const b = new THREE.Mesh(bladeGeo, M.graphite); b.position.set(Math.cos(i / 7 * 6.283) * 0.11, 0, Math.sin(i / 7 * 6.283) * 0.11); b.rotation.y = -i / 7 * 6.283; b.rotation.x = 0.4; rotor.add(b); }
    fans.push(rotor);
  }
  const skirts = [];
  for (const s of [1, -1]) for (const [x0, x1] of [[-0.82, 0.82], [1.9, 2.2], [-2.2, -1.9]]) skirts.push(box(x1 - x0, 0.06, 0.03, M.black, (x0 + x1) / 2, 0.1, 0.885 * s));

  // wheels: low-profile tyre + thin-spoke rim + disc + caliper
  const tyreProf = [[0.25, -0.13], [0.30, -0.142], [0.345, -0.135], [0.358, -0.11], [0.36, -0.06], [0.36, 0.06], [0.358, 0.11], [0.345, 0.135], [0.30, 0.142], [0.25, 0.13]].map(p => new THREE.Vector2(p[0], p[1]));
  const tyreGeo = new THREE.LatheGeometry(tyreProf, 56); tyreGeo.rotateX(Math.PI / 2);
  const barrelGeo = new THREE.CylinderGeometry(0.252, 0.252, 0.25, 40, 1, true); barrelGeo.rotateX(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.018, 0.19, 0.03);
  const discGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.028, 32); discGeo.rotateX(Math.PI / 2);
  const wheels = [];
  const corners = [[P.AXLE, 1], [P.AXLE, -1], [-P.AXLE, 1], [-P.AXLE, -1]];
  for (const [x, s] of corners) {
    const mount = new THREE.Group(); mount.position.set(x, P.WHEEL_R, P.TRACK * s); root.add(mount);
    if (s < 0) mount.rotation.y = Math.PI;
    const spin = new THREE.Group(); mount.add(spin);
    const tyre = new THREE.Mesh(tyreGeo, M.rubber); tyre.castShadow = true; spin.add(tyre);
    const barrel = new THREE.Mesh(barrelGeo, M.graphite); spin.add(barrel);
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * Math.PI * 2, sp = new THREE.Mesh(spokeGeo, M.graphite);
      sp.position.set(Math.sin(a) * 0.15, Math.cos(a) * 0.15, 0.1); sp.rotation.z = -a + (i % 2 ? 0.08 : -0.08); spin.add(sp);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.05, 20), M.metal); hub.rotation.x = Math.PI / 2; hub.position.z = 0.1; spin.add(hub);
    const disc = new THREE.Mesh(discGeo, M.metal); disc.position.z = -0.02; spin.add(disc);
    box(0.16, 0.09, 0.07, M.graphite, -0.1, 0.13, 0.0, mount, 0, 0, 0.6);
    wheels.push({ mount, spin, side: s, x });
  }

  // headlight beam (no shadows) and a faint red tail glow
  const head = new THREE.SpotLight(col(0.9, 0.95, 1.0), 4.0e4, 0, 0.42, 0.55, 2);
  head.position.set(XF + 0.05, 0.5, 0); head.target.position.set(XF + 14, -0.6, 0);
  root.add(head); root.add(head.target);

  scene.add(root);
  const bboxLocal = [[XF, 0.1, 1.0], [XR, 1.15, -1.0]];
  return { root, body, wheels, fans, skirts, meshes, head, wing, bboxLocal, M };
}

function poseCar(car, f, tl) {
  const F = tl.F, P = RoadsterSim.P;
  car.root.position.set(f[F.POS], f[F.POS + 1], f[F.POS + 2]);
  car.root.quaternion.set(f[F.Q], f[F.Q + 1], f[F.Q + 2], f[F.Q + 3]).normalize();
  for (let i = 0; i < 4; i++) {
    const w = car.wheels[i];
    w.mount.position.y = P.WHEEL_R - P.DROOP + f[F.SUSP + i];
    w.spin.rotation.z = w.side > 0 ? -f[F.SPIN] : f[F.SPIN];
  }
  const fan = f[F.FAN];
  for (const r of car.fans) r.rotation.y += fan * 0.9;
  for (const s of car.skirts) s.position.y = 0.1 - 0.045 * Math.min(1, fan * 1.5);
}
