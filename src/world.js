// ---------- world: sky, ground, C-ramp + truss, floodlights, distant site ----------
const EXPO = 0.0034;                 // camera exposure (scene units are ~physical lux-based radiance)
const col = (r, g, b, k = 1) => new THREE.Color(r * k, g * k, b * k);

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function speckle(g, w, h, n, rnd, a0, a1, sz, colr) {
  for (let i = 0; i < n; i++) {
    const a = a0 + (a1 - a0) * rnd();
    g.fillStyle = `rgba(${colr},${a})`;
    g.fillRect(rnd() * w, rnd() * h, sz * (0.5 + rnd()), sz * (0.5 + rnd()));
  }
}

function buildEnvironment(renderer) {
  const es = new THREE.Scene();
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), new THREE.MeshBasicMaterial({ color: col(0.5, 0.55, 0.75, 1.2), side: THREE.BackSide }));
  es.add(sphere);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(100, 32), new THREE.MeshBasicMaterial({ color: col(1, 0.9, 0.8, 2.5) }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -6; es.add(ground);
  const glow = new THREE.Mesh(new THREE.CylinderGeometry(98, 98, 6, 48, 1, true), new THREE.MeshBasicMaterial({ color: col(1, 0.7, 0.45, 3.5), side: THREE.BackSide }));
  glow.position.y = -2; es.add(glow);
  const panel = new THREE.MeshBasicMaterial({ color: col(1, 0.97, 0.92, 2600) });
  const pans = [[-60, 28, -40], [50, 24, -45], [-40, 35, 60], [55, 22, 50], [0, 60, 0]];
  for (const p of pans) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(14, 6), panel);
    m.position.set(p[0], p[1], p[2]); m.lookAt(0, 0, 0); es.add(m);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(es, 0.02).texture;
  pm.dispose();
  return tex;
}

function buildSky(scene) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 1 / EXPO } }, vertexShader: SH.skyVert, fragmentShader: SH.skyFrag,
    side: THREE.BackSide, depthWrite: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(5000, 48, 24), m);
  sky.renderOrder = -10; sky.frustumCulled = false;
  scene.add(sky);
  return sky;
}

