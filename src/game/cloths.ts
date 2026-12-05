// @ts-nocheck
/* Tekstur kain meja bermotif yang realistis (dibuat prosedural sekali, lalu disimpan selama sesi).
   Semua koordinat dalam satuan meja: area kain [cx0, cx0+cxw] × [cy0, cy0+cyh]; area main [0,W]×[0,H].
   Hasil: albedo (warna), emisif (bagian bercahaya) atau ubin emisif berulang (kaustik air), dan jenis animasi. */

const mk = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;
const sm = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const hsh = (x, y) => { let h = (x * 374761393 + y * 668265263) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vn = (x, y) => {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hsh(xi, yi), b = hsh(xi + 1, yi), c = hsh(xi, yi + 1), d = hsh(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
const fbm = (x, y, o) => { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < o; i++) { s += vn(x * f + i * 17.3, y * f - i * 9.1) * a; n += a; a *= 0.5; f *= 2.03; } return s / n; };
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** kanvas + data piksel; px(i,j) → koordinat meja */
function pixels(RW, RH, cx0, cy0, cxw, cyh) {
  const c = mk(RW, RH), x = c.getContext("2d"), id = x.createImageData(RW, RH);
  return { c, x, id, d: id.data, U: (i) => cx0 + ((i + 0.5) / RW) * cxw, V: (j) => cy0 + ((j + 0.5) / RH) * cyh };
}
/** kanvas dengan transformasi satuan meja */
function vec(RW, RH, cx0, cy0, cxw, cyh) {
  const c = mk(RW, RH), x = c.getContext("2d");
  x.setTransform(RW / cxw, 0, 0, RH / cyh, (-cx0 * RW) / cxw, (-cy0 * RH) / cyh);
  return { c, x, k: RW / cxw };
}

/* ---------------- Kamuflase hutan (cetak pada felt) ---------------- */
function camo(cx0, cy0, cxw, cyh) {
  const RW = 1024, RH = Math.round((RW * cyh) / cxw), P = pixels(RW, RH, cx0, cy0, cxw, cyh), d = P.d;
  const BASE = [86, 90, 58], GREEN = [50, 64, 36], BROWN = [80, 61, 39], BLACK = [27, 29, 21];
  for (let j = 0; j < RH; j++) for (let i = 0; i < RW; i++) {
    const u = P.U(i), v = P.V(j);
    const wu = u + (fbm(u * 0.009, v * 0.009, 2) - 0.5) * 46, wv = v + (fbm(u * 0.009 + 50, v * 0.009 + 20, 2) - 0.5) * 46;
    const n1 = fbm(wu * 0.0072, wv * 0.012, 3), n2 = fbm(wu * 0.0075 + 17, wv * 0.013 + 3, 3), n3 = fbm(wu * 0.009 + 31, wv * 0.016 + 11, 3);
    let r = BASE[0], g = BASE[1], b = BASE[2];
    const e1 = sm(0.485, 0.5, n1), e2 = sm(0.55, 0.565, n2), e3 = sm(0.615, 0.63, n3);
    r = mix(r, GREEN[0], e1); g = mix(g, GREEN[1], e1); b = mix(b, GREEN[2], e1);
    r = mix(r, BROWN[0], e2); g = mix(g, BROWN[1], e2); b = mix(b, BROWN[2], e2);
    r = mix(r, BLACK[0], e3); g = mix(g, BLACK[1], e3); b = mix(b, BLACK[2], e3);
    // tinta cetak tidak rata + sedikit gelap di tepi meja
    const ink = 0.9 + 0.1 * vn(u * 0.5, v * 0.5), vig = 1 - 0.22 * Math.pow(Math.min(1, Math.hypot((u - 460) / 560, (v - 230) / 300)), 2.5);
    const k = 0.8 * ink * vig, o = (j * RW + i) * 4;
    d[o] = r * k; d[o + 1] = g * k; d[o + 2] = b * k; d[o + 3] = 255;
  }
  P.x.putImageData(P.id, 0, 0);
  return { alb: P.c };
}

/* ---------------- Serat karbon (anyaman twill 2×2 mengilap) ---------------- */
function carbon(cx0, cy0, cxw, cyh) {
  const RW = 1536, RH = Math.round((RW * cyh) / cxw), P = pixels(RW, RH, cx0, cy0, cxw, cyh), d = P.d, CELL = 5;
  for (let j = 0; j < RH; j++) for (let i = 0; i < RW; i++) {
    const u = P.U(i) / CELL, v = P.V(j) / CELL, ix = Math.floor(u), iy = Math.floor(v), fu = u - ix, fv = v - iy;
    const horiz = ((ix + iy) & 3) < 2;
    const across = horiz ? fv : fu, along = horiz ? fu : fv;
    const tube = Math.sin(across * Math.PI);                       // berkas serat berbentuk silinder
    const gap = sm(0, 0.09, across) * sm(1, 0.91, across) * (0.75 + 0.25 * sm(0, 0.06, along) * sm(1, 0.94, along));
    const strands = 0.88 + 0.12 * Math.sin(across * Math.PI * 9 + hsh(ix, iy) * 3);
    const sheen = horiz ? 1.0 : 0.62;                               // pantulan anisotropik: arah serat menentukan kilap
    const L = (0.25 + 0.95 * tube * tube * sheen) * gap * strands;
    const big = 0.85 + 0.15 * fbm(P.U(i) * 0.01, P.V(j) * 0.01, 2);
    const o = (j * RW + i) * 4;
    d[o] = clamp(18 + 46 * L * big, 0, 255); d[o + 1] = clamp(20 + 48 * L * big, 0, 255); d[o + 2] = clamp(24 + 54 * L * big, 0, 255); d[o + 3] = 255;
  }
  P.x.putImageData(P.id, 0, 0);
  return { alb: P.c };
}

/* ---------------- Kerajaan: beludru biru, damask timbul, bordir emas ---------------- */
function goldGrad(x, x0, y0, x1, y1) {
  const g = x.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, "#7a5a16"); g.addColorStop(0.22, "#f3d77e"); g.addColorStop(0.45, "#a97c25"); g.addColorStop(0.68, "#fff0b3"); g.addColorStop(1, "#7a5a16");
  return g;
}
function fleur(x, s) { // fleur-de-lis sederhana (satuan s)
  x.beginPath();
  x.moveTo(0, -s); x.bezierCurveTo(s * 0.32, -s * 0.55, s * 0.28, -s * 0.15, 0, s * 0.12); x.bezierCurveTo(-s * 0.28, -s * 0.15, -s * 0.32, -s * 0.55, 0, -s);
  for (const k of [-1, 1]) {
    x.moveTo(k * s * 0.08, s * 0.05);
    x.bezierCurveTo(k * s * 0.55, -s * 0.05, k * s * 0.85, -s * 0.55, k * s * 0.5, -s * 0.62);
    x.bezierCurveTo(k * s * 0.72, -s * 0.38, k * s * 0.5, s * 0.08, k * s * 0.12, s * 0.2);
  }
  x.rect(-s * 0.42, s * 0.18, s * 0.84, s * 0.12);
  x.moveTo(0, s * 0.3); x.bezierCurveTo(s * 0.18, s * 0.45, s * 0.12, s * 0.7, 0, s * 0.85); x.bezierCurveTo(-s * 0.12, s * 0.7, -s * 0.18, s * 0.45, 0, s * 0.3);
}
function royal(cx0, cy0, cxw, cyh, W, H) {
  const RW = 1600, RH = Math.round((RW * cyh) / cxw), { c, x } = vec(RW, RH, cx0, cy0, cxw, cyh);
  const bg = x.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, W * 0.62);
  bg.addColorStop(0, "#22327a"); bg.addColorStop(0.6, "#18245e"); bg.addColorStop(1, "#0d1438");
  x.fillStyle = bg; x.fillRect(cx0, cy0, cxw, cyh);
  // damask timbul nada-senada (seperti tenunan jacquard)
  const T = 62;
  for (let row = -1, y = cy0 - T; y < cy0 + cyh + T; y += T * 0.86, row++) for (let xx = cx0 - T + (row & 1) * T * 0.5; xx < cx0 + cxw + T; xx += T) {
    for (const [dx, dy, col] of [[0.7, 0.9, "rgba(0,0,0,.22)"], [-0.45, -0.45, "rgba(170,190,255,.07)"], [0, 0, "rgba(90,110,200,.13)"]]) {
      x.save(); x.translate(xx + dx, y + dy); fleur(x, T * 0.32); x.fillStyle = col; x.fill(); x.restore();
    }
    x.save(); x.translate(xx + T / 2, y + T * 0.43); x.rotate(Math.PI / 4);
    x.fillStyle = "rgba(90,110,200,.10)"; x.fillRect(-2.2, -2.2, 4.4, 4.4); x.restore();
  }
  const stitch = (fn, w) => { // benang emas: bayangan timbul, isi gradasi, kilau
    x.save(); x.shadowColor = "rgba(0,0,0,.55)"; x.shadowBlur = 1.6; x.shadowOffsetY = 0.7; fn(); x.restore();
    void w;
  };
  // pinggiran bordir
  const B1 = 13, B2 = 19;
  stitch(() => { x.strokeStyle = goldGrad(x, 0, 0, W, H); x.lineWidth = 2.4; x.strokeRect(B1, B1, W - 2 * B1, H - 2 * B1); });
  stitch(() => { x.strokeStyle = goldGrad(x, W, 0, 0, H); x.lineWidth = 0.9; x.strokeRect(B2, B2, W - 2 * B2, H - 2 * B2); });
  x.save(); x.setLineDash([1.4, 1.6]); x.strokeStyle = "rgba(240,214,130,.55)"; x.lineWidth = 0.7; x.strokeRect((B1 + B2) / 2, (B1 + B2) / 2, W - (B1 + B2), H - (B1 + B2)); x.restore();
  // ornamen sudut: sulur spiral
  const scroll = (sx, sy, fx, fy) => {
    x.save(); x.translate(sx, sy); x.scale(fx, fy);
    stitch(() => {
      x.strokeStyle = goldGrad(x, 0, 0, 40, 40); x.lineWidth = 1.3; x.lineCap = "round";
      x.beginPath(); x.moveTo(4, 4); x.bezierCurveTo(30, 4, 38, 14, 30, 22); x.bezierCurveTo(24, 28, 16, 22, 21, 17); x.stroke();
      x.beginPath(); x.moveTo(4, 4); x.bezierCurveTo(4, 30, 14, 38, 22, 30); x.bezierCurveTo(28, 24, 22, 16, 17, 21); x.stroke();
      x.fillStyle = goldGrad(x, 0, 0, 12, 12); x.beginPath(); x.ellipse(11, 11, 4.2, 2.2, Math.PI / 4, 0, TAU); x.fill();
    });
    x.restore();
  };
  scroll(B2 + 2, B2 + 2, 1, 1); scroll(W - B2 - 2, B2 + 2, -1, 1); scroll(B2 + 2, H - B2 - 2, 1, -1); scroll(W - B2 - 2, H - B2 - 2, -1, -1);
  // lambang tengah: karangan daun salam + mahkota
  const cx = W / 2, cy = H / 2;
  x.save(); x.globalAlpha = 0.9;
  stitch(() => { x.strokeStyle = goldGrad(x, cx - 40, cy - 40, cx + 40, cy + 40); x.lineWidth = 1.1; x.beginPath(); x.arc(cx, cy, 40, 0, TAU); x.stroke(); x.lineWidth = 0.6; x.beginPath(); x.arc(cx, cy, 43, 0, TAU); x.stroke(); });
  for (const side of [-1, 1]) for (let k = 0; k < 10; k++) {
    const a = Math.PI / 2 + side * (0.35 + k * 0.25), r = 33, lx = cx + Math.cos(a) * r, ly = cy + Math.sin(a) * r;
    x.save(); x.translate(lx, ly); x.rotate(a + side * 0.9);
    stitch(() => { x.fillStyle = goldGrad(x, -5, -2, 5, 2); x.beginPath(); x.ellipse(0, 0, 5.2, 2.1, 0, 0, TAU); x.fill(); x.strokeStyle = "rgba(90,60,10,.6)"; x.lineWidth = 0.35; x.beginPath(); x.moveTo(-4.5, 0); x.lineTo(4.5, 0); x.stroke(); });
    x.restore();
  }
  stitch(() => {
    x.fillStyle = goldGrad(x, cx - 18, cy - 14, cx + 18, cy + 10);
    x.beginPath(); x.moveTo(cx - 17, cy + 8); x.lineTo(cx - 19, cy - 9); x.lineTo(cx - 9, cy - 1); x.lineTo(cx, cy - 15); x.lineTo(cx + 9, cy - 1); x.lineTo(cx + 19, cy - 9); x.lineTo(cx + 17, cy + 8); x.closePath(); x.fill();
    x.fillRect(cx - 17.5, cy + 8, 35, 4.5);
  });
  for (const [px, py, col, rr] of [[cx - 19, cy - 10, "#d8342e", 1.8], [cx, cy - 16, "#2f5bd8", 2.1], [cx + 19, cy - 10, "#d8342e", 1.8], [cx - 8, cy + 10.2, "#2fae6a", 1.3], [cx, cy + 10.2, "#d8342e", 1.4], [cx + 8, cy + 10.2, "#2fae6a", 1.3]]) {
    const g = x.createRadialGradient(px - rr * 0.3, py - rr * 0.3, 0, px, py, rr); g.addColorStop(0, "#fff"); g.addColorStop(0.35, col); g.addColorStop(1, "#200");
    x.fillStyle = g; x.beginPath(); x.arc(px, py, rr, 0, TAU); x.fill();
  }
  x.restore();
  // kilau beludru: arah bulu memantulkan cahaya tidak rata
  const sheen = x.createLinearGradient(0, 0, W, H); sheen.addColorStop(0, "rgba(255,255,255,.05)"); sheen.addColorStop(0.5, "rgba(0,0,0,0)"); sheen.addColorStop(1, "rgba(255,255,255,.035)");
  x.fillStyle = sheen; x.fillRect(cx0, cy0, cxw, cyh);
  return { alb: c };
}

