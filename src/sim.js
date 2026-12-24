/* Roadster C-ramp physics timeline. Pure JS, no Three.js, so it can be tested in Node.
   World: +Y up, ramp in the XY plane (z = 0). Car local frame: +X forward, +Y up, +Z right.
   The car "body origin" is the ground-contact plane under the car centre at static ride height. */
(function (global) {
  'use strict';
  const G = 9.81;

  const P = {
    R: 12, APP: 90, LIP: 6.5, X_STOP: -3.6,
    V0: 25, V_TOP: 5.2,
    MASS: 1650, I_ROLL: 732, I_PITCH: 3090,
    CG_H: 0.48, WHEEL_R: 0.36, DROOP: 0.07, BUMP: 0.115,
    AXLE: 1.375, TRACK: 0.84,
    HOLD: 1.0,
    K_SUSP: 50000, C_SUSP: 3300,
    ARM: 0.80,
    T_ROLL0: 1.55,
    P0_BAR: 379.2, IMPULSE_CAP: 172000,
    DT: 1 / 600, REC_HZ: 120,
    CAM: [-14, 4.0, -150],
  };
  P.ARC = Math.PI * P.R;
  P.S_ARC0 = P.APP;
  P.S_ARC1 = P.APP + P.ARC;
  P.S_STOP = P.S_ARC1 - P.X_STOP;
  P.F_PRE = P.MASS * G / 4 - P.K_SUSP * P.DROOP;
  P.Y_TD = P.CG_H + P.DROOP; // CG height when droop-extended wheels first touch

  // Cold-gas nozzles: p = local position, d = plume direction (force is opposite), T = max thrust (N)
  const NOZ = [];
  const addN = (p, d, T, g, side) => NOZ.push({ p, d, T, g, side });
  addN([2.00, 0.14, 0.80], [0, -1, 0], 7500, 'V', 1);
  addN([2.00, 0.14, -0.80], [0, -1, 0], 7500, 'V', -1);
  addN([-2.00, 0.16, 0.80], [0, -1, 0], 7500, 'V', 1);
  addN([-2.00, 0.16, -0.80], [0, -1, 0], 7500, 'V', -1);
  addN([2.00, 0.70, 0.80], [0, 1, 0], 7500, 'D', 1);
  addN([2.00, 0.70, -0.80], [0, 1, 0], 7500, 'D', -1);
  addN([-2.00, 0.92, 0.80], [0, 1, 0], 7500, 'D', 1);
  addN([-2.00, 0.92, -0.80], [0, 1, 0], 7500, 'D', -1);
  addN([0.70, 0.48, 0.99], [0, 0, 1], 7000, 'L', 1);
  addN([-0.70, 0.48, 0.99], [0, 0, 1], 7000, 'L', 1);
  addN([0.70, 0.48, -0.99], [0, 0, -1], 7000, 'L', -1);
  addN([-0.70, 0.48, -0.99], [0, 0, -1], 7000, 'L', -1);
  addN([-2.30, 0.52, 0.62], [-1, 0, 0], 2200, 'R', 1);
  addN([-2.30, 0.52, 0.30], [-1, 0, 0], 2200, 'R', 1);
  addN([-2.30, 0.52, -0.30], [-1, 0, 0], 2200, 'R', -1);
  addN([-2.30, 0.52, -0.62], [-1, 0, 0], 2200, 'R', -1);
  const NN = NOZ.length;
  const idx = (g, side) => NOZ.map((n, i) => (n.g === g && (side === undefined || n.side === side)) ? i : -1).filter(i => i >= 0);
  const IV_L = idx('V', -1), IV_R = idx('V', 1), ID_L = idx('D', -1), ID_R = idx('D', 1);
  const IL_L = idx('L', -1), IL_R = idx('L', 1), IREAR = idx('R');

  const PH = { APPROACH: 0, CLIMB: 1, INVERT: 2, HOLD: 3, DESCENT: 4, ROLL: 5, CUSHION: 6, TOUCHDOWN: 7 };

  function track(s) {
    if (s < P.S_ARC0) return { x: s - P.APP, y: 0, tx: 1, ty: 0, k: 0 };
    if (s < P.S_ARC1) {
      const th = (s - P.S_ARC0) / P.R, sn = Math.sin(th), cs = Math.cos(th);
      return { x: P.R * sn, y: P.R * (1 - cs), tx: cs, ty: sn, k: 1 / P.R };
    }
    return { x: -(s - P.S_ARC1), y: 2 * P.R, tx: -1, ty: 0, k: 0 };
  }

  // quaternion (x,y,z,w) from orthonormal basis columns X,Y,Z
  function quatFromBasis(X, Y, Z) {
    const m00 = X[0], m10 = X[1], m20 = X[2], m01 = Y[0], m11 = Y[1], m21 = Y[2], m02 = Z[0], m12 = Z[1], m22 = Z[2];
    const tr = m00 + m11 + m22;
    let x, y, z, w;
    if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); w = 0.25 / s; x = (m21 - m12) * s; y = (m02 - m20) * s; z = (m10 - m01) * s; }
    else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); w = (m21 - m12) / s; x = 0.25 * s; y = (m01 + m10) / s; z = (m02 + m20) / s; }
    else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); w = (m02 - m20) / s; x = (m01 + m10) / s; y = 0.25 * s; z = (m12 + m21) / s; }
    else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = 0.25 * s; }
    return [x, y, z, w];
  }
  // air-phase basis: inverted heading -X, rolled by psi about forward, pitched by th about right
  function airBasis(psi, th) {
    const c = Math.cos(psi), s = Math.sin(psi);
    const F0 = [-1, 0, 0], U0 = [0, -c, s], Rt = [0, s, c];
    const ct = Math.cos(th), st = Math.sin(th);
    const F = [F0[0] * ct + U0[0] * st, F0[1] * ct + U0[1] * st, F0[2] * ct + U0[2] * st];
    const U = [U0[0] * ct - F0[0] * st, U0[1] * ct - F0[1] * st, U0[2] * ct - F0[2] * st];
    return { F, U, Rt };
  }
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  // record layout
  const F_POS = 0, F_Q = 3, F_SPIN = 7, F_SUSP = 8, F_THR = 12, F_FAN = F_THR + NN, F_SPEED = F_FAN + 1,
    F_ALT = F_SPEED + 1, F_G = F_ALT + 1, F_ROLL = F_G + 1, F_TANK = F_ROLL + 1, F_PHASE = F_TANK + 1,
    F_VEL = F_PHASE + 1, F_CG = F_VEL + 3, F_CAM = F_CG + 3, STRIDE = F_CAM + 4;

  function buildTimeline() {
    const dt = P.DT, recEvery = Math.round(1 / (P.REC_HZ * dt));
    const frames = [];
    const ev = {};
    let t = 0, step = 0;
    const thr = new Float64Array(NN); // actual valve states 0..1
    let impulse = 0;

    // ---------- shared record state ----------
    const st = {
      pos: [0, 0, 0], q: [0, 0, 0, 1], spin: 0, susp: [P.DROOP, P.DROOP, P.DROOP, P.DROOP], fan: 0,
      speed: 0, alt: 0, g: 1, roll: 180, phase: PH.APPROACH, vel: [0, 0, 0], cg: [0, 0, 0],
    };
    function record() {
      const f = new Float32Array(STRIDE);
      f.set(st.pos, F_POS); f.set(st.q, F_Q); f[F_SPIN] = st.spin; f.set(st.susp, F_SUSP);
      for (let i = 0; i < NN; i++) f[F_THR + i] = thr[i];
      f[F_FAN] = st.fan; f[F_SPEED] = st.speed; f[F_ALT] = st.alt; f[F_G] = st.g; f[F_ROLL] = st.roll;
      f[F_TANK] = P.P0_BAR * Math.max(0, 1 - impulse / P.IMPULSE_CAP); f[F_PHASE] = st.phase;
      f.set(st.vel, F_VEL); f.set(st.cg, F_CG);
      frames.push(f);
    }

    // ---------- 1) ramp phase (constrained to track) ----------
    let s = 0, v = P.V0, stopped = false, aLip = null;
    const aB = (P.V0 * P.V0 - 2 * G * 2 * P.R - P.V_TOP * P.V_TOP) / (2 * P.ARC);
    let dF = P.DROOP, dFv = 0, dR = P.DROOP, dRv = 0; // axle compressions
    const wS = 2 * Math.PI * 1.9, zS = 0.42;
    let aLongF = 0;
    while (true) {
      const tr = track(s);
      let at = 0;
      if (!stopped) {
        if (s < P.S_ARC0) at = 0;
        else if (s < P.S_ARC1) at = -G * tr.ty - aB;
        else { if (aLip === null) aLip = v * v / (2 * (P.S_STOP - s)); at = -aLip; }
        v += at * dt;
        if (v <= 0) { v = 0; stopped = true; ev.tStop = t; }
        s += v * dt;
      }
      if (ev.tArc0 === undefined && s >= P.S_ARC0) ev.tArc0 = t;
      if (ev.tTop === undefined && s >= P.S_ARC1) ev.tTop = t;

      const pf = track(s + P.AXLE), pr = track(s - P.AXLE);
      let fx = pf.x - pr.x, fy = pf.y - pr.y; const fl = Math.hypot(fx, fy); fx /= fl; fy /= fl;
      const ux = -fy, uy = fx;
      const ox = (pf.x + pr.x) / 2, oy = (pf.y + pr.y) / 2;

      // fan suction: 0.25 on approach, full from 60 deg up the arc; in g units x2
      const th = (s - P.S_ARC0) / P.R;
      const fan = s < P.S_ARC0 ? 0.25 : 0.25 + 0.75 * smooth(0, Math.PI / 3, th);
      const kF = pf.k, kR = pr.k;
      const gN = G * uy; // gravity component felt along the car's up axis
      const loadF = (v * v * kF + gN + 2 * G * fan) / G, loadR = (v * v * kR + gN + 2 * G * fan) / G;
      aLongF += ((stopped ? 0 : at + G * fx * 0 + G * fy) - aLongF) * (1 - Math.exp(-dt / 0.05));
      const transfer = (-(at) / G) * P.CG_H / (2 * P.AXLE) * P.DROOP * 2.2; // braking -> nose dives
      const tgtF = clamp(P.DROOP * loadF + transfer, 0, P.BUMP), tgtR = clamp(P.DROOP * loadR - transfer, 0, P.BUMP);
      dFv += (wS * wS * (tgtF - dF) - 2 * zS * wS * dFv) * dt; dF = clamp(dF + dFv * dt, 0, P.BUMP);
      dRv += (wS * wS * (tgtR - dR) - 2 * zS * wS * dRv) * dt; dR = clamp(dR + dRv * dt, 0, P.BUMP);

      // body pose = contact frame + heave/pitch from suspension
      const heave = -((dF + dR) / 2 - P.DROOP), pitch = -(dF - dR) / (2 * P.AXLE);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const F = [fx * cp + ux * sp, fy * cp + uy * sp, 0], U = [ux * cp - fx * sp, uy * cp - fy * sp, 0];
      st.pos = [ox + ux * heave, oy + uy * heave, 0];
      st.q = quatFromBasis(F, U, [0, 0, 1]);
      st.spin += v * dt / P.WHEEL_R;
      st.susp = [dF, dF, dR, dR];
      st.fan = fan; st.speed = v; st.vel = [fx * v, fy * v, 0];
      st.cg = [st.pos[0] + U[0] * P.CG_H, st.pos[1] + U[1] * P.CG_H, 0];
      st.alt = st.cg[1] - P.CG_H;
      st.g = (v * v * tr.k + G * uy) / G;
      st.roll = 180 * (uy < 0 ? 1 : 0); // reported attitude: 0 upright, 180 inverted
      st.roll = Math.acos(clamp(uy, -1, 1)) * 180 / Math.PI;
      st.phase = s < P.S_ARC0 ? PH.APPROACH : (s < P.S_ARC0 + P.ARC * 0.75 ? PH.CLIMB : (stopped ? PH.HOLD : PH.INVERT));

      if (step % recEvery === 0) record();
      step++; t += dt;
      if (stopped && t >= ev.tStop + P.HOLD) break;
    }
    ev.tDetach = t;

    // ---------- 2) free flight with cold-gas thrusters ----------
    const W = P.MASS * G;
    const cg = [st.cg[0], st.cg[1], 0], vel = [0, 0, 0];
    let psi = 0, om = 0, pitch = 0, pitchV = 0;
    let wheelD = [P.DROOP, P.DROOP, P.DROOP, P.DROOP];
    let contact = false, tContact = null;
    const roll = { state: 'pre', t0: 0, psi0: 0, thUp: 0, omF: 0, tDown: 0 };
    const PULSES = [[0, 0.11], [0.18, 0.29], [0.36, 0.47]], TW = 0.59;
    const TAU_MAX = 8600;
    const inPulse = (x) => PULSES.some(p => x >= p[0] && x < p[1]);
    const prevPen = [0, 0, 0, 0];
    const cmd = new Float64Array(NN);
    let spinRate = 0;

    while (true) {
      const tt = t - ev.tDetach;
      const B = airBasis(psi, pitch);
      const h = cg[1] - P.Y_TD;

      // ---- vertical controller ----
      const cruise = -(3.6 + 1.6 * Math.exp(-Math.max(0, tt - 0.9) / 1.2));
      const AC = 2.4, VTD = 0.42;
      const vCush = -Math.sqrt(VTD * VTD + 2 * AC * Math.max(h, 0));
      const onCushion = vCush > cruise;
      const vRef = Math.max(cruise, vCush);
      let Fup = P.MASS * (G + (onCushion ? AC : 0) + 4.0 * (vRef - vel[1]));
      if (tt < 0.22) Fup = 0.32 * W;
      Fup = clamp(Fup, 0.15 * W, 1.9 * W);
      if (contact) Fup *= Math.max(0, 1 - (t - tContact) / 0.35);

      // ---- roll torque request ----
      let tau = 0;
      if (roll.state === 'pre') {
        tau = P.I_ROLL * (-20 * psi - 7 * om);
        if (tt >= P.T_ROLL0) { roll.state = 'up'; roll.t0 = t; roll.psi0 = psi; }
      }
      if (roll.state === 'up') {
        const x = t - roll.t0;
        tau = inPulse(x) ? TAU_MAX : 0;
        if (x >= TW) { roll.state = 'coast'; roll.thUp = psi - roll.psi0; roll.omF = om; }
      }
      if (roll.state === 'coast') {
        tau = 0;
        if (Math.PI - psi <= roll.omF * TW - roll.thUp) { roll.state = 'down'; roll.tDown = t; ev.tRollDown = t; }
      }
      if (roll.state === 'down') {
        const x = t - roll.tDown;
        tau = inPulse(x) ? -TAU_MAX : 0;
        if (x >= TW) { roll.state = 'trim'; ev.tRollEnd = t; }
      }
      if (roll.state === 'trim') {
        tau = clamp(P.I_ROLL * (-26 * (psi - Math.PI) - 9 * om), -0.3 * TAU_MAX, 0.3 * TAU_MAX);
        if (Math.abs(tau) < 250) tau = 0;
      }
      if (ev.tRoll0 === undefined && roll.state === 'up') ev.tRoll0 = t;

      // ---- allocation in body frame ----
      cmd.fill(0);
      // world-frame force request: vertical support + lateral (z) station keeping
      const Fzw = contact ? 0 : P.MASS * clamp(-1.2 * cg[2] - 2.2 * vel[2], -1.5, 1.5);
      const fy = Fup * B.U[1] + Fzw * B.U[2], fz = Fup * B.Rt[1] + Fzw * B.Rt[2];
      const fL = (fy + tau / P.ARM) / 2, fR = (fy - tau / P.ARM) / 2;
      const put = (list, f) => { for (const i of list) cmd[i] = clamp(f / list.length / NOZ[i].T, 0, 1); };
      if (fL >= 0) put(IV_L, fL); else put(ID_L, -fL);
      if (fR >= 0) put(IV_R, fR); else put(ID_R, -fR);
      if (fz >= 0) put(IL_L, fz); else put(IL_R, -fz);
      if (tt > 0.05 && tt < 0.45) for (const i of IREAR) cmd[i] = 0.5;

      // ---- valves + forces ----
      const kv = 1 - Math.exp(-dt / 0.028);
      let Fl = [0, 0, 0], tx = 0, thrustSum = 0;
      for (let i = 0; i < NN; i++) {
        thr[i] += (cmd[i] - thr[i]) * kv;
        const n = NOZ[i], T = thr[i] * n.T; thrustSum += T;
        const f = [-n.d[0] * T, -n.d[1] * T, -n.d[2] * T];
        Fl[0] += f[0]; Fl[1] += f[1]; Fl[2] += f[2];
        const ry = n.p[1] - P.CG_H, rz = n.p[2];
        tx += ry * f[2] - rz * f[1];
      }
      impulse += thrustSum * dt;
      const Fw = [
        B.F[0] * Fl[0] + B.U[0] * Fl[1] + B.Rt[0] * Fl[2],
        B.F[1] * Fl[0] + B.U[1] * Fl[1] + B.Rt[1] * Fl[2],
        B.F[2] * Fl[0] + B.U[2] * Fl[1] + B.Rt[2] * Fl[2],
      ];
      const sp = Math.hypot(vel[0], vel[1], vel[2]);
      for (let k = 0; k < 3; k++) Fw[k] += -0.5 * 1.2 * 1.1 * sp * vel[k];

      // ---- ground contact (4 corners) ----
      let tPitch = 0, nContact = 0, Fground = 0;
      const corners = [[P.AXLE, P.TRACK], [P.AXLE, -P.TRACK], [-P.AXLE, P.TRACK], [-P.AXLE, -P.TRACK]];
      for (let c = 0; c < 4; c++) {
        const [lx, lz] = corners[c];
        // wheel bottom at full droop, local (lx, -DROOP, lz), relative to CG: (lx, -DROOP - CG_H, lz)
        const r = [lx, -P.DROOP - P.CG_H, lz];
        const wy = cg[1] + B.F[1] * r[0] + B.U[1] * r[1] + B.Rt[1] * r[2];
        const pen = -wy;
        const penV = (pen - prevPen[c]) / dt; prevPen[c] = pen;
        let Fc = 0;
        if (pen > 0) {
          Fc = P.F_PRE * Math.min(1, pen / 0.006) + P.K_SUSP * pen + P.C_SUSP * penV;
          if (pen > P.BUMP) Fc += 400000 * (pen - P.BUMP);
          Fc = Math.max(0, Fc);
          nContact++;
        }
        wheelD[c] = pen > 0 ? Math.min(pen, P.BUMP + 0.01) : wheelD[c] + (0 - wheelD[c]) * (1 - Math.exp(-dt / 0.05));
        if (Fc > 0) {
          Fground += Fc;
          const rw = [B.F[0] * r[0] + B.U[0] * r[1] + B.Rt[0] * r[2], B.F[1] * r[0] + B.U[1] * r[1] + B.Rt[1] * r[2], B.F[2] * r[0] + B.U[2] * r[1] + B.Rt[2] * r[2]];
          // torque = rw x (0,Fc,0) = (-rw.z*Fc, 0, rw.x*Fc)
          const T = [-rw[2] * Fc, 0, rw[0] * Fc];
          tx += T[0] * B.F[0] + T[1] * B.F[1] + T[2] * B.F[2];
          tPitch += T[0] * B.Rt[0] + T[1] * B.Rt[1] + T[2] * B.Rt[2];
        }
      }
      Fw[1] += Fground;
      if (nContact > 0 && !contact) { contact = true; tContact = t; ev.tContact = t; }
      // rolling friction / brakes on ground
      if (contact && nContact > 0) {
        const vx = vel[0];
        const dec = Math.min(Math.abs(vx) / dt, 2.2) * P.MASS;
        Fw[0] -= Math.sign(vx) * dec;
        Fw[2] -= vel[2] / dt * P.MASS * 0.5;
      }

      // ---- integrate ----
      for (let k = 0; k < 3; k++) vel[k] += (Fw[k] / P.MASS + (k === 1 ? -G : 0)) * dt;
      for (let k = 0; k < 3; k++) cg[k] += vel[k] * dt;
      om += tx / P.I_ROLL * dt; psi += om * dt;
      if (contact) { pitchV += tPitch / P.I_PITCH * dt; pitchV *= Math.exp(-dt * 0.8); pitch += pitchV * dt; }

      // ---- record ----
      const B2 = airBasis(psi, pitch);
      st.pos = [cg[0] - B2.U[0] * P.CG_H, cg[1] - B2.U[1] * P.CG_H, cg[2] - B2.U[2] * P.CG_H];
      st.q = quatFromBasis(B2.F, B2.U, B2.Rt);
      if (contact) spinRate = -vel[0] / P.WHEEL_R; // heading -X: forward speed = -vx
      st.spin += spinRate * dt;
      st.susp = wheelD.slice();
      st.fan = Math.max(0, st.fan - dt / 0.15);
      st.speed = Math.hypot(vel[0], vel[1], vel[2]);
      st.vel = vel.slice(); st.cg = cg.slice();
      st.alt = Math.max(0, cg[1] - P.CG_H);
      st.g = (Fl[1] + (Fground ? Fground * (B.U[1]) : 0)) / W; // specific force along body up
      st.roll = Math.abs(180 - psi * 180 / Math.PI);
      let ph = PH.DESCENT;
      if (roll.state === 'up' || roll.state === 'coast' || roll.state === 'down') ph = PH.ROLL;
      if (roll.state === 'trim' && h < 3.2) ph = PH.CUSHION;
      if (contact) ph = PH.TOUCHDOWN;
      st.phase = ph;
      if (ev.tCushion === undefined && ph === PH.CUSHION) ev.tCushion = t;

      if (step % recEvery === 0) record();
      step++; t += dt;
      if (contact && t > tContact + 3.6) break;
      if (t > 60) throw new Error('sim did not land');
    }
    ev.tEnd = t;

    const data = new Float32Array(frames.length * STRIDE);
    frames.forEach((f, i) => data.set(f, i * STRIDE));
    const tl = { P, NOZ, PH, ev, data, n: frames.length, hz: P.REC_HZ, duration: (frames.length - 1) / P.REC_HZ, STRIDE,
      F: { POS: F_POS, Q: F_Q, SPIN: F_SPIN, SUSP: F_SUSP, THR: F_THR, FAN: F_FAN, SPEED: F_SPEED, ALT: F_ALT, G: F_G, ROLL: F_ROLL, TANK: F_TANK, PHASE: F_PHASE, VEL: F_VEL, CG: F_CG, CAM: F_CAM } };
    buildCamera(tl);
    return tl;
  }

  // ---------- handheld telephoto operator (precomputed, deterministic) ----------
  function buildCamera(tl) {
    const { data, n, STRIDE: S, ev } = tl, F = tl.F;
    const C = P.CAM, dt = 1 / tl.hz;
    // framing keys: [time, frameHeight(m), yOffset(m), rampBlend]
    const keys = [
      [0, 9.0, 0.6, 0],
      [ev.tArc0 - 0.7, 9.5, 0.6, 0],
      [ev.tArc0 + 0.9, 36, 0, 0.62],
      [ev.tTop - 0.5, 30, 0, 0.45],
      [ev.tStop - 0.2, 13, -1.6, 0],
      [ev.tDetach, 12, -1.2, 0],
      [ev.tDetach + 1.2, 17, -2.5, 0],
      [ev.tRollEnd + 0.3, 17, -2.0, 0],
      [ev.tContact - 0.6, 10.5, 0.4, 0],
      [ev.tContact + 1.5, 8.6, 0.55, 0],
      [ev.tEnd, 11.5, 0.8, 0],
    ];
    const key = (t) => {
      let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
      const a = keys[i], b = keys[i + 1];
      const u = smooth(a[0], b[0], t);
      return [a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u];
    };
    const RAMP_C = [4, 12.5, 0];
    let yaw = null, pitch = 0, yawV = 0, pitchV = 0, H = keys[0][1];
    const w = 6.5;
    for (let i = 0; i < n; i++) {
      const o = i * S, t = i * dt;
      const [Hk, yo, rb] = key(t);
      const lead = 0.27;
      let tx = data[o + F.CG] + data[o + F.VEL] * lead, ty = data[o + F.CG + 1] + data[o + F.VEL + 1] * lead + yo, tz = data[o + F.CG + 2];
      tx += (RAMP_C[0] - tx) * rb; ty += (RAMP_C[1] - ty) * rb; tz += (RAMP_C[2] - tz) * rb;
      const dx = tx - C[0], dy = ty - C[1], dz = tz - C[2];
      const ty_ = Math.atan2(dx, dz), tp = Math.atan2(dy, Math.hypot(dx, dz));
      const dist = Math.hypot(dx, dy, dz);
      if (yaw === null) { yaw = ty_; pitch = tp; }
      yawV += (w * w * (ty_ - yaw) - 2 * w * yawV) * dt; yaw += yawV * dt;
      pitchV += (w * w * (tp - pitch) - 2 * w * pitchV) * dt; pitch += pitchV * dt;
      H += (Hk - H) * (1 - Math.exp(-dt / 0.42));
      data[o + F.CAM] = yaw; data[o + F.CAM + 1] = pitch; data[o + F.CAM + 2] = 2 * Math.atan(H / (2 * dist)); data[o + F.CAM + 3] = dist;
    }
  }

  const api = { P, NOZ, PH, buildTimeline, track };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.RoadsterSim = api;
})(typeof window !== 'undefined' ? window : globalThis);