// ---- ground: dirt field + concrete/asphalt test pad with markings ----
function buildGround(scene, maxAniso) {
  const rnd = rng(7);
  const dirt = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#2a2620'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 26000, rnd, 0.05, 0.22, 3, '70,62,48');
    speckle(g, w, h, 16000, rnd, 0.05, 0.25, 2, '12,11,9');
  });
  dirt.wrapS = dirt.wrapT = THREE.RepeatWrapping; dirt.repeat.set(160, 160); dirt.anisotropy = maxAniso;
  const field = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000), new THREE.MeshStandardMaterial({ map: dirt, color: col(0.55, 0.52, 0.48), roughness: 1, metalness: 0 }));
  field.rotation.x = -Math.PI / 2; field.position.y = -0.02; field.receiveShadow = true;
  scene.add(field);

  const X0 = -145, X1 = 75, Z0 = -35, Z1 = 35, W = 4096, H = Math.round(W * (Z1 - Z0) / (X1 - X0));
  const px = (x) => (x - X0) / (X1 - X0) * W, pz = (z) => (z - Z0) / (Z1 - Z0) * H, m = W / (X1 - X0);
  const drawPad = (g, rough) => {
    g.fillStyle = rough ? '#c8c8c8' : '#4b4a48'; g.fillRect(0, 0, W, H);
    const r2 = rng(rough ? 11 : 3);
    // slab tint variation
    for (let x = X0; x < X1; x += 6) for (let z = Z0; z < Z1; z += 6) {
      const v = r2();
      g.fillStyle = rough ? `rgba(${v > 0.5 ? 255 : 120},${v > 0.5 ? 255 : 120},${v > 0.5 ? 255 : 120},0.15)` : `rgba(${60 + v * 25},${58 + v * 24},${55 + v * 22},0.55)`;
      g.fillRect(px(x), pz(z), 6 * m, 6 * m);
    }
    speckle(g, W, H, 220000, r2, 0.05, 0.3, 2, rough ? '255,255,255' : '90,88,84');
    speckle(g, W, H, 160000, r2, 0.05, 0.35, 2, rough ? '60,60,60' : '20,20,20');
    // slab joints
    g.strokeStyle = rough ? 'rgba(255,255,255,0.6)' : 'rgba(18,18,18,0.8)'; g.lineWidth = 2;
    for (let x = X0; x <= X1; x += 6) { g.beginPath(); g.moveTo(px(x), 0); g.lineTo(px(x), H); g.stroke(); }
    for (let z = Z0; z <= Z1; z += 6) { g.beginPath(); g.moveTo(0, pz(z)); g.lineTo(W, pz(z)); g.stroke(); }
    // approach lane edges (dashed) and centre wheel tracks of rubber
    g.fillStyle = rough ? 'rgba(90,90,90,1)' : 'rgba(225,225,220,0.85)';
    for (let x = -140; x < -1; x += 4) { g.fillRect(px(x), pz(-3.3), 2.4 * m, 0.16 * m); g.fillRect(px(x), pz(3.14), 2.4 * m, 0.16 * m); }
    for (const z of [-0.84, 0.84]) {
      const grd = g.createLinearGradient(px(-140), 0, px(0), 0);
      grd.addColorStop(0, 'rgba(10,10,10,0)'); grd.addColorStop(0.7, rough ? 'rgba(80,80,80,0.5)' : 'rgba(12,12,12,0.35)'); grd.addColorStop(1, rough ? 'rgba(60,60,60,0.7)' : 'rgba(8,8,8,0.6)');
      g.fillStyle = grd; g.fillRect(px(-140), pz(z - 0.18), 140 * m, 0.36 * m);
    }
    // landing zone: ring + cross, the usual SpaceX "X" style target
    const cx = px(-10), cz = pz(0);
    g.strokeStyle = rough ? 'rgba(90,90,90,1)' : 'rgba(232,232,226,0.9)';
    g.lineWidth = 0.35 * m; g.beginPath(); g.arc(cx, cz, 7 * m, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 0.12 * m; g.beginPath(); g.arc(cx, cz, 7.6 * m, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 0.3 * m;
    g.beginPath(); g.moveTo(cx - 4 * m, cz - 4 * m); g.lineTo(cx + 4 * m, cz + 4 * m); g.moveTo(cx + 4 * m, cz - 4 * m); g.lineTo(cx - 4 * m, cz + 4 * m); g.stroke();
    // oil / scorch-free stains and patch repairs
    for (let i = 0; i < 90; i++) {
      const x = px(-140 + r2() * 200), z = pz(-30 + r2() * 60), rr = (0.4 + r2() * 2.2) * m;
      const gr = g.createRadialGradient(x, z, 0, x, z, rr);
      gr.addColorStop(0, rough ? 'rgba(70,70,70,0.5)' : 'rgba(20,19,18,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x - rr, z - rr, rr * 2, rr * 2);
    }
    // cracks
    g.strokeStyle = rough ? 'rgba(255,255,255,0.5)' : 'rgba(15,15,15,0.7)'; g.lineWidth = 1.2;
    for (let i = 0; i < 160; i++) {
      let x = px(-140 + r2() * 210), z = pz(-34 + r2() * 68); g.beginPath(); g.moveTo(x, z);
      for (let k = 0; k < 6; k++) { x += (r2() - 0.5) * 40; z += (r2() - 0.5) * 40; g.lineTo(x, z); } g.stroke();
    }
  };
  const map = canvasTex(W, H, (g) => drawPad(g, false));
  const rough = canvasTex(W, H, (g) => drawPad(g, true), false);
  map.anisotropy = rough.anisotropy = maxAniso;
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0),
    new THREE.MeshStandardMaterial({ map, roughnessMap: rough, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.35 }));
  pad.rotation.x = -Math.PI / 2; pad.position.set((X0 + X1) / 2, 0, (Z0 + Z1) / 2); pad.receiveShadow = true;
  scene.add(pad);
  return { field, pad };
}