/* ---------------- Sakura: felt merah-anggur dengan dahan & bunga sakura ---------------- */
function petalPath(x, r) {
  x.beginPath(); x.moveTo(0, 0);
  x.bezierCurveTo(r * 0.35, -r * 0.55, r * 0.9, -r * 0.62, r, -r * 0.2);
  x.lineTo(r * 0.84, 0); x.lineTo(r, r * 0.2);
  x.bezierCurveTo(r * 0.9, r * 0.62, r * 0.35, r * 0.55, 0, 0); x.closePath();
}
function blossom(x, cx, cy, r, rot, open = 1) {
  for (let k = 0; k < 5; k++) {
    x.save(); x.translate(cx, cy); x.rotate(rot + (k / 5) * TAU); x.scale(open, 1);
    const g = x.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, "#e86a9a"); g.addColorStop(0.3, "#ffbfd5"); g.addColorStop(1, "#fff1f6");
    petalPath(x, r); x.fillStyle = g; x.fill();
    x.strokeStyle = "rgba(205,90,135,.35)"; x.lineWidth = r * 0.04; x.stroke();
    x.strokeStyle = "rgba(220,110,150,.22)"; x.lineWidth = r * 0.025;
    for (const a of [-0.18, 0, 0.18]) { x.beginPath(); x.moveTo(r * 0.12, 0); x.quadraticCurveTo(r * 0.5, a * r * 1.4, r * 0.85, a * r * 2.2); x.stroke(); }
    x.restore();
  }
  // benang sari
  for (let k = 0; k < 12; k++) {
    const a = rot + (k / 12) * TAU + 0.13, l = r * (0.32 + (k % 3) * 0.06);
    x.strokeStyle = "rgba(240,190,210,.9)"; x.lineWidth = r * 0.03; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l); x.stroke();
    x.fillStyle = "#f4c84e"; x.beginPath(); x.arc(cx + Math.cos(a) * l, cy + Math.sin(a) * l, r * 0.055, 0, TAU); x.fill();
  }
  x.fillStyle = "#c2365f"; x.beginPath(); x.arc(cx, cy, r * 0.1, 0, TAU); x.fill();
}
function sakura(cx0, cy0, cxw, cyh, W, H) {
  const RW = 1600, RH = Math.round((RW * cyh) / cxw), { c, x } = vec(RW, RH, cx0, cy0, cxw, cyh), r = rng(4471);
  const bg = x.createRadialGradient(W / 2, H / 2, 30, W / 2, H / 2, W * 0.6);
  bg.addColorStop(0, "#5e2440"); bg.addColorStop(0.65, "#4a1a32"); bg.addColorStop(1, "#2c0e1e");
  x.fillStyle = bg; x.fillRect(cx0, cy0, cxw, cyh);
  // dahan: dari pojok kiri atas & kanan bawah, menipis ke ujung, dengan kulit kayu bertekstur
  const branches = [];
  const grow = (x0, y0, ang, len, w, depth) => {
    const pts = [[x0, y0]]; let px = x0, py = y0, a = ang;
    const n = 7;
    for (let i = 0; i < n; i++) { a += (r() - 0.5) * 0.55; px += Math.cos(a) * (len / n); py += Math.sin(a) * (len / n); pts.push([px, py]); }
    branches.push({ pts, w });
    if (depth > 0) for (let i = 2; i < n; i += 2) grow(pts[i][0], pts[i][1], a + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.5), len * (0.38 + r() * 0.2), w * 0.5, depth - 1);
  };
  grow(cx0 + 2, cy0 + 46, 0.24, 360, 12, 2); grow(cx0 + 46, cy0 + 2, 0.78, 230, 8, 1);
  grow(cx0 + cxw - 2, cy0 + cyh - 46, Math.PI + 0.26, 350, 12, 2); grow(cx0 + cxw - 56, cy0 + cyh - 2, Math.PI + 0.85, 220, 8, 1);
  for (const { pts, w } of branches) {
    for (let i = 0; i < pts.length - 1; i++) {
      const ww = w * (1 - i / pts.length) + 0.6, [a0, b0] = pts[i], [a1, b1] = pts[i + 1];
      x.lineCap = "round";
      x.strokeStyle = "rgba(0,0,0,.35)"; x.lineWidth = ww + 1.2; x.beginPath(); x.moveTo(a0 + 1, b0 + 1.4); x.lineTo(a1 + 1, b1 + 1.4); x.stroke();
      x.strokeStyle = "#4c2f26"; x.lineWidth = ww; x.beginPath(); x.moveTo(a0, b0); x.lineTo(a1, b1); x.stroke();
      x.strokeStyle = "rgba(170,128,108,.55)"; x.lineWidth = ww * 0.3; x.beginPath(); x.moveTo(a0 - ww * 0.2, b0 - ww * 0.2); x.lineTo(a1 - ww * 0.2, b1 - ww * 0.2); x.stroke();
      for (let k = 0; k < 3; k++) { const t = r(); x.fillStyle = "rgba(20,10,8,.5)"; x.fillRect(mix(a0, a1, t) - ww * 0.3, mix(b0, b1, t) - 0.3, ww * 0.6, 0.6); }
    }
  }
  // bunga & kuncup di sepanjang dahan
  for (const { pts, w } of branches) for (let i = 1; i < pts.length; i++) {
    const [px, py] = pts[i], cnt = w > 7 ? 3 : w > 3 ? 2 : 1;
    for (let k = 0; k < cnt; k++) {
      const bx = px + (r() - 0.5) * 22, by = py + (r() - 0.5) * 22;
      if (r() < 0.2) { x.fillStyle = "#d4507c"; x.beginPath(); x.ellipse(bx, by, 3, 4.4, r() * 3, 0, TAU); x.fill(); x.fillStyle = "#5a3a20"; x.beginPath(); x.ellipse(bx, by + 3.6, 1.6, 1.2, 0, 0, TAU); x.fill(); continue; }
      x.save(); x.shadowColor = "rgba(0,0,0,.5)"; x.shadowBlur = 3; x.shadowOffsetY = 1.2;
      blossom(x, bx, by, 8 + r() * 5, r() * TAU, 0.85 + r() * 0.15); x.restore();
    }
  }
  // kelopak yang berguguran (lebih jarang di tengah supaya area main tetap bersih)
  for (let i = 0; i < 140; i++) {
    const px = cx0 + r() * cxw, py = cy0 + r() * cyh, dc = Math.hypot((px - W / 2) / W, (py - H / 2) / H);
    if (dc < 0.22 && r() < 0.7) continue;
    x.save(); x.translate(px, py); x.rotate(r() * TAU); x.globalAlpha = 0.45 + r() * 0.4;
    x.shadowColor = "rgba(0,0,0,.4)"; x.shadowBlur = 1.5; x.shadowOffsetY = 0.8;
    const pr = 3.6 + r() * 3, g = x.createLinearGradient(0, 0, pr, 0); g.addColorStop(0, "#ff9fc0"); g.addColorStop(1, "#ffe6ef");
    petalPath(x, pr); x.fillStyle = g; x.fill(); x.restore();
  }
  return { alb: c };
}

