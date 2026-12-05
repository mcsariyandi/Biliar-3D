// @ts-nocheck
/* Renderer 3D (Three.js / WebGL): meja, bola, stik, garis bantu, lampu & efek.
   Koordinat meja: x ∈ [0,W], y ∈ [0,H] (permukaan kain), tinggi h ke atas.
   Dunia Three.js: X = x - W/2, Y = h, Z = y - H/2. Satuan = satuan meja (bola pool R = 12.5). */
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

export type Quality = "high" | "med" | "low";

const W = 920, H = 460, F = 46, DCU = 18, TAU = Math.PI * 2;
const TW = W + F * 2, TH = H + F * 2;
const LH = 360;            // tinggi kap lampu di atas kain
const HB = 58, HL = 96;    // tinggi badan meja & kaki
const LAMP_X = [W * 0.2, W * 0.5, W * 0.8];
const FOV = 34;

/* ---------- utilitas ---------- */
const mkCanvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function rng(seed) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let z = Math.imul(seed ^ (seed >>> 15), 1 | seed); z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z; return ((z ^ (z >>> 14)) >>> 0) / 4294967296; };
}
const hexRGB = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const shadeH = (h, f) => `rgb(${hexRGB(h).map((v) => Math.min(255, (v * f) | 0)).join(",")})`;
const rgbaH = (h, a) => `rgba(${hexRGB(h).join(",")},${a})`;
const tintH = (h, f) => `rgb(${hexRGB(h).map((v) => Math.min(255, (v + (255 - v) * f) | 0)).join(",")})`;

/** Kontur persegi panjang yang dipotong/ditambah lingkaran lubang.
 *  outside=false → (persegi − lingkaran)  [kain/slate]
 *  outside=true  → (persegi ∪ lingkaran)  [lubang di rel kayu] */
function pocketOutline(x0, y0, x1, y1, circles, outside) {
  const per = [[x0, (y0 + y1) / 2], [x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, (y0 + y1) / 2]];
  const samples = [];
  for (let i = 0; i < per.length - 1; i++) {
    const [ax, ay] = per[i], [bx, by] = per[i + 1], len = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(len / 1.2));
    for (let k = 0; k < n; k++) samples.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  const inRect = (x, y) => x > x0 && x < x1 && y > y0 && y < y1;
  const which = (p) => circles.findIndex((c) => Math.hypot(p[0] - c.x, p[1] - c.y) < c.r);
  const out = [];
  let inside = -1, entry = null;
  const arc = (c, a, b) => {
    const a0 = Math.atan2(a[1] - c.y, a[0] - c.x), a1 = Math.atan2(b[1] - c.y, b[0] - c.x);
    let d = a1 - a0; while (d <= 0) d += TAU;
    const mid = (s) => { const m = a0 + s / 2; return inRect(c.x + Math.cos(m) * c.r, c.y + Math.sin(m) * c.r); };
    const s = mid(d) === !outside ? d : d - TAU;
    const n = Math.max(6, Math.ceil((Math.abs(s) * c.r) / 1.2));
    for (let i = 0; i <= n; i++) { const t = a0 + (s * i) / n; out.push([c.x + Math.cos(t) * c.r, c.y + Math.sin(t) * c.r]); }
  };
  for (const p of samples) {
    const k = which(p);
    if (inside < 0) { if (k < 0) out.push(p); else { inside = k; entry = p; } }
    else if (k !== inside) { arc(circles[inside], entry, p); inside = k; if (k >= 0) entry = p; else out.push(p); }
  }
  return out;
}
const toShape = (pts) => pts.map(([x, y]) => new THREE.Vector2(x - W / 2, -(y - H / 2)));

/** Extrude bentuk 2D (koordinat shape) → mesh tegak: alas di y=y0, tutup atas di y=y1. */
function extrudeUp(shape, y0, y1, bevel) {
  const bt = bevel ? bevel.t : 0;
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.1, y1 - y0 - 2 * bt), curveSegments: 24, steps: 1,
    bevelEnabled: !!bevel, bevelThickness: bt, bevelSize: bevel ? bevel.s : 0, bevelSegments: bevel ? bevel.n : 0,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0 + bt, 0);
  return g;
}
function planarUV(g, x0, z0, x1, z1) {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getX(i) - x0) / (x1 - x0); uv[i * 2 + 1] = 1 - (p.getZ(i) - z0) / (z1 - z0); }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

/* ---------- tekstur prosedural ---------- */
function noiseTile(size, seed, amp) {
  const c = mkCanvas(size, size), x = c.getContext("2d"), im = x.createImageData(size, size), r = rng(seed);
  for (let i = 0; i < size * size; i++) { const v = 128 + (r() - 0.5) * 2 * amp; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
  x.putImageData(im, 0, 0);
  return c;
}
function radialTex(stops, size = 128) {
  const c = mkCanvas(size, size), x = c.getContext("2d"), h = size / 2, g = x.createRadialGradient(h, h, 0, h, h, h);
  for (const [o, col] of stops) g.addColorStop(o, col);
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/* ---------- gaya bola (sama dengan engine) ---------- */
const COL = [null, [244, 194, 13], [31, 79, 216], [216, 38, 47], [107, 47, 166], [242, 122, 15], [27, 138, 61], [122, 29, 29], [21, 21, 21]];
const SCOL = { 1: [196, 24, 32], 16: [246, 206, 40], 17: [22, 122, 62], 18: [128, 72, 32], 19: [28, 80, 205], 20: [240, 130, 165], 21: [26, 26, 28] };
let BCOL = COL;
export function ballStyle(n, rules) {
  if (rules === "carom") return { col: n === 1 ? [242, 200, 40] : n === 2 ? [205, 30, 40] : [246, 244, 236], stripe: false, num: 0, plainCue: true };
  if (n === 0) return { col: [246, 244, 236], stripe: false, num: 0 };
  if (rules === "snooker") return { col: n <= 15 ? SCOL[1] : SCOL[n], stripe: false, num: 0 };
  return { col: BCOL[n > 8 ? n - 8 : n], stripe: n > 8, num: n };
}
const DOTS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const numMasks = {};
function numMask(n) {
  if (numMasks[n]) return numMasks[n];
  const S = 128, c = mkCanvas(S, S), x = c.getContext("2d");
  x.fillStyle = "#000"; x.font = `bold ${n > 9 ? 70 : 86}px system-ui,"Segoe UI",Roboto,Arial,sans-serif`; x.textAlign = "center"; x.textBaseline = "middle";
  if (n > 9) { x.save(); x.translate(S / 2, S * 0.54); x.scale(0.86, 1); x.fillText(String(n), 0, 0); x.restore(); } else x.fillText(String(n), S / 2, S * 0.55);
  if (n === 6 || n === 9) { x.fillRect(S * 0.34, S * 0.86, S * 0.32, S * 0.05); } // garis bawah penanda 6/9
  const d = x.getImageData(0, 0, S, S).data, a = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) a[i] = d[i * 4 + 3] / 255;
  return (numMasks[n] = a);
}
/** Tekstur equirectangular bola. Mesh diputar rotateX(π/2) sehingga lingkaran angka
 *  berada di ekuator tekstur (tanpa distorsi kutub). q = ruang lokal bola versi engine. */
function ballTexture(n, rules) {
  const Wc = 512, Hc = 256, c = mkCanvas(Wc, Hc), x = c.getContext("2d"), im = x.createImageData(Wc, Hc), d = im.data;
  const st = ballStyle(n, rules), col = st.col, mask = st.num ? numMask(st.num) : null, MS = 128;
  const aaS = 0.018, CR = 0.885, NR = 0.47;
  const CP = new Float32Array(Wc), SP = new Float32Array(Wc);
  for (let i = 0; i < Wc; i++) { const ph = (TAU * (i + 0.5)) / Wc; CP[i] = Math.cos(ph); SP[i] = Math.sin(ph); }
  const plain = (n !== 0 || st.plainCue) && !st.num;
  for (let j = 0; j < Hc; j++) {
    const th = (Math.PI * (j + 0.5)) / Hc, ct = Math.cos(th), sth = Math.sin(th);
    if (plain) { for (let i = 0; i < Wc; i++) { const o = (j * Wc + i) * 4; d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = 255; } continue; }
    for (let i = 0; i < Wc; i++) {
      const dx = -CP[i] * sth, dy = ct, dz = SP[i] * sth;
      const qx = dx, qy = dy, qz = -dz;
      let r = col[0], g = col[1], b = col[2];
      if (n === 0 && !st.plainCue) {
        for (const D of DOTS) {
          const dd = qx * D[0] + qy * D[1] + qz * D[2], e = smooth(0.986, 0.99, dd);
          if (e > 0) { r += (200 - r) * e; g += (22 - g) * e; b += (36 - b) * e; }
        }
      } else if (st.num) {
        if (st.stripe) { const e = smooth(0.58 - aaS, 0.58 + aaS, Math.abs(qy)); r += (246 - r) * e; g += (244 - g) * e; b += (236 - b) * e; }
        const e = smooth(CR - 0.006, CR + 0.006, Math.abs(qz));
        if (e > 0) {
          r += (246 - r) * e; g += (244 - g) * e; b += (236 - b) * e;
          const sg = qz > 0 ? 1 : -1, bu = ((sg * qx) / NR * 0.5 + 0.5) * (MS - 1), bv = (-qy / NR * 0.5 + 0.5) * (MS - 1);
          if (bu >= 0 && bu < MS - 1 && bv >= 0 && bv < MS - 1) {
            const u0 = bu | 0, v0 = bv | 0, fu = bu - u0, fv = bv - v0;
            const ink = (mask[v0 * MS + u0] * (1 - fu) + mask[v0 * MS + u0 + 1] * fu) * (1 - fv) + (mask[(v0 + 1) * MS + u0] * (1 - fu) + mask[(v0 + 1) * MS + u0 + 1] * fu) * fv;
            const m = ink * e; r += (16 - r) * m; g += (16 - g) * m; b += (18 - b) * m;
          }
        }
      }
      const o = (j * Wc + i) * 4; d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
    }
  }
  x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/* ---------- stik ---------- */
const GLOW_PAT = { stars: 1, flames: 1, lightning: 1, waves: 1, hex: 1, rainbow: 1, nebula: 1 };
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
/** Motif stik pada zona [fa,fb] (fraksi panjang). ctxs: [albedo, emissive|null]. Horizontal = keliling (dibungkus). */
function cuePattern(ctxs, skin, Y, Wc, fa, fb, zi) {
  const pat = skin.pattern, col = skin.patCol || skin.accent || "#ffffff", r = rng(hashStr(skin.id) + zi * 977);
  const y0 = Y(fb), y1 = Y(fa), hh = y1 - y0;
  const glow = !!GLOW_PAT[pat];
  for (let ci = 0; ci < ctxs.length; ci++) {
    const x = ctxs[ci]; if (!x || (ci === 1 && !glow)) continue;
    const em = ci === 1, rr = rng(hashStr(skin.id) + zi * 977); // urutan acak sama di kedua kanvas
    x.save(); x.beginPath(); x.rect(0, y0, Wc, hh); x.clip();
    for (const ox of [-Wc, 0, Wc]) {
      x.save(); x.translate(ox, 0);
      const R2 = rng(hashStr(skin.id) + zi * 977 + 5);
      if (pat === "stars") {
        for (let i = 0; i < hh / 9; i++) { const u = R2() * Wc, v = y0 + R2() * hh, s0 = 0.5 + R2() * 1.4; x.fillStyle = em ? "#fff" : col; x.globalAlpha = 0.5 + R2() * 0.5; x.beginPath(); x.arc(u, v, s0, 0, TAU); x.fill(); }
      } else if (pat === "flames") {
        for (let k = 0; k < 6; k++) {
          const u = ((k + 0.5) / 6) * Wc + (R2() - 0.5) * 4, base = y1, tip = y0 + R2() * hh * 0.45, w = Wc / 6 * (0.7 + R2() * 0.5);
          const g = x.createLinearGradient(0, base, 0, tip);
          g.addColorStop(0, em ? "#ffffff" : "#ffe27a"); g.addColorStop(0.35, em ? "rgba(255,255,255,.85)" : col); g.addColorStop(1, em ? "rgba(255,255,255,0)" : "rgba(255,60,10,0)");
          x.fillStyle = g; x.beginPath(); x.moveTo(u - w / 2, base);
          x.bezierCurveTo(u - w * 0.7, base - (base - tip) * 0.45, u + w * 0.25, base - (base - tip) * 0.6, u + (R2() - 0.5) * 6, tip);
          x.bezierCurveTo(u - w * 0.1, base - (base - tip) * 0.55, u + w * 0.7, base - (base - tip) * 0.4, u + w / 2, base); x.fill();
        }
      } else if (pat === "camo") {
        const cols = [col, "rgba(20,24,12,.85)", "rgba(150,140,95,.7)"];
        for (let i = 0; i < hh / 5; i++) { x.fillStyle = cols[i % 3]; x.beginPath(); x.ellipse(R2() * Wc, y0 + R2() * hh, 3 + R2() * 7, 5 + R2() * 14, R2() * 3, 0, TAU); x.fill(); }
      } else if (pat === "lightning") {
        x.strokeStyle = em ? "#fff" : col; x.lineWidth = em ? 2.2 : 1.6; x.lineJoin = "round";
        if (!em) { x.shadowColor = col; x.shadowBlur = 4; }
        for (let k = 0; k < 4; k++) {
          let u = ((k + 0.3 + R2() * 0.4) / 4) * Wc, v = y1; x.beginPath(); x.moveTo(u, v);
          while (v > y0) { v -= 8 + R2() * 18; u += (R2() - 0.5) * 16; x.lineTo(u, v); }
          x.stroke();
        }
      } else if (pat === "scales") {
        const sw = 10.67, sh = 9;
        x.strokeStyle = col; x.lineWidth = 1.1;
        for (let row = 0, v = y1; v > y0 - sh; v -= sh, row++) for (let u = (row % 2) * sw / 2; u < Wc + sw; u += sw) {
          x.fillStyle = `rgba(0,0,0,${0.12 + R2() * 0.12})`; x.beginPath(); x.arc(u, v, sw / 2, Math.PI, 0); x.fill(); x.globalAlpha = 0.85; x.stroke(); x.globalAlpha = 1;
        }
      } else if (pat === "waves") {
        x.strokeStyle = em ? "rgba(255,255,255,.8)" : col; x.lineWidth = 1.3; x.globalAlpha = em ? 0.6 : 0.75;
        for (let v = y0 + 6; v < y1; v += 12) { x.beginPath(); for (let u = 0; u <= Wc; u += 2) x.lineTo(u, v + Math.sin((u / Wc) * TAU * 2 + v * 0.05) * 3.5); x.stroke(); }
      } else if (pat === "stripes") {
        x.fillStyle = col;
        for (let i = 0; i < hh / 16; i++) {
          const v = y0 + R2() * hh, u = R2() * Wc, l = 14 + R2() * 22, t = 2 + R2() * 3;
          x.beginPath(); x.moveTo(u - l / 2, v); x.quadraticCurveTo(u, v - t * 2, u + l / 2, v + (R2() - 0.5) * 6); x.quadraticCurveTo(u, v + t, u - l / 2, v); x.fill();
        }
      } else if (pat === "petals") {
        for (let i = 0; i < hh / 26; i++) {
          const u = R2() * Wc, v = y0 + R2() * hh, rad = 2.2 + R2() * 1.6;
          x.fillStyle = col; x.globalAlpha = 0.85;
          for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU; x.beginPath(); x.ellipse(u + Math.cos(a) * rad, v + Math.sin(a) * rad, rad * 0.75, rad * 0.5, a, 0, TAU); x.fill(); }
          x.fillStyle = "#ffd36b"; x.beginPath(); x.arc(u, v, rad * 0.4, 0, TAU); x.fill(); x.globalAlpha = 1;
        }
      } else if (pat === "hex") {
        const a = 5.33, hx = a * Math.sqrt(3); x.strokeStyle = em ? "rgba(255,255,255,.9)" : col; x.lineWidth = em ? 1 : 0.9;
        for (let row = 0, v = y0; v < y1 + a * 2; v += a * 1.5, row++) for (let u = (row % 2) * hx / 2; u < Wc + hx; u += hx) {
          x.beginPath(); for (let k = 0; k <= 6; k++) { const t = (k / 6) * TAU + Math.PI / 6; x.lineTo(u + Math.cos(t) * a, v + Math.sin(t) * a); } x.stroke();
        }
      } else if (pat === "marble") {
        x.strokeStyle = col; x.globalAlpha = 0.55;
        for (let k = 0; k < hh / 60 + 2; k++) { let u = R2() * Wc, v = y1 - R2() * hh; x.lineWidth = 0.5 + R2() * 1.3; x.beginPath(); x.moveTo(u, v); for (let j = 0; j < 14; j++) { u += (R2() - 0.5) * 10; v -= 4 + R2() * 10; x.lineTo(u, v); } x.stroke(); }
        x.globalAlpha = 1;
      } else if (pat === "rainbow") {
        const hues = 6, bh = hh / (hues * 2);
        for (let i = 0; i < hues * 2; i++) { x.fillStyle = em ? `rgba(255,255,255,${0.5 + (i % 2) * 0.2})` : `hsl(${(i * 360) / hues % 360},95%,58%)`; x.fillRect(0, y0 + i * bh, Wc, bh + 0.5); }
      } else if (pat === "nebula") {
        if (!em) for (let i = 0; i < hh / 40; i++) { const u = R2() * Wc, v = y0 + R2() * hh, rad = 8 + R2() * 18, g = x.createRadialGradient(u, v, 0, u, v, rad); const c2 = i % 2 ? col : skin.accent || "#6fb6ff"; g.addColorStop(0, c2 + "88"); g.addColorStop(1, c2 + "00"); x.fillStyle = g; x.fillRect(u - rad, v - rad, rad * 2, rad * 2); }
        for (let i = 0; i < hh / 7; i++) { const u = R2() * Wc, v = y0 + R2() * hh; x.fillStyle = "#fff"; x.globalAlpha = 0.3 + R2() * 0.7; x.fillRect(u, v, R2() < 0.1 ? 1.6 : 0.9, R2() < 0.1 ? 1.6 : 0.9); }
        x.globalAlpha = 1;
      }
      x.restore();
    }
    x.restore();
    void rr; void r;
  }
}

function cueTextures(skin, neon) {
  const Wc = 64, Hc = 2048, c = mkCanvas(Wc, Hc), x = c.getContext("2d");
  const glowPat = !neon && skin.pattern && GLOW_PAT[skin.pattern];
  const ec = glowPat ? mkCanvas(Wc, Hc) : null, ex = ec ? ec.getContext("2d") : null;
  if (ex) { ex.fillStyle = "#000"; ex.fillRect(0, 0, Wc, Hc); }
  const rc = mkCanvas(8, Hc), rx = rc.getContext("2d");
  const Y = (f) => Hc * (1 - f); // f=0 ujung (tip) → baris bawah kanvas
  const band = (fa, fb, col, rough = 0.32, metal = 0) => {
    x.fillStyle = col; x.fillRect(0, Y(fb), Wc, Y(fa) - Y(fb) + 1);
    rx.fillStyle = `rgb(0,${Math.round(rough * 255)},${Math.round(metal * 255)})`; rx.fillRect(0, Y(fb), 8, Y(fa) - Y(fb) + 1);
  };
  const grad = (fa, fb, a, b, rough = 0.3) => {
    const g = x.createLinearGradient(0, Y(fa), 0, Y(fb)); g.addColorStop(0, a); g.addColorStop(1, b);
    x.fillStyle = g; x.fillRect(0, Y(fb), Wc, Y(fa) - Y(fb) + 1);
    rx.fillStyle = `rgb(0,${Math.round(rough * 255)},0)`; rx.fillRect(0, Y(fb), 8, Y(fa) - Y(fb) + 1);
  };
  const FJ = 0.48, fore = skin.fore || skin.shaft[1], pts = skin.points || skin.butt[0], wrap = skin.wrap || "#1b1a1c", ring = skin.ring || skin.accent || skin.ferrule;
  band(0, 0.012, skin.tip, 0.9);
  band(0.012, 0.036, skin.ferrule, 0.25);
  grad(0.036, FJ, skin.shaft[0], skin.shaft[1], 0.28);
  // serat kayu halus di shaft
  if (!neon && skin.id !== "carbon") {
    const r = rng(7);
    for (let i = 0; i < 26; i++) { x.strokeStyle = `rgba(110,70,25,${0.05 + r() * 0.08})`; x.lineWidth = 0.6 + r(); const u = r() * Wc; x.beginPath(); x.moveTo(u, Y(0.04)); x.lineTo(u + (r() - 0.5) * 6, Y(FJ)); x.stroke(); }
  }
  if (!neon && skin.pattern && (skin.pattern === "nebula" || skin.rarity === "legendary" || (skin.rarity === "epic" && GLOW_PAT[skin.pattern])))
    cuePattern([x, ex], skin, Y, Wc, skin.pattern === "nebula" ? 0.05 : 0.2, FJ - 0.005, 2);
  band(FJ, FJ + 0.016, "#c9ced6", 0.22, 1);
  band(FJ + 0.004, FJ + 0.006, "#3a3c42", 0.4, 1); band(FJ + 0.011, FJ + 0.013, "#3a3c42", 0.4, 1);
  grad(FJ + 0.016, 0.7, fore, fore, 0.26);
  if (!neon && skin.pattern) cuePattern([x, ex], skin, Y, Wc, FJ + 0.016, 0.7, 0);
  // "points": 4 sisipan runcing mengelilingi forearm
  for (let k = 0; k < 4; k++) {
    const u = ((k + 0.5) / 4) * Wc, hw = Wc * 0.085;
    x.beginPath(); x.moveTo(u - hw, Y(0.7)); x.lineTo(u, Y(0.53)); x.lineTo(u + hw, Y(0.7)); x.closePath();
    x.fillStyle = pts; x.fill(); x.strokeStyle = ring; x.lineWidth = 1.2; x.stroke();
  }
  band(0.7, 0.708, ring, 0.25, skin.ring ? 0.6 : 0);
  band(0.708, 0.86, wrap, 0.85);
  for (let f = 0.709; f < 0.859; f += 0.0035) { x.fillStyle = "rgba(255,255,255,.07)"; x.fillRect(0, Y(f + 0.0014), Wc, 2); x.fillStyle = "rgba(0,0,0,.25)"; x.fillRect(0, Y(f + 0.003), Wc, 2); }
  band(0.86, 0.868, ring, 0.25, skin.ring ? 0.6 : 0);
  grad(0.868, 0.986, skin.butt[0], skin.butt[1], 0.24);
  if (!neon && skin.pattern) cuePattern([x, ex], skin, Y, Wc, 0.868, 0.986, 1);
  band(0.9, 0.904, ring, 0.25, 0.6); band(0.952, 0.956, ring, 0.25, 0.6);
  band(0.986, 1, "#0b0b0c", 0.8);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const rm = new THREE.CanvasTexture(rc);
  const em = ec ? new THREE.CanvasTexture(ec) : null;
  if (em) em.colorSpace = THREE.SRGBColorSpace;
  return { map, rm, em, canvas: c };
}

/** Gambar pratinjau stik mendatar (untuk toko): ujung di kiri, pangkal di kanan. */
export function cuePreviewUrl(skin, w = 560, h = 30) {
  const { map, rm, em, canvas } = cueTextures(skin, false);
  map.dispose(); rm.dispose(); if (em) em.dispose();
  const o = mkCanvas(w, h), x = o.getContext("2d");
  const tip = h * 0.36, butt = h * 0.94;
  x.beginPath(); x.moveTo(0, h / 2 - tip / 2); x.lineTo(w, h / 2 - butt / 2); x.lineTo(w, h / 2 + butt / 2); x.lineTo(0, h / 2 + tip / 2); x.closePath(); x.clip();
  x.save(); x.setTransform(0, h / canvas.width, -w / canvas.height, 0, w, 0); x.drawImage(canvas, 0, 0); x.restore();
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "rgba(255,255,255,.35)"); g.addColorStop(0.35, "rgba(255,255,255,0)"); g.addColorStop(0.7, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,.45)");
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  return o.toDataURL();
}