// ---- beams for truss work ----
function makeBeamSet(material) {
  const list = [];
  const add = (a, b, w, d = w) => list.push([a, b, w, d]);
  const build = (scene) => {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const im = new THREE.InstancedMesh(geo, material, list.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(), S = new THREE.Vector3();
    list.forEach(([a, b, w, d], i) => {
      A.fromArray(a); B.fromArray(b); D.subVectors(B, A); const len = D.length(); D.normalize();
      q.setFromUnitVectors(up, D); S.set(w, len, d);
      m.compose(A.clone().add(B).multiplyScalar(0.5), q, S); im.setMatrixAt(i, m);
    });
    im.instanceMatrix.needsUpdate = true; im.castShadow = true; im.receiveShadow = true;
    im.computeBoundingSphere();
    scene.add(im);
    return im;
  };
  return { add, build, list };
}

// ---- the C-ramp ----
function buildRamp(scene, maxAniso) {
  const P = RoadsterSim.P, track = RoadsterSim.track;
  const HALF = 2.3, CURB = 0.2, CURB_H = 0.3, THICK = 0.4;
  const rnd = rng(21);
  const deckTex = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#5d6166'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 60000, rnd, 0.04, 0.18, 2, '150,155,160');
    speckle(g, w, h, 40000, rnd, 0.04, 0.2, 2, '25,26,28');
    // anti-slip grit stripes across
    for (let y = 0; y < h; y += 16) { g.fillStyle = `rgba(40,42,45,${0.12 + rnd() * 0.08})`; g.fillRect(0, y, w, 7); }
    // plate seams + bolts (two plates per 6 m)
    g.fillStyle = 'rgba(15,15,16,0.9)';
    for (const y of [0, h / 2]) { g.fillRect(0, y, w, 4); for (let x = 12; x < w; x += 42) { g.fillStyle = 'rgba(190,195,200,0.5)'; g.fillRect(x, y + 9, 5, 5); g.fillRect(x, y - 10, 5, 5); g.fillStyle = 'rgba(15,15,16,0.9)'; } }
    g.fillRect(w / 2 - 2, 0, 4, h);
    // rubber laid down by the wheels (z = +-0.84)
    for (const z of [-0.84, 0.84]) {
      const x = (z + HALF) / (2 * HALF) * w, bw = 0.34 / (2 * HALF) * w;
      const gr = g.createLinearGradient(x - bw, 0, x + bw, 0);
      gr.addColorStop(0, 'rgba(8,8,8,0)'); gr.addColorStop(0.5, 'rgba(8,8,8,0.55)'); gr.addColorStop(1, 'rgba(8,8,8,0)');
      g.fillStyle = gr; g.fillRect(x - bw, 0, bw * 2, h);
    }
    // safety edge stripes
    g.fillStyle = 'rgba(225,180,40,0.85)'; g.fillRect(6, 0, 14, h); g.fillRect(w - 20, 0, 14, h);
  });
  deckTex.wrapT = THREE.RepeatWrapping; deckTex.anisotropy = maxAniso;
  const deckMat = new THREE.MeshStandardMaterial({ map: deckTex, metalness: 0.55, roughness: 0.55, envMapIntensity: 0.6 });
  const steelMat = new THREE.MeshStandardMaterial({ color: col(0.16, 0.17, 0.19), metalness: 0.6, roughness: 0.48, envMapIntensity: 0.7 });

  // sweep the deck cross-section along the track
  const s0 = P.S_ARC0 - 0.01, s1 = P.S_ARC1 + P.LIP, N = 160;
  const segs = [
    { a: [0, -HALF], b: [0, HALF], n: [1, 0], mat: 0 },
    { a: [0, HALF], b: [CURB_H, HALF], n: [0, -1], mat: 1 },
    { a: [CURB_H, HALF], b: [CURB_H, HALF + CURB], n: [1, 0], mat: 1 },
    { a: [CURB_H, HALF + CURB], b: [-THICK, HALF + CURB], n: [0, 1], mat: 1 },
    { a: [-THICK, HALF + CURB], b: [-THICK, -HALF - CURB], n: [-1, 0], mat: 1 },
    { a: [-THICK, -HALF - CURB], b: [CURB_H, -HALF - CURB], n: [0, -1], mat: 1 },
    { a: [CURB_H, -HALF - CURB], b: [CURB_H, -HALF], n: [1, 0], mat: 1 },
    { a: [CURB_H, -HALF], b: [0, -HALF], n: [0, 1], mat: 1 },
  ];
  const pos = [], nor = [], uv = [], groups = [[], []];
  const frame = (s) => { const t = track(s); return { x: t.x, y: t.y, nx: -t.ty, ny: t.tx, s }; };
  // the lip is defined with s beyond S_ARC1 (track() handles it); normal for lip = (0,-1)
  const samples = [];
  for (let i = 0; i <= N; i++) samples.push(frame(s0 + (s1 - s0) * i / N));
  const pt = (f, o, z) => [f.x + f.nx * (o + 0.015), f.y + f.ny * (o + 0.015), z]; // +1.5 cm: no z-fight with the pad
  const nrm = (f, n) => [f.nx * n[0], f.ny * n[0], n[1]];
  const tri = [];
  for (const sg of segs) {
    for (let i = 0; i < N; i++) {
      const f0 = samples[i], f1 = samples[i + 1];
      const p00 = pt(f0, sg.a[0], sg.a[1]), p01 = pt(f0, sg.b[0], sg.b[1]), p10 = pt(f1, sg.a[0], sg.a[1]), p11 = pt(f1, sg.b[0], sg.b[1]);
      const n0 = nrm(f0, sg.n), n1 = nrm(f1, sg.n);
      const u0 = (sg.a[1] + HALF) / (2 * HALF), u1 = (sg.b[1] + HALF) / (2 * HALF), v0 = f0.s / 6, v1 = f1.s / 6;
      let quad = [[p00, n0, [u0, v0]], [p01, n0, [u1, v0]], [p10, n1, [u0, v1]], [p01, n0, [u1, v0]], [p11, n1, [u1, v1]], [p10, n1, [u0, v1]]];
      // fix winding so the face normal agrees with the intended normal
      const e1 = [p01[0] - p00[0], p01[1] - p00[1], p01[2] - p00[2]], e2 = [p10[0] - p00[0], p10[1] - p00[1], p10[2] - p00[2]];
      const cx = e1[1] * e2[2] - e1[2] * e2[1], cy = e1[2] * e2[0] - e1[0] * e2[2], cz = e1[0] * e2[1] - e1[1] * e2[0];
      if (cx * n0[0] + cy * n0[1] + cz * n0[2] < 0) quad = [quad[0], quad[2], quad[1], quad[3], quad[5], quad[4]];
      groups[sg.mat].push(...quad);
    }
  }
  for (const gi of [0, 1]) for (const [p, n, u] of groups[gi]) { pos.push(...p); nor.push(...n); uv.push(...u); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.addGroup(0, groups[0].length, 0); geo.addGroup(groups[0].length, groups[1].length, 1);
  geo.computeBoundingSphere();
  const deck = new THREE.Mesh(geo, [deckMat, steelMat]);
  deck.castShadow = true; deck.receiveShadow = true;
  scene.add(deck);
  // end cap of the lip
  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.08, THICK + CURB_H, 2 * (HALF + CURB)), steelMat);
  cap.position.set(-P.LIP - 0.04, 2 * P.R + (THICK - CURB_H) / 2 - 0.0, 0); cap.castShadow = true; scene.add(cap);

  // ---- truss structure ----
  const beams = makeBeamSet(steelMat);
  const TX0 = 14.1, TX1 = 15.5, TOP = 27.6;
  for (const zc of [-3.3, 3.3]) {
    const zs = [zc - 0.7, zc + 0.7];
    const corners = [[TX0, zs[0]], [TX1, zs[0]], [TX1, zs[1]], [TX0, zs[1]]];
    for (const [x, z] of corners) beams.add([x, 0, z], [x, TOP, z], 0.22);
    const levels = 12, dy = TOP / levels;
    for (let k = 0; k <= levels; k++) {
      const y = k * dy;
      for (let c = 0; c < 4; c++) { const a = corners[c], b = corners[(c + 1) % 4]; beams.add([a[0], y, a[1]], [b[0], y, b[1]], 0.12); }
      if (k < levels) for (let c = 0; c < 4; c++) {
        const a = corners[c], b = corners[(c + 1) % 4];
        if (k % 2) beams.add([a[0], y, a[1]], [b[0], y + dy, b[1]], 0.08); else beams.add([b[0], y, b[1]], [a[0], y + dy, a[1]], 0.08);
      }
    }
    const foot = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.7, 2.6), new THREE.MeshStandardMaterial({ color: col(0.42, 0.41, 0.39), roughness: 0.95 }));
    foot.position.set((TX0 + TX1) / 2, 0.3, zc); foot.receiveShadow = foot.castShadow = true; scene.add(foot);
  }
  // ties between the two towers
  for (let k = 1; k <= 6; k++) { const y = k * 4.6; beams.add([TX1, y, -2.6], [TX1, y, 2.6], 0.16); beams.add([TX1, y - 2.3, -2.6], [TX1, y, 2.6], 0.08); }
  // radial struts from towers to the back of the deck
  const back = (th, z) => [(P.R + THICK) * Math.sin(th), P.R - (P.R + THICK) * Math.cos(th), z];
  for (const deg of [62, 80, 98, 116, 134, 152]) {
    const th = deg * Math.PI / 180;
    for (const z of [-2.0, 2.0]) { const b = back(th, z); beams.add([TX0, b[1], z * 1.3], b, 0.26); beams.add([TX0, b[1] - 2.2, z * 1.3], b, 0.12); }
  }
  // ground posts under the lower arc
  for (const deg of [16, 28, 40, 52]) {
    const th = deg * Math.PI / 180;
    for (const z of [-1.9, 1.9]) { const b = back(th, z); beams.add([b[0] + 0.3, 0, z], b, 0.3); }
  }
  // top cantilever trusses with hangers to the inverted lip
  const yb = 2 * P.R + THICK + 1.1, yt = yb + 2.2, xs = [], XA = TX1, XB = -P.LIP - 0.8;
  for (let x = XA; x >= XB - 0.01; x -= (XA - XB) / 10) xs.push(x);
  for (const z of [-2.1, 2.1]) {
    beams.add([XA, yb, z], [XB, yb, z], 0.3); beams.add([XA, yt, z], [XB, yt, z], 0.3);
    xs.forEach((x, i) => { beams.add([x, yb, z], [x, yt, z], 0.16); if (i < xs.length - 1) beams.add([x, i % 2 ? yb : yt, z], [xs[i + 1], i % 2 ? yt : yb, z], 0.12); });
  }
  xs.forEach((x) => { beams.add([x, yb, -2.1], [x, yb, 2.1], 0.14); beams.add([x, yt, -2.1], [x, yt, 2.1], 0.12); });
  // hangers: from the bottom chord to the deck back (lip and upper arc)
  for (const x of [-P.LIP + 0.3, -4.6, -2.6, -0.6]) for (const z of [-2.0, 2.0]) beams.add([x, yb, z * 1.05], [x, 2 * P.R + THICK, z], 0.16);
  for (const deg of [160, 170]) { const th = deg * Math.PI / 180; for (const z of [-2.0, 2.0]) { const b = back(th, z); beams.add([b[0], yb, z * 1.05], b, 0.16); } }
  const truss = beams.build(scene);

  // LED markers on the curb tops + red end markers + aviation beacons
  const ledGeo = new THREE.BoxGeometry(0.1, 0.05, 0.08);
  const ledMat = new THREE.MeshBasicMaterial({ color: col(0.75, 0.85, 1.0, 900) });
  const leds = [];
  for (let s = s0 + 0.6; s < s1; s += 1.4) for (const z of [-(HALF + CURB / 2), HALF + CURB / 2]) leds.push([s, z]);
  const ledIM = new THREE.InstancedMesh(ledGeo, ledMat, leds.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
  leds.forEach(([s, z], i) => {
    const f = frame(s), p = pt(f, CURB_H + 0.025, z);
    q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.atan2(f.ny, f.nx) - Math.PI / 2);
    m4.compose(new THREE.Vector3(p[0], p[1], p[2]), q, new THREE.Vector3(1, 1, 1)); ledIM.setMatrixAt(i, m4);
  });
  ledIM.instanceMatrix.needsUpdate = true; ledIM.computeBoundingSphere(); scene.add(ledIM);
  const beacons = [];
  const bMat = new THREE.MeshBasicMaterial({ color: col(1, 0.04, 0.02, 3500) });
  for (const p of [[(TX0 + TX1) / 2, TOP + 0.35, -3.3], [(TX0 + TX1) / 2, TOP + 0.35, 3.3], [XB, yt + 0.3, 0], [-P.LIP - 0.1, 2 * P.R - 0.05, -2.45], [-P.LIP - 0.1, 2 * P.R - 0.05, 2.45]]) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), bMat.clone()); b.position.set(p[0], p[1], p[2]); scene.add(b); beacons.push(b);
  }
  return { deck, truss, cap, beacons, occluders: [deck, truss, cap] };
}