/* ---------------- Samudra: dasar laut dengan kaustik cahaya yang bergerak ---------------- */
function causticTile(S, G, seed, warp) {
  const P = { c: mk(S, S) }; const x = P.c.getContext("2d"), id = x.createImageData(S, S), d = id.data;
  const sx = (gx, gy) => { const a = ((gx % G) + G) % G, b = ((gy % G) + G) % G; return [gx + 0.15 + hsh(a + seed, b) * 0.7, gy + 0.15 + hsh(a, b + seed * 3) * 0.7]; };
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    let u = (i + 0.5) / S, v = (j + 0.5) / S;
    u += warp * (Math.sin(TAU * (v * 2 + 0.3)) + 0.6 * Math.sin(TAU * (u * 3 + v))); v += warp * (Math.sin(TAU * (u * 2 + 0.7)) + 0.6 * Math.sin(TAU * (v * 3 - u)));
    const X = u * G, Y = v * G, gx = Math.floor(X), gy = Math.floor(Y);
    let f1 = 9, f2 = 9;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) { const [px, py] = sx(gx + ox, gy + oy), dd = Math.hypot(X - px, Y - py); if (dd < f1) { f2 = f1; f1 = dd; } else if (dd < f2) f2 = dd; }
    const e = f2 - f1, k = Math.pow(clamp(1 - e / 0.2, 0, 1), 2.4), o = (j * S + i) * 4;
    d[o] = d[o + 1] = d[o + 2] = k * 255; d[o + 3] = 255;
  }
  x.putImageData(id, 0, 0); return P.c;
}
function ocean(cx0, cy0, cxw, cyh, W, H) {
  const RW = 1024, RH = Math.round((RW * cyh) / cxw), P = pixels(RW, RH, cx0, cy0, cxw, cyh), d = P.d;
  const tA = causticTile(256, 5, 3, 0.035), tB = causticTile(256, 7, 11, 0.025);
  const ga = tA.getContext("2d").getImageData(0, 0, 256, 256).data, gb = tB.getContext("2d").getImageData(0, 0, 256, 256).data;
  const TILE = 150;
  const samp = (g, u, v) => { const i = ((Math.floor(u * 256) % 256) + 256) % 256, j = ((Math.floor(v * 256) % 256) + 256) % 256; return g[(j * 256 + i) * 4] / 255; };
  for (let j = 0; j < RH; j++) for (let i = 0; i < RW; i++) {
    const u = P.U(i), v = P.V(j), dc = Math.min(1, Math.hypot((u - W / 2) / (W * 0.62), (v - H / 2) / (H * 0.68)));
    const depth = 1 - dc * dc, lum = 0.85 + 0.25 * fbm(u * 0.006, v * 0.006, 3);
    let r = mix(5, 16, depth) * lum, g = mix(48, 100, depth) * lum, b = mix(70, 118, depth) * lum;
    // pasir halus bergelombang di dasar
    const rip = 0.5 + 0.5 * Math.sin((u * 0.32 + v * 0.11) + fbm(u * 0.02, v * 0.02, 2) * 6);
    r += rip * 4; g += rip * 6; b += rip * 5;
    const c = Math.max(samp(ga, u / TILE, v / TILE), samp(gb, u / (TILE * 0.73) + 0.4, v / (TILE * 0.73) + 0.2) * 0.75) * (0.55 + 0.45 * depth);
    r += c * 26; g += c * 62; b += c * 60;
    const o = (j * RW + i) * 4; d[o] = clamp(r, 0, 255); d[o + 1] = clamp(g, 0, 255); d[o + 2] = clamp(b, 0, 255); d[o + 3] = 255;
  }
  P.x.putImageData(P.id, 0, 0);
  // ubin emisif berwarna untuk kaustik yang bergerak (diulang & digeser pelan saat bermain)
  const tile = mk(256, 256), tx = tile.getContext("2d");
  tx.drawImage(tA, 0, 0); tx.globalCompositeOperation = "multiply"; tx.fillStyle = "#7fe6ff"; tx.fillRect(0, 0, 256, 256);
  return { alb: P.c, tile, tileSize: TILE * 1.15, anim: "ocean" };
}

