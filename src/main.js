// ---------- main ----------
function startApp() {
  const tl = RoadsterSim.buildTimeline();
  const F = tl.F, ev = tl.ev, CAMP = tl.P.CAM;
  const stage = document.getElementById('stage');
  const canvas = document.getElementById('gl');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  scene.environment = buildEnvironment(renderer);
  scene.fog = new THREE.FogExp2(col(2.4, 1.8, 1.45), 0.0011);
  scene.add(new THREE.HemisphereLight(col(0.45, 0.55, 0.85), col(0.3, 0.24, 0.18), 9));

  buildSky(scene);
  buildGround(scene, maxAniso);
  const ramp = buildRamp(scene, maxAniso);
  const floods = buildFloodlights(scene);
  const beams = buildBeams(scene, floods);
  const bg = buildBackground(scene);
  const car = buildCar(scene);
  const gas = buildGas(scene);
  const post = buildPost(renderer);

  const camera = new THREE.PerspectiveCamera(8, 16 / 9, 0.5, 9000);
  camera.filmGauge = 36;
  const hud = buildHUD(document.getElementById('hud'), document.getElementById('flare'), floods.length);
  const occluders = ramp.occluders.concat(car.meshes);

  // ---- sizing ----
  let W = 1, Hh = 1, PR = 1;
  function resize() {
    W = stage.clientWidth; Hh = stage.clientHeight;
    PR = Math.min(window.devicePixelRatio || 1, W * Hh > 2.2e6 ? 1.25 : 1.6);
    renderer.setPixelRatio(PR); renderer.setSize(W, Hh, false);
    camera.aspect = W / Hh; camera.updateProjectionMatrix();
    post.resize(Math.round(W * PR), Math.round(Hh * PR));
    hudResize(hud, W, Hh);
  }
  window.addEventListener('resize', resize); resize();

  // ---- timeline sampling ----
  const cur = new Float32Array(tl.STRIDE);
  function sample(t) {
    const x = Math.min(Math.max(t, 0), tl.duration) * tl.hz, i0 = Math.min(tl.n - 2, Math.floor(x)), u = x - i0;
    const a = i0 * tl.STRIDE, b = a + tl.STRIDE, d = tl.data;
    for (let k = 0; k < tl.STRIDE; k++) cur[k] = d[a + k] + (d[b + k] - d[a + k]) * u;
    let dot = 0; for (let k = 0; k < 4; k++) dot += d[a + F.Q + k] * d[b + F.Q + k];
    if (dot < 0) for (let k = 0; k < 4; k++) cur[F.Q + k] = d[a + F.Q + k] - (d[b + F.Q + k] + d[a + F.Q + k]) * u;
    cur[F.PHASE] = d[(u < 0.5 ? a : b) + F.PHASE];
    return cur;
  }

  // ---- handheld telephoto operator: precomputed aim + deterministic hand shake ----
  const deg = Math.PI / 180, tgt = new THREE.Vector3();
  const sh = (t, a, fr, ph) => a * Math.sin(2 * Math.PI * fr * t + ph);
  const flinch = (t, t0, a) => { const x = t - t0; return x > 0 && x < 1.6 ? a * Math.exp(-x * 3.2) * Math.sin(x * 21) : 0; };
  let focal = 300;
  function updateCamera(f, t) {
    const vfov = f[F.CAM + 2];
    const zoomK = Math.min(1.5, Math.max(0.55, 5 * deg / vfov));
    let dy = (sh(t, 0.085, 0.31, 1.3) + sh(t, 0.05, 0.77, 0.2) + sh(t, 0.026, 1.9, 2.2) + sh(t, 0.011, 4.3, 0.7) + sh(t, 0.004, 9.1, 1.9)) * deg * zoomK;
    let dp = (sh(t, 0.07, 0.27, 0.4) + sh(t, 0.045, 0.93, 2.9) + sh(t, 0.022, 2.3, 1.1) + sh(t, 0.009, 5.2, 0.3) + sh(t, 0.004, 11.3, 2.6)) * deg * zoomK;
    dp += (flinch(t, ev.tDetach, 0.12) + flinch(t, ev.tContact, 0.2)) * deg;
    dy += flinch(t, ev.tContact + 0.04, 0.08) * deg;
    camera.position.set(CAMP[0] + sh(t, 0.025, 0.21, 0), CAMP[1] + sh(t, 0.02, 0.26, 1), CAMP[2] + sh(t, 0.02, 0.17, 2));
    const Y = f[F.CAM] + dy, Pp = f[F.CAM + 1] + dp;
    tgt.set(camera.position.x + Math.sin(Y) * Math.cos(Pp), camera.position.y + Math.sin(Pp), camera.position.z + Math.cos(Y) * Math.cos(Pp));
    camera.fov = vfov / deg;
    camera.updateProjectionMatrix();
    camera.lookAt(tgt);
    camera.rotateZ((sh(t, 0.22, 0.13, 0.5) + sh(t, 0.08, 0.6, 1.7)) * deg);
    camera.updateMatrixWorld();
    const filmH = 36 / Math.max(camera.aspect, 1);
    focal = (filmH / 2) / Math.tan(vfov / 2);
  }

  // ---- flares (SVG) driven by projected lamp heads, with ray occlusion ----
  const rc = new THREE.Raycaster(), vtmp = new THREE.Vector3(), camFwd = new THREE.Vector3(), toCam = new THREE.Vector3();
  const flareVis = floods.map(() => 0);
  function updateFlares(dt) {
    camera.getWorldDirection(camFwd);
    floods.forEach((fl, i) => {
      const lp = fl.pos;
      toCam.subVectors(camera.position, lp); const dist = toCam.length(); toCam.multiplyScalar(1 / dist);
      const facing = THREE.MathUtils.smoothstep(fl.dir.dot(toCam), Math.cos(fl.angle * 1.7), Math.cos(fl.angle * 0.25));
      vtmp.copy(lp).project(camera);
      const inFront = camFwd.dot(vtmp.clone().set(lp.x - camera.position.x, lp.y - camera.position.y, lp.z - camera.position.z)) > 0;
      const sx = (vtmp.x * 0.5 + 0.5) * W, sy = (-vtmp.y * 0.5 + 0.5) * Hh;
      const edge = Math.max(Math.abs(vtmp.x), Math.abs(vtmp.y));
      let target = 0;
      if (inFront && edge < 1.25 && facing > 0) {
        rc.set(camera.position, toCam.clone().negate()); rc.far = dist - 1.2;
        const hit = rc.intersectObjects(occluders, false).length > 0;
        target = hit ? 0 : facing * (1 - THREE.MathUtils.smoothstep(edge, 0.9, 1.25));
      }
      flareVis[i] += (target - flareVis[i]) * Math.min(1, dt * 14);
      const k = flareVis[i] * Math.min(1, fl.cd / 1.0e6);
      hudFlare(hud, i, sx, sy, k, Math.min(W, Hh) * (0.08 + 0.06 * k));
    });
  }

  // ---- AF tracking box around the car ----
  const bb = car.bboxLocal, corners = [];
  for (const x of [bb[0][0], bb[1][0]]) for (const y of [bb[0][1], bb[1][1]]) for (const z of [bb[0][2], bb[1][2]]) corners.push(new THREE.Vector3(x, y, z));
  let afBox = null;
  function updateAF(dt) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const c of corners) {
      vtmp.copy(c); car.root.localToWorld(vtmp); vtmp.project(camera);
      const sx = (vtmp.x * 0.5 + 0.5) * W, sy = (-vtmp.y * 0.5 + 0.5) * Hh;
      x0 = Math.min(x0, sx); y0 = Math.min(y0, sy); x1 = Math.max(x1, sx); y1 = Math.max(y1, sy);
    }
    const pad = 10, box = [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
    if (!afBox) afBox = box.slice();
    const k = Math.min(1, dt * 9);
    for (let i = 0; i < 4; i++) afBox[i] += (box[i] - afBox[i]) * k;
    return (x1 < 0 || x0 > W || y1 < 0 || y0 > Hh) ? null : afBox;
  }

  // ---- playback state + UI ----
  const ui = {
    play: document.getElementById('bPlay'), restart: document.getElementById('bRestart'), speed: document.getElementById('sSpeed'),
    scrub: document.getElementById('scrub'), hudBtn: document.getElementById('bHud'), time: document.getElementById('tTime'), bar: document.getElementById('ui'),
  };
  let t = 0, playing = true, speed = 1, hudOn = true, last = performance.now(), maxCompress = 0, scrubbing = false;
  const END_HOLD = 1.2;
  ui.scrub.max = tl.duration.toFixed(2);
  const setPlay = (p) => { playing = p; ui.play.textContent = p ? '❚❚' : '▶'; };
  const seek = (x) => { t = Math.max(0, Math.min(tl.duration, x)); gasClear(gas); maxCompress = 0; };
  ui.play.onclick = () => setPlay(!playing);
  ui.restart.onclick = () => { seek(0); setPlay(true); };
  ui.speed.onchange = () => { speed = parseFloat(ui.speed.value); };
  ui.scrub.oninput = () => { scrubbing = true; seek(parseFloat(ui.scrub.value)); };
  ui.scrub.onchange = () => { scrubbing = false; };
  ui.hudBtn.onclick = () => { hudOn = !hudOn; hud.hud.style.display = hudOn ? '' : 'none'; };
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') { setPlay(!playing); e.preventDefault(); }
    else if (e.key === 'r' || e.key === 'R') ui.restart.onclick();
    else if (e.key === 'h' || e.key === 'H') ui.hudBtn.onclick();
    else if (e.key === '1' || e.key === '2' || e.key === '3') { ui.speed.value = ({ 1: '0.25', 2: '0.5', 3: '1' })[e.key]; ui.speed.onchange(); }
  });
  let idle = 0;
  stage.addEventListener('pointermove', () => { idle = 0; ui.bar.classList.add('show'); });

  // ---- frame loop ----
  const camGround = [0, 0];
  const headK = { v: 1 };
  function frame(now) {
    const dtReal = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    idle += dtReal; if (idle > 2.5) ui.bar.classList.remove('show');
    const dt = playing && !scrubbing ? dtReal * speed : 0;
    t += dt;
    if (t > tl.duration + END_HOLD) seek(0);
    const f = sample(Math.min(t, tl.duration));

    poseCar(car, f, tl);
    car.root.updateMatrixWorld(true);
    updateCamera(f, t);

    // lights on the car are on during the run; beacons blink
    const blink = (Math.floor(now / 1000 * 1.1) % 2) === 0;
    for (const b of ramp.beacons) b.visible = blink;
    gasSetLights(gas, floods, car);
    camGround[0] = f[F.CG]; camGround[1] = f[F.CG + 2];
    if (dt > 0) { gasEmit(gas, car, f, tl, dt); gasUpdate(gas, dt, camGround); }
    else if (scrubbing) gasUpdate(gas, 0, camGround);
    for (const b of beams) b.material.uniforms.uTime.value = now / 1000;
    const bu = bg.bokeh.material.uniforms;
    bu.uFocal.value = focal; bu.uFilmH.value = 36 / Math.max(camera.aspect, 1); bu.uViewH.value = Hh * PR; bu.uTime.value = now / 1000;
    bu.uFocusDist.value = camera.position.distanceTo(vtmp.set(f[F.CG], f[F.CG + 1], f[F.CG + 2]));

    post.render(scene, camera, now / 1000, 0);

    updateFlares(dtReal);
    if (f[F.PHASE] === 7) maxCompress = Math.max(maxCompress, f[F.SUSP] - tl.P.DROOP);
    const up = vtmp.set(0, 1, 0).applyQuaternion(car.root.quaternion).y;
    const rt = new THREE.Vector3(0, 0, 1).applyQuaternion(car.root.quaternion).y;
    const thr = []; for (let i = 0; i < tl.NOZ.length; i++) thr.push(f[F.THR + i]);
    if (hudOn) hudUpdate(hud, {
      t, wall: now / 1000, speed: f[F.SPEED], alt: f[F.ALT], g: f[F.G], roll: f[F.ROLL], rollSigned: Math.atan2(-rt, up) / deg,
      fan: f[F.FAN], tank: f[F.TANK], phase: f[F.PHASE], phaseKey: (t > ev.tRollEnd ? 1 : 0), afterRoll: t > ev.tRollEnd,
      focal, holdT: t - ev.tStop, compress: maxCompress, thr, afBox: updateAF(dtReal),
    });
    if (!scrubbing) ui.scrub.value = Math.min(t, tl.duration).toFixed(2);
    ui.time.textContent = `${Math.min(t, tl.duration).toFixed(2)} / ${tl.duration.toFixed(2)} s`;
    requestAnimationFrame(frame);
  }
  document.getElementById('loading').classList.add('hide');
  requestAnimationFrame((n) => { last = n; frame(n); });
  return { tl, renderer, scene, camera, car, gas };
}
