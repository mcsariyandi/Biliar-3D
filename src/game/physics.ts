// @ts-nocheck
/* Fisika bola biliar — murni (tanpa DOM/audio) supaya bisa dipakai engine dan skrip uji.
   Satuan: piksel meja. Meja W×H, bola berjari-jari R. */

export const SG = 900, K_DAMP = 0.5, A_DEC = 30, E_BALL = 0.96, E_WALL = 0.78;
/** gravitasi (satuan meja/s²; 1 satuan ≈ 2,3 mm) & pantulan bola di kain — untuk jump shot */
export const GRAV = 4300, E_CLOTH = 0.42;

/** Lubang meja pool: 4 sudut + 2 tengah. cr = radius tangkap, vr = radius gambar. */
export function poolPockets(W, H) {
  return [
    { x: -8, y: -8, cr: 42, vr: 26 }, { x: W + 8, y: -8, cr: 42, vr: 26 },
    { x: -8, y: H + 8, cr: 42, vr: 26 }, { x: W + 8, y: H + 8, cr: 42, vr: 26 },
    { x: W / 2, y: -11, cr: 36, vr: 23 }, { x: W / 2, y: H + 11, cr: 36, vr: 23 },
  ];
}

/** Lubang snooker: jauh lebih sempit relatif terhadap bola. */
export function snookerPockets(W, H) {
  return [
    { x: -6, y: -6, cr: 19.5, vr: 12 }, { x: W + 6, y: -6, cr: 19.5, vr: 12 },
    { x: -6, y: H + 6, cr: 19.5, vr: 12 }, { x: W + 6, y: H + 6, cr: 19.5, vr: 12 },
    { x: W / 2, y: -8, cr: 16, vr: 10 }, { x: W / 2, y: H + 8, cr: 16, vr: 10 },
  ];
}

export function maxSpeed(balls) {
  let m = 0;
  for (const b of balls) if (b && b.in) { const s = Math.abs(b.vx) + Math.abs(b.vy); if (s > m) m = s; }
  return m;
}

export function allStopped(balls) {
  for (const b of balls) if (b && b.in && (b.vx !== 0 || b.vy !== 0 || b.z > 0 || b.vz)) return false;
  return true;
}

/** Satu langkah waktu dt, dipecah menjadi sub-langkah kecil agar bola tidak menembus. */
export function stepPhysics(balls, dt, cfg, ev) {
  const n = Math.min(56, Math.max(1, Math.ceil((maxSpeed(balls) * dt) / (cfg.R * 0.32))));
  const h = dt / n;
  for (let i = 0; i < n; i++) sub(balls, h, cfg, ev);
}

function nearPocketMoving(b, cfg) {
  for (const p of cfg.pockets) {
    const dx = p.x - b.x, dy = p.y - b.y;
    if (Math.hypot(dx, dy) < p.cr + cfg.R * 1.3 && b.vx * dx + b.vy * dy > 0) return true;
  }
  return false;
}