/* ---------------- Galaksi: nebula, jalur debu, Bima Sakti & bintang ---------------- */
function galaxy(cx0, cy0, cxw, cyh) {
  const RW = 800, RH = Math.round((RW * cyh) / cxw), P = pixels(RW, RH, cx0, cy0, cxw, cyh), d = P.d;
  // pita Bima Sakti diagonal
  const ax = cx0, ay = cy0 + cyh * 0.82, bx = cx0 + cxw, by = cy0 + cyh * 0.18, L = Math.hypot(bx - ax, by - ay), nx = -(by - ay) / L, ny = (bx - ax) / L;
  for (let j = 0; j < RH; j++) for (let i = 0; i < RW; i++) {
    const u = P.U(i), v = P.V(j), px = u * 0.0042, py = v * 0.0042;
    const q1 = fbm(px, py, 4), q2 = fbm(px + 5.2, py + 1.3, 4);
    const n = fbm(px + 3.5 * q1, py + 3.5 * q2, 5);
    const band = Math.exp(-Math.pow(((u - ax) * nx + (v - ay) * ny) / 120, 2));
    const neb = sm(0.42, 0.85, n), blue = sm(0.35, 0.8, fbm(px * 1.7 + 9, py * 1.7 + 2, 4)), dust = sm(0.5, 0.68, fbm(px * 2.6 + 3, py * 2.6 + 7, 4));
    let r = 5, g = 4, b = 13;
    r += 150 * neb * (0.35 + 0.65 * band); g += 38 * neb * (0.35 + 0.65 * band); b += 120 * neb * (0.35 + 0.65 * band);
    r += 30 * blue * (0.3 + 0.7 * band); g += 70 * blue * (0.3 + 0.7 * band); b += 170 * blue * (0.3 + 0.7 * band);
    const core = band * band * band * (0.6 + 0.4 * q1); r += 70 * core; g += 55 * core; b += 45 * core;
    const dm = 1 - 0.7 * dust * (0.3 + 0.7 * band); r *= dm; g *= dm; b *= dm;
    const k = 0.62, o = (j * RW + i) * 4;
    d[o] = clamp(r * k, 0, 255); d[o + 1] = clamp(g * k, 0, 255); d[o + 2] = clamp(b * k, 0, 255); d[o + 3] = 255;
  }
  P.x.putImageData(P.id, 0, 0);
  // bintang: digambar pada resolusi lebih tinggi, ke albedo dan ke peta emisif (supaya berkilau di bawah lampu)
  const SW = 1600, SH = Math.round((SW * cyh) / cxw);
  const A = vec(SW, SH, cx0, cy0, cxw, cyh), E = vec(SW, SH, cx0, cy0, cxw, cyh), r = rng(9127);
  A.x.drawImage(P.c, cx0, cy0, cxw, cyh);
  E.x.globalAlpha = 0.28; E.x.drawImage(P.c, cx0, cy0, cxw, cyh); E.x.globalAlpha = 1;
  const COLS = ["255,255,255", "205,222,255", "255,242,214", "255,214,170", "180,200,255"];
  let placed = 0;
  while (placed < 2600) {
    const u = cx0 + r() * cxw, v = cy0 + r() * cyh, band = Math.exp(-Math.pow(((u - ax) * nx + (v - ay) * ny) / 140, 2));
    if (r() > 0.25 + 0.75 * band) continue;
    placed++;
    const big = r() < 0.012, rad = big ? 0.9 + r() * 0.5 : 0.18 + Math.pow(r(), 3) * 0.55, col = COLS[(r() * COLS.length) | 0], a = 0.45 + r() * 0.55;
    for (const X of [A.x, E.x]) {
      if (big) {
        const g = X.createRadialGradient(u, v, 0, u, v, rad * 6); g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(0.25, `rgba(${col},${a * 0.35})`); g.addColorStop(1, `rgba(${col},0)`);
        X.fillStyle = g; X.fillRect(u - rad * 6, v - rad * 6, rad * 12, rad * 12);
        X.strokeStyle = `rgba(${col},${a * 0.45})`; X.lineWidth = 0.25;
        X.beginPath(); X.moveTo(u - rad * 7, v); X.lineTo(u + rad * 7, v); X.moveTo(u, v - rad * 7); X.lineTo(u, v + rad * 7); X.stroke();
      }
      X.fillStyle = `rgba(${col},${a})`; X.beginPath(); X.arc(u, v, rad, 0, TAU); X.fill();
    }
  }
  return { alb: A.c, em: E.c, anim: "galaxy" };
}