// ---- mobile LED light towers with real spotlights ----
function buildFloodlights(scene) {
  const defs = [
    { pos: [-40, 18, -28], aim: [1, 9, 0], cd: 9.0e5, ang: 26, shadow: true },
    { pos: [31, 16, -25], aim: [-1, 10, 0], cd: 6.0e5, ang: 28, shadow: false },
    { pos: [-26, 21, 42], aim: [-3, 7, 0], cd: 1.25e6, ang: 24, shadow: true },
    { pos: [29, 14, 36], aim: [4, 6, 0], cd: 8.5e5, ang: 26, shadow: false },
  ];
  const housing = new THREE.MeshStandardMaterial({ color: col(0.12, 0.12, 0.13), metalness: 0.5, roughness: 0.5 });
  const mastMat = new THREE.MeshStandardMaterial({ color: col(0.5, 0.5, 0.48), metalness: 0.6, roughness: 0.45 });
  const out = [];
  for (const d of defs) {
    const P = new THREE.Vector3().fromArray(d.pos), A = new THREE.Vector3().fromArray(d.aim);
    const dir = A.clone().sub(P).normalize();
    // trailer + mast
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.3, 4.0), new THREE.MeshStandardMaterial({ color: col(0.55, 0.48, 0.2), roughness: 0.7, metalness: 0.3 }));
    base.position.set(P.x, 0.9, P.z); base.castShadow = true; scene.add(base);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, P.y - 1.2, 10), mastMat);
    mast.position.set(P.x, (P.y + 1.2) / 2 - 0.6, P.z); mast.castShadow = true; scene.add(mast);
    // lamp head array: 2 x 3 LED panels
    const head = new THREE.Group(); head.position.copy(P); head.lookAt(A); scene.add(head);
    const faceMat = new THREE.MeshBasicMaterial({ color: col(1, 0.97, 0.92, 14000) });
    const backMat = housing;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
      const x = (i - 1) * 0.78, y = (j - 0.5) * 0.56;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.5, 0.22), backMat); box.position.set(x, y, -0.12); head.add(box);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.38), faceMat); face.position.set(x, y, 0.005); head.add(face);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 0.1), mastMat); bar.position.set(0, -0.36, -0.2); head.add(bar);

    const L = new THREE.SpotLight(col(1, 0.97, 0.93), d.cd, 0, d.ang * Math.PI / 180, 0.45, 2);
    L.position.copy(P); L.target.position.copy(A); scene.add(L); scene.add(L.target);
    if (d.shadow) {
      L.castShadow = true; L.shadow.mapSize.set(2048, 2048); L.shadow.camera.near = 8; L.shadow.camera.far = 140;
      L.shadow.bias = -0.00015; L.shadow.normalBias = 0.03; L.shadow.radius = 3;
    }
    out.push({ light: L, pos: P, dir, aim: A, cd: d.cd, angle: d.ang * Math.PI / 180, head });
  }
  return out;
}

