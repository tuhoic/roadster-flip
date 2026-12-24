// ---------- cold-gas plumes (CPU-simulated, GPU-lit instanced quads) ----------
function buildPuffTexture() {
  const rnd = rng(5);
  const t = canvasTex(256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    for (let c = 0; c < 4; c++) {
      const ox = (c % 2) * 128, oy = Math.floor(c / 2) * 128;
      g.save(); g.beginPath(); g.rect(ox, oy, 128, 128); g.clip();
      for (let i = 0; i < 26; i++) {
        const a = rnd() * Math.PI * 2, r = Math.pow(rnd(), 0.7) * 30, x = ox + 64 + Math.cos(a) * r, y = oy + 64 + Math.sin(a) * r, s = 16 + rnd() * 30;
        const gr = g.createRadialGradient(x, y, 0, x, y, s);
        gr.addColorStop(0, `rgba(255,255,255,${0.18 + rnd() * 0.16})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(x - s, y - s, s * 2, s * 2);
      }
      // keep everything inside a soft circle so quads never show edges
      g.globalCompositeOperation = 'destination-in';
      const m = g.createRadialGradient(ox + 64, oy + 64, 8, ox + 64, oy + 64, 62);
      m.addColorStop(0, 'rgba(255,255,255,1)'); m.addColorStop(0.7, 'rgba(255,255,255,0.75)'); m.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = m; g.fillRect(ox, oy, 128, 128);
      g.globalCompositeOperation = 'source-over';
      g.restore();
    }
  }, false);
  return t;
}

function buildGas(scene) {
  const MAX = 10000;
  const S = {
    MAX, head: 0,
    pos: new Float32Array(MAX * 3), vel: new Float32Array(MAX * 3),
    age: new Float32Array(MAX).fill(1e9), life: new Float32Array(MAX).fill(1),
    s0: new Float32Array(MAX), grow: new Float32Array(MAX), a0: new Float32Array(MAX),
    type: new Uint8Array(MAX), seed: new Float32Array(MAX), rot: new Float32Array(MAX), rotV: new Float32Array(MAX),
    carry: new Float32Array(32), rnd: rng(1234),
  };
  const g = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  g.setIndex(quad.index); g.setAttribute('position', quad.getAttribute('position'));
  S.iPos = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3); S.iPos.setUsage(THREE.DynamicDrawUsage);
  S.iData = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); S.iData.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('iPos', S.iPos); g.setAttribute('iData', S.iData);
  g.instanceCount = MAX;
  const V3 = () => new THREE.Vector3();
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uLPos: { value: [V3(), V3(), V3(), V3(), V3()] }, uLDir: { value: [V3(), V3(), V3(), V3(), V3()] },
      uLCol: { value: [V3(), V3(), V3(), V3(), V3()] }, uLCone: { value: [0, 1, 2, 3, 4].map(() => new THREE.Vector2(0.9, 0.95)) },
      uAmb: { value: new THREE.Vector3(0.55, 0.65, 0.9).multiplyScalar(18) }, uGain: { value: 2.6 }, tPuff: { value: buildPuffTexture() },
    },
    vertexShader: SH.gasVert, fragmentShader: SH.gasFrag,
    transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 10;
  scene.add(mesh);
  S.mesh = mesh; S.mat = mat;
  return S;
}

function gasSetLights(S, floods, car) {
  const u = S.mat.uniforms;
  floods.forEach((f, i) => {
    u.uLPos.value[i].copy(f.pos); u.uLDir.value[i].copy(f.dir);
    u.uLCol.value[i].set(1, 0.97, 0.93).multiplyScalar(f.cd);
    u.uLCone.value[i].set(Math.cos(f.angle), Math.cos(f.angle * 0.55));
  });
  const h = car.head, hp = new THREE.Vector3(), ht = new THREE.Vector3();
  h.getWorldPosition(hp); h.target.getWorldPosition(ht);
  u.uLPos.value[4].copy(hp); u.uLDir.value[4].copy(ht.sub(hp).normalize());
  u.uLCol.value[4].set(0.9, 0.95, 1.0).multiplyScalar(h.intensity);
  u.uLCone.value[4].set(Math.cos(h.angle), Math.cos(h.angle * 0.5));
}

function gasClear(S) { S.age.fill(1e9); S.carry.fill(0); }

function gasSpawn(S, p, v, s0, grow, life, a0, type) {
  const i = S.head; S.head = (S.head + 1) % S.MAX;
  S.pos.set(p, i * 3); S.vel.set(v, i * 3);
  S.age[i] = 0; S.life[i] = life; S.s0[i] = s0; S.grow[i] = grow; S.a0[i] = a0; S.type[i] = type;
  S.seed[i] = S.rnd(); S.rot[i] = S.rnd() * 6.283; S.rotV[i] = (S.rnd() - 0.5) * 1.2;
}

const _gv = { p: null, d: null, q: null, m: null };
function gasEmit(S, car, f, tl, dt) {
  if (!_gv.p) { _gv.p = new THREE.Vector3(); _gv.d = new THREE.Vector3(); _gv.q = new THREE.Quaternion(); _gv.m = new THREE.Matrix4(); }
  const F = tl.F, rnd = S.rnd;
  const vel = [f[F.VEL], f[F.VEL + 1], f[F.VEL + 2]];
  car.root.updateMatrixWorld();
  const mw = car.root.matrixWorld, q = car.root.quaternion;
  tl.NOZ.forEach((n, i) => {
    const thr = f[F.THR + i];
    if (thr < 0.02) { S.carry[i] = 0; return; }
    const rate = 1500 * thr;
    S.carry[i] += rate * dt;
    let k = Math.floor(S.carry[i]); S.carry[i] -= k;
    if (k === 0) return;
    _gv.p.fromArray(n.p).applyMatrix4(mw);
    _gv.d.fromArray(n.d).applyQuaternion(q);
    const sp0 = 46 * Math.sqrt(thr);
    while (k-- > 0) {
      const sub = rnd() * dt, sp = sp0 * (0.82 + rnd() * 0.3);
      // random direction inside a ~6 deg cone
      let dx = _gv.d.x + (rnd() - 0.5) * 0.2, dy = _gv.d.y + (rnd() - 0.5) * 0.2, dz = _gv.d.z + (rnd() - 0.5) * 0.2;
      const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      const travel = sp * sub * (1 - 3 * sub);
      gasSpawn(S,
        [_gv.p.x + dx * travel - vel[0] * sub, _gv.p.y + dy * travel - vel[1] * sub, _gv.p.z + dz * travel - vel[2] * sub],
        [vel[0] + dx * sp, vel[1] + dy * sp, vel[2] + dz * sp],
        0.09 + rnd() * 0.07, 1.5 + rnd() * 1.0, 0.8 + rnd() * 0.9, 0.42 * (0.45 + 0.55 * thr), 0);
    }
  });
  // suction-fan exhaust: dust blown out of the rear diffuser while the fans are loaded
  const fan = f[F.FAN];
  if (fan > 0.15 && f[F.PHASE] <= 3) {
    S.carry[31] += 140 * fan * dt;
    let k = Math.floor(S.carry[31]); S.carry[31] -= k;
    const back = _gv.d.set(-1, 0, 0).applyQuaternion(q).clone();
    while (k-- > 0) {
      _gv.p.set(-2.25, 0.12, (rnd() - 0.5) * 1.2).applyMatrix4(mw);
      const sp = 9 + rnd() * 6;
      gasSpawn(S, [_gv.p.x, _gv.p.y, _gv.p.z], [vel[0] * 0.6 + back.x * sp + (rnd() - 0.5) * 3, vel[1] * 0.6 + back.y * sp + (rnd() - 0.5) * 2, vel[2] + (rnd() - 0.5) * 3],
        0.3 + rnd() * 0.3, 1.4 + rnd(), 0.8 + rnd() * 0.8, 0.05, 2);
    }
  }
}

function gasUpdate(S, dt, carGround) {
  const { pos, vel, age, life, s0, grow, a0, type, seed, rot, rotV, rnd } = S;
  const ip = S.iPos.array, id = S.iData.array;
  for (let i = 0; i < S.MAX; i++) {
    const o = i * 3, o4 = i * 4;
    if (age[i] > life[i]) { id[o4] = 0; continue; }
    age[i] += dt;
    const t = type[i];
    const drag = t === 0 ? 6.0 : t === 1 ? 1.5 : 2.2;
    const e = Math.exp(-drag * dt);
    vel[o] *= e; vel[o + 1] *= e; vel[o + 2] *= e;
    const turb = (t === 0 ? 2.5 : 4.5) * Math.min(1, age[i] * 2);
    vel[o] += (rnd() - 0.5) * turb * dt * 6; vel[o + 1] += (rnd() - 0.5) * turb * dt * 4; vel[o + 2] += (rnd() - 0.5) * turb * dt * 6;
    if (t !== 2) vel[o + 1] -= (age[i] > 0.25 ? 0.9 : 0) * dt; // cold, dense, saturated air sinks slowly
    pos[o] += vel[o] * dt; pos[o + 1] += vel[o + 1] * dt; pos[o + 2] += vel[o + 2] * dt;
    // ground impingement: vertical momentum turns into a radial wall jet
    if (pos[o + 1] < 0.06 && vel[o + 1] < 0) {
      const vy = -vel[o + 1];
      let rx = pos[o] - carGround[0], rz = pos[o + 2] - carGround[1]; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
      const vs = vy * (0.75 + rnd() * 0.3) + Math.hypot(vel[o], vel[o + 2]) * 0.4;
      vel[o] = rx * vs + (rnd() - 0.5) * vs * 0.5; vel[o + 2] = rz * vs + (rnd() - 0.5) * vs * 0.5; vel[o + 1] = vy * 0.1;
      pos[o + 1] = 0.06;
      if (t === 0) { type[i] = 1; life[i] = age[i] + 1.8 + rnd() * 2.2; grow[i] *= 1.5; a0[i] *= 0.9; }
    }
    if (pos[o + 1] < 0.06) pos[o + 1] = 0.06;
    const a = age[i], L = life[i];
    let size = s0[i] + grow[i] * a * (type[i] === 1 ? 1.0 : 1.0 - Math.min(0.4, a * 0.25));
    const fade = Math.min(1, a / 0.04) * (1 - smoothstepJS(0.5, 1.0, a / L));
    const thin = Math.pow(Math.min(1, 0.3 / size), 0.55);
    rot[i] += rotV[i] * dt;
    ip[o] = pos[o]; ip[o + 1] = Math.max(pos[o + 1], size * 0.42); ip[o + 2] = pos[o + 2];
    id[o4] = size; id[o4 + 1] = a0[i] * fade * thin; id[o4 + 2] = rot[i]; id[o4 + 3] = type[i] + seed[i] * 0.999;
  }
  S.iPos.needsUpdate = true; S.iData.needsUpdate = true;
}
function smoothstepJS(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

// ---------- post: HDR -> bloom chain -> composite ----------
function buildPost(renderer) {
  const qs = new THREE.Scene(), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; qs.add(quad);
  const mk = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: SH.quadVert, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
  const bright = mk(SH.brightFrag, { tSrc: { value: null }, uExposure: { value: EXPO }, uThreshold: { value: 0.9 }, uTexel: { value: new THREE.Vector2() } });
  const blur = mk(SH.blurFrag, { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } });
  const comp = mk(SH.compositeFrag, {
    tScene: { value: null }, tB1: { value: null }, tB2: { value: null }, tB3: { value: null }, tB4: { value: null },
    uExposure: { value: EXPO }, uBloom: { value: 0.9 }, uTime: { value: 0 }, uCA: { value: 0.0035 }, uGrain: { value: 0.028 }, uVig: { value: 0.55 },
    uFlash: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) },
  });
  const opt = { type: THREE.HalfFloatType, depthBuffer: false };
  let rtScene = null; const L = [];
  for (let i = 0; i < 4; i++) L.push({ a: new THREE.WebGLRenderTarget(1, 1, opt), b: new THREE.WebGLRenderTarget(1, 1, opt) });
  function resize(w, h) {
    if (rtScene) rtScene.dispose();
    rtScene = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    let lw = w, lh = h;
    for (const l of L) { lw = Math.max(1, lw >> 1); lh = Math.max(1, lh >> 1); l.a.setSize(lw, lh); l.b.setSize(lw, lh); l.w = lw; l.h = lh; }
    comp.uniforms.uRes.value.set(w, h);
    bright.uniforms.uTexel.value.set(1 / w, 1 / h);
  }
  function pass(mat, target) { quad.material = mat; renderer.setRenderTarget(target); renderer.render(qs, qc); }
  function render(scene, camera, time, flash) {
    renderer.setRenderTarget(rtScene); renderer.render(scene, camera);
    bright.uniforms.tSrc.value = rtScene.texture; pass(bright, L[0].a);
    for (let i = 0; i < L.length; i++) {
      const l = L[i];
      blur.uniforms.tSrc.value = i === 0 ? l.a.texture : L[i - 1].a.texture; blur.uniforms.uDir.value.set(1 / l.w, 0); pass(blur, l.b);
      blur.uniforms.tSrc.value = l.b.texture; blur.uniforms.uDir.value.set(0, 1 / l.h); pass(blur, l.a);
    }
    const u = comp.uniforms;
    u.tScene.value = rtScene.texture; u.tB1.value = L[0].a.texture; u.tB2.value = L[1].a.texture; u.tB3.value = L[2].a.texture; u.tB4.value = L[3].a.texture;
    u.uTime.value = time; u.uFlash.value = flash || 0;
    pass(comp, null);
  }
  return { resize, render, comp, bright };
}