/* ---------------- Lava: kerak basal dengan retakan magma ---------------- */
function lava(cx0, cy0, cxw, cyh) {
  const RW = 768, RH = Math.round((RW * cyh) / cxw);
  const P = pixels(RW, RH, cx0, cy0, cxw, cyh), ad = P.d;
  const emc = mk(RW, RH), emx = emc.getContext("2d"), ei = emx.createImageData(RW, RH), ed = ei.data;
  const CSZ = 66;
  const seed = (gx, gy) => [(gx + 0.12 + hsh(gx + 91, gy + 7) * 0.76) * CSZ, (gy + 0.12 + hsh(gx + 3, gy + 177) * 0.76) * CSZ];
  for (let j = 0; j < RH; j++) for (let i = 0; i < RW; i++) {
    const u0 = P.U(i), v0 = P.V(j);
    const u = u0 + (fbm(u0 * 0.018, v0 * 0.018, 2) - 0.5) * 22, v = v0 + (fbm(u0 * 0.018 + 40, v0 * 0.018 + 9, 2) - 0.5) * 22;
    const gx = Math.floor(u / CSZ), gy = Math.floor(v / CSZ);
    let f1 = 1e9, f2 = 1e9, id = 0;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const [sx, sy] = seed(gx + ox, gy + oy), dd = Math.hypot(u - sx, v - sy);
      if (dd < f1) { f2 = f1; f1 = dd; id = (gx + ox) * 131 + (gy + oy); } else if (dd < f2) f2 = dd;
    }
    const e = f2 - f1;
    const heat = sm(0.36, 0.74, fbm(u0 * 0.0055 + 13, v0 * 0.0055 + 5, 3));
    const wid = 0.55 + 1.7 * fbm(u * 0.035 + 7, v * 0.035, 2) * (0.35 + heat);
    const core = sm(wid, wid * 0.15, e), glow = Math.exp(-e / (2.2 + 4.5 * heat)), hot = 0.12 + 0.88 * heat;
    const rock = fbm(u * 0.11, v * 0.11, 2), pt = hsh(id, 5), pore = vn(u * 0.6, v * 0.6) > 0.82 ? 0.55 : 1;
    let cr = mix(14, 46, rock * 0.75 + pt * 0.25) * pore, cg = mix(10, 32, rock * 0.75 + pt * 0.25) * pore, cb = mix(9, 26, rock * 0.7 + pt * 0.2) * pore;
    cr += glow * hot * 75; cg += glow * hot * 14; cb += glow * hot * 3;
    const k = core * hot;
    const mr = 255 * Math.min(1, 0.55 + k * 0.9), mg = 255 * Math.min(1, 0.06 + k * k * 0.95), mb = 255 * Math.min(1, k * k * k * 0.6);
    const o = (j * RW + i) * 4;
    ad[o] = Math.min(255, mix(cr, mr, core)); ad[o + 1] = Math.min(255, mix(cg, mg, core)); ad[o + 2] = Math.min(255, mix(cb, mb, core)); ad[o + 3] = 255;
    ed[o] = Math.min(255, mr * k + 255 * glow * hot * 0.2); ed[o + 1] = Math.min(255, mg * k + 60 * glow * hot * 0.2); ed[o + 2] = Math.min(255, mb * k + 8 * glow * hot * 0.2); ed[o + 3] = 255;
  }
  P.x.putImageData(P.id, 0, 0); emx.putImageData(ei, 0, 0);
  return { alb: P.c, em: emc, anim: "lava" };
}