// ---- floodlight beams (volumetric shells) ----
function buildBeams(scene, floods) {
  const beams = [];
  for (const f of floods) {
    const len = 70, rad = Math.tan(f.angle * 0.92) * len;
    const g = new THREE.ConeGeometry(rad, len, 64, 1, true);
    g.translate(0, -len / 2, 0);  // apex at origin, opening toward -Y
    const m = new THREE.ShaderMaterial({
      uniforms: { uApex: { value: f.pos.clone() }, uDir: { value: f.dir.clone() }, uLen: { value: len }, uCol: { value: col(1, 0.97, 0.93, 0.3 / EXPO) }, uTime: { value: 0 } },
      vertexShader: SH.beamVert, fragmentShader: SH.beamFrag,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.copy(f.pos);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), f.dir);
    mesh.renderOrder = 5; mesh.frustumCulled = false;
    scene.add(mesh); beams.push(mesh);
  }
  return beams;
}

// ---- distant SpaceX test site: dark structures + out-of-focus lights ----
function buildBackground(scene) {
  const rnd = rng(99);
  const dark = new THREE.MeshStandardMaterial({ color: col(0.05, 0.05, 0.055), roughness: 0.9, metalness: 0.2 });
  const lights = []; // [x,y,z, r,g,b, blink]
  const LED = [1, 0.95, 0.88], NA = [1, 0.55, 0.2], RED = [1, 0.03, 0.02];
  const addL = (x, y, z, c, k, blink = -1) => lights.push([x, y, z, c[0] * k, c[1] * k, c[2] * k, blink]);
  const stands = [[-260, 420, 58, 10], [-120, 650, 42, 14], [60, 480, 70, 9], [210, 760, 36, 18], [390, 560, 50, 12], [-430, 820, 30, 16], [520, 900, 64, 10]];
  for (const [x, z, h, w] of stands) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), dark); t.position.set(x, h / 2, z); scene.add(t);
    const top = new THREE.Mesh(new THREE.BoxGeometry(w * 1.6, 2, w * 1.6), dark); top.position.set(x, h + 1, z); scene.add(top);
    for (let y = 4; y < h; y += 6 + rnd() * 4) { addL(x - w / 2 - 0.5, y, z - w / 2, LED, 900 + rnd() * 900); addL(x + w / 2 + 0.5, y, z - w / 2, LED, 700 + rnd() * 900); }
    addL(x, h + 2.5, z, RED, 2600, rnd());
    addL(x - w, 6, z - w, NA, 1400); addL(x + w, 6, z - w, NA, 1400);
  }
  // tank farm: horizontal cylinders with sodium lights
  for (let i = 0; i < 9; i++) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 22, 18), dark); c.rotation.z = Math.PI / 2;
    c.position.set(-60 + i * 9, 3.4, 330 + (i % 3) * 9); scene.add(c);
    addL(-60 + i * 9, 8.5, 324, NA, 700 + rnd() * 500);
  }
  // perimeter road lights / gantries
  for (let i = 0; i < 46; i++) addL(-700 + i * 32 + rnd() * 8, 9, 260 + rnd() * 30, i % 3 ? NA : LED, 500 + rnd() * 600);
  for (let i = 0; i < 70; i++) addL(-1200 + rnd() * 2400, 2 + rnd() * 12, 950 + rnd() * 600, rnd() > 0.6 ? LED : NA, 300 + rnd() * 500);
  // far tree line silhouette
  const trees = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: col(0.0008, 0.0009, 0.001, 1) }), 260);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 260; i++) {
    const w = 14 + rnd() * 30, h = 6 + rnd() * 12, x = -2200 + i * 17 + rnd() * 10;
    m4.compose(new THREE.Vector3(x, h / 2, 1700 + rnd() * 120), new THREE.Quaternion(), new THREE.Vector3(w, h, 10)); trees.setMatrixAt(i, m4);
  }
  trees.instanceMatrix.needsUpdate = true; trees.computeBoundingSphere(); scene.add(trees);

  // bokeh instanced quads
  const g = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(2, 2);
  g.setIndex(quad.index); g.setAttribute('position', quad.getAttribute('position'));
  const ip = new Float32Array(lights.length * 3), ic = new Float32Array(lights.length * 4);
  lights.forEach((l, i) => { ip.set([l[0], l[1], l[2]], i * 3); ic.set([l[3], l[4], l[5], l[6]], i * 4); });
  g.setAttribute('iPos', new THREE.InstancedBufferAttribute(ip, 3));
  g.setAttribute('iCol', new THREE.InstancedBufferAttribute(ic, 4));
  g.instanceCount = lights.length;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uFocusDist: { value: 150 }, uFocal: { value: 300 }, uFNum: { value: 2.8 }, uFilmH: { value: 20.25 }, uViewH: { value: 1080 }, uTime: { value: 0 }, uFogD: { value: 0.0011 } },
    vertexShader: SH.bokehVert, fragmentShader: SH.bokehFrag,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const bokeh = new THREE.Mesh(g, mat); bokeh.frustumCulled = false; bokeh.renderOrder = 2;
  scene.add(bokeh);
  return { bokeh };
}