/** Motif kain meja (dibuat halus supaya bola tetap mudah terlihat). Mengembalikan tekstur emisif (lava) atau null. */
function paintClothPattern(c2, pat, cx0, cy0, cxw, cyh, pw, ph, CS) {
  const r = rng(hashStr(pat) + 17);
  c2.save();
  if (pat === "galaxy") {
    for (let i = 0; i < 14; i++) {
      const x = cx0 + r() * cxw, y = cy0 + r() * cyh, rad = 60 + r() * 160, g = c2.createRadialGradient(x, y, 0, x, y, rad);
      const col = ["255,122,217", "111,182,255", "160,110,255"][i % 3];
      g.addColorStop(0, `rgba(${col},.16)`); g.addColorStop(1, `rgba(${col},0)`); c2.fillStyle = g; c2.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    for (let i = 0; i < 900; i++) { c2.fillStyle = `rgba(255,255,255,${0.15 + r() * 0.5})`; const s0 = r() < 0.06 ? 1.3 : 0.55; c2.fillRect(cx0 + r() * cxw, cy0 + r() * cyh, s0, s0); }
  } else if (pat === "camo") {
    const cols = ["rgba(40,52,24,.55)", "rgba(110,120,70,.38)", "rgba(25,30,14,.5)", "rgba(80,92,48,.45)"];
    for (let i = 0; i < 260; i++) { c2.fillStyle = cols[i % 4]; c2.beginPath(); c2.ellipse(cx0 + r() * cxw, cy0 + r() * cyh, 14 + r() * 34, 9 + r() * 22, r() * 3, 0, TAU); c2.fill(); }
  } else if (pat === "royal") {
    c2.strokeStyle = "rgba(212,175,55,.32)"; c2.lineWidth = 1.4; c2.strokeRect(16, 16, W - 32, H - 32);
    c2.strokeStyle = "rgba(212,175,55,.18)"; c2.lineWidth = 0.8; c2.strokeRect(21, 21, W - 42, H - 42);
    const cx = W / 2, cy = H / 2;
    c2.strokeStyle = "rgba(212,175,55,.3)"; c2.lineWidth = 1.6; c2.beginPath(); c2.arc(cx, cy, 52, 0, TAU); c2.stroke();
    c2.lineWidth = 0.8; c2.beginPath(); c2.arc(cx, cy, 46, 0, TAU); c2.stroke();
    for (let k = 0; k < 16; k++) { const a = (k / 16) * TAU; c2.beginPath(); c2.moveTo(cx + Math.cos(a) * 46, cy + Math.sin(a) * 46); c2.lineTo(cx + Math.cos(a) * (k % 2 ? 36 : 28), cy + Math.sin(a) * (k % 2 ? 36 : 28)); c2.stroke(); }
    // mahkota kecil
    c2.fillStyle = "rgba(212,175,55,.3)"; c2.beginPath(); c2.moveTo(cx - 16, cy + 8); c2.lineTo(cx - 16, cy - 6); c2.lineTo(cx - 8, cy + 1); c2.lineTo(cx, cy - 12); c2.lineTo(cx + 8, cy + 1); c2.lineTo(cx + 16, cy - 6); c2.lineTo(cx + 16, cy + 8); c2.closePath(); c2.fill();
    for (const [x, y] of [[40, 40], [W - 40, 40], [40, H - 40], [W - 40, H - 40]]) { c2.save(); c2.translate(x, y); c2.rotate(Math.PI / 4); c2.strokeStyle = "rgba(212,175,55,.28)"; c2.strokeRect(-6, -6, 12, 12); c2.restore(); }
  } else if (pat === "ocean") {
    c2.lineWidth = 1.1;
    for (let i = 0; i < 420; i++) {
      let x = cx0 + r() * cxw, y = cy0 + r() * cyh; c2.strokeStyle = `rgba(200,250,255,${0.05 + r() * 0.08})`; c2.beginPath(); c2.moveTo(x, y);
      for (let j = 0; j < 4; j++) { const nx = x + (r() - 0.5) * 50, ny = y + (r() - 0.5) * 50; c2.quadraticCurveTo((x + nx) / 2 + (r() - 0.5) * 20, (y + ny) / 2 + (r() - 0.5) * 20, nx, ny); x = nx; y = ny; }
      c2.stroke();
    }
  } else if (pat === "carbon") {
    const sz = 5;
    for (let y = cy0, row = 0; y < cy0 + cyh; y += sz, row++) for (let x = cx0 + ((row % 2) * sz) / 2, col = 0; x < cx0 + cxw; x += sz, col++) {
      c2.fillStyle = (row + col) % 2 ? "rgba(255,255,255,.045)" : "rgba(0,0,0,.12)"; c2.fillRect(x, y, sz * 0.92, sz * 0.92);
    }
  } else if (pat === "sakura") {
    for (let i = 0; i < 110; i++) {
      const x = cx0 + r() * cxw, y = cy0 + r() * cyh, rad = 3 + r() * 4, a0 = r() * TAU;
      c2.fillStyle = `rgba(255,${215 + r() * 40 | 0},235,${0.1 + r() * 0.12})`;
      for (let k = 0; k < 5; k++) { const a = a0 + (k / 5) * TAU; c2.beginPath(); c2.ellipse(x + Math.cos(a) * rad, y + Math.sin(a) * rad, rad * 0.8, rad * 0.5, a, 0, TAU); c2.fill(); }
    }
  } else if (pat === "lava") {
    // kerak lava: lempeng batuan vulkanik (Worley/Voronoi) dengan retakan magma yang menyala.
    // Dihitung per piksel sekali saat meja dibangun; albedo + peta emisif (bercahaya) dari data yang sama.
    const RW = 768, RH = Math.round((RW * cyh) / cxw), ck = [RW, RH, cx0, cy0, cxw, cyh].join(",");
    if (!LAVA_CACHE || LAVA_CACHE.k !== ck) LAVA_CACHE = { k: ck, ...lavaBake(RW, RH, cx0, cy0, cxw, cyh) };
    const { alb, emc } = LAVA_CACHE;
    c2.imageSmoothingEnabled = true; c2.drawImage(alb, cx0, cy0, cxw, cyh);
    const ec = mkCanvas(pw, ph), ex = ec.getContext("2d");
    ex.imageSmoothingEnabled = true; ex.drawImage(emc, 0, 0, pw, ph);
    c2.restore();
    const t = new THREE.CanvasTexture(ec); t.colorSpace = THREE.SRGBColorSpace; t.userData = { lava: true }; return t;
  }
  c2.restore();
  return null;
}
/** dihitung sekali per sesi (berat), lalu dipakai ulang setiap meja dibangun */
let LAVA_CACHE = null;
function lavaBake(RW, RH, cx0, cy0, cxw, cyh) {
  {
    const alb = mkCanvas(RW, RH), ax = alb.getContext("2d"), ai = ax.createImageData(RW, RH), ad = ai.data;
    const emc = mkCanvas(RW, RH), emx = emc.getContext("2d"), ei = emx.createImageData(RW, RH), ed = ei.data;
    const hsh = (x, y) => { let h = (x * 374761393 + y * 668265263) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    const vn = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      const a = hsh(xi, yi), b = hsh(xi + 1, yi), c = hsh(xi, yi + 1), d = hsh(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
    const fbm = (x, y, o) => { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < o; i++) { s += vn(x * f, y * f) * a; n += a; a *= 0.5; f *= 2.03; } return s / n; };
    const CSZ = 66; // ukuran rata-rata lempeng kerak (satuan meja)
    const seed = (gx, gy) => [(gx + 0.12 + hsh(gx + 91, gy + 7) * 0.76) * CSZ, (gy + 0.12 + hsh(gx + 3, gy + 177) * 0.76) * CSZ];
    const mix = (a, b, t) => a + (b - a) * t, sm = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
    for (let j = 0; j < RH; j++) {
      for (let i = 0; i < RW; i++) {
        const u0 = cx0 + ((i + 0.5) / RW) * cxw, v0 = cy0 + ((j + 0.5) / RH) * cyh;
        // lengkungkan ruang supaya retakan tidak lurus
        const u = u0 + (fbm(u0 * 0.018, v0 * 0.018, 2) - 0.5) * 22, v = v0 + (fbm(u0 * 0.018 + 40, v0 * 0.018 + 9, 2) - 0.5) * 22;
        const gx = Math.floor(u / CSZ), gy = Math.floor(v / CSZ);
        let f1 = 1e9, f2 = 1e9, id = 0;
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
          const [sx, sy] = seed(gx + ox, gy + oy), d = Math.hypot(u - sx, v - sy);
          if (d < f1) { f2 = f1; f1 = d; id = (gx + ox) * 131 + (gy + oy); } else if (d < f2) f2 = d;
        }
        const e = f2 - f1; // ~2× jarak ke tepi lempeng
        const heat = sm(0.36, 0.74, fbm(u0 * 0.0055 + 13, v0 * 0.0055 + 5, 3)); // zona panas skala besar
        const wid = 0.55 + 1.7 * fbm(u * 0.035 + 7, v * 0.035, 2) * (0.35 + heat);
        const core = sm(wid, wid * 0.15, e);
        const glow = Math.exp(-e / (2.2 + 4.5 * heat));
        const hot = 0.12 + 0.88 * heat;
        // kerak: batu basal gelap berpori, tiap lempeng sedikit beda warna, tepi lempeng terpanggang kemerahan
        const rock = fbm(u * 0.11, v * 0.11, 2), pt = hsh(id, 5), pore = vn(u * 0.6, v * 0.6) > 0.82 ? 0.55 : 1;
        let cr = mix(14, 46, rock * 0.75 + pt * 0.25) * pore, cg = mix(10, 32, rock * 0.75 + pt * 0.25) * pore, cb = mix(9, 26, rock * 0.7 + pt * 0.2) * pore;
        cr += glow * hot * 75; cg += glow * hot * 14; cb += glow * hot * 3;
        // warna magma: merah tua → jingga → kuning keputihan di inti retakan yang paling panas
        const k = core * hot;
        const mr = 255 * Math.min(1, 0.55 + k * 0.9), mg = 255 * Math.min(1, 0.06 + k * k * 0.95), mb = 255 * Math.min(1, k * k * k * 0.6);
        const o = (j * RW + i) * 4;
        ad[o] = Math.min(255, mix(cr, mr, core)); ad[o + 1] = Math.min(255, mix(cg, mg, core)); ad[o + 2] = Math.min(255, mix(cb, mb, core)); ad[o + 3] = 255;
        ed[o] = Math.min(255, mr * k + 255 * glow * hot * 0.2); ed[o + 1] = Math.min(255, mg * k + 60 * glow * hot * 0.2); ed[o + 2] = Math.min(255, mb * k + 8 * glow * hot * 0.2); ed[o + 3] = 255;
      }
    }
    ax.putImageData(ai, 0, 0); emx.putImageData(ei, 0, 0);
    return { alb, emc };
  }
}

/* ======================================================================= */
export function createRenderer3D(glc: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas: glc, antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 4, 9000);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null;
  let quality: Quality = "high";
  let V = { cw: 800, ch: 400, dpr: 1, s: 0.6, ox: 0, oy: 0, view: { x: 0, y: 0, w: 800, h: 400 } };
  const cam = { yaw: 0, tilt: 0, zoom: 1, fx: W / 2, fy: H / 2 };
  let shake = [0, 0];

  /* ---- cahaya ---- */
  const hemi = new THREE.HemisphereLight(0x3a332b, 0x0a0908, 0.55);
  scene.add(hemi);
  const fill = new THREE.DirectionalLight(0xffd9b0, 0.35); fill.position.set(0, 120, 900); scene.add(fill);
  const fill2 = new THREE.DirectionalLight(0xffd9b0, 0.2); fill2.position.set(0, 120, -900); scene.add(fill2);
  const spots = LAMP_X.map((lx) => {
    const s = new THREE.SpotLight(0xfff0d8, 1.7e5, 0, 1.08, 0.75, 2);
    s.position.set(lx - W / 2, LH, 0); s.target.position.set(lx - W / 2, 0, 0);
    s.castShadow = true;
    s.shadow.mapSize.set(1024, 1024); s.shadow.bias = -0.0004; s.shadow.normalBias = 0.6; s.shadow.radius = 5; s.shadow.blurSamples = 10;
    s.shadow.camera.near = 150; s.shadow.camera.far = 700;
    scene.add(s); scene.add(s.target);
    return s;
  });

  /* ---- grup objek ---- */
  const tableG = new THREE.Group(), ballG = new THREE.Group(), fxG = new THREE.Group(), lampG = new THREE.Group();
  scene.add(tableG, ballG, fxG, lampG);
  const disposeGroup = (g) => {
    g.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of ms) { for (const k of ["map", "emissiveMap", "bumpMap", "roughnessMap", "metalnessMap", "alphaMap"]) if (m[k] && !m[k].userData.keep) m[k].dispose(); m.dispose(); }
    });
    g.clear();
  };

  /* ---- tekstur bersama ---- */
  const feltNoise = new THREE.CanvasTexture(noiseTile(256, 911, 46)); feltNoise.wrapS = feltNoise.wrapT = THREE.RepeatWrapping; feltNoise.userData.keep = true;
  const blobTex = radialTex([[0, "rgba(0,0,0,.95)"], [0.32, "rgba(0,0,0,.7)"], [0.62, "rgba(0,0,0,.22)"], [1, "rgba(0,0,0,0)"]]); blobTex.userData.keep = true;
  const glowTex = radialTex([[0, "rgba(255,255,255,1)"], [0.25, "rgba(255,255,255,.55)"], [0.6, "rgba(255,255,255,.14)"], [1, "rgba(255,255,255,0)"]]); glowTex.userData.keep = true;
  const dotTex = radialTex([[0, "rgba(255,255,255,1)"], [0.5, "rgba(255,255,255,.6)"], [1, "rgba(255,255,255,0)"]], 64); dotTex.userData.keep = true;
  const dashRingTex = (() => {
    const S = 256, c = mkCanvas(S, S), x = c.getContext("2d");
    x.strokeStyle = "#fff"; x.lineWidth = 9; x.setLineDash([22, 16]); x.lineCap = "round";
    x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 8, 0, TAU); x.stroke();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.userData.keep = true; return t;
  })();
  const dashTex = (() => { const c = mkCanvas(32, 4), x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, 18, 4); const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.userData.keep = true; return t; })();

  /* ====== Meja ====== */
  let T = null; // parameter meja aktif
  let tableKey = "", neonMats = [], lavaMat = null;
  function setTable(p) {
    // p: { rules, neon, cloth:{h,s}, woodStops, neonA, neonB, pockets, R, headX, footX, snl, colourIds }
    const key = JSON.stringify([p.rules === "snooker" ? "s" : p.rules === "carom" ? "c" : "p", p.neon, p.cloth, p.woodStops, p.neon ? [p.neonA, p.neonB] : 0, p.R, quality, p.venue]);
    T = p;
    if (key === tableKey) return;
    tableKey = key;
    disposeGroup(tableG); disposeGroup(lampG); neonMats = [];
    const R = p.R, neon = p.neon;
    // lubang visual: snooker sedikit digeser keluar & diperbesar agar memotong rel seperti meja asli
    const PK = p.rules === "snooker"
      ? p.pockets.map((q, i) => (i < 4
        ? { ...q, x: q.x + (q.x < W / 2 ? -2.5 : 2.5), y: q.y + (q.y < H / 2 ? -2.5 : 2.5), vr: 14.5 }
        : { ...q, y: q.y + (q.y < 0 ? -2.5 : 2.5), vr: 12.5 }))
      : p.pockets;
    const hn = 1.27 * R, HC = hn + 1.3, HW = HC + 1.6;
    T.HC = HC; T.HW = HW;
    const rand = rng(20240611);

    /* -- warna -- */
    const CY = p.neonA || "#31e6ff", MG = p.neonB || "#ff3df0";
    const cL = p.cloth.l != null ? p.cloth.l : p.cloth.s < 15 ? 30 : 27, cPat = neon ? null : p.cloth.pattern;
    const clothAlb = neon ? shadeH(CY, 0.11) : `hsl(${p.cloth.h},${Math.max(0, p.cloth.s - 4)}%,${cL}%)`;
    const clothHi = neon ? shadeH(CY, 0.17) : `hsl(${p.cloth.h},${Math.max(0, p.cloth.s - 10)}%,${cL + 4}%)`;
    let clothEm = null;

    /* -- kain (tekstur 2048 untuk area di bawah bantalan juga) -- */
    const cx0 = -DCU, cy0 = -DCU, cxw = W + 2 * DCU, cyh = H + 2 * DCU, CS = 2048 / cxw;
    const cc = mkCanvas(2048, Math.round(cyh * CS)), c2 = cc.getContext("2d");
    c2.setTransform(CS, 0, 0, CS, -cx0 * CS, -cy0 * CS);
    if (neon) {
      const g = c2.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, W * 0.62);
      g.addColorStop(0, shadeH(CY, 0.17)); g.addColorStop(0.6, shadeH(CY, 0.09)); g.addColorStop(1, shadeH(CY, 0.04));
      c2.fillStyle = g; c2.fillRect(cx0, cy0, cxw, cyh);
    } else {
      // jatuh cahaya lembut dari 3 lampu dipanggang tipis ke albedo (sisanya dari lampu 3D)
      c2.fillStyle = clothAlb; c2.fillRect(cx0, cy0, cxw, cyh);
      for (const lx of LAMP_X) {
        c2.save(); c2.translate(lx, H / 2); c2.scale(1.15, 1);
        const lg = c2.createRadialGradient(0, 0, 0, 0, 0, 260); lg.addColorStop(0, clothHi); lg.addColorStop(1, "rgba(0,0,0,0)");
        c2.globalAlpha = 0.5; c2.fillStyle = lg; c2.fillRect(-300, -300, 600, 600); c2.restore();
      }
      c2.globalAlpha = 1;
      if (cPat) clothEm = paintClothPattern(c2, cPat, cx0, cy0, cxw, cyh, cc.width, cc.height, CS);
      // arah sapuan bulu kain
      for (let i = 0; i < 900; i++) { c2.fillStyle = rand() < 0.5 ? "rgba(255,255,255,.022)" : "rgba(0,0,0,.035)"; c2.fillRect(cx0 + rand() * cxw, cy0 + rand() * cyh, 40 + rand() * 220, 0.5 + rand() * 1.2); }
      // bekas kapur tipis
      for (let i = 0; i < 14; i++) {
        const x = W * (0.06 + rand() * 0.88), y = H * (0.1 + rand() * 0.8), r = 8 + rand() * 22, g = c2.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(150,200,240,${0.03 + rand() * 0.04})`); g.addColorStop(1, "rgba(150,200,240,0)"); c2.fillStyle = g; c2.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
    }
    // tekstur butir halus per-piksel
    {
      c2.setTransform(1, 0, 0, 1, 0, 0);
      const pat = c2.createPattern(noiseTile(128, 77, neon ? 10 : 22), "repeat");
      c2.globalAlpha = 0.16; c2.globalCompositeOperation = "overlay"; c2.fillStyle = pat; c2.fillRect(0, 0, cc.width, cc.height);
      c2.globalAlpha = 1; c2.globalCompositeOperation = "source-over";
      c2.setTransform(CS, 0, 0, CS, -cx0 * CS, -cy0 * CS);
    }
    // garis & titik
    const glowLine = (fn, col, w, blur) => { c2.save(); c2.shadowColor = col; c2.shadowBlur = blur * CS; c2.strokeStyle = col; c2.lineWidth = w; fn(); c2.stroke(); c2.restore(); };
    if (p.rules === "snooker") {
      const L = p.snl;
      c2.strokeStyle = "rgba(255,255,255,.55)"; c2.lineWidth = 1.1;
      c2.beginPath(); c2.moveTo(L.baulkX, 0); c2.lineTo(L.baulkX, H); c2.stroke();
      c2.beginPath(); c2.arc(L.baulkX, H / 2, L.dR, Math.PI / 2, Math.PI * 1.5); c2.stroke();
      c2.fillStyle = "rgba(255,255,255,.6)";
      for (const cId of p.colourIds) { const sp = L.spots[cId]; c2.beginPath(); c2.arc(sp.x, sp.y, 1.6, 0, TAU); c2.fill(); }
    } else if (neon) {
      c2.strokeStyle = rgbaH(CY, 0.16); c2.lineWidth = 1;
      for (let i = 1; i < 20; i++) { c2.beginPath(); c2.moveTo((W * i) / 20, 0); c2.lineTo((W * i) / 20, H); c2.stroke(); }
      for (let i = 1; i < 10; i++) { c2.beginPath(); c2.moveTo(0, (H * i) / 10); c2.lineTo(W, (H * i) / 10); c2.stroke(); }
      glowLine(() => { c2.beginPath(); c2.moveTo(p.headX, 6); c2.lineTo(p.headX, H - 6); }, MG, 1.8, 8);
      glowLine(() => { c2.beginPath(); c2.arc(W / 2, H / 2, 56, 0, TAU); }, MG, 1.8, 8);
      c2.fillStyle = CY; for (const px of [p.headX, W / 2, p.footX]) { c2.beginPath(); c2.arc(px, H / 2, 3, 0, TAU); c2.fill(); }
      // cahaya tabung neon yang tumpah ke kain di tepi
      for (const [col, a] of [[CY, 0.55]]) {
        c2.save(); c2.beginPath(); c2.rect(0, 0, W, H); c2.clip();
        c2.shadowColor = col; c2.shadowBlur = 26 * CS; c2.strokeStyle = rgbaH(col, a); c2.lineWidth = 6; c2.strokeRect(-3, -3, W + 6, H + 6); c2.restore();
      }
    } else if (p.rules === "carom") {
      c2.fillStyle = "rgba(255,255,255,.62)";
      for (const px of [p.headX, W / 2, p.footX]) { c2.beginPath(); c2.arc(px, H / 2, 2.4, 0, TAU); c2.fill(); }
      for (const py of [H / 2 - 76]) { c2.beginPath(); c2.arc(p.headX, py, 1.8, 0, TAU); c2.fill(); }
    } else {
      c2.strokeStyle = "rgba(255,255,255,.28)"; c2.lineWidth = 1;
      c2.beginPath(); c2.moveTo(p.headX, 4); c2.lineTo(p.headX, H - 4); c2.stroke();
      c2.fillStyle = "rgba(255,255,255,.62)";
      for (const px of [p.headX, W / 2, p.footX]) { c2.beginPath(); c2.arc(px, H / 2, 2.4, 0, TAU); c2.fill(); }
    }
    const clothTex = new THREE.CanvasTexture(cc); clothTex.colorSpace = THREE.SRGBColorSpace; clothTex.anisotropy = maxAniso;
    const bump = feltNoise.clone(); bump.userData = {}; bump.repeat.set(26, 13); bump.needsUpdate = true;
    const clothMat = new THREE.MeshStandardMaterial({
      map: clothTex, roughness: 0.95, metalness: 0, bumpMap: bump, bumpScale: 0.35, envMapIntensity: 0.25,
      emissive: neon || clothEm ? new THREE.Color(0xffffff) : new THREE.Color(0), emissiveMap: neon ? clothTex : clothEm, emissiveIntensity: neon ? 0.55 : clothEm ? 1 : 0,
    });
    lavaMat = clothEm && cPat === "lava" ? clothMat : null;
    if (neon) neonMats.push([clothMat, 0.45, 0.2]);
    const slateMat = new THREE.MeshStandardMaterial({ color: 0x15110d, roughness: 0.9 });

    /* -- slate + kain (dengan lubang) -- */
    const holeC = PK.map((q) => ({ x: q.x, y: q.y, r: q.vr }));
    const clothOutline = pocketOutline(-DCU, -DCU, W + DCU, H + DCU, holeC, false);
    const slateG = extrudeUp(new THREE.Shape(toShape(clothOutline)), -30, 0, null);
    planarUV(slateG, cx0 - W / 2, cy0 - H / 2, cx0 + cxw - W / 2, cy0 + cyh - H / 2);
    const slate = new THREE.Mesh(slateG, [clothMat, slateMat]);
    slate.receiveShadow = true; tableG.add(slate);

    /* -- bantalan karet berlapis kain -- */
    const cushCol = neon ? shadeH(CY, 0.15) : `hsl(${p.cloth.h},${Math.max(0, p.cloth.s - 2)}%,${Math.max(6, cL - 3)}%)`;
    const ct = mkCanvas(128, 128), cx = ct.getContext("2d"); cx.fillStyle = cushCol; cx.fillRect(0, 0, 128, 128);
    cx.globalAlpha = 0.2; cx.globalCompositeOperation = "overlay"; cx.drawImage(noiseTile(128, 5, 40), 0, 0);
    const cushTex = new THREE.CanvasTexture(ct); cushTex.colorSpace = THREE.SRGBColorSpace; cushTex.wrapS = cushTex.wrapT = THREE.RepeatWrapping;
    const cushMat = new THREE.MeshStandardMaterial({ map: cushTex, roughness: 0.92, side: THREE.DoubleSide, envMapIntensity: 0.25 });
    const prof = [[2.8, 0], [0.25, hn * 0.66], [0, hn * 0.9], [0.8, hn * 1.0], [2.4, HC], [DCU, HC + 0.25], [DCU, 0]];
    const gc = PK.length ? PK[0].vr - 4 : 0, gm = PK.length ? PK[4].vr + 2 : 0;
    const segs = !PK.length ? [
      [0, 0, W, 0, 0, -1, -1, -1], [0, H, W, H, 0, 1, -1, -1], [0, 0, 0, H, -1, 0, -1, -1], [W, 0, W, H, 1, 0, -1, -1],
    ] : [
      [gc, 0, W / 2 - gm, 0, 0, -1, 0, 4], [W / 2 + gm, 0, W - gc, 0, 0, -1, 4, 1],
      [gc, H, W / 2 - gm, H, 0, 1, 2, 5], [W / 2 + gm, H, W - gc, H, 0, 1, 5, 3],
      [0, gc, 0, H - gc, -1, 0, 0, 2], [W, gc, W, H - gc, 1, 0, 1, 3],
    ];
    const cushPos = [], cushUV = [];
    const backEnd = (ax, ay, ux, uy, nx, ny, pk, sign) => {
      // titik ujung belakang (d = DCU) yang menyentuh lingkaran lubang → rahang miring ke arah lubang
      if (pk < 0) return sign < 0 ? -DCU : DCU; // meja karambol: bantalan bertemu di sudut (potongan 45°)
      const q = PK[pk], bx = ax + nx * DCU, by = ay + ny * DCU, r = q.vr + 1;
      const px = q.x - bx, py = q.y - by, t0 = px * ux + py * uy, perp2 = px * px + py * py - t0 * t0;
      if (perp2 >= r * r) return 0;
      const s = t0 - sign * Math.sqrt(r * r - perp2); // titik potong di sisi segmen
      return sign > 0 ? Math.min(0, s) : Math.max(0, s);
    };
    for (const [ax, ay, bx, by, nx, ny, pa, pb] of segs) {
      const len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len;
      const sA = backEnd(ax, ay, ux, uy, nx, ny, pa, -1);              // ≤ 0 : memanjang ke arah lubang a
      const sB = len + backEnd(bx, by, ux, uy, nx, ny, pb, 1);         // ≥ len
      const P3 = (s, d, h) => [ax + ux * s + nx * d - W / 2, h, ay + uy * s + ny * d - H / 2];
      const sa = (d) => (sA * d) / DCU, sb = (d) => len + ((sB - len) * d) / DCU;
      let acc = 0;
      for (let i = 0; i < prof.length - 1; i++) {
        const [d0, h0] = prof[i], [d1, h1] = prof[i + 1], l = Math.hypot(d1 - d0, h1 - h0);
        const A0 = P3(sa(d0), d0, h0), B0 = P3(sb(d0), d0, h0), A1 = P3(sa(d1), d1, h1), B1 = P3(sb(d1), d1, h1);
        const uA0 = [sa(d0) / 40, acc / 40], uB0 = [sb(d0) / 40, acc / 40], uA1 = [sa(d1) / 40, (acc + l) / 40], uB1 = [sb(d1) / 40, (acc + l) / 40];
        cushPos.push(...A0, ...B0, ...B1, ...A0, ...B1, ...A1); cushUV.push(...uA0, ...uB0, ...uB1, ...uA0, ...uB1, ...uA1);
        acc += l;
      }
      for (const [f, sg] of [[sa, 1], [sb, -1]]) {
        const cx3 = prof.reduce((a, q) => a + q[0], 0) / prof.length, ch3 = prof.reduce((a, q) => a + q[1], 0) / prof.length;
        const C = P3(f(cx3), cx3, ch3);
        for (let i = 0; i < prof.length; i++) {
          const q0 = prof[i], q1 = prof[(i + 1) % prof.length];
          const A = P3(f(q0[0]), q0[0], q0[1]), B = P3(f(q1[0]), q1[0], q1[1]);
          if (sg > 0) cushPos.push(...C, ...A, ...B); else cushPos.push(...C, ...B, ...A);
          cushUV.push(cx3 / 40, ch3 / 40, q0[0] / 40, q0[1] / 40, q1[0] / 40, q1[1] / 40);
        }
      }
    }
    const cushG = new THREE.BufferGeometry();
    cushG.setAttribute("position", new THREE.Float32BufferAttribute(cushPos, 3));
    cushG.setAttribute("uv", new THREE.Float32BufferAttribute(cushUV, 2));
    cushG.computeVertexNormals();
    const cush = new THREE.Mesh(cushG, cushMat); cush.castShadow = true; cush.receiveShadow = true; tableG.add(cush);
    if (neon) {
      // tabung neon di atas bantalan
      const tubeM = new THREE.MeshBasicMaterial({ color: new THREE.Color(CY), toneMapped: false });
      for (const [ax, ay, bx, by, nx, ny] of segs) {
        const len = Math.hypot(bx - ax, by - ay), m = new THREE.Mesh(new THREE.BoxGeometry(len, 1.1, 1.1), tubeM);
        m.position.set((ax + bx) / 2 + nx * 3 - W / 2, HC + 0.6, (ay + by) / 2 + ny * 3 - H / 2);
        m.rotation.y = -Math.atan2(by - ay, bx - ax); tableG.add(m);
      }
    }

    /* -- rel kayu + badan meja (satu extrude, lubang kantong terpotong) -- */
    const wood = p.woodStops;
    const wc = mkCanvas(1024, 256), w2 = wc.getContext("2d");
    if (neon) {
      w2.fillStyle = shadeH(MG, 0.16); w2.fillRect(0, 0, 1024, 256);
    } else {
      const wg = w2.createLinearGradient(0, 0, 0, 256); wg.addColorStop(0, wood[1]); wg.addColorStop(0.35, wood[2]); wg.addColorStop(0.7, wood[1]); wg.addColorStop(1, wood[2]);
      w2.fillStyle = wg; w2.fillRect(0, 0, 1024, 256);
      for (let i = 0; i < 140; i++) {
        const v = rand() * 256, al = 0.05 + rand() * 0.13, amp = 1 + rand() * 7, f = 0.004 + rand() * 0.012, ph = rand() * 6.28;
        w2.strokeStyle = rand() < 0.6 ? `rgba(25,10,2,${al})` : `rgba(230,165,100,${al * 0.7})`;
        w2.lineWidth = 0.5 + rand() * 2.2; w2.beginPath();
        for (let u = -8; u <= 1032; u += 12) { const yy = v + Math.sin(u * f + ph) * amp + Math.sin(u * f * 3.1 + ph) * amp * 0.3; u === -8 ? w2.moveTo(u, yy) : w2.lineTo(u, yy); }
        w2.stroke();
      }
      w2.globalAlpha = 0.12; w2.globalCompositeOperation = "overlay"; w2.fillStyle = w2.createPattern(noiseTile(128, 3, 60), "repeat"); w2.fillRect(0, 0, 1024, 256);
      w2.globalAlpha = 1; w2.globalCompositeOperation = "source-over";
    }
    const woodTex = new THREE.CanvasTexture(wc); woodTex.colorSpace = THREE.SRGBColorSpace; woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping; woodTex.anisotropy = maxAniso;
    woodTex.repeat.set(1 / 340, 1 / 85);
    const railMat = new THREE.MeshPhysicalMaterial({
      map: woodTex, roughness: neon ? 0.25 : 0.42, clearcoat: neon ? 1 : 0.85, clearcoatRoughness: neon ? 0.08 : 0.18, envMapIntensity: 0.9,
    });
    const outer = new THREE.Shape();
    {
      const r = 30, x0 = -F - W / 2, x1 = W + F - W / 2, y0 = -(H + F - H / 2), y1 = F + H / 2;
      outer.moveTo(x0 + r, y0); outer.lineTo(x1 - r, y0); outer.absarc(x1 - r, y0 + r, r, -Math.PI / 2, 0, false);
      outer.lineTo(x1, y1 - r); outer.absarc(x1 - r, y1 - r, r, 0, Math.PI / 2, false);
      outer.lineTo(x0 + r, y1); outer.absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI, false);
      outer.lineTo(x0, y0 + r); outer.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false);
    }
    const railHole = pocketOutline(-DCU, -DCU, W + DCU, H + DCU, PK.map((q) => ({ x: q.x, y: q.y, r: q.vr + 3.2 })), true);
    outer.holes.push(new THREE.Path(toShape(railHole)));
    let railG = extrudeUp(outer, -HB, HW, { t: 1.6, s: 1.6, n: 3 });
    if (railG.index) railG = railG.toNonIndexed();
    {
      // UV per-segitiga: serat kayu mengikuti arah rel (memanjang X untuk rel panjang, Z untuk rel pendek)
      const pos = railG.attributes.position, nrm = railG.attributes.normal, uv = railG.attributes.uv;
      for (let i = 0; i < pos.count; i += 3) {
        if (Math.abs(nrm.getY(i)) < 0.5) continue;
        const cxm = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, czm = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
        const side = Math.abs(cxm) - W / 2 > Math.abs(czm) - H / 2;
        for (let k = 0; k < 3; k++) { const X = pos.getX(i + k), Z = pos.getZ(i + k); if (side) uv.setXY(i + k, Z, X); else uv.setXY(i + k, X, Z); }
      }
    }
    const railSideMat = new THREE.MeshPhysicalMaterial({ map: woodTex, roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.3, envMapIntensity: 0.03, color: neon ? 0xffffff : 0xd8c8bc });
    const rail = new THREE.Mesh(railG, [railMat, railSideMat]); rail.castShadow = true; rail.receiveShadow = true; tableG.add(rail);

    if (neon) {
      // garis neon di permukaan rel + cincin lubang
      const lineM = new THREE.MeshBasicMaterial({ color: new THREE.Color(MG), toneMapped: false });
      const ringPath = (off, y, mat, r0) => {
        const x0 = -off - W / 2, x1 = W + off - W / 2, z0 = -off - H / 2, z1 = H + off - H / 2;
        for (const [a, b] of [[[x0, z0], [x1, z0]], [[x1, z0], [x1, z1]], [[x1, z1], [x0, z1]], [[x0, z1], [x0, z0]]]) {
          const len = Math.hypot(b[0] - a[0], b[1] - a[1]), m = new THREE.Mesh(new THREE.BoxGeometry(len, r0, r0), mat);
          m.position.set((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2); m.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]); tableG.add(m);
        }
      };
      ringPath(F - 4, HW + 0.3, lineM, 1.4);
      for (const q of PK) {
        const t = new THREE.Mesh(new THREE.TorusGeometry(q.vr + 2.2, 0.9, 8, 48), lineM); t.rotation.x = Math.PI / 2; t.position.set(q.x - W / 2, HW + 0.2, q.y - H / 2); tableG.add(t);
      }
      const dotM = new THREE.MeshBasicMaterial({ color: new THREE.Color(CY), toneMapped: false });
      const dg = new THREE.CircleGeometry(2.4, 12); dg.rotateX(-Math.PI / 2);
      for (const k of [1, 2, 3, 5, 6, 7]) for (const yy of [-32, H + 32]) { const m = new THREE.Mesh(dg, dotM); m.position.set((W * k) / 8 - W / 2, HW + 0.25, yy - H / 2); tableG.add(m); }
      for (const k of [1, 2, 3]) for (const xx of [-32, W + 32]) { const m = new THREE.Mesh(dg, dotM); m.position.set(xx - W / 2, HW + 0.25, (H * k) / 4 - H / 2); tableG.add(m); }
      // pendar lebar (aditif) di bawah tabung
      const gl = (off, col, wdt, y) => {
        const x0 = -off - W / 2, x1 = W + off - W / 2, z0 = -off - H / 2, z1 = H + off - H / 2;
        const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(col), map: glowStrip, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
        neonMats.push([mat, 0.4, 0.18, "opacity"]);
        for (const [a, b] of [[[x0, z0], [x1, z0]], [[x1, z0], [x1, z1]], [[x1, z1], [x0, z1]], [[x0, z1], [x0, z0]]]) {
          const len = Math.hypot(b[0] - a[0], b[1] - a[1]), g = new THREE.PlaneGeometry(len + wdt, wdt); g.rotateX(-Math.PI / 2);
          const m = new THREE.Mesh(g, mat); m.position.set((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2); m.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]); m.renderOrder = 2; tableG.add(m);
        }
      };
      gl(F - 4, MG, 26, HW + 0.4);
    } else {
      // diamond mother-of-pearl
      const dm = new THREE.MeshPhysicalMaterial({ color: 0xf3ead4, roughness: 0.25, clearcoat: 1, sheen: 1, sheenColor: new THREE.Color(0x9fd8ff), sheenRoughness: 0.4 });
      const ds = new THREE.Shape(); ds.moveTo(0, 4.6); ds.lineTo(3.2, 0); ds.lineTo(0, -4.6); ds.lineTo(-3.2, 0); ds.closePath();
      const dg = new THREE.ShapeGeometry(ds); dg.rotateX(-Math.PI / 2);
      const put = (x, y, rot) => { const m = new THREE.Mesh(dg, dm); m.position.set(x - W / 2, HW + 0.12, y - H / 2); m.rotation.y = rot; tableG.add(m); };
      for (const k of [1, 2, 3, 5, 6, 7]) { put((W * k) / 8, -32, Math.PI / 2); put((W * k) / 8, H + 32, Math.PI / 2); }
      for (const k of [1, 2, 3]) { put(-32, (H * k) / 4, 0); put(W + 32, (H * k) / 4, 0); }
    }

    /* -- lubang: dinding dalam gelap + lis logam di sisi rel -- */
    const linerMat = new THREE.MeshStandardMaterial({ color: neon ? 0x050308 : 0x0d0907, roughness: 0.8, side: THREE.DoubleSide });
    const lipMat = neon ? null : new THREE.MeshStandardMaterial({ color: 0x9a7a45, metalness: 1, roughness: 0.32 });
    for (const q of PK) {
      const vr = q.vr;
      const lg = new THREE.LatheGeometry([
        new THREE.Vector2(0.01, -66), new THREE.Vector2(vr * 0.88, -64), new THREE.Vector2(vr, -10), new THREE.Vector2(vr, 0.15),
      ], 40);
      const m = new THREE.Mesh(lg, linerMat); m.position.set(q.x - W / 2, 0, q.y - H / 2); tableG.add(m);
      if (lipMat) {
        // busur lis hanya di bagian yang berada di atas rel kayu (di luar bantalan)
        const rho = vr + 1.9, inR = (t) => { const x = q.x + Math.cos(t) * rho, y = q.y + Math.sin(t) * rho; return x > -DCU + 1 && x < W + DCU - 1 && y > -DCU + 1 && y < H + DCU - 1; };
        const N = 360, on = []; for (let i = 0; i < N; i++) on.push(!inR((i / N) * TAU));
        let st = on.findIndex((v, i) => v && !on[(i - 1 + N) % N]);
        if (st >= 0) {
          let len = 0; while (len < N && on[(st + len) % N]) len++;
          const g = new THREE.TorusGeometry(rho, 1.15, 8, 40, (len / N) * TAU); g.rotateX(Math.PI / 2); g.rotateY(-(st / N) * TAU);
          const t = new THREE.Mesh(g, lipMat); t.position.set(q.x - W / 2, HW - 0.2, q.y - H / 2); tableG.add(t);
        }
      }
    }

    /* -- kaki meja -- */
    const legMat = new THREE.MeshPhysicalMaterial({ map: woodTex, roughness: 0.5, clearcoat: 0.5, envMapIntensity: 0.03, color: neon ? 0x777777 : 0xb0a090 });
    for (const [lx, ly] of [[-F + 34, -F + 34], [W + F - 34, -F + 34], [-F + 34, H + F - 34], [W + F - 34, H + F - 34]]) {
      const lg = new THREE.BoxGeometry(40, HL, 40); const m = new THREE.Mesh(lg, legMat);
      m.position.set(lx - W / 2, -HB - HL / 2, ly - H / 2); m.castShadow = true; tableG.add(m);
    }

    /* -- lantai -- */
    const venue = neon ? "neon" : p.venue || "classic";
    const fc = mkCanvas(256, 256), f2 = fc.getContext("2d"), fim = f2.createImageData(256, 256), fr = rng(77);
    for (let i = 0; i < 256 * 256 && venue === "classic" || i < 256 * 256 && venue === "neon"; i++) {
      const xx = i % 256, yy = (i / 256) | 0, dia = Math.abs(((xx + yy) % 64) - 32) + Math.abs(((xx - yy + 256) % 64) - 32) < 6 ? 1 : 0;
      const v = 46 + fr() * 20 + dia * 14;
      if (neon) { fim.data[i * 4] = v * 0.5; fim.data[i * 4 + 1] = v * 0.35; fim.data[i * 4 + 2] = v * 0.9; }
      else { fim.data[i * 4] = v * 0.6; fim.data[i * 4 + 1] = v * 0.42; fim.data[i * 4 + 2] = v * 0.36; }
      fim.data[i * 4 + 3] = 255;
    }
    if (venue === "classic" || venue === "neon") f2.putImageData(fim, 0, 0);
    else paintFloor(f2, venue, fr);
    const floorTex = new THREE.CanvasTexture(fc); floorTex.colorSpace = THREE.SRGBColorSpace; floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(40, 40); floorTex.anisotropy = maxAniso;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 1, envMapIntensity: 0.1 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -HB - HL; floor.receiveShadow = true; tableG.add(floor);

    /* -- kap lampu gantung -- */
    {
      const shadeM = new THREE.MeshStandardMaterial({ color: neon ? 0x15101c : 0x1d3b2c, metalness: 0.6, roughness: 0.35, side: THREE.FrontSide });
      const innerM = new THREE.MeshBasicMaterial({ color: neon ? new THREE.Color(CY) : new THREE.Color(1.6, 1.45, 1.2), side: THREE.BackSide, toneMapped: false });
      const brass = new THREE.MeshStandardMaterial({ color: 0x9c7b45, metalness: 1, roughness: 0.3 });
      for (const lx of LAMP_X) {
        const sg = new THREE.CylinderGeometry(16, 58, 42, 40, 1, true), o = new THREE.Mesh(sg, shadeM), i2 = new THREE.Mesh(sg, innerM);
        o.position.set(lx - W / 2, LH + 21, 0); i2.position.copy(o.position); lampG.add(o, i2);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(9, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.8, 2.4), toneMapped: false }));
        bulb.position.set(lx - W / 2, LH + 10, 0); lampG.add(bulb);
      }
      const bar = new THREE.Mesh(new THREE.BoxGeometry(W * 0.72, 6, 10), brass); bar.position.set(0, LH + 48, 0); lampG.add(bar);
      for (const lx of LAMP_X) { const rod = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 8), brass); rod.position.set(lx - W / 2, LH + 44, 0); lampG.add(rod); }
    }

    /* -- cahaya & lingkungan -- */
    if (neon) {
      scene.background = new THREE.Color(shadeH(MG, 0.05)); scene.fog = new THREE.Fog(new THREE.Color(shadeH(MG, 0.05)), 1400, 4200);
      spots.forEach((s, i) => { s.color.set(i === 1 ? tintH(MG, 0.6) : tintH(CY, 0.6)); s.intensity = 0.9e5; });
      hemi.color.set(shadeH(MG, 0.5)); hemi.groundColor.set(0x050308); hemi.intensity = 0.45;
    } else {
      const V2 = VENUES[venue] || VENUES.classic;
      scene.background = new THREE.Color(V2.bg); scene.fog = new THREE.Fog(V2.bg, 2200, 7000);
      spots.forEach((s) => { s.color.set(V2.lamp); s.intensity = 1.7e5 * V2.lampK; });
      hemi.color.set(V2.sky); hemi.groundColor.set(0x0a0908); hemi.intensity = V2.hemi;
      buildBackdrop(venue);

    }
    buildEnv(clothAlb, neon, CY, MG, wood);
    applyQuality();
    forceShadow = true; lastSig = ""; tuneBloom();
  }
  /* ====== Venue: dinding latar, lantai, penonton ====== */
  const VENUES = {
    classic: { bg: 0x0a0b0a, lamp: 0xfff0d8, lampK: 1, sky: 0x3a332b, hemi: 0.55, rim: "rgba(255,210,150,.5)" },
    bar: { bg: 0x120b0a, lamp: 0xffe2bd, lampK: 0.95, sky: 0x4a2a22, hemi: 0.6, rim: "rgba(255,90,160,.55)" },
    lux: { bg: 0x0b0d0b, lamp: 0xfff4e2, lampK: 1.12, sky: 0x3e3420, hemi: 0.62, rim: "rgba(255,220,140,.55)" },
    rooftop: { bg: 0x050916, lamp: 0xf2f0ff, lampK: 1, sky: 0x223052, hemi: 0.5, rim: "rgba(120,170,255,.6)" },
  };
  function paintFloor(f2, venue, r) {
    if (venue === "bar") { // papan kayu
      for (let y = 0; y < 256; y += 32) {
        f2.fillStyle = `rgb(${52 + r() * 14},${30 + r() * 8},${18 + r() * 6})`; f2.fillRect(0, y, 256, 32);
        for (let k = 0; k < 20; k++) { f2.strokeStyle = `rgba(0,0,0,${0.08 + r() * 0.1})`; f2.beginPath(); const yy = y + r() * 32; f2.moveTo(0, yy); f2.lineTo(256, yy + (r() - 0.5) * 4); f2.stroke(); }
        f2.fillStyle = "rgba(0,0,0,.5)"; f2.fillRect(0, y, 256, 1.5); f2.fillRect(((y * 7) % 256), y, 1.5, 32);
      }
    } else if (venue === "lux") { // karpet merah berpola
      f2.fillStyle = "#3a0d10"; f2.fillRect(0, 0, 256, 256);
      f2.strokeStyle = "rgba(200,150,70,.25)"; f2.lineWidth = 2;
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { f2.beginPath(); f2.arc(32 + i * 64, 32 + j * 64, 22, 0, TAU); f2.stroke(); f2.beginPath(); f2.moveTo(32 + i * 64, 4 + j * 64); f2.lineTo(60 + i * 64, 32 + j * 64); f2.lineTo(32 + i * 64, 60 + j * 64); f2.lineTo(4 + i * 64, 32 + j * 64); f2.closePath(); f2.stroke(); }
      const im = f2.getImageData(0, 0, 256, 256); for (let i = 0; i < im.data.length; i += 4) { const v = (r() - 0.5) * 14; im.data[i] += v; im.data[i + 1] += v * 0.5; im.data[i + 2] += v * 0.5; } f2.putImageData(im, 0, 0);
    } else { // ubin beton (rooftop)
      f2.fillStyle = "#3a3d44"; f2.fillRect(0, 0, 256, 256);
      const im = f2.getImageData(0, 0, 256, 256); for (let i = 0; i < im.data.length; i += 4) { const v = (r() - 0.5) * 22; im.data[i] += v; im.data[i + 1] += v; im.data[i + 2] += v; } f2.putImageData(im, 0, 0);
      f2.fillStyle = "rgba(0,0,0,.45)"; for (let k = 0; k <= 256; k += 64) { f2.fillRect(k, 0, 2, 256); f2.fillRect(0, k, 256, 2); }
    }
  }
  /** Dinding/latar melingkar jauh di sekitar meja (tekstur kanvas per venue). */
  function buildBackdrop(venue) {
    const Wc = 2048, Hc = 512, c = mkCanvas(Wc, Hc), x = c.getContext("2d"), r = rng(venue.length * 977);
    if (venue === "rooftop") {
      const g = x.createLinearGradient(0, 0, 0, Hc); g.addColorStop(0, "#02040c"); g.addColorStop(0.55, "#0b1530"); g.addColorStop(1, "#23324f");
      x.fillStyle = g; x.fillRect(0, 0, Wc, Hc);
      for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(255,255,255,${0.2 + r() * 0.6})`; x.fillRect(r() * Wc, r() * Hc * 0.45, 1.5, 1.5); }
      for (let bx = 0; bx < Wc;) { // siluet gedung dengan jendela menyala
        const bw = 40 + r() * 110, bh = 80 + r() * 260, top = Hc - bh;
        x.fillStyle = `rgb(${8 + r() * 10},${10 + r() * 12},${20 + r() * 18})`; x.fillRect(bx, top, bw, bh);
        for (let wy = top + 8; wy < Hc - 6; wy += 12) for (let wx = bx + 5; wx < bx + bw - 6; wx += 10) if (r() < 0.35) { x.fillStyle = r() < 0.8 ? "rgba(255,214,140,.85)" : "rgba(150,200,255,.8)"; x.fillRect(wx, wy, 4, 6); }
        bx += bw + r() * 8;
      }
    } else {
      const base = venue === "bar" ? "#3a1c16" : venue === "lux" ? "#0f2219" : "#1c1410";
      x.fillStyle = base; x.fillRect(0, 0, Wc, Hc);
      if (venue === "bar") { // bata
        for (let y = 0; y < Hc; y += 18) for (let k = (y / 18) % 2 ? -20 : 0; k < Wc; k += 42) { x.fillStyle = `rgb(${70 + r() * 30},${30 + r() * 14},${22 + r() * 10})`; x.fillRect(k + 1, y + 1, 40, 16); }
        const neonSign = (tx, ty, txt, col) => { x.save(); x.font = "bold 46px system-ui,sans-serif"; x.shadowColor = col; x.shadowBlur = 26; x.fillStyle = col; x.fillText(txt, tx, ty); x.shadowBlur = 10; x.fillStyle = "#fff"; x.globalAlpha = 0.65; x.fillText(txt, tx, ty); x.restore(); };
        neonSign(180, 170, "BILIAR", "#ff3d9a"); neonSign(900, 150, "POOL ★ BAR", "#31c8ff"); neonSign(1560, 180, "8-BALL", "#ffb931");
        for (const sx of [520, 1240, 1840]) { x.fillStyle = "#1a0f0a"; x.fillRect(sx, 250, 160, 8); for (let k = 0; k < 9; k++) { x.fillStyle = `hsl(${r() * 360},50%,${30 + r() * 25}%)`; x.fillRect(sx + 8 + k * 17, 210 + r() * 10, 9, 40); } }
      } else if (venue === "lux") { // wallpaper damask + lampu dinding emas + tirai
        x.strokeStyle = "rgba(200,170,90,.12)"; x.lineWidth = 2;
        for (let i = 0; i < Wc; i += 64) for (let j = 0; j < Hc; j += 64) { x.beginPath(); x.ellipse(i + 32, j + 32, 14, 24, 0, 0, TAU); x.stroke(); }
        for (const sx of [260, 760, 1260, 1760]) {
          const g = x.createRadialGradient(sx, 190, 4, sx, 190, 110); g.addColorStop(0, "rgba(255,220,150,.75)"); g.addColorStop(1, "rgba(255,200,120,0)");
          x.fillStyle = g; x.fillRect(sx - 120, 80, 240, 240); x.fillStyle = "#c9a55a"; x.fillRect(sx - 5, 190, 10, 26);
        }
        for (const cx of [10, 1010]) { const g = x.createLinearGradient(cx, 0, cx + 120, 0); g.addColorStop(0, "#4a0e14"); g.addColorStop(0.5, "#7a1a22"); g.addColorStop(1, "#3a0a10"); x.fillStyle = g; x.fillRect(cx, 0, 120, Hc); }
      } else { // klasik: panel kayu + poster berbingkai + lampu dinding
        for (let i = 0; i < Wc; i += 128) { x.fillStyle = "rgba(0,0,0,.35)"; x.fillRect(i, 0, 3, Hc); }
        x.fillStyle = "#2a1c13"; x.fillRect(0, Hc * 0.62, Wc, Hc * 0.38);
        for (const sx of [300, 980, 1640]) { x.fillStyle = "#6b5233"; x.fillRect(sx - 6, 130, 192, 152); x.fillStyle = `hsl(${r() * 360},25%,22%)`; x.fillRect(sx, 136, 180, 140); x.fillStyle = "rgba(255,240,210,.18)"; x.beginPath(); x.arc(sx + 90, 206, 36, 0, TAU); x.fill(); }
        for (const sx of [640, 1320, 1990]) { const g = x.createRadialGradient(sx, 180, 2, sx, 180, 90); g.addColorStop(0, "rgba(255,200,130,.6)"); g.addColorStop(1, "rgba(255,180,110,0)"); x.fillStyle = g; x.fillRect(sx - 90, 90, 180, 180); }
      }
      const sh = x.createLinearGradient(0, 0, 0, Hc); sh.addColorStop(0, "rgba(0,0,0,.55)"); sh.addColorStop(0.5, "rgba(0,0,0,0)"); sh.addColorStop(1, "rgba(0,0,0,.4)");
      x.fillStyle = sh; x.fillRect(0, 0, Wc, Hc);
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.set(2, 1); t.anisotropy = 4;
    const g = new THREE.CylinderGeometry(2600, 2600, 1500, 64, 1, true);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false, color: venue === "rooftop" ? 0xffffff : 0x8a8a8a }));
    m.position.y = -HB - HL + 750; tableG.add(m);
  }
  /** Penonton: siluet berdiri/duduk di sekeliling meja (hanya terlihat dari sudut miring). */
  const glowStrip = (() => {
    const c = mkCanvas(4, 64), x = c.getContext("2d"), g = x.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, "rgba(255,255,255,1)"); g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g; x.fillRect(0, 0, 4, 64); const t = new THREE.CanvasTexture(c); t.userData.keep = true; return t;
  })();

  /** Peta lingkungan (refleksi): ruangan gelap + 3 panel lampu terang + kain di bawah. */
  function buildEnv(clothCol, neon, CY, MG, wood) {
    const es = new THREE.Scene();
    es.background = new THREE.Color(neon ? shadeH(MG, 0.06) : "#100e0c");
    const room = new THREE.Mesh(new THREE.BoxGeometry(3200, 1600, 2400), new THREE.MeshBasicMaterial({ color: neon ? shadeH(MG, 0.08) : "#1b1714", side: THREE.BackSide }));
    room.position.y = 500; es.add(room);
    const lamp = new THREE.MeshBasicMaterial({ color: neon ? new THREE.Color(CY).multiplyScalar(3) : new THREE.Color(6, 5.5, 4.6) });
    for (const lx of LAMP_X) { const g = new THREE.CircleGeometry(48, 32); g.rotateX(Math.PI / 2); const m = new THREE.Mesh(g, lamp); m.position.set(lx - W / 2, LH, 0); es.add(m); }
    if (!neon) { // jendela/lampu dinding samar agar ada pantulan sekunder
      const wm = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.42, 0.32) });
      for (const sx of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(500, 160), wm); m.position.set(sx * 900, 420, -1190); es.add(m); }
    } else {
      const wm = new THREE.MeshBasicMaterial({ color: new THREE.Color(MG).multiplyScalar(1.5) });
      for (const sx of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(900, 30), wm); m.position.set(sx * 700, 300, -1190); es.add(m); }
    }
    const cl = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ color: new THREE.Color(clothCol).multiplyScalar(neon ? 0.6 : 0.42) }));
    cl.rotation.x = -Math.PI / 2; cl.position.y = -1; es.add(cl);
    const rl = new THREE.Mesh(new THREE.PlaneGeometry(TW, TH), new THREE.MeshBasicMaterial({ color: new THREE.Color(neon ? shadeH(MG, 0.2) : wood[3]).multiplyScalar(0.6) }));
    rl.rotation.x = -Math.PI / 2; rl.position.y = -2; es.add(rl);
    if (envRT) envRT.dispose();
    envRT = pmrem.fromScene(es, 0.015, 1, 6000, { position: new THREE.Vector3(0, 40, 0) });
    scene.environment = envRT.texture;
    es.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  }

  /* ====== Bola ====== */
  let ballKey = "", BM = [], ballR = 12.5, neonOn = false;
  function setBalls(rules, R, count, neon, colsFor, set?: number[][]) {
    const pool = rules !== "snooker" && rules !== "carom";
    BCOL = pool && set ? [null, ...set] : COL;
    const key = [rules === "snooker" ? "s" : rules === "carom" ? "c" : "p", R, count, neon, pool && set ? JSON.stringify(set) : ""].join("|");
    neonOn = neon; ballR = R;
    if (key === ballKey) return;
    ballKey = key;
    disposeGroup(ballG); BM = []; lastSig = ""; forceShadow = true;
    const seg = rules === "snooker" ? [40, 28] : [48, 32];
    const geo = new THREE.SphereGeometry(R, seg[0], seg[1]); geo.rotateX(Math.PI / 2);
    const blobG = new THREE.PlaneGeometry(R * 2.7, R * 2.7); blobG.rotateX(-Math.PI / 2);
    const blobM = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false });
    // (opasitas per-bola diatur lewat skala; material dibagi agar hemat)
    const haloG = new THREE.PlaneGeometry(R * 5.8, R * 5.8); haloG.rotateX(-Math.PI / 2);
    for (let n = 0; n < count; n++) {
      const map = ballTexture(n, rules);
      const mat = new THREE.MeshPhysicalMaterial({ map, roughness: 0.16, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 1.15, specularIntensity: 0.6 });
      const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = false; m.matrixAutoUpdate = false;
      const blob = new THREE.Mesh(blobG, blobM); blob.renderOrder = 1;
      let halo = null;
      if (neon) {
        const st = ballStyle(n, rules), col = n === 0 ? [160, 240, 255] : st.col.map((v) => Math.min(255, v * 1.25 + 40));
        halo = new THREE.Mesh(haloG, new THREE.MeshBasicMaterial({ map: glowTex, color: new THREE.Color(`rgb(${col.map((v) => v | 0).join(",")})`), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
        halo.renderOrder = 2; ballG.add(halo);
      }
      ballG.add(m, blob);
      BM.push({ m, blob, halo });
    }
    // bagikan geometri: jangan dibuang per bola
  }
  const _m4 = new THREE.Matrix4();
  function placeBall(k, x, y, h, M, scale = 1) {
    const b = BM[k]; if (!b) return;
    // R_dunia = P·M·P (P menukar sumbu y↔z: meja → dunia)
    _m4.set(M[0], M[2], M[1], x - W / 2, M[6], M[8], M[7], h, M[3], M[5], M[4], y - H / 2, 0, 0, 0, 1);
    if (scale !== 1) _m4.scale(new THREE.Vector3(scale, scale, scale));
    b.m.matrix.copy(_m4); b.m.matrixWorldNeedsUpdate = true; b.m.visible = true;
    const lift = Math.max(0, h - ballR);
    if (h >= ballR - 0.5) {
      // bola melompat: bayangan kontak membesar & memudar
      const k = clamp(lift / (ballR * 4), 0, 1);
      b.blob.visible = k < 0.98; b.blob.position.set(x - W / 2, 0.12, y - H / 2); b.blob.scale.setScalar(1 + k * 0.8);
      if (b.halo) { b.halo.visible = true; b.halo.position.set(x - W / 2, 0.3, y - H / 2); }
    } else { b.blob.visible = false; if (b.halo) b.halo.visible = false; }
    void lift;
  }

  /* ====== Stik (satu per pemain; disimpan agar ganti giliran tidak membangun ulang) ====== */
  let cueMesh = null;
  const cueCache = new Map(); // key → mesh
  let sideKeys = ["", ""];
  function buildCueMesh(skin, neon, R) {
    const kk = Math.max(0.75, R / 12.5), len = 600 * kk, tw = 2.75 * kk, jw = 4.5 * kk, bw = 6.4 * kk, FJ = 0.48;
    const rAt = (f) => (f < FJ ? tw + (jw - tw) * (f / FJ) : jw + (bw - jw) * ((f - FJ) / (1 - FJ)));
    const pts = [new THREE.Vector2(0.001, -0.9 * kk), new THREE.Vector2(tw * 0.75, -0.55 * kk), new THREE.Vector2(tw * 0.97, -0.15 * kk)];
    const N = 260;
    for (let j = 0; j <= N; j++) { const f = j / N; let r = rAt(f); if (f > 0.993) r *= 0.96; pts.push(new THREE.Vector2(r, f * len)); }
    pts.push(new THREE.Vector2(0.001, len + 0.6));
    const g = new THREE.LatheGeometry(pts, 28);
    // perbaiki v supaya sebanding panjang (titik kubah ujung → v≈0)
    const uv = g.attributes.uv, pos = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setY(i, clamp(pos.getY(i) / len, 0, 1));
    const { map, rm, em } = cueTextures(skin, neon);
    const mat = new THREE.MeshPhysicalMaterial({ map, roughnessMap: rm, metalnessMap: rm, roughness: 1, metalness: 1, clearcoat: 0.9, clearcoatRoughness: 0.12, envMapIntensity: 1 });
    let ei = 0;
    if (em) { mat.emissiveMap = em; mat.emissive = new THREE.Color(skin.fx === "rainbow" ? "#ffffff" : skin.glow || skin.patCol || "#ffffff"); ei = skin.pattern === "flames" ? 1.1 : skin.pattern === "rainbow" ? 0.55 : 0.9; }
    else if (neon || skin.glow) { mat.emissive = new THREE.Color(skin.glow || skin.accent || "#31e6ff"); ei = neon ? 0.35 : 0.2; }
    mat.emissiveIntensity = ei;
    const m = new THREE.Mesh(g, mat); m.castShadow = true; m.visible = false;
    m.userData = { len, rAt, skin: neon ? null : skin, ei };
    fxG.add(m);
    return m;
  }
  function disposeCue(m) { fxG.remove(m); m.geometry.dispose(); const mt = m.material; mt.map?.dispose(); mt.roughnessMap?.dispose(); mt.emissiveMap?.dispose(); mt.dispose(); }
  /** skins[i] = stik pemain i. */
  function setCues(skins, neon, R) {
    const keys = skins.map((sk) => JSON.stringify([sk, neon, R]));
    keys.forEach((k, i) => { if (!cueCache.has(k)) cueCache.set(k, buildCueMesh(skins[i], neon, R)); });
    for (const [k, m] of cueCache) if (!keys.includes(k)) { if (cueMesh === m) cueMesh = null; disposeCue(m); cueCache.delete(k); }
    sideKeys = keys;
    lastSig = "";
  }
  function setCue(skin, neon, R) { setCues([skin, skin], neon, R); }

  /* ====== Efek partikel stik ====== */
  const FXN = 220;
  const fxVS = `attribute float size; attribute vec4 pcol; varying vec4 vC; uniform float uScale;
    void main(){ vC = pcol; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * uScale / max(1.0, -mv.z); gl_Position = projectionMatrix * mv; }`;
  const fxFS = `varying vec4 vC; void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0; float a = smoothstep(1.0, 0.0, r); a = a * (0.55 + 0.45 * a); if (a <= 0.002) discard; gl_FragColor = vec4(vC.rgb, vC.a * a); }`;
  function mkSys(additive) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(FXN * 3), col = new Float32Array(FXN * 4), size = new Float32Array(FXN);
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("pcol", new THREE.BufferAttribute(col, 4));
    geo.setAttribute("size", new THREE.BufferAttribute(size, 1));
    const mat = new THREE.ShaderMaterial({ uniforms: { uScale: { value: 400 } }, vertexShader: fxVS, fragmentShader: fxFS, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 5; fxG.add(pts);
    return { pts, pos, col, size, list: [] };
  }
  const sysAdd = mkSys(true), sysNorm = mkSys(false);
  const _cc = new THREE.Color(), _fv = new THREE.Vector3();
  let fxAcc = 0;
  function spawn(sys, p) { if (sys.list.length < FXN) sys.list.push(p); }
  /** titik pada permukaan stik (ruang fxG) di fraksi panjang f */
  function cuePoint(m, f, out, rOff = 0) {
    const ud = m.userData, a = Math.random() * TAU, r = ud.rAt(f) + rOff;
    out.set(Math.cos(a) * r, f * ud.len, Math.sin(a) * r).applyMatrix4(m.matrix);
    return out;
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  function emitCueFx(m, dt, now) {
    const sk = m.userData.skin; if (!sk || !sk.fx) return;
    const cols = sk.fxCol || [sk.glow || "#ffffff"], q = quality === "low" ? 0.35 : quality === "med" ? 0.7 : 1;
    const rate = { fire: 110, electric: 0, galaxy: 30, frost: 20, sparkle: 22, smoke: 30, petals: 14, rainbow: 44, pulse: 0 }[sk.fx] * q;
    fxAcc += rate * dt;
    m.updateMatrix();
    while (fxAcc >= 1) {
      fxAcc -= 1;
      if (sk.fx === "fire") { cuePoint(m, rnd(0.12, 0.985), _fv); spawn(sysAdd, { x: _fv.x, y: _fv.y, z: _fv.z, vx: rnd(-6, 6), vy: rnd(22, 46), vz: rnd(-6, 6), l: 0, L: rnd(0.35, 0.75), s0: rnd(10, 18), s1: 2, c: pick(cols), a: 0.9, kind: 0 }); }
      else if (sk.fx === "galaxy") { cuePoint(m, rnd(0.05, 0.98), _fv, rnd(1, 6)); spawn(sysAdd, { x: _fv.x, y: _fv.y, z: _fv.z, vx: rnd(-2, 2), vy: rnd(-1, 3), vz: rnd(-2, 2), l: 0, L: rnd(1.2, 2.4), s0: rnd(4, 8), s1: 0, c: pick(cols), a: 1, kind: 2, ph: rnd(0, 6) }); }
      else if (sk.fx === "frost") { cuePoint(m, rnd(0.1, 0.985), _fv, rnd(0, 3)); spawn(sysAdd, { x: _fv.x, y: _fv.y, z: _fv.z, vx: rnd(-4, 4), vy: rnd(-9, -3), vz: rnd(-4, 4), l: 0, L: rnd(1.1, 1.9), s0: rnd(9, 15), s1: 20, c: pick(cols), a: 0.38, kind: 0 }); }
      else if (sk.fx === "sparkle") { cuePoint(m, rnd(0.1, 0.985), _fv, 0.5); spawn(sysAdd, { x: _fv.x, y: _fv.y, z: _fv.z, vx: 0, vy: rnd(0, 4), vz: 0, l: 0, L: rnd(0.45, 0.8), s0: rnd(6, 10), s1: 0, c: pick(cols), a: 1, kind: 1 }); }
      else if (sk.fx === "smoke") {
        cuePoint(m, rnd(0.15, 0.985), _fv); spawn(sysNorm, { x: _fv.x, y: _fv.y, z: _fv.z, vx: rnd(-4, 4), vy: rnd(8, 16), vz: rnd(-4, 4), l: 0, L: rnd(1, 1.6), s0: rnd(7, 11), s1: 22, c: cols[1] || "#2a1440", a: 0.45, kind: 0 });
        if (Math.random() < 0.4) { cuePoint(m, rnd(0.55, 0.985), _fv); spawn(sysAdd, { x: _fv.x, y: _fv.y, z: _fv.z, vx: rnd(-3, 3), vy: rnd(10, 20), vz: rnd(-3, 3), l: 0, L: rnd(0.6, 1), s0: rnd(3, 5), s1: 0.5, c: cols[0], a: 0.9, kind: 0 }); }
      }
      else if (sk.fx === "petals") { cuePoint(m, rnd(0.1, 0.985), _fv, 1); spawn(sysNorm, { x: _fv.x, y: _fv.y, z: _fv.z, vx: rnd(-6, 6), vy: rnd(-12, -5), vz: rnd(-6, 6), l: 0, L: rnd(1.4, 2.2), s0: rnd(5, 8), s1: 4, c: pick(cols), a: 0.95, kind: 3, ph: rnd(0, 6) }); }
      else if (sk.fx === "rainbow") { cuePoint(m, rnd(0.04, 0.985), _fv, rnd(0, 3)); _cc.setHSL(((now / 1000) * 0.25 + Math.random() * 0.3) % 1, 1, 0.6); spawn(sysAdd, { x: _fv.x, y: _fv.y, z: _fv.z, vx: rnd(-3, 3), vy: rnd(2, 9), vz: rnd(-3, 3), l: 0, L: rnd(0.5, 0.9), s0: rnd(5, 9), s1: 0, c: "#" + _cc.getHexString(), a: 1, kind: 1 }); }
    }
    if (sk.fx === "electric" && Math.random() < 14 * dt * q) {
      // percikan listrik: kumpulan titik terang sesaat di satu titik stik
      const f = rnd(0.08, 0.95); cuePoint(m, f, _fv, 0.5);
      for (let i = 0; i < 7; i++) spawn(sysAdd, { x: _fv.x, y: _fv.y, z: _fv.z, vx: rnd(-55, 55), vy: rnd(-30, 55), vz: rnd(-55, 55), l: 0, L: rnd(0.1, 0.28), s0: rnd(4, 8), s1: 0.5, c: pick(cols), a: 1, kind: 0 });
    }
    // denyut cahaya material
    const mt = m.material, ei = m.userData.ei || 0.2, t = now / 1000;
    if (sk.fx === "pulse") mt.emissiveIntensity = ei * (0.45 + 0.75 * (0.5 + 0.5 * Math.sin(t * 2.6)));
    else if (sk.fx === "rainbow") { mt.emissive.setHSL((t * 0.18) % 1, 1, 0.55); mt.emissiveIntensity = ei; }
    else if (sk.fx === "electric") mt.emissiveIntensity = ei * (Math.random() < 0.12 ? 1.8 : 0.75 + 0.15 * Math.sin(t * 30));
    else if (sk.fx === "fire") mt.emissiveIntensity = ei * (0.8 + 0.25 * Math.sin(t * 11) * Math.sin(t * 7.3));
    else if (sk.fx === "galaxy" || sk.fx === "frost") mt.emissiveIntensity = ei * (0.75 + 0.3 * Math.sin(t * 1.7));
  }
  /** ledakan kecil saat stik menyentuh bola putih (hanya stik berefek) */
  function cueBurst(x, y, side = 0) {
    const m = cueCache.get(sideKeys[side] || sideKeys[0]), sk = m && m.userData.skin;
    if (!sk || !sk.fx) return;
    const cols = sk.fxCol || ["#ffffff"], n = quality === "low" ? 12 : 28, sys = sk.fx === "smoke" || sk.fx === "petals" ? sysNorm : sysAdd;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, sp = rnd(40, 130);
      if (sk.fx === "rainbow") _cc.setHSL(Math.random(), 1, 0.6);
      spawn(sys, { x: x - W / 2, y: ballR * rnd(0.6, 1.4), z: y - H / 2, vx: Math.cos(a) * sp, vy: rnd(5, 40), vz: Math.sin(a) * sp, l: 0, L: rnd(0.35, 0.7), s0: rnd(4, 8), s1: 0.5, c: sk.fx === "rainbow" ? "#" + _cc.getHexString() : pick(cols), a: sys === sysNorm ? 0.8 : 1, kind: 0, drag: 3 });
    }
  }
  function stepSys(sys, dt, now) {
    const L = sys.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i]; p.l += dt;
      if (p.l >= p.L) { L[i] = L[L.length - 1]; L.pop(); continue; }
      if (p.drag) { const k = Math.exp(-p.drag * dt); p.vx *= k; p.vz *= k; p.vy -= 60 * dt; }
      if (p.kind === 3) { p.vx += Math.sin(now / 300 + p.ph) * 14 * dt; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
    const n = L.length;
    for (let i = 0; i < n; i++) {
      const p = L[i], e = p.l / p.L;
      sys.pos[i * 3] = p.x; sys.pos[i * 3 + 1] = p.y; sys.pos[i * 3 + 2] = p.z;
      _cc.set(p.c);
      let a = p.a * (1 - e), sz = p.s0 + (p.s1 - p.s0) * e;
      if (p.kind === 1) { const k = Math.sin(e * Math.PI); sz = p.s0 * k; a = p.a * k; }
      else if (p.kind === 2) { const tw = 0.55 + 0.45 * Math.sin(now / 160 + p.ph); sz = p.s0 * tw; a = p.a * Math.sin(e * Math.PI); }
      sys.col[i * 4] = _cc.r; sys.col[i * 4 + 1] = _cc.g; sys.col[i * 4 + 2] = _cc.b; sys.col[i * 4 + 3] = a;
      sys.size[i] = sz;
    }
    const g = sys.pts.geometry;
    g.setDrawRange(0, n);
    g.attributes.position.needsUpdate = g.attributes.pcol.needsUpdate = g.attributes.size.needsUpdate = true;
    sys.pts.visible = n > 0;
    sys.pts.material.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    return n;
  }
  const _up = new THREE.Vector3(0, 1, 0), _dir = new THREE.Vector3();
  function poseCue(c) {
    for (const m of cueCache.values()) m.visible = false;
    if (!c) { cueMesh = null; return; }
    cueMesh = cueCache.get(sideKeys[c.side || 0] || sideKeys[0]) || null;
    if (!cueMesh) return;
    const R = ballR, ca = Math.cos(c.aim), sa = Math.sin(c.aim);
    const gap = R + 3 + c.pull, off = c.spinX * R * 0.5;
    let elev = Math.max(0.09 + Math.max(0, -c.spinY) * 0.05, c.elev || 0);
    const h0 = R + c.spinY * R * 0.45;
    const tx = c.x - ca * gap - sa * off, ty = c.y - sa * gap + ca * off;
    {
      // angkat pangkal stik secukupnya agar melewati bantalan & rel kayu (seperti pemain sungguhan)
      const bx = -ca, by = -sa, kk = Math.max(0.75, R / 12.5);
      let sd = 1e9;
      if (bx < -1e-6) sd = Math.min(sd, -tx / bx); else if (bx > 1e-6) sd = Math.min(sd, (W - tx) / bx);
      if (by < -1e-6) sd = Math.min(sd, -ty / by); else if (by > 1e-6) sd = Math.min(sd, (H - ty) / by);
      sd = Math.max(sd, 1.5);
      const need = ((T && T.HW) || 19) + 4.8 * kk + 1.2;
      elev = Math.max(elev, Math.min(1.15, Math.atan2(Math.max(0, need - h0), sd)));
    }
    cueMesh.position.set(tx - W / 2, h0, ty - H / 2);
    _dir.set(-ca * Math.cos(elev), Math.sin(elev), -sa * Math.cos(elev)).normalize();
    cueMesh.quaternion.setFromUnitVectors(_up, _dir);
    cueMesh.visible = true;
  }

  /* ====== Garis bantu ====== */
  function ribbon(dashed) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(16), 4));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(8), 2));
    g.setIndex([0, 2, 1, 1, 2, 3]);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, alphaMap: dashed ? dashTex : null, side: THREE.DoubleSide }));
    m.renderOrder = 3; m.frustumCulled = false; m.visible = false; fxG.add(m);
    return m;
  }
  function setRibbon(m, x0, y0, x1, y1, w, c0, c1, h, period) {
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy); if (l < 0.5) { m.visible = false; return; }
    const px = (-dy / l) * w / 2, py = (dx / l) * w / 2, P = m.geometry.attributes.position, C = m.geometry.attributes.color, U = m.geometry.attributes.uv;
    P.setXYZ(0, x0 + px - W / 2, h, y0 + py - H / 2); P.setXYZ(1, x0 - px - W / 2, h, y0 - py - H / 2);
    P.setXYZ(2, x1 + px - W / 2, h, y1 + py - H / 2); P.setXYZ(3, x1 - px - W / 2, h, y1 - py - H / 2);
    C.setXYZW(0, ...c0); C.setXYZW(1, ...c0); C.setXYZW(2, ...c1); C.setXYZW(3, ...c1);
    const u1 = period ? l / period : 1; U.setXY(0, 0, 0); U.setXY(1, 0, 1); U.setXY(2, u1, 0); U.setXY(3, u1, 1);
    P.needsUpdate = C.needsUpdate = U.needsUpdate = true; m.visible = true;
  }
  const gAim = ribbon(false), gAimD = ribbon(true), gObj = ribbon(false), gTan = ribbon(false), gP1 = ribbon(true), gP2 = ribbon(true);
  const ghostRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 56), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }));
  const ghostBall = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, depthWrite: false, toneMapped: false }));
  ghostRing.renderOrder = 3; ghostBall.renderOrder = 4; fxG.add(ghostRing, ghostBall);
  const bihRing = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: dashRingTex, color: 0xd7b46a, transparent: true, depthWrite: false, toneMapped: false }));
  bihRing.renderOrder = 3; fxG.add(bihRing);
  const dArc = new THREE.Mesh(new THREE.RingGeometry(1, 1.03, 64, 1, Math.PI / 2, Math.PI), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
  dArc.rotation.x = -Math.PI / 2; dArc.renderOrder = 3; fxG.add(dArc);

  /* ====== Tanda trick shot ====== */
  const zoneDisc = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x7fe0a0, transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false }));
  const zoneRing = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: dashRingTex, color: 0x9ff0b8, transparent: true, depthWrite: false, toneMapped: false }));
  zoneDisc.renderOrder = zoneRing.renderOrder = 2; zoneDisc.visible = zoneRing.visible = false; fxG.add(zoneDisc, zoneRing);
  const avoidG = new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2);
  const avoidPool = Array.from({ length: 4 }, () => { const m = new THREE.Mesh(avoidG, new THREE.MeshBasicMaterial({ color: 0xff4a4a, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false })); m.visible = false; m.renderOrder = 2; fxG.add(m); return m; });

  /* ====== Partikel (debu kapur / percikan neon) ====== */
  const NP = 240, pPos = new Float32Array(NP * 3), pCol = new Float32Array(NP * 4);
  const pGeo = new THREE.BufferGeometry(); pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3)); pGeo.setAttribute("color", new THREE.BufferAttribute(pCol, 4));
  const pMat = new THREE.PointsMaterial({ size: 3.2, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true, toneMapped: false });
  const parts = new THREE.Points(pGeo, pMat); parts.frustumCulled = false; parts.renderOrder = 5; fxG.add(parts);

  /* ====== Efek neon: jejak, cincin, kilatan ====== */
  const TRL = 16, NBMAX = 22;
  const tPos = new Float32Array(NBMAX * TRL * 2 * 3), tCol = new Float32Array(NBMAX * TRL * 2 * 4), tIdx = [];
  for (let b = 0; b < NBMAX; b++) for (let k = 0; k < TRL - 1; k++) { const o = (b * TRL + k) * 2; tIdx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
  const tGeo = new THREE.BufferGeometry(); tGeo.setAttribute("position", new THREE.BufferAttribute(tPos, 3)); tGeo.setAttribute("color", new THREE.BufferAttribute(tCol, 4)); tGeo.setIndex(tIdx);
  const trailMesh = new THREE.Mesh(tGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
  trailMesh.frustumCulled = false; trailMesh.renderOrder = 2; fxG.add(trailMesh);
  const ringG = new THREE.RingGeometry(0.9, 1, 64).rotateX(-Math.PI / 2);
  const ringPool = Array.from({ length: 28 }, () => { const m = new THREE.Mesh(ringG, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); m.visible = false; m.renderOrder = 3; fxG.add(m); return m; });
  const flashG = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const flashPool = Array.from({ length: 8 }, () => { const m = new THREE.Mesh(flashG, new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); m.visible = false; m.renderOrder = 3; fxG.add(m); return m; });
  const _c = new THREE.Color();

  /* ====== Resolusi adaptif: jaga frame rate stabil di semua HP ====== */
  // Batas piksel per kualitas (lebar × tinggi × rasio piksel²) supaya layar besar/dpr tinggi tidak membebani GPU.
  const PX_BUDGET = { high: 2.0e6, med: 1.3e6, low: 0.8e6 };
  let dyn = 1;            // skala resolusi dinamis (0.6 – 1)
  let perf = 0;           // tingkat penghematan otomatis: 1 = bloom mati, 2 = bayangan ringan, 3 = tanpa bayangan
  let emaDt = 16.7, slowT = 0, fastT = 0, lastRenderAt = 0, calmUntil = 0, ups = 0;
  let recMode = false;    // sedang merekam video: gambar setiap frame & jangan ubah resolusi
  function targetPR() {
    const cap = quality === "high" ? 1.75 : quality === "low" ? 1 : 1.4;
    const budget = Math.sqrt(PX_BUDGET[quality] / Math.max(1, V.cw * V.ch));
    return Math.max(0.5, Math.min(V.dpr, cap, budget) * dyn);
  }
  function applySize() {
    renderer.setPixelRatio(targetPR());
    renderer.setSize(V.cw, V.ch, false);
    sizeComposer();
    lastSig = ""; forceShadow = true;
  }
  function sizeComposer() {
    if (!composer) return;
    const pr = renderer.getPixelRatio();
    composer.setPixelRatio(pr); composer.setSize(V.cw, V.ch);
    // bloom dihitung di setengah resolusi: hasil hampir sama, beban GPU ~4× lebih ringan
    bloom.setSize(Math.round(V.cw * pr / 2), Math.round(V.ch * pr / 2));
  }
  function applyPerf() {
    if (perf >= 1 && composer) { composer.dispose(); composer = null; bloom = null; }
    spots.forEach((sp, i) => {
      sp.castShadow = quality !== "low" && (perf < 2 || i === 1) && perf < 3;
      const sz = perf >= 2 ? 512 : quality === "high" ? 1024 : 512;
      if (sp.shadow.mapSize.x !== sz) { sp.shadow.mapSize.set(sz, sz); if (sp.shadow.map) { sp.shadow.map.dispose(); sp.shadow.map = null; } }
    });
    renderer.shadowMap.enabled = quality !== "low" && perf < 3;
    scene.traverse((o) => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((m) => (m.needsUpdate = true)); } });
    lastSig = ""; forceShadow = true;
  }
  // tingkat yang sudah dipelajari disimpan per kualitas, jadi saat aplikasi dibuka lagi langsung lancar
  const PERF_KEY = "biliar3d.perf";
  function loadPerf() {
    try { const o = JSON.parse(localStorage.getItem(PERF_KEY) || "{}")[quality]; if (o) { dyn = Math.max(0.6, Math.min(1, +o.d || 1)); perf = Math.max(0, Math.min(3, o.p | 0)); } else { dyn = 1; perf = 0; } } catch { dyn = 1; perf = 0; }
  }
  function savePerf() {
    try { const all = JSON.parse(localStorage.getItem(PERF_KEY) || "{}"); all[quality] = { d: dyn, p: perf }; localStorage.setItem(PERF_KEY, JSON.stringify(all)); } catch { /* abaikan */ }
  }
  loadPerf();
  function degrade(now) {
    if (dyn > 0.62) { dyn = Math.max(0.6, +(dyn - (emaDt > 35 ? 0.2 : 0.13)).toFixed(2)); applySize(); }
    else if (perf < 3) { perf++; applyPerf(); }
    else return;
    savePerf();
    calmUntil = now + 2500; emaDt = 16.7;
  }
  function upgrade(now) {
    if (dyn >= 1 || ups >= 3) return;
    dyn = Math.min(1, +(dyn + 0.1).toFixed(2)); ups++; applySize(); savePerf();
    calmUntil = now + 2500; emaDt = 16.7;
  }
  function perfTick(now, rendered) {
    if (recMode) { lastRenderAt = 0; return; }
    if (rendered && lastRenderAt && now - lastRenderAt < 1500 && now > calmUntil) {
      const d = now - lastRenderAt;
      emaDt += (Math.min(d, 250) - emaDt) * (d > 60 ? 0.25 : 0.06); // HP yang sangat lambat langsung terdeteksi
      if (emaDt > 21.5) { slowT += d; fastT = 0; }
      else if (emaDt < 17.6) { fastT += d; slowT = 0; }
      else slowT = Math.max(0, slowT - d * 0.5);
      if (slowT > 1200) { slowT = 0; degrade(now); }
      else if (fastT > 9000) { fastT = 0; upgrade(now); }
    }
    lastRenderAt = rendered ? now : 0;
  }

  /* ====== Bloom (hanya kualitas Tinggi) ====== */
  let composer = null, bloom = null;
  function setupComposer() {
    if (composer) { composer.dispose(); composer = null; bloom = null; }
    if (quality !== "high" || perf >= 1) return;
    const pr = renderer.getPixelRatio();
    const rt = new THREE.WebGLRenderTarget(Math.round(V.cw * pr), Math.round(V.ch * pr), { type: THREE.HalfFloatType, samples: 4 });
    composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(V.cw, V.ch), 0.3, 0.45, 0.92);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    sizeComposer();
    tuneBloom();
  }
  function tuneBloom() {
    if (!bloom) return;
    const neon = T && T.neon;
    bloom.strength = neon ? 0.85 : 0.32; bloom.radius = neon ? 0.55 : 0.4; bloom.threshold = neon ? 0.55 : 0.9;
  }

  /* ====== Kualitas ====== */
  function applyQuality() {
    renderer.setPixelRatio(targetPR());
    renderer.setSize(V.cw, V.ch, false);
    setupComposer();
    applyPerf();
  }
  // ganti kualitas manual: mulai lagi dari resolusi penuh & semua efek, penyesuaian otomatis berjalan ulang
  function setQuality(q: Quality) { if (q === quality) return; quality = q; loadPerf(); ups = 0; tableKey = ""; if (T) setTable(T); else applyQuality(); }

  /* ====== Kamera ====== */
  function resize(L) {
    V = { cw: L.cw, ch: L.ch, dpr: L.dpr, s: L.s, ox: L.ox, oy: L.oy, view: L.view };
    renderer.setPixelRatio(targetPR());
    renderer.setSize(V.cw, V.ch, false);
    camera.aspect = V.cw / V.ch;
    updateCamera();
    sizeComposer();
    lastSig = ""; forceShadow = true;
  }
  const tanH = Math.tan((FOV * Math.PI) / 360);
  function poseCamera(c, sx = 0, sy = 0) {
    const d = V.ch / (V.s * c.zoom) / (2 * tanH);
    const ux = -Math.sin(c.yaw), uz = -Math.cos(c.yaw), st = Math.sin(c.tilt), ct = Math.cos(c.tilt);
    const tx = c.fx - W / 2, tz = c.fy - H / 2;
    camera.position.set(tx - ux * d * st, d * ct, tz - uz * d * st);
    camera.up.set(ux * ct, st, uz * ct);
    camera.lookAt(tx, 0, tz);
    camera.near = Math.max(2, d * 0.04); camera.far = d * 4 + 3000;
    const cx = V.ox + (TW * V.s) / 2 + sx, cy = V.oy + (TH * V.s) / 2 + sy;
    camera.setViewOffset(V.cw, V.ch, V.cw / 2 - cx, V.ch / 2 - cy, V.cw, V.ch);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  }
  function updateCamera() { poseCamera(cam, shake[0], shake[1]); }
  function setCamera(c, sx = 0, sy = 0) { Object.assign(cam, c); shake = [sx, sy]; updateCamera(); }

  const _v = new THREE.Vector3();
  function project(x, y, h = 0) {
    _v.set(x - W / 2, h, y - H / 2).project(camera);
    return { x: ((_v.x + 1) / 2) * V.cw, y: ((1 - _v.y) / 2) * V.ch, z: _v.z };
  }
  const _o = new THREE.Vector3(), _d = new THREE.Vector3();
  function toTable(sx, sy, h = 0) {
    _o.copy(camera.position);
    _d.set((sx / V.cw) * 2 - 1, -(sy / V.ch) * 2 + 1, 0.5).unproject(camera).sub(_o).normalize();
    let t;
    if (_d.y > -0.02) { // sinar hampir sejajar meja: batasi jarak
      _d.y = -0.02; _d.normalize();
    }
    t = (h - _o.y) / _d.y;
    return { x: _o.x + _d.x * t + W / 2, y: _o.z + _d.z * t + H / 2 };
  }
  /** Cari zoom & fokus agar seluruh meja (miring) pas di area tampilan. */
  function fitView(tilt, yaw) {
    const c = { yaw, tilt, zoom: 1, fx: W / 2, fy: H / 2 };
    const HWx = T ? T.HW : 18;
    const corners = [];
    for (const x of [-F, W + F]) for (const y of [-F, H + F]) for (const h of [HWx, -HB]) corners.push([x, y, h]);
    const vw = V.view, cxv = vw.x + vw.w / 2, cyv = vw.y + vw.h / 2;
    for (let it = 0; it < 8; it++) {
      poseCamera(c);
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const [x, y, h] of corners) { const p = project(x, y, h); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
      const k = Math.min((vw.w * 0.97) / (x1 - x0), (vw.h * 0.97) / (y1 - y0));
      c.zoom = clamp(c.zoom * Math.pow(k, 0.9), 0.4, 3);
      // geser fokus agar kotak pembatas berada di tengah area tampilan
      const a = toTable(cxv, cyv), b = toTable((x0 + x1) / 2 + (cxv - (V.ox + (TW * V.s) / 2)), (y0 + y1) / 2 + (cyv - (V.oy + (TH * V.s) / 2)));
      c.fx = clamp(c.fx + (b.x - a.x) * 0.9, 0, W); c.fy = clamp(c.fy + (b.y - a.y) * 0.9, -H * 0.5, H * 1.5);
    }
    updateCamera();
    return c;
  }

  /* ====== Render per frame ====== */
  let lastT = 0, lastSig = "", lastObjSig = "", forceShadow = true;
  function render(fr) {
    const now = fr.time;
    // bola
    for (const b of BM) { b.m.visible = false; b.blob.visible = false; if (b.halo) b.halo.visible = false; }
    const view = fr.balls;
    const sw = fr.swap01 && BM.length === 3; // karambol: warna bola pemukul ikut pemain
    for (let n = 0; n < BM.length; n++) { const b = view[n]; if (b && b.in) placeBall(sw && n < 2 ? 1 - n : n, b.x, b.y, ballR + (b.z || 0), b.M); }
    // tanda trick shot: zona akhir bola putih & bola terlarang
    const mk = fr.marks;
    zoneDisc.visible = zoneRing.visible = !!(mk && mk.zone);
    if (mk && mk.zone) { for (const m of [zoneDisc, zoneRing]) { m.position.set(mk.zone.x - W / 2, 0.25, mk.zone.y - H / 2); m.scale.setScalar(mk.zone.r); } }
    avoidPool.forEach((m, i) => { const b = mk && mk.avoid[i]; m.visible = !!b; if (b) { m.position.set(b.x - W / 2, 0.28, b.y - H / 2); m.scale.setScalar(ballR * 1.9); } });
    for (const s of fr.sinking) {
      const e = clamp(s.t / 0.42, 0, 1), em = 1 - Math.pow(1 - Math.min(1, e * 1.6), 2), drop = smooth(0.35, 1, e);
      const b = view[s.n] || { M: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
      placeBall(s.n, s.x + (s.px - s.x) * em, s.y + (s.py - s.y) * em, ballR - drop * ballR * 4, b.M || [1, 0, 0, 0, 1, 0, 0, 0, 1]);
      const bb = BM[s.n]; if (bb) { bb.blob.visible = false; if (bb.halo) bb.halo.visible = false; }
    }
    // stik
    poseCue(fr.cue);
    const fdt = clamp((now - (lastT || now)) / 1000, 0, 0.05);
    if (cueMesh && cueMesh.visible) emitCueFx(cueMesh, fdt, now);
    const nFx = stepSys(sysAdd, fdt, now) + stepSys(sysNorm, fdt, now);
    const fxLive = nFx > 0 || !!(cueMesh && cueMesh.visible && cueMesh.userData.skin && cueMesh.userData.skin.fx);
    // garis bantu
    const gd = fr.guide;
    for (const m of [gAim, gAimD, gObj, gTan, gP1, gP2]) m.visible = false;
    ghostRing.visible = ghostBall.visible = false;
    if (gd) {
      const R = ballR, h = 0.35, nA = gd.neonA;
      if (nA) {
        _c.set(nA);
        setRibbon(gAimD, gd.x0, gd.y0, gd.ex, gd.ey, 1.7, [_c.r, _c.g, _c.b, 0.9], [_c.r, _c.g, _c.b, 0.9], h, 14);
      } else {
        const dx = gd.ex - gd.x0, dy = gd.ey - gd.y0, l = Math.hypot(dx, dy) || 1;
        setRibbon(gAim, gd.x0, gd.y0, gd.ex - (dx / l) * R, gd.ey - (dy / l) * R, 1.5, [1, 1, 1, 0.12], [1, 1, 1, 0.8], h, 0);
      }
      ghostRing.visible = true; ghostRing.position.set(gd.ex - W / 2, R, gd.ey - H / 2); ghostRing.scale.setScalar(R); ghostRing.quaternion.copy(camera.quaternion);
      ghostRing.material.color.set(nA ? nA : 0xffffff);
      ghostBall.visible = true; ghostBall.position.set(gd.ex - W / 2, R, gd.ey - H / 2); ghostBall.scale.setScalar(R * 0.99);
      ghostBall.material.color.set(nA ? nA : 0xffffff);
      if (gd.ob) { _c.set(gd.obCol); setRibbon(gObj, gd.ob[0], gd.ob[1], gd.ob[2], gd.ob[3], 2.2, [_c.r, _c.g, _c.b, 0.95], [_c.r, _c.g, _c.b, 0], h, 0); }
      if (gd.tan && !gd.path) setRibbon(gTan, gd.tan[0], gd.tan[1], gd.tan[2], gd.tan[3], 1.4, [1, 1, 1, 0.55], [1, 1, 1, 0], h, 0);
      if (gd.path) {
        _c.set(nA || "#bfe6ff");
        gd.path.slice(0, 2).forEach((sg, i) => setRibbon(i ? gP2 : gP1, sg[0], sg[1], sg[2], sg[3], 1.3, [_c.r, _c.g, _c.b, i ? 0.45 : 0.7], [_c.r, _c.g, _c.b, i ? 0.05 : 0.45], h, 9));
      }
    }
    // bola di tangan
    if (fr.bih) {
      bihRing.visible = true; const s = ballR * 4.4 * fr.bih.pulse;
      bihRing.scale.set(s, 1, s); bihRing.position.set(fr.bih.x - W / 2, 0.4, fr.bih.y - H / 2); bihRing.material.color.set(fr.bih.col || 0xd7b46a);
      if (fr.bih.d) { dArc.visible = true; dArc.scale.setScalar(fr.bih.d.r); dArc.position.set(fr.bih.d.x - W / 2, 0.36, fr.bih.d.y - H / 2); } else dArc.visible = false;
    } else { bihRing.visible = false; dArc.visible = false; }
    // partikel
    let np = 0;
    for (const f of fr.parts) {
      if (np >= NP) break;
      const a = (neonOn ? 0.9 : 0.6) * (1 - f.t / f.l);
      pPos[np * 3] = f.x - W / 2; pPos[np * 3 + 1] = ballR * 0.6 + f.t * 6; pPos[np * 3 + 2] = f.y - H / 2;
      _c.set(f.c || (neonOn ? "#9ff4ff" : "#e8f3ff"));
      pCol[np * 4] = _c.r; pCol[np * 4 + 1] = _c.g; pCol[np * 4 + 2] = _c.b; pCol[np * 4 + 3] = a; np++;
    }
    pGeo.setDrawRange(0, np); pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
    pMat.size = ballR * 0.3;
    // efek neon
    const nf = fr.neonFx;
    trailMesh.visible = !!nf; ringPool.forEach((m) => (m.visible = false)); flashPool.forEach((m) => (m.visible = false));
    if (nf) {
      let ti = 0; tCol.fill(0);
      for (let n = 0; n < Math.min(NBMAX, nf.trails.length); n++) {
        const tl = nf.trails[n]; if (!tl || tl.length < 2) continue;
        _c.set(nf.colOf(n));
        for (let k = 0; k < TRL; k++) {
          const q = tl[Math.min(k, tl.length - 1)], q0 = tl[Math.max(0, Math.min(k, tl.length - 1) - 1)], q1 = tl[Math.min(tl.length - 1, k + 1)];
          let dx = q1.x - q0.x, dy = q1.y - q0.y; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
          const a = k < tl.length ? k / tl.length : 0, w = ballR * 0.75 * a;
          const o = (n * TRL + k) * 2;
          tPos.set([q.x - dy * w - W / 2, 0.5, q.y + dx * w - H / 2, q.x + dy * w - W / 2, 0.5, q.y - dx * w - H / 2], o * 3);
          tCol.set([_c.r, _c.g, _c.b, a * 0.55, _c.r, _c.g, _c.b, a * 0.55], o * 4);
        }
        ti++;
      }
      tGeo.attributes.position.needsUpdate = true; tGeo.attributes.color.needsUpdate = true;
      nf.rings.slice(0, ringPool.length).forEach((r, i) => {
        const m = ringPool[i], e = r.t / r.l, rad = r.r0 + (r.r1 - r.r0) * e;
        m.visible = true; m.scale.setScalar(rad); m.position.set(r.x - W / 2, 0.6, r.y - H / 2); m.material.color.set(r.c); m.material.opacity = 0.9 * (1 - e);
      });
      nf.flashes.slice(0, flashPool.length).forEach((f, i) => {
        const m = flashPool[i], e = f.t / f.l, rad = 60 + 190 * e;
        m.visible = true; m.scale.setScalar(rad); m.position.set(f.x - W / 2, 1, f.y - H / 2); m.material.color.set(f.c); m.material.opacity = 0.5 * (1 - e) * (1 - e);
      });
      const pulse = Math.sin(now / 420);
      for (const [m, base, amp, prop] of neonMats) { if (prop === "opacity") m.opacity = base + amp * pulse; else m.emissiveIntensity = base + amp * pulse; }
    }
    // lampu hanya terlihat bila kamera di bawahnya
    lampG.visible = camera.position.y < LH - 20;
    // hemat baterai: lewati render bila tidak ada yang berubah; bayangan hanya dihitung ulang bila bola/stik bergerak
    const q = (v) => Math.round(v * 50);
    let objSig = "";
    for (const b of BM) if (b.m.visible) { const e = b.m.matrix.elements; objSig += q(e[12]) + "," + q(e[13]) + "," + q(e[14]) + "," + q(e[0]) + q(e[5]) + ";"; }
    if (cueMesh && cueMesh.visible) objSig += "c" + q(cueMesh.position.x) + q(cueMesh.position.y) + q(cueMesh.position.z) + q(cueMesh.quaternion.x * 100) + q(cueMesh.quaternion.z * 100);
    const e = camera.matrixWorld.elements, pe = camera.projectionMatrix.elements;
    let sig = objSig + "|" + e.map(q).join(",") + pe[8].toFixed(4) + pe[9].toFixed(4) + pe[0].toFixed(4) + V.cw + "x" + V.ch;
    for (const m of [gAim, gAimD, gObj, gTan, gP1, gP2]) if (m.visible) { const a = m.geometry.attributes.position.array; sig += "g" + q(a[0]) + q(a[2]) + q(a[9]) + q(a[11]); }
    if (ghostRing.visible) sig += "gh" + q(ghostRing.position.x) + q(ghostRing.position.z);
    if (bihRing.visible || np > 0 || nf || fr.sinking.length || fxLive) sig += "anim" + now;
    // magma berdenyut pelan (±11 fps saja agar hemat baterai)
    if (lavaMat && quality !== "low") { const tt = now / 1000; lavaMat.emissiveIntensity = 0.85 + 0.2 * Math.sin(tt * 1.25) + 0.07 * Math.sin(tt * 3.9 + 1); sig += "lv" + Math.floor(now / 90); }
    if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = objSig !== lastObjSig || forceShadow;
    const draw = recMode || sig !== lastSig || forceShadow;
    if (draw) { if (composer) composer.render(); else renderer.render(scene, camera); lastSig = sig; }
    perfTick(performance.now(), draw);
    lastObjSig = objSig; forceShadow = false;
    lastT = now;
  }

  return {
    canvas: glc, setTable, setBalls, setCue, setCues, cueBurst, setQuality, resize, setCamera, project, toTable, fitView, render,
    get quality() { return quality; },
    setRecording(on: boolean) { recMode = on; lastSig = ""; },
    perfInfo: () => ({ dyn, perf, pr: renderer.getPixelRatio(), ema: +emaDt.toFixed(1), bloom: !!composer }),
    info: () => renderer.info,
    dispose() { if (composer) composer.dispose(); disposeGroup(tableG); disposeGroup(ballG); renderer.dispose(); if (envRT) envRT.dispose(); pmrem.dispose(); },
  };
}