function sub(balls, h, cfg, ev) {
  const { W, H, R } = cfg, N = balls.length;
  for (const b of balls) {
    if (!b || !b.in) continue;
    b.x += b.vx * h; b.y += b.vy * h;
    // bola melayang (jump shot): gravitasi, memantul pelan di kain, tanpa gesekan kain selama di udara
    if (b.z > 0 || b.vz) {
      b.vz -= GRAV * h; b.z += b.vz * h;
      if (b.z <= 0) {
        b.z = 0;
        if (b.vz < -60) { b.vz = -b.vz * E_CLOTH; b.vx *= 0.94; b.vy *= 0.94; if (ev && ev.land) ev.land(b, -b.vz); }
        else b.vz = 0;
      }
      if (b.z > 0.01) continue;
    }
    if (b.n === 0) {
      const ux = b.vx - b.wy * R, uy = b.vy + b.wx * R, um = Math.hypot(ux, uy), dv = SG * h;
      if (um > 3.5 * dv + 6) {
        const ax = ux / um, ay = uy / um;
        b.vx -= ax * dv; b.vy -= ay * dv;
        b.wx -= ((2.5 * SG) / R) * ay * h; b.wy += ((2.5 * SG) / R) * ax * h; b.slip = true;
      } else { b.wx = -b.vy / R; b.wy = b.vx / R; b.slip = false; }
      b.wz *= Math.exp(-(b.vx === 0 && b.vy === 0 ? 6 : 1) * h);
    }
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > 0) {
      const ns = sp * Math.exp(-K_DAMP * h) - A_DEC * h;
      if (ns < 6 && !b.slip) { b.vx = 0; b.vy = 0; if (b.n === 0) { b.wx = 0; b.wy = 0; } }
      else { const f = Math.max(ns, 0) / sp; b.vx *= f; b.vy *= f; }
    }
  }
  for (let i = 0; i < N; i++) {
    const a = balls[i]; if (!a || !a.in) continue;
    for (let j = i + 1; j < N; j++) {
      const c = balls[j]; if (!c || !c.in) continue;
      const dx = c.x - a.x, dy = c.y - a.y, dz = (c.z || 0) - (a.z || 0), d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < 4 * R * R && d2 > 0.0001) {
        // tumbukan 3D (bola yang melompat bisa melewati atau menimpa bola lain)
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, ov = (2 * R - d) / 2;
        a.x -= nx * ov; a.y -= ny * ov; c.x += nx * ov; c.y += ny * ov;
        if (nz) { a.z = Math.max(0, (a.z || 0) - nz * ov); c.z = Math.max(0, (c.z || 0) + nz * ov); }
        const vn = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny + ((c.vz || 0) - (a.vz || 0)) * nz;
        if (vn < 0) {
          const jj = (-(1 + E_BALL) * vn) / 2;
          a.vx -= jj * nx; a.vy -= jj * ny; c.vx += jj * nx; c.vy += jj * ny;
          if (nz) { a.vz = (a.vz || 0) - jj * nz; c.vz = (c.vz || 0) + jj * nz; }
          if (ev && ev.ball) ev.ball(a, c, -vn, nx, ny);
        }
      }
    }
  }
  for (const b of balls) {
    if (!b || !b.in) continue;
    let done = false;
    for (const p of cfg.pockets) {
      if (Math.hypot(b.x - p.x, b.y - p.y) < p.cr) { if (ev && ev.pot) ev.pot(b, p); else b.in = false; done = true; break; }
    }
    if (done) continue;
    let hit = 0;
    if (b.x < R) { if (!nearPocketMoving(b, cfg)) { b.x = R; if (b.vx < 0) { hit = Math.max(hit, -b.vx); b.vx = -b.vx * E_WALL; b.vy += b.wz * R * 0.22; b.wz *= 0.6; } } }
    else if (b.x > W - R) { if (!nearPocketMoving(b, cfg)) { b.x = W - R; if (b.vx > 0) { hit = Math.max(hit, b.vx); b.vx = -b.vx * E_WALL; b.vy -= b.wz * R * 0.22; b.wz *= 0.6; } } }
    if (b.y < R) { if (!nearPocketMoving(b, cfg)) { b.y = R; if (b.vy < 0) { hit = Math.max(hit, -b.vy); b.vy = -b.vy * E_WALL; b.vx -= b.wz * R * 0.22; b.wz *= 0.6; } } }
    else if (b.y > H - R) { if (!nearPocketMoving(b, cfg)) { b.y = H - R; if (b.vy > 0) { hit = Math.max(hit, b.vy); b.vy = -b.vy * E_WALL; b.vx += b.wz * R * 0.22; b.wz *= 0.6; } } }
    if (hit > 40 && ev && ev.cushion) ev.cushion(b, hit);
  }
}

/** Putar orientasi 3D bola (hanya untuk tampilan). */
export function spinBalls(balls, dt, R) {
  for (const b of balls) {
    if (!b || !b.in) continue;
    if (b.n && !(b.z > 0)) { b.wx = -b.vy / R; b.wy = b.vx / R; }
    const w = Math.hypot(b.wx, b.wy, b.wz), th = w * dt; if (th < 1e-4) continue;
    const kx = b.wx / w, ky = b.wy / w, kz = b.wz / w, c = Math.cos(th), sn = Math.sin(th), M = b.M;
    for (let j = 0; j < 3; j++) {
      const px = M[j], py = M[3 + j], pz = M[6 + j], dd = (kx * px + ky * py + kz * pz) * (1 - c);
      M[j] = px * c + (ky * pz - kz * py) * sn + kx * dd;
      M[3 + j] = py * c + (kz * px - kx * pz) * sn + ky * dd;
      M[6 + j] = pz * c + (kx * py - ky * px) * sn + kz * dd;
    }
    // koreksi drift numerik (Gram-Schmidt ringan)
    const l0 = Math.hypot(M[0], M[3], M[6]); M[0] /= l0; M[3] /= l0; M[6] /= l0;
    const dp = M[0] * M[1] + M[3] * M[4] + M[6] * M[7]; M[1] -= dp * M[0]; M[4] -= dp * M[3]; M[7] -= dp * M[6];
    const l1 = Math.hypot(M[1], M[4], M[7]); M[1] /= l1; M[4] /= l1; M[7] /= l1;
    M[2] = M[3] * M[7] - M[6] * M[4]; M[5] = M[6] * M[1] - M[0] * M[7]; M[8] = M[0] * M[4] - M[3] * M[1];
    b.d = true;
  }
}

export function makeBall(n, x, y, M) {
  return { n, x, y, z: 0, vz: 0, vx: 0, vy: 0, in: true, wx: 0, wy: 0, wz: 0, M: M || [1, 0, 0, 0, 1, 0, 0, 0, 1], d: true };
}

/** Kecepatan awal bola putih untuk tenaga pw (0..1). */
export const shotSpeed = (pw) => 60 + 1840 * pw;