const CACHE = new Map();
/** Kembalikan {alb, em?, tile?, tileSize?, anim?} untuk motif kain; null bila motif tidak dikenal. */
export function bakeCloth(pat, cx0, cy0, cxw, cyh, W, H) {
  const key = [pat, cx0, cy0, cxw, cyh].join("|");
  if (CACHE.has(key)) return CACHE.get(key);
  const f = { camo, carbon, royal, sakura, ocean, galaxy, lava }[pat];
  if (!f) return null;
  const out = f(cx0, cy0, cxw, cyh, W, H);
  CACHE.set(key, out);
  if (CACHE.size > 4) CACHE.delete(CACHE.keys().next().value); // simpan beberapa saja (memori HP)
  return out;
}

/** Pratinjau kain asli untuk toko (memakai hasil yang sama dengan meja, jadi juga mempercepat meja nanti). */
const PREV = new Map();
export function clothPreviewUrl(pat, w = 420) {
  const k = pat + "|" + w;
  if (PREV.has(k)) return PREV.get(k);
  const DCU = 18, W = 920, H = 460, r = bakeCloth(pat, -DCU, -DCU, W + 2 * DCU, H + 2 * DCU, W, H);
  if (!r) return "";
  const h = Math.round((w * (H + 2 * DCU)) / (W + 2 * DCU)), c = mk(w, h), x = c.getContext("2d");
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high"; x.drawImage(r.alb, 0, 0, w, h);
  if (r.em) { x.globalCompositeOperation = "screen"; x.globalAlpha = 0.8; x.drawImage(r.em, 0, 0, w, h); }
  if (r.tile) { x.globalCompositeOperation = "screen"; x.globalAlpha = 0.35; const p = x.createPattern(r.tile, "repeat"); x.setTransform((w / (W + 2 * DCU)) * (r.tileSize / 256), 0, 0, (w / (W + 2 * DCU)) * (r.tileSize / 256), 0, 0); x.fillStyle = p; x.fillRect(0, 0, 256 * 40, 256 * 40); }
  const u = c.toDataURL("image/jpeg", 0.86);
  PREV.set(k, u);
  return u;
}
