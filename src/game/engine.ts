// @ts-nocheck
import { Sfx } from "./audio";
import { translate, lvName, type Lang, type Key } from "../i18n";
import { stepPhysics, spinBalls, allStopped, maxSpeed, poolPockets, snookerPockets, makeBall, shotSpeed } from "./physics";
import * as SN from "./snooker";
import { LEVELS, maxShots, starsFor, dailyLevel, dailyKey } from "./levels";
import { stepPhysics as simStep, allStopped as simStopped } from "./physics";
import * as store from "./store";
import { clothById, woodById, cueById, ballSetById, CUES } from "./themes";
import { createRenderer3D } from "./render3d";

export type CamMode = "top" | "tilt" | "cue" | "free";
export type Settings = {
  name?: string;
  guide: boolean; sound: boolean; diff: number; lang: Lang;
  cloth: string; wood: string; cue: string; balls?: string; cam: CamMode; autoReplay: boolean; neonA?: string; neonB?: string; gfx?: "high" | "med" | "low";
  sfxVol?: number; crowdOn?: boolean; crowdVol?: number; musicOn?: boolean; musicVol?: number; musicSrc?: string; venue?: string;
};
export type OverInfo = {
  title: string; sub: string; mode: string; won: boolean | null;
  stars?: number; level?: number; canNext?: boolean; best?: boolean; online?: boolean;
  kind?: "level" | "daily" | "custom"; shots?: number; ms?: number; key?: string; stage?: number; spectate?: boolean; extra?: string; humanWon?: boolean;
};
export type UiState = {
  active: boolean; rules: string; solo: boolean;
  canReplay: boolean; replaying: boolean; paused: boolean; speed: number; ridx: number; rcount: number; rprog: number;
  cam: CamMode; tilt: number; yaw: number; zoom: number;
};
export type Hooks = { onOver: (info: OverInfo) => void; onState?: (s: UiState) => void; onNetSave?: (st: any) => void; onPanelTap?: (i: number) => void; onHighlight?: (h: { rec: any; kind: string; n: number; mode: string; rules: string }) => void };
export type StartOpts = { vs?: "cpu" | "two"; level?: number; oppName?: string; oppSkill?: number; net?: any; daily?: boolean; custom?: any; layout?: any; career?: any; race?: number };

export function createEngine(cv: HTMLCanvasElement, hooks: Hooks, initial: Settings) {
  const ac = new AbortController();
  const sig = { signal: ac.signal };
  let ctx = cv.getContext("2d");
  const okHex = (h, d) => (typeof h === "string" && /^#[0-9a-fA-F]{6}$/.test(h) ? h : d);
  const nA = () => okHex(settings.neonA, "#31e6ff"), nB = () => okHex(settings.neonB, "#ff3df0");
  const hexRGB = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const rgbaH = (h, a) => `rgba(${hexRGB(h).join(",")},${a})`;
  const shadeH = (h, f) => `rgb(${hexRGB(h).map((v) => Math.min(255, (v * f) | 0)).join(",")})`;
  const tintH = (h, f) => `rgb(${hexRGB(h).map((v) => Math.min(255, (v + (255 - v) * f) | 0)).join(",")})`;
  const sfx = new Sfx();

  /* ====== Konstanta ====== */
  const W = 920, H = 460, F = 46, TW = W + F * 2, TH = H + F * 2, NB = 22;
  let R = 12.5;
  const cfg = { W, H, R, pockets: poolPockets(W, H) };
  let POCKETS = cfg.pockets, HEAD_X = W * 0.25, FOOT_X = W * 0.72, SNL = SN.layout(W, H, 8.4);
  const COLORS = [null, "#f4c20d", "#1f4fd8", "#d8262f", "#6b2fa6", "#f27a0f", "#1b8a3d", "#7a1d1d", "#151515"];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const TAU = Math.PI * 2;
  // suara mengikuti kamera: posisi kiri/kanan dihitung dari letak titik di layar
  const panOf = (x, y = H / 2) => { try { const p = R3.project(x, y, R); return clamp((p.x / (L.cw || 1)) * 2 - 1, -1, 1) * 0.8; } catch (e) { return clamp((x / W) * 2 - 1, -1, 1) * 0.7; } };
  const angDiff = (a, b) => ((a - b + Math.PI) % TAU + TAU) % TAU - Math.PI;

  /* ====== Pengaturan ====== */
  const settings = { ...initial };
  sfx.enabled = true; // efek dimatikan lewat volume, supaya musik & penonton tetap bisa jalan
  const applyVol = () => sfx.setVolumes({ sfx: settings.sound ? settings.sfxVol ?? 1 : 0, crowd: settings.crowdOn !== false ? settings.crowdVol ?? 0.8 : 0, music: settings.musicOn ? settings.musicVol ?? 0.5 : 0 });
  applyVol();
  const tr = (k: Key, p?: Record<string, string | number>) => translate(settings.lang, k, p);
  // Nama pemain diterjemahkan saat ditampilkan, jadi ikut berubah saat bahasa diganti.
  const pname = (p) => p.name || tr(p.nk);
  /** nickname pemain di HP ini (diisi saat pertama membuka aplikasi) */
  const myNick = () => (String(settings.name || "").trim().slice(0, 14) || undefined);
  const pmid = (p) => (p.name ? p.name : p.nk === "you" ? tr("youMid") : tr(p.nk));

  /* ====== Layout & renderer 3D ====== */
  let dpr = 1, L = {}, sprites = [];
  let lastCamChange = 0;
  const glc = document.createElement("canvas");
  glc.className = "game gl"; glc.setAttribute("aria-hidden", "true");
  cv.parentNode.insertBefore(glc, cv);
  const R3 = createRenderer3D(glc);
  R3.setQuality(settings.gfx || "high");
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)";
  document.body.appendChild(probe);
  function insets() {
    const s = getComputedStyle(probe);
    return { t: parseFloat(s.paddingTop) || 0, r: parseFloat(s.paddingRight) || 0, b: parseFloat(s.paddingBottom) || 0, l: parseFloat(s.paddingLeft) || 0 };
  }
  function rr(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function layout() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = window.innerWidth, ch = window.innerHeight, ins = insets();
    cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
    const hudH = Math.max(46, Math.min(66, ch * 0.15));
    const slW = Math.max(44, Math.min(64, ch * 0.12));
    const noCtl = !!(net && net.me < 0); // penonton: tanpa bar tenaga & spin → meja lebih lebar
    const x0 = noCtl ? ins.l + 14 : ins.l + slW + 18;
    const rr2 = Math.max(22, Math.min(32, slW * 0.5)), spPad = 9, spMargin = 30;
    const rw = noCtl ? 52 : (rr2 + spPad) * 2 + spMargin + 6;
    const availW = cw - ins.r - x0 - 6 - rw, availH = ch - ins.b - ins.t - hudH - 6;
    const s = Math.max(0.1, Math.min(availW / TW, availH / TH));
    const ox = x0 + (availW - TW * s) / 2, oy = ins.t + hudH + (availH - TH * s) / 2;
    L = {
      cw, ch, ins, hudH, s, ox, oy, x0,
      view: { x: x0 - 4, y: ins.t + hudH, w: availW + 8, h: availH + 6 },
      sl: { x: ins.l + 8, y: oy + 8, w: slW, h: TH * s - 16 },
      sp: { cx: cw - ins.r - spMargin - spPad - rr2, cy: oy + (TH * s) / 2 + 6, r: rr2, pad: spPad },
    };
    R3.resize({ ...L, dpr });
    buildAll();
    if (camMode !== "free" && camMode !== "cue") applyCamMode(true);
  }
  function buildAll() { buildTable(); buildSprites(); }

  /* ---- Meja, bola & stik 3D ---- */
  function buildTable() {
    const cl = clothById(settings.cloth);
    R3.setTable({
      rules, neon, cloth: { h: cl.h, s: cl.s, l: cl.l, pattern: cl.pattern }, woodStops: woodById(settings.wood).stops, neonA: nA(), neonB: nB(),
      pockets: POCKETS, R, headX: HEAD_X, footX: FOOT_X, snl: SNL, colourIds: SN.COLOUR_IDS,
      venue: (career && career.venue) || settings.venue || "classic",
    });
    R3.setBalls(rules, R, rules === "snooker" ? NB : rules === "carom" ? 3 : 16, neon, undefined, neon ? undefined : ballSetById(settings.balls).cols);
    // stik per pemain: null = stik pilihan pemain di HP ini
    R3.setCues(neon ? [neonCue(), neonCue()] : [0, 1].map((i) => cueById(cueIds[i] || settings.cue)), neon, R);
  }

  /* ---- Ikon bola untuk HUD ---- */
  const COL = [null, [244, 194, 13], [31, 79, 216], [216, 38, 47], [107, 47, 166], [242, 122, 15], [27, 138, 61], [122, 29, 29], [21, 21, 21]];
  const SCOL = { 1: [196, 24, 32], 16: [246, 206, 40], 17: [22, 122, 62], 18: [128, 72, 32], 19: [28, 80, 205], 20: [240, 130, 165], 21: [26, 26, 28] };
  function styleOf(n) {
    if (rules === "carom") return { col: n === 1 ? [242, 200, 40] : n === 2 ? [205, 30, 40] : [245, 245, 238], stripe: false, num: 0 };
    if (n === 0) return { col: [245, 245, 238], stripe: false, num: 0 };
    if (rules === "snooker") return { col: n <= 15 ? SCOL[1] : SCOL[n], stripe: false, num: 0 };
    return { col: neon ? COL[n > 8 ? n - 8 : n] : ballSetById(settings.balls).cols[(n > 8 ? n - 8 : n) - 1], stripe: n > 8, num: n };
  }
  function makeSprite(n, k) {
    const size = Math.ceil((2 * R + 4) * k);
    const c0 = document.createElement("canvas"); c0.width = c0.height = size;
    const c = c0.getContext("2d"); const kk = size / (2 * R + 4);
    c.scale(kk, kk); c.translate(R + 2, R + 2);
    const st = styleOf(n), col = `rgb(${st.col.join(",")})`;
    c.save(); c.beginPath(); c.arc(0, 0, R, 0, TAU); c.clip();
    c.fillStyle = n === 0 ? "#f4f4ef" : st.stripe ? "#f6f6f0" : col; c.fillRect(-R, -R, 2 * R, 2 * R);
    if (st.stripe) { c.fillStyle = col; c.fillRect(-R, -R * 0.58, 2 * R, R * 1.16); }
    c.restore();
    if (st.num) {
      c.fillStyle = "#fff"; c.beginPath(); c.arc(0, 0, R * 0.48, 0, TAU); c.fill();
      c.fillStyle = "#111"; c.font = `bold ${R * 0.7}px system-ui,sans-serif`; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText(String(st.num), 0, R * 0.05);
    }
    const g = c.createRadialGradient(-R * 0.35, -R * 0.4, R * 0.05, 0, 0, R);
    g.addColorStop(0, "rgba(255,255,255,.65)"); g.addColorStop(0.35, "rgba(255,255,255,.08)");
    g.addColorStop(0.75, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,.38)");
    c.beginPath(); c.arc(0, 0, R, 0, TAU); c.fillStyle = g; c.fill();
    return c0;
  }
  function newM() { const a = Math.random() * TAU, c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; }
  // orientasi acak penuh (kuaternion acak)
  function randM() {
    const u1 = Math.random(), u2 = Math.random() * TAU, u3 = Math.random() * TAU;
    const a = Math.sqrt(1 - u1), b = Math.sqrt(u1);
    const x = a * Math.sin(u2), y = a * Math.cos(u2), z = b * Math.sin(u3), w = b * Math.cos(u3);
    return [
      1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w),
      2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w),
      2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y),
    ];
  }
  function buildSprites() {
    sprites = [];
    const k = Math.max(1, L.s * dpr * 1.2), cnt = rules === "snooker" ? NB : 16;
    for (let n = 0; n < cnt; n++) sprites.push(makeSprite(n, k));
  }

  /* ====== State game ====== */
  let rules = "8ball", mode = "8ball", neon = false, vsCpu = true, cpuDiff = 1;
  /** stik tiap pemain (id; null = pakai stik pilihan di HP ini) */
  let cueIds: (string | null)[] = [null, null];
  /** komputer memilih stiknya sendiri: makin sulit lawannya, makin langka stiknya; tidak sama dengan stik pemain */
  function pickCpuCue(mine: string, diff: number) {
    const want = diff >= 2 ? ["epic", "legendary"] : diff >= 1 ? ["rare", "epic"] : [undefined, "common", "rare"];
    let pool = CUES.filter((c) => c.id !== mine && want.includes(c.rarity as any));
    if (!pool.length) pool = CUES.filter((c) => c.id !== mine);
    return pool[(Math.random() * pool.length) | 0].id;
  }
  let spinX = 0, spinY = 0, fx = [], balls = [], sinking = [], players = [], cur = 0, state = "menu", aim = 0, power = 0;
  let ballInHand = false, breakShot = true, shot = null, notice = null;
  let menuOpen = true, overOpen = false, gameActive = false, lastMode = "8ball", lastOpts = {};
  let thinkT = 0, cpuT = 0, cpuPlan = null, movingT = 0, stopT = 0, overTimer = 0, pendingOver = null, pendingOpen = null;
  let sn = { on: "red", brk: 0, high: [0, 0], sudden: false };
  /* online: link jaringan & status giliran jarak jauh */
  let elev = 0, netVer = 0, turnT = 0, hitVibT = 0, tmoGrace = 0;
  let caromSwap = false, caromTarget = 10, career = null, editDel = false, editLayout = null;
  const TURN = 45, ELMAX = 0.87; // batas waktu giliran online (detik), elevasi stik maks (≈50°)
  let net = null, netAimT = null, netSendT = 0, netLastSent = "", netShotK = 0, netQ = [], netResT = 0, remoteShot = false, peerOk = true;
  let trick = null, timeLeft = 90, timeUp = false, modeScore = 0, visit = 0, rackPos = {}, playAcc = 0, shotsInGame = 0;
  const HC = 10, HW = 15, HB = 58, HL = 96, DCU = F - 28; // tinggi bantalan, rel, apron, kaki; lebar bantalan
  const cam = { yaw: 0, tilt: 0, zoom: 1, fx: W / 2, fy: H / 2 }, camT = { ...cam };
  let camMode = "top";
  let C = null; // matriks kamera frame ini

  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const groupOf = (n) => (n === 0 || n === 8 ? null : n < 8 ? "solid" : "stripe");
  const groupName = (g) => tr(g === "solid" ? "solidFull" : "stripeFull");
  const objCount = () => { let c = 0; for (let n = 1; n < NB; n++) if (balls[n] && balls[n].in) c++; return c; };
  function remaining(g) { let c = 0; for (let n = 1; n <= 15; n++) if (balls[n] && n !== 8 && groupOf(n) === g && balls[n].in) c++; return c; }
  function lowestBall() { for (let n = 1; n <= 9; n++) if (balls[n] && balls[n].in) return n; return 9; }
  const redsLeft = () => { let c = 0; for (let n = 1; n <= 15; n++) if (balls[n] && balls[n].in) c++; return c; };
  function legalNow(n) {
    if (rules === "9ball") return n === lowestBall();
    if (rules === "snooker") return sn.on === "red" ? SN.isRed(n) : sn.on === "colour" ? SN.isColour(n) : n === sn.on;
    if (rules !== "8ball") return n !== 0;
    const g = players[cur].group; if (!g) return n !== 8; return remaining(g) > 0 ? groupOf(n) === g : n === 8;
  }
  function legalFirstShot(n) {
    if (rules === "9ball") return n === shot.lowestBefore;
    if (rules !== "8ball") return n !== 0;
    const g = shot.preGroup; if (!g) return n !== 8; return shot.preRem > 0 ? groupOf(n) === g : n === 8;
  }

  /* ---- Geometri per jenis meja ---- */
  function setGeometry() {
    if (rules === "snooker") {
      R = 8.4; cfg.pockets = snookerPockets(W, H); SNL = SN.layout(W, H, R); HEAD_X = SNL.baulkX; FOOT_X = SNL.spots[20].x;
    } else if (rules === "carom") {
      R = 13.5; cfg.pockets = []; HEAD_X = W * 0.25; FOOT_X = W * 0.75;
    } else {
      R = 12.5; cfg.pockets = poolPockets(W, H); HEAD_X = W * 0.25; FOOT_X = W * 0.72;
    }
    cfg.R = R; POCKETS = cfg.pockets;
  }
  const mkBall = (n, x, y, M) => { const b = makeBall(n, x, y, M || newM()); rackPos[n] = { x, y }; return b; };
  function rack() {
    rackPos = {};
    balls = new Array(NB);
    const cueAt = rules === "snooker" ? SNL.cue : { x: HEAD_X, y: H / 2 };
    balls[0] = makeBall(0, cueAt.x, cueAt.y, randM());
    const dx = (2 * R + 0.6) * 0.866, dy = 2 * R + 0.6;
    sinking = [];
    if (rules === "snooker") {
      SNL.reds.forEach((p, i) => (balls[i + 1] = mkBall(i + 1, p.x, p.y)));
      for (const c of SN.COLOUR_IDS) balls[c] = mkBall(c, SNL.spots[c].x, SNL.spots[c].y);
      return;
    }
    if (rules === "trick" || rules === "editor") {
      const lv = rules === "trick" ? trick.lv : editLayout || { cue: { x: HEAD_X, y: H / 2 }, balls: [{ n: 1, x: 600, y: 200 }, { n: 2, x: 700, y: 300 }, { n: 3, x: 520, y: 330 }] };
      balls[0].x = lv.cue.x; balls[0].y = lv.cue.y;
      for (const o of lv.balls) balls[o.n] = mkBall(o.n, o.x, o.y);
      return;
    }
    if (rules === "carom") {
      // pembuka karambol: merah di titik kaki, bola lawan (kuning) di titik kepala, bola pemukul di garis kepala
      balls[0].x = HEAD_X; balls[0].y = H / 2 - 76;
      balls[1] = mkBall(1, HEAD_X, H / 2); balls[2] = mkBall(2, FOOT_X, H / 2);
      return;
    }
    if (rules === "9ball") {
      // rak berlian: 1-2-3-2-1, bola 1 di depan, bola 9 di tengah
      const rows = [1, 2, 3, 2, 1], pos = [];
      rows.forEach((cnt, i) => { for (let j = 0; j < cnt; j++) pos.push({ x: FOOT_X + i * dx, y: H / 2 + (j - (cnt - 1) / 2) * dy }); });
      const mix = shuffle([2, 3, 4, 5, 6, 7, 8]);
      const order = [1, mix[0], mix[1], mix[2], 9, mix[3], mix[4], mix[5], mix[6]];
      order.forEach((n, i) => (balls[n] = mkBall(n, pos[i].x, pos[i].y)));
      return;
    }
    const pos = [];
    for (let i = 0; i < 5; i++) for (let j = 0; j <= i; j++) pos.push({ x: FOOT_X + i * dx, y: H / 2 + (j - i / 2) * dy });
    const solids = shuffle([1, 2, 3, 4, 5, 6, 7]), stripes = shuffle([9, 10, 11, 12, 13, 14, 15]);
    const order = new Array(15);
    order[4] = 8; order[10] = solids.pop(); order[14] = stripes.pop();
    const rest = shuffle(solids.concat(stripes));
    for (let i = 0; i < 15; i++) if (order[i] === undefined) order[i] = rest.pop();
    for (let i = 0; i < 15; i++) balls[order[i]] = mkBall(order[i], pos[i].x, pos[i].y);
  }
  function freeOk(px, py, ignore) {
    if (px < R || px > W - R || py < R || py > H - R) return false;
    for (let i = 1; i < NB; i++) { const b = balls[i]; if (b && b.in && b.n !== ignore && Math.hypot(b.x - px, b.y - py) < 2 * R + 1) return false; }
    return true;
  }
  function freeSpot(x, y, ignore) {
    if (freeOk(x, y, ignore)) return { x, y };
    for (let r = 8; r < 500; r += 8) for (let a = 0; a < TAU; a += Math.PI / 8) { const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r; if (freeOk(px, py, ignore)) return { x: px, y: py }; }
    return { x, y };
  }
  // Snooker: bola putih hanya boleh di dalam "D"
  const cueZoneOk = (px, py) => (rules === "snooker" ? SN.inD(SNL, px, py, H, R) && freeOk(px, py) : freeOk(px, py));
  function clampToD(x, y) {
    x = Math.min(x, SNL.baulkX); const dx = x - SNL.baulkX, dy = y - H / 2, d = Math.hypot(dx, dy), m = SNL.dR - 1;
    if (d > m) { x = SNL.baulkX + (dx / d) * m; y = H / 2 + (dy / d) * m; }
    return { x: Math.max(R, x), y };
  }
  function dSpot() {
    if (cueZoneOk(SNL.cue.x, SNL.cue.y)) return { ...SNL.cue };
    for (let i = 0; i < 300; i++) { const q = { x: SNL.baulkX - Math.random() * SNL.dR, y: H / 2 + (Math.random() * 2 - 1) * SNL.dR }; if (cueZoneOk(q.x, q.y)) return q; }
    return { ...SNL.cue };
  }
  // notifikasi HUD: tampil di slot tengah bar atas (menggantikan toast)
  function say(text, kind, sec) { notice = { text, kind: kind || "info", t: sec || 3, max: sec || 3 }; }
  function puff(x, y, n, v, col) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, sp = (0.3 + Math.random()) * v; fx.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: 0, l: 0.25 + Math.random() * 0.25, c: col }); } }
  function vib(ms) {
    if (settings.vibe === false) return;
    try { const b = window.AndroidBridge; if (b && b.vibrate) { b.vibrate(Math.round(ms)); return; } if (navigator.vibrate) navigator.vibrate(Math.round(ms)); } catch (e) { /* ignore */ }
  }
  const flushPlay = () => { const ms = playAcc * 1000; playAcc = 0; return ms; };

  function newGame(m, opts = {}) {
    store.addPlay(flushPlay());
    clearTimeout(overTimer); pendingOver = null; pendingOpen = null; closeReplay(true);
    mode = lastMode = m; lastOpts = opts;
    rules = m === "9ball" ? "9ball" : m === "snooker" ? "snooker" : m === "trick" ? "trick" : m === "time" ? "time" : m === "practice" ? "practice" : m === "carom" ? "carom" : m === "editor" ? "editor" : "8ball";
    const solo = rules === "trick" || rules === "time" || rules === "practice" || rules === "editor";
    career = opts.career || null; caromSwap = false; caromTarget = opts.race || 10; editDel = false;
    if (rules === "editor") editLayout = opts.layout || editLayout;
    const wasNeon = neon; neon = m === "neon";
    const wasSpec = !!(net && net.me < 0);
    net = opts.net || null; netQ = []; remoteShot = false; netAimT = null; netLastSent = ""; peerOk = true;
    vsCpu = !solo && !net && (m === "tournament" || opts.vs !== "two");
    cpuDiff = opts.oppSkill != null ? opts.oppSkill : settings.diff;
    cueIds = net ? [0, 1].map((i) => (i === net.me ? null : (net.cues && net.cues[i]) || "classic"))
      : vsCpu ? [null, opts.cpuCue || pickCpuCue(settings.cue, cpuDiff)] : [null, null];
    setGeometry();
    sn = { on: "red", brk: 0, high: [0, 0], sudden: false };
    if (rules === "trick") {
      const kind = opts.daily ? "daily" : opts.custom ? "custom" : "level", level = kind === "level" ? clamp(opts.level || 0, 0, LEVELS.length - 1) : -1;
      const lv = kind === "daily" ? dailyLevel() : kind === "custom" ? opts.custom : LEVELS[level];
      trick = { kind, level, lv, shots: 0, max: maxShots(lv), t0: performance.now(), key: kind === "daily" ? dailyKey() : "" };
    } else trick = null;
    players = net
      ? [0, 1].map((i) => ({ nk: i ? "p2" : "p1", cpu: false, remote: net.me !== i, group: null, score: 0, name: net.names[i] || undefined }))
      : [
        { nk: solo || vsCpu ? "you" : "p1", cpu: false, group: null, score: 0, name: myNick() },
        { nk: vsCpu ? "cpu" : "p2", cpu: vsCpu, group: null, score: 0, name: vsCpu && opts.oppName ? opts.oppName : undefined },
      ];
    timeLeft = 90; timeUp = false; modeScore = 0; visit = 0; shotsInGame = 0;
    rack(); if (net && net.snap) applyBalls(net.snap.b);
    netVer = 0; netShotK = 0;
    cur = net ? net.first || 0 : 0; ballInHand = rules === "snooker"; breakShot = rules === "8ball" || rules === "9ball";
    if (rules === "editor") camMode = "top";
    gameActive = true; overOpen = false; menuOpen = false;
    if (wasSpec !== !!(net && net.me < 0)) layout(); // masuk/keluar mode penonton: atur ulang lebar meja
    buildAll();
    trails = []; rings = []; flashes = []; replays = []; rec = null;
    sfx.neon = neon;
    camMode = rules === "editor" ? "top" : settings.cam === "free" ? "top" : settings.cam || "top"; applyCamMode(true);
    startTurn();
    const nm = trick ? lvName(trick.lv, settings.lang) : "";
    const labels = { "8ball": "msg8", "9ball": "msg9", snooker: "msgSn", neon: "msgNeon", tournament: "msgTour", trick: "msgTrick", time: "msgTime", practice: "msgPrac", carom: "msgCarom", editor: "edMsg" };
    if (trick && trick.kind !== "level") say(nm + (condText() ? "\n" + condText() : ""), "info", 4.5);
    else if (trick && condText()) say(tr("msgTrick", { n: trick.level + 1, lv: nm }).split("\n")[0] + "\n" + condText(), "info", 4.5);
    else say(tr(labels[m] || "breakMsg", { name: opts.oppName || "", n: trick ? trick.level + 1 : 0, lv: nm, t: caromTarget }), "info", 3.4);
    if (net) saveNet();
    notify(true);
  }
  function setDefaultAim() {
    const c = balls[0];
    if (breakShot && rules !== "snooker") { aim = Math.atan2(0, FOOT_X - c.x); return; }
    let best = null, bd = 1e9;
    for (let n = 1; n < NB; n++) { const b = balls[n]; if (!b || !b.in || !legalNow(n)) continue; const d = Math.hypot(b.x - c.x, b.y - c.y); if (d < bd) { bd = d; best = b; } }
    if (best) aim = Math.atan2(best.y - c.y, best.x - c.x);
  }
  function startTurn() {
    power = 0; spinX = spinY = 0; elev = 0; cpuPlan = null;
    if (net) turnT = TURN;
    setDefaultAim();
    if (rules === "editor") { state = "edit"; return; }
    if (players[cur].cpu) { state = "cpuThink"; thinkT = 0; }
    else if (players[cur].remote) { state = "netAim"; netAimT = null; }
    else state = "aim";
  }
  function switchTurn() { cur = 1 - cur; visit = 0; sn.brk = 0; if (rules === "carom") swapCue(); }
  /** Karambol: tiap pemain punya bola pemukul sendiri → tukar data bola 0 & 1 (warna ikut pemain lewat caromSwap). */
  function swapCue() {
    const a = balls[0], b = balls[1];
    for (const k of ["x", "y", "z", "in"]) { const t = a[k]; a[k] = b[k]; b[k] = t; }
    const m = a.M; a.M = b.M; b.M = m; a.d = b.d = true;
    caromSwap = !caromSwap; buildSprites();
  }

  /* ====== Perekam & pemutar replay ====== */
  const STRIDE = 13;
  let rec = null, replays = [], rp = null;
  function recFrame(dt) {
    if (!rec) return;
    const a = new Float32Array(NB * STRIDE);
    for (let i = 0; i < NB; i++) {
      const b = balls[i], o = i * STRIDE; if (!b) continue;
      a[o] = b.x; a[o + 1] = b.y; a[o + 2] = b.in ? 1 : 0;
      for (let k = 0; k < 9; k++) a[o + 3 + k] = b.M[k];
      a[o + 12] = b.z || 0;
    }
    rec.t += dt; rec.frames.push(a); rec.times.push(rec.t);
  }
  const recEv = (k, v, pan, x, y, n, bx, by) => { if (rec) rec.ev.push({ t: rec.t, k, v, pan, x, y, n, bx, by }); };
  function recStart(pw) {
    const c = balls[0];
    // posisi & arah stik saat menyodok: dipakai untuk menampilkan ayunan stik di awal replay
    rec = { frames: [], times: [], ev: [], t: 0, aim, mode, rules, swap: caromSwap, cue: c ? { x: c.x, y: c.y, aim, pw, sx: spinX, sy: spinY, el: elev, side: cur } : null };
    recFrame(0); recEv("s", pw);
  }
  /** Replay dimulai sebelum sodokan (waktu negatif) agar ayunan stik ikut terlihat. */
  const CUE_PRE = 0.85;
  const rpT0 = (r) => (r && r.cue ? -CUE_PRE : 0);
  /** Stik saat replay: tarik ke belakang pelan, lalu dorong cepat sampai menyentuh bola tepat di t = 0. */
  function replayCue() {
    if (!rp || !rp.rec.cue || rp.t > 0.06) return null;
    const q = rp.rec.cue, t = rp.t, back = 18 + q.pw * 80;
    let pull;
    if (t < -0.25) { const e = clamp((t + CUE_PRE) / (CUE_PRE - 0.25), 0, 1); pull = 6 + (back - 6) * (1 - Math.pow(1 - e, 3)); }
    else if (t < 0) { const e = clamp((t + 0.25) / 0.25, 0, 1); pull = back * (1 - e * e); }
    else pull = -t * 160; // sedikit ikut maju setelah menyentuh bola
    if (t >= 0 && !rp.burst) { rp.burst = true; R3.cueBurst(q.x, q.y, q.side || 0); }
    return { x: q.x, y: q.y, aim: q.aim, pull, spinX: q.sx, spinY: q.sy, elev: q.el, side: q.side || 0 };
  }
  function recEnd() {
    if (!rec) return;
    if (rec.frames.length > 2) { replays.push(rec); if (replays.length > 6) replays.shift(); }
    rec = null;
  }
  const rpView = () => { const v = new Array(NB); for (let i = 0; i < NB; i++) v[i] = { n: i, x: 0, y: 0, z: 0, sp: 0, in: false, M: [1, 0, 0, 0, 1, 0, 0, 0, 1], d: true }; return v; };
  function startReplay(idx, onEnd) {
    if (!replays.length) { if (onEnd) onEnd(); return false; }
    const i = idx == null ? replays.length - 1 : clamp(idx, 0, replays.length - 1);
    cineF = null;
    rp = { rec: replays[i], idx: i, t: rpT0(replays[i]), i0: 0, ev: 0, slow: 1, speed: rp ? rp.speed : 1, paused: false, view: rpView(), onEnd: onEnd || (rp && rp.onEnd) || pendingOpen, end: 0 };
    sinking = []; applyReplay(); camTouch(); notify(true);
    return true;
  }
  /** Panjang replay; saat direkam jadi video: dari sodokan sampai bola terakhir masuk (+ jeda singkat). */
  function rpDur() {
    if (!rp) return 0;
    if (rp.clip) return rp.clip;
    return rp.rec.t + 0.7;
  }
  function clipEnd(r) {
    let last = -1;
    for (const e of r.ev) if (e.k === "p") last = Math.max(last, e.t);
    return last >= 0 ? Math.min(r.t + 0.3, last + 1.1) : Math.min(r.t + 0.3, 12);
  }
  function closeReplay(silent) {
    if (!rp) return;
    const cb = rp.onEnd || pendingOpen; rp = null; sinking = []; trails = []; rings = []; flashes = [];
    if (camMode !== "free") applyCamMode(false); // kamera kembali dari mode sinematik
    for (const b of balls) if (b) b.d = true;
    if (!silent) { notify(true); if (cb) cb(); }
  }
  function applyReplay() {
    const r = rp.rec, ts = r.times;
    while (rp.i0 < ts.length - 2 && ts[rp.i0 + 1] <= rp.t) rp.i0++;
    const i = rp.i0, f0 = r.frames[i], f1 = r.frames[Math.min(i + 1, ts.length - 1)];
    const span = ts[Math.min(i + 1, ts.length - 1)] - ts[i], a = span > 1e-6 ? clamp((rp.t - ts[i]) / span, 0, 1) : 0;
    for (let n = 0; n < NB; n++) {
      const v = rp.view[n], o = n * STRIDE;
      v.in = f0[o + 2] > 0.5;
      v.x = f0[o] + (f1[o] - f0[o]) * a; v.y = f0[o + 1] + (f1[o + 1] - f0[o + 1]) * a; v.z = f0[o + 12] + (f1[o + 12] - f0[o + 12]) * a;
      v.sp = span > 1e-6 && v.in ? Math.hypot(f1[o] - f0[o], f1[o + 1] - f0[o + 1]) / span : 0;
      for (let k = 0; k < 9; k++) v.M[k] = f0[o + 3 + k];
      v.d = true;
    }
  }
  function replayEvents() {
    const r = rp.rec;
    while (rp.ev < r.ev.length && r.ev[rp.ev].t <= rp.t) {
      const e = r.ev[rp.ev++];
      if (e.k === "b") { sfx.ball(e.v, panOf(e.x, e.y)); if (neon) neonHit(e.x, e.y, e.v); else if (e.v > 380) puff(e.x, e.y, 3, 60); }
      else if (e.k === "w") { sfx.cushion(e.v, panOf(e.x, e.y)); if (neon && e.v > 120) neonHit(e.x, e.y, e.v * 0.6); }
      else if (e.k === "p") { sfx.pocket(panOf(e.x, e.y)); sinking.push({ n: e.n, x: e.bx, y: e.by, px: e.x, py: e.y, t: 0 }); puff(e.x, e.y, 6, 90); if (neon) neonPot(e.x, e.y, e.n); }
      else if (e.k === "s") sfx.shot(e.v || 0.6);
    }
  }

  /* ====== Tembakan ====== */
  let strike = null;
  function shoot(pw) { if (state === "strike") return; strike = { pw, t: 0 }; state = "strike"; power = pw; sfx.whoosh(pw); }
  function doShot(pw) {
    const c = balls[0], me = players[cur];
    const local = !net || localTurn();
    if (net && local) net.link.send("shot", { k: ++netShotK, a: aim, pw, sx: spinX, sy: spinY, el: elev, cx: c.x, cy: c.y, ver: netVer });
    remoteShot = !!net && !local;
    R3.cueBurst(c.x, c.y, cur);
    const v = shotSpeed(pw), se = Math.sin(elev);
    const vh = v * (1 - 0.35 * se); // stik terangkat: sebagian tenaga menekan bola ke kain
    c.vx = Math.cos(aim) * vh; c.vy = Math.sin(aim) * vh;
    let jump = false, masse = false;
    {
      const dx = Math.cos(aim), dy = Math.sin(aim), m = 1 + (spinY > 0 ? 0.5 : 2.5) * spinY;
      c.wx = (-dy * v / R) * m; c.wy = (dx * v / R) * m; c.wz = (-spinX * 1.3 * v) / R; // english kanan = putaran berlawanan jarum jam (dilihat dari atas) -> memantul ke kanan dari rel
      // massé: stik terangkat + pukulan samping → putaran searah lintasan → bola melengkung ke sisi english
      if (elev > 0.05 && spinX) { const ws = (-spinX * se * v / R) * 1.6; c.wx += dx * ws; c.wy += dy * ws; masse = elev >= 0.35 && Math.abs(spinX) > 0.35; }
      // jump shot: stik cukup tegak & memukul di/bawah tengah → bola memantul dari slate dan melompat
      if (elev >= 0.33 && spinY <= 0.2) { c.vz = v * se * (0.42 + 0.25 * Math.max(0, -spinY)); c.z = 0.01; jump = true; }
    }
    shot = {
      first: null, potted: [], scratch: false, breakShot,
      preGroup: me.group, preRem: me.group ? remaining(me.group) : null, lowestBefore: lowestBall(), redsBefore: redsLeft(), local, jump, masse,
      touched: new Set(), cush: new Set(), near: new Set(), car: { hits: [], cush: 0, at2: -1 }, trBefore: trick ? trickTargets() : [],
    };
    shotsInGame++;
    if (trick) trick.shots++;
    ballInHand = false; state = "moving"; movingT = 0; stopT = 0;
    recStart(pw);
    sfx.shot(pw); puff(c.x - Math.cos(aim) * R, c.y - Math.sin(aim) * R, 4 + Math.round(pw * 6), 40 + pw * 80); vib(8 + pw * 24);
    if (neon) { shakeAmp = Math.max(shakeAmp, 1 + pw * 3); neonHit(c.x, c.y, 300 + pw * 700); }
    camTouch(); spinX = spinY = 0; power = 0; elev = 0;
  }

  /* ====== Online: sinkronisasi ====== */
  const r2 = (v) => Math.round(v * 100) / 100, r5 = (v) => Math.round(v * 1e5) / 1e5;
  function netState() {
    return {
      b: balls.map((b) => (b ? [r2(b.x), r2(b.y), b.in ? 1 : 0, ...b.M.map(r5)] : null)),
      cur, bih: ballInHand, brk: breakShot, visit, g: players.map((p) => p.group), sc: players.map((p) => p.score),
      sn: { on: sn.on, brk: sn.brk, high: sn.high.slice(), sudden: sn.sudden },
    };
  }
  function applyBalls(arr) {
    if (!arr) return;
    arr.forEach((q, n) => {
      const b = balls[n]; if (!q || !b) return;
      b.x = q[0]; b.y = q[1]; b.in = !!q[2]; for (let k = 0; k < 9; k++) b.M[k] = q[3 + k];
      b.vx = b.vy = 0; b.wx = b.wy = b.wz = 0; b.slip = false; b.d = true;
    });
  }
  function applyPost(q) {
    applyBalls(q.b); cur = q.cur; ballInHand = q.bih; breakShot = q.brk; visit = q.visit;
    players.forEach((p, i) => { p.group = q.g[i]; p.score = q.sc[i]; });
    sn = { on: q.sn.on, brk: q.sn.brk, high: q.sn.high.slice(), sudden: q.sn.sudden };
  }
  function applyRes(d) {
    if (!(state === "netWait" || remoteShot) || !shot) {
      // hasil datang tanpa tembakan yang sedang ditunggu (mis. setelah sinkron ulang): pakai status akhirnya saja
      applyPost(d.post); netVer = d.ver || netVer + 1; remoteShot = false;
      if (gameActive) { startTurn(); saveNet(); }
      return;
    }
    applyBalls(d.pre && d.pre.b);
    shot.first = d.shot.first; shot.potted = d.shot.potted; shot.scratch = d.shot.scratch;
    remoteShot = false;
    resolveShot();
    netVer = d.ver || netVer + 1;
    if (!gameActive) return;
    applyPost(d.post);
    startTurn();
    saveNet();
  }
  function saveNet() { if (net && net.me >= 0 && hooks.onNetSave) try { hooks.onNetSave(gameActive ? netSyncState() : null); } catch (e) { /* abaikan */ } }
  function netSyncState() { return { ...netState(), ver: netVer, shotK: netShotK, mode }; }
  function netApplySync(q) {
    if (!net || !q) return;
    netQ = []; remoteShot = false; sinking = []; strike = null;
    if (rp) closeReplay(true);
    if (state === "moving" || state === "strike" || state === "netWait") recEnd();
    applyPost(q); netVer = q.ver || 0; if (q.shotK) netShotK = q.shotK;
    if (gameActive) { startTurn(); say(tr("netSynced"), "good", 2.2); saveNet(); }
  }
  function applyTimeout(who) {
    const opp = players[1 - who];
    if (cur !== who) cur = who;
    if (rules === "snooker") { opp.score += 4; switchTurn(); ballInHand = false; say(tr("tmoSn", { name: pname(opp) }), "foul", 3.2); }
    else { switchTurn(); ballInHand = true; say(tr("tmoFoul", { name: pmid(players[cur]) }), "foul", 3.2); }
    sfx.foul(); vib(60);
    startTurn();
  }
  function netTimeout() {
    const who = cur;
    applyTimeout(who);
    netVer++;
    net.link.send("tmo", { who, post: netState(), ver: netVer });
    saveNet();
  }
  function netUpdate(dt) {
    // kirim arah bidik / tenaga / spin / posisi bola putih (tidak dijamin, ±11×/detik)
    if (state === "aim" && localTurn() && gameActive && !rp) {
      netSendT += dt;
      if (netSendT > 0.09) {
        netSendT = 0;
        const c = balls[0], d = { a: r5(aim), sx: r2(spinX), sy: r2(spinY), el: r2(elev), b: ballInHand ? 1 : 0, cx: r2(c.x), cy: r2(c.y), t: Math.round(turnT) };
        const key = JSON.stringify(d);
        if (key !== netLastSent) { netLastSent = key; net.link.send("aim", d, false); }
      }
    }
    // proses antrean pesan berurutan
    while (netQ.length) {
      const m = netQ[0];
      // pesan usang (dibuat sebelum keputusan terakhir, mis. tembakan saat lawan offline setelah waktunya diambil alih): buang
      const mv = m.d && m.d.ver;
      if (mv != null && (m.t === "shot" ? mv < netVer : mv <= netVer)) { netQ.shift(); continue; }
      if (m.t === "shot") {
        if (state !== "netAim") break;
        netQ.shift();
        const d = m.d, c = balls[0];
        netShotK = d.k; aim = d.a; spinX = d.sx; spinY = d.sy; elev = d.el || 0; c.x = d.cx; c.y = d.cy; c.in = true; c.d = true;
        ballInHand = false; shoot(d.pw);
      } else if (m.t === "res") {
        if (state === "strike" || state === "moving") {
          netResT += dt;
          if (state === "moving" && netResT > 2.5) { state = "netWait"; } // simulasi lokal terlalu lama → pakai hasil penembak
          break;
        }
        netQ.shift(); netResT = 0;
        applyRes(m.d);
      } else if (m.t === "tmo") {
        if (state === "strike" || state === "moving" || state === "netWait") break;
        netQ.shift();
        applyTimeout(m.d.who); applyPost(m.d.post); netVer = m.d.ver || netVer + 1;
        if (gameActive) { startTurn(); saveNet(); }
      } else netQ.shift();
    }
  }
  function netMessage(t, d, from = null) {
    if (!net) return;
    if (t === "aim") {
      if (state === "netAim" && d) {
        netAimT = d.a; power = 0; spinX = d.sx; spinY = d.sy; elev = d.el || 0; // tenaga lawan dirahasiakan
        if (d.t != null && Math.abs(d.t - turnT) > 1.5) turnT = d.t; // samakan jam giliran
        if (d.b && ballInHand) { const c = balls[0]; c.x = d.cx; c.y = d.cy; c.d = true; }
      }
    } else if (t === "shot" || t === "res" || t === "tmo") { netQ.push({ t, d }); if (t === "res") netResT = 0; }
    else if (t === "resign" || t === "bye") {
      if (!gameActive) return;
      const loser = from != null ? from : 1 - net.me;
      endGame(1 - loser, tr(t === "resign" ? "netResigned" : "netLeft", { name: pname(players[loser]) }));
    }
  }
  function netPeer(alive) {
    if (!net || alive === peerOk) return;
    peerOk = alive;
    if (!gameActive) return;
    if (!alive) say(tr("netLost"), "foul", 600);
    else { if (notice && notice.text === tr("netLost")) notice = null; say(tr("netBack"), "good", 2); }
  }

  /* ====== Fisika: callback kejadian ====== */
  const ev = {
    ball(a, c, vn) {
      if (a.n === 0 && shot && shot.first === null) shot.first = c.n;
      if (shot) {
        shot.touched.add(a.n); shot.touched.add(c.n);
        if (a.n === 0 && !shot.car.hits.includes(c.n)) { shot.car.hits.push(c.n); if (shot.car.hits.length === 2) shot.car.at2 = shot.car.cush; }
      }
      const mx = (a.x + c.x) / 2, my = (a.y + c.y) / 2, pan = panOf(mx, my);
      if (vn > 520 && performance.now() - hitVibT > 70 && !rp) { hitVibT = performance.now(); vib(Math.min(14, 4 + vn / 160)); }
      sfx.ball(vn, pan); recEv("b", vn, pan, mx, my);
      if (neon) neonHit(mx, my, vn); else if (vn > 380) puff(mx, my, 3, 60);
    },
    cushion(b, hit) {
      const pan = panOf(b.x, b.y); sfx.cushion(hit, pan); recEv("w", hit, pan, b.x, b.y);
      if (shot && !rp) {
        shot.cush.add(b.n); if (b.n === 0) shot.car.cush++;
        if (b.n !== 0) for (const q of POCKETS) if (Math.hypot(b.x - q.x, b.y - q.y) < q.cr * 1.7) shot.near.add(b.n);
      }
      if (neon && hit > 120) neonHit(b.x, b.y, hit * 0.6);
    },
    land(b, v) { const pan = panOf(b.x, b.y); sfx.cushion(Math.min(380, v * 1.4), pan); recEv("w", Math.min(380, v * 1.4), pan, b.x, b.y); },
    pot(b, p) {
      b.in = false; b.vx = 0; b.vy = 0;
      shot.potted.push(b.n);
      if (b.n === 0) shot.scratch = true;
      sinking.push({ n: b.n, x: b.x, y: b.y, px: p.x, py: p.y, t: 0 });
      const pan = panOf(p.x, p.y); sfx.pocket(pan); puff(p.x, p.y, 6, 90); vib(b.n === 0 ? 45 : 22);
      recEv("p", 0, pan, p.x, p.y, b.n, b.x, b.y);
      if (neon) neonPot(p.x, p.y, b.n);
    },
  };

  /* ====== Aturan ====== */
  function respot8() { const b = balls[8]; const s = freeSpot(FOOT_X, H / 2); b.x = s.x; b.y = s.y; b.vx = b.vy = 0; b.in = true; b.d = true; }
  function resetCue(x, y) { const c = balls[0], s = freeSpot(x, y); c.x = s.x; c.y = s.y; c.vx = c.vy = 0; c.wx = c.wy = c.wz = 0; c.in = true; c.d = true; }
  function respotColour(id) {
    const b = balls[id], q = SN.findRespot(id, balls, SNL, W, H, R);
    b.x = q.x; b.y = q.y; b.vx = b.vy = 0; b.in = true; b.d = true;
  }
  /** pukulan keren (bola masuk banyak, pantulan, kombinasi, lompat, massé) → simpan sebagai sorotan */
  let hlRec = null;
  function checkHighlight(r, foul) {
    if (!r || !hooks.onHighlight || !shot || shot.local === false || foul || shot.scratch || (net && net.me < 0) || rules === "editor" || rules === "practice") return;
    const obj = shot.potted.filter((n) => n !== 0);
    if (!obj.length || (shot.breakShot && obj.length < 3)) return; // break biasa bukan sorotan
    // hanya pukulan yang sah & menguntungkan: tidak memasukkan bola lawan / bola terlarang
    if (rules === "8ball") {
      const g = shot.preGroup;
      if (obj.includes(8) && !(g && shot.preRem === 0)) return;           // bola 8 masuk sebelum waktunya
      const mine = obj.filter((n) => n !== 8);
      if (g) { if (mine.some((n) => groupOf(n) !== g)) return; }          // ikut memasukkan bola lawan
      else if (new Set(mine.map(groupOf)).size > 1) return;              // meja terbuka: penuh & belang tercampur
    } else if (rules === "trick" && trick) {
      const cond = trick.lv.cond || {};
      if ((cond.avoid || []).some((n) => obj.includes(n))) return;        // bola terlarang ikut masuk
    }
    let kind = null;
    if (obj.length >= 3) kind = "multi";
    else if (shot.jump) kind = "jump";
    else if (shot.masse) kind = "masse";
    else if (obj.some((b) => shot.cush.has(b))) kind = "bank";
    else if (shot.first != null && shot.first !== 0 && !obj.includes(shot.first) && rules !== "snooker") kind = "combo";
    else if (obj.length >= 2) kind = "multi";
    if (kind) try { hooks.onHighlight({ rec: r, kind, n: obj.length, mode, rules }); } catch (e) { /* abaikan */ }
  }
  function resolveShot() {
    const lastRec = rec;
    recEnd();
    const obj = shot.potted.filter((n) => n !== 0);
    let foul8 = null;
    if (rules === "8ball" || rules === "9ball") {
      if (shot.scratch) foul8 = "foulScratch";
      else if (shot.first === null) foul8 = "foulNoHit";
      else if (!legalFirstShot(shot.first)) foul8 = rules === "8ball" && shot.preGroup && shot.preRem === 0 ? "foulEightFirst" : "foulWrongFirst";
    }
    if (lastRec && lastRec.frames.length > 2 && rules !== "snooker") checkHighlight(lastRec, foul8);
    hlRec = rules === "snooker" ? lastRec : null; // snooker: foul baru diketahui di resolveSnooker
    // statistik permanen (foul snooker dihitung di resolveSnooker)
    if (rules !== "snooker") {
      visit = obj.length ? visit + obj.length : visit;
      if (shot.local !== false) store.recordShot({ pots: obj.length, foul: !!foul8, scratch: shot.scratch, run: visit, jump: shot.jump, masse: shot.masse });
    }
    if (rules === "snooker") return resolveSnooker();
    if (rules === "trick") return resolveTrick();
    if (rules === "carom") return resolveCarom();
    if (rules === "time") return resolveTime(obj);
    if (rules === "practice") return resolvePractice();
    if (rules === "9ball") return resolve9(obj, foul8);
    return resolve8(obj, foul8);
  }
  function resolve8(obj, foul) {
    const me = players[cur], opp = players[1 - cur], potted = shot.potted;
    if (potted.includes(8)) {
      if (shot.breakShot) respot8();
      else {
        const legal = !foul && me.group && shot.preRem === 0;
        if (legal) endGame(cur, tr("eightLegal"));
        else endGame(1 - cur, tr("eightIllegal", { name: pname(me) }));
        return;
      }
    }
    if (shot.scratch) resetCue(HEAD_X, H / 2);
    let msg = null, kind = "info";
    if (foul) {
      switchTurn(); ballInHand = true;
      msg = tr("foulMsg", { reason: tr(foul), name: pmid(players[cur]) }); kind = "foul";
      vib(60); sfx.foul();
    } else {
      let keep = false;
      if (shot.breakShot) keep = obj.filter((n) => n !== 8).length > 0;
      else if (!me.group) {
        const real = obj.filter((n) => n !== 8);
        if (real.length) {
          const g = groupOf(real[0]); me.group = g; opp.group = g === "solid" ? "stripe" : "solid";
          keep = true; msg = tr("plays", { name: pname(me), group: groupName(g) }); kind = "good";
        }
      } else keep = obj.some((n) => groupOf(n) === me.group);
      if (!keep) switchTurn();
      else if (!msg) { msg = tr("nice", { name: pname(me) }); kind = "good"; }
    }
    breakShot = false;
    if (msg) say(msg, kind, 3); else notice = null;
    startTurn();
  }
  function resolve9(obj, foul) {
    const me = players[cur], potted = shot.potted;
    if (shot.scratch) resetCue(HEAD_X, H / 2);
    if (potted.includes(9)) {
      if (!foul) { endGame(cur, tr("nineLegal")); return; }
      // bola 9 masuk saat foul: dikembalikan ke meja, lawan dapat bola di tangan
      const b = balls[9], s = freeSpot(FOOT_X, H / 2); b.x = s.x; b.y = s.y; b.vx = b.vy = 0; b.in = true; b.d = true;
      switchTurn(); ballInHand = true; breakShot = false;
      say(tr("nineRespot") + "\n" + tr("foulMsg", { reason: tr(foul), name: pmid(players[cur]) }), "foul", 3.4); vib(60); sfx.foul(); startTurn(); return;
    }
    if (foul) {
      switchTurn(); ballInHand = true;
      say(tr("foulMsg", { reason: tr(foul), name: pmid(players[cur]) }), "foul", 3); vib(60); sfx.foul();
    } else if (obj.length) say(tr("nice", { name: pname(me) }), "good", 2.4);
    else switchTurn();
    breakShot = false;
    startTurn();
  }
  function resolvePractice() {
    if (shot.scratch) resetCue(HEAD_X, H / 2);
    for (let n = 1; n < NB; n++) {
      const b = balls[n]; if (!b || b.in || !rackPos[n]) continue;
      const q = freeSpot(rackPos[n].x, rackPos[n].y); b.x = q.x; b.y = q.y; b.vx = b.vy = 0; b.in = true; b.d = true;
    }
    breakShot = false; startTurn();
  }
  function resolveTime(obj) {
    if (shot.scratch) { resetCue(HEAD_X, H / 2); modeScore = Math.max(0, modeScore - 50); say(tr("tmScratch"), "foul", 2); }
    else if (obj.length) {
      const pts = obj.length * 100 + (obj.length - 1) * 50 + Math.min(visit, 6) * 20;
      modeScore += pts; say(tr("tmPts", { pts }), "good", 1.6);
    } else visit = 0;
    if (!obj.length) visit = 0;
    // isi ulang bola agar permainan tidak macet
    if (objCount() <= 2) {
      for (let n = 1; n <= 15; n++) {
        const b = balls[n]; if (!b || b.in) continue;
        const q = freeSpot(430 + Math.random() * (W - 480), 40 + Math.random() * (H - 80)); b.x = q.x; b.y = q.y; b.vx = b.vy = 0; b.in = true; b.d = true;
      }
    }
    breakShot = false;
    if (timeUp || timeLeft <= 0) { endTime(); return; }
    startTurn();
  }
  function endTime() {
    const best = store.recordTimeBest(modeScore);
    finish({ title: tr("tmOver"), sub: tr("tmOverSub", { s: modeScore }) + (best ? " · " + tr("tmBest") : ""), mode: "time", won: null, best }, 0);
  }
  /** Bola sasaran trick shot yang masih di meja (bola terlarang tidak dihitung). */
  function trickTargets() {
    const av = (trick && trick.lv.cond && trick.lv.cond.avoid) || [], out = [];
    for (let n = 1; n < NB; n++) { const b = balls[n]; if (b && b.in && !av.includes(n)) out.push(n); }
    return out;
  }
  function condText() {
    if (!trick) return "";
    const c = trick.lv.cond || {}, p = [];
    if (c.max === 1) p.push(tr("cdOne"));
    if (c.order) p.push(tr("cdOrder"));
    if (c.bank) p.push(tr("cdBank"));
    if (c.avoid && c.avoid.length) p.push(tr("cdAvoid"));
    if (c.zone) p.push(tr("cdZone"));
    return p.join(" · ");
  }
  function resolveTrick() {
    const lv = trick.lv, cond = lv.cond || {}, av = cond.avoid || [];
    const fail = (k) => {
      sfx.foul();
      finish({ title: tr("trFailed"), sub: tr(k), mode: "trick", kind: trick.kind, won: false, level: trick.level, canNext: false }, 0);
    };
    if (av.some((n) => shot.touched.has(n) || shot.potted.includes(n))) return fail("trAvoidFail");
    if (shot.scratch) { resetCue(lv.cue.x, lv.cue.y); say(tr("trScratch"), "foul", 2.2); sfx.foul(); }
    // bola yang masuk tanpa memenuhi syarat dikembalikan ke posisi awalnya
    const pot = shot.potted.filter((n) => n !== 0 && !av.includes(n)), bad = [];
    if (cond.bank) for (const n of pot) if (!shot.cush.has(n)) bad.push(n);
    if (cond.order) {
      const rest = shot.trBefore.slice().sort((x, y) => x - y);
      for (const n of pot.slice().sort((x, y) => x - y)) { if (bad.includes(n)) continue; if (n === rest[0]) rest.shift(); else bad.push(n); }
    }
    for (const n of bad) { const b = balls[n], q = freeSpot(rackPos[n].x, rackPos[n].y); b.x = q.x; b.y = q.y; b.z = 0; b.vx = b.vy = 0; b.in = true; b.d = true; }
    if (bad.length) { say(tr(cond.bank && pot.some((n) => !shot.cush.has(n)) ? "trBankNeed" : "trOrderNeed"), "foul", 2.8); sfx.foul(); }
    const left = trickTargets().length;
    if (left === 0) {
      if (cond.zone && (shot.scratch || Math.hypot(balls[0].x - cond.zone.x, balls[0].y - cond.zone.y) > cond.zone.r)) return fail("trZoneFail");
      const stars = starsFor(lv, trick.shots), ms = Math.round(performance.now() - trick.t0);
      if (trick.kind === "level") store.recordTrick(lv.id, stars, LEVELS.length);
      sfx.chime && sfx.chime();
      finish({
        title: tr("trCleared"), sub: tr("trClearSub", { s: "★".repeat(stars) + "☆".repeat(3 - stars), n: trick.shots }),
        mode: "trick", kind: trick.kind, won: true, stars, level: trick.level, shots: trick.shots, ms, key: trick.key,
        canNext: trick.kind === "level" && trick.level < LEVELS.length - 1,
      }, 0);
      return;
    }
    if (trick.shots >= trick.max) return fail("trFailSub");
    startTurn();
  }
  /** Karambol 3 bantalan: poin bila bola pemukul mengenai kedua bola lain dan ≥3 bantalan sebelum bola kedua. */
  function resolveCarom() {
    recEnd();
    const me = players[cur], c = shot.car, point = c.hits.length === 2 && c.at2 >= 3;
    if (shot.local !== false) store.recordShot({ pots: point ? 1 : 0, foul: false, scratch: false, run: point ? visit + 1 : 0 });
    if (point) {
      me.score++; visit++;
      sfx.applause(0.35, 0.05);
      if (me.score >= caromTarget) { endGame(cur, tr("caromFinal", { a: players[0].score, b: players[1].score })); return; }
      say(tr("caromPoint", { name: pname(me), a: players[0].score, b: players[1].score }), "good", 2.4);
    } else {
      say(c.hits.length === 2 ? tr("caromShort", { n: Math.max(0, c.at2) }) : tr("caromMiss"), "info", 2.2);
      switchTurn();
    }
    breakShot = false;
    startTurn();
  }
  /** Reaksi penonton: tepuk tangan untuk pukulan hebat, "oooh" untuk bola yang nyaris masuk. */
  function crowdReact() {
    if (!shot || rp) return;
    const pots = shot.potted.filter((n) => n !== 0).length;
    if (pots >= 3 || ((shot.jump || shot.masse) && pots > 0)) sfx.applause(0.6, 0.1);
    else if (pots === 2) sfx.applause(0.3, 0.1);
    else if (!pots && [...shot.near].some((n) => balls[n] && balls[n].in)) sfx.ooh();
  }
  function resolveSnooker() {
    const me = players[cur], opp = players[1 - cur];
    const res = SN.evaluate(sn.on, { first: shot.first, potted: shot.potted }, shot.redsBefore);
    if (hlRec && hlRec.frames.length > 2) checkHighlight(hlRec, res.foul);
    hlRec = null;
    me.score += res.pts; sn.brk += res.pts; sn.high[cur] = Math.max(sn.high[cur], sn.brk);
    if (res.foul) opp.score += res.foulPts;
    for (const id of res.respot) respotColour(id);
    if (res.cueOff) { const q = dSpot(); resetCue(q.x, q.y); }
    if (shot.local !== false) store.recordShot({ pots: shot.potted.filter((n) => n !== 0).length, foul: res.foul, scratch: res.cueOff, run: sn.brk, brk: sn.brk, jump: shot.jump, masse: shot.masse });
    if (res.over) {
      const winner = sn.sudden ? (res.foul ? 1 - cur : cur) : me.score === opp.score ? -1 : me.score > opp.score ? cur : 1 - cur;
      if (winner === -1) {
        // seri: hitam ditaruh kembali, siapa yang memasukkannya menang
        sn.sudden = true; sn.on = 21; sn.brk = 0; respotColour(21);
        cur = Math.random() < 0.5 ? 0 : 1; ballInHand = true; visit = 0;
        say(tr("snSudden"), "info", 4); startTurn(); return;
      }
      snFinish(winner); return;
    }
    sn.on = res.nextOn;
    if (res.foul) {
      switchTurn(); ballInHand = res.cueOff; vib(60); sfx.foul();
      say(tr("snFoul", { reason: tr("sn_" + res.reason), pts: res.foulPts, name: pname(opp) }), "foul", 3.4);
    } else if (res.pts > 0) say(tr("snScored", { pts: res.pts, brk: sn.brk }), "good", 2.2);
    else switchTurn();
    breakShot = false;
    startTurn();
  }
  function snFinish(winner) {
    const a = players[0].score, b = players[1].score;
    endGame(winner, tr("snScoreSub", { a, b }) + " · " + tr("snHighBreak", { n: Math.max(sn.high[0], sn.high[1]) }));
  }
  function endGame(winner, reason) {
    const p = players[winner], human = vsCpu ? winner === 0 : true;
    if (net) {
      const meWon = winner === net.me;
      finish({ title: meWon ? tr("youWin") : tr("playerWin", { name: pname(p) }), sub: reason, mode, won: net.me < 0 ? null : meWon, humanWon: meWon, online: true, spectate: net.me < 0 }, winner);
      return;
    }
    if (career) {
      const won = winner === 0;
      finish({ title: won ? tr("youWin") : tr("playerWin", { name: pname(p) }), sub: reason, mode: "career", stage: career.stage, won, humanWon: won }, winner);
      return;
    }
    const title = vsCpu ? (winner === 0 ? tr("youWin") : p.name ? tr("playerWin", { name: p.name }) : tr("cpuWin")) : tr("playerWin", { name: pname(p) });
    const won = vsCpu ? winner === 0 : null;
    finish({ title, sub: reason, mode, won, humanWon: human }, winner);
  }
  // Menutup game: statistik + (opsional) replay penentu + overlay
  function finish(info, winner) {
    state = "over"; gameActive = false; notice = null;
    if (net && net.me >= 0 && hooks.onNetSave) try { hooks.onNetSave(null); } catch (e) { /* abaikan */ }
    const ms = flushPlay();
    if (!(net && net.me < 0) && rules !== "editor") store.recordGame({
      mode: info.mode || mode, won: info.won, ms, note: info.sub,
      snooker: rules === "snooker" ? { highBreak: sn.high[net ? net.me : 0], points: players[net ? net.me : 0].score } : undefined,
      online: net ? { name: pname(players[1 - net.me]) } : null, cpuDiff: vsCpu ? cpuDiff : null,
    });
    const good = info.won !== false;
    pendingOver = info;
    // idempoten: hanya sekali, dari jalur mana pun (replay otomatis selesai/ditutup, atau tanpa replay)
    const open = () => {
      if (pendingOpen !== open) return;
      pendingOpen = null; clearTimeout(overTimer);
      overOpen = true; if (good) { sfx.win(); vib(90); } else sfx.lose(); hooks.onOver(info); pendingOver = null; notify(true);
    };
    pendingOpen = open;
    clearTimeout(overTimer);
    overTimer = window.setTimeout(() => {
      if (pendingOpen !== open) return;
      if (rp) { rp.onEnd = open; return; } // pemain sedang menonton replay: overlay muncul setelah selesai/ditutup
      if (settings.autoReplay && replays.length && rules !== "time" && rules !== "practice") startReplay(null, open); else open();
    }, 900);
  }
  function resign() {
    if (!gameActive) return;
    if (net) { net.link.send("resign", {}); endGame(1 - net.me, tr("resignedSub")); return; }
    if (rules === "time") { endTime(); return; }
    if (rules === "trick") { finish({ title: tr("trFailed"), sub: tr("resignedSub"), mode: "trick", won: false, level: trick.level, canNext: false }, 0); return; }
    if (rules === "practice") { gameActive = false; state = "menu"; return; }
    const loser = vsCpu ? 0 : cur;
    if (rules === "snooker" && !sn.sudden) {
      const a = players[0].score, b = players[1].score;
      if (a !== b && !vsCpu) { snFinish(a > b ? 0 : 1); return; }
    }
    endGame(1 - loser, tr("resignedSub"));
  }

  /* ====== AI komputer ====== */
  function pathClear(ax, ay, bx, by, skip, minD) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    for (let n = 1; n < NB; n++) {
      if (n === skip) continue; const b = balls[n]; if (!b || !b.in) continue;
      let t = l2 ? ((b.x - ax) * dx + (b.y - ay) * dy) / l2 : 0; t = clamp(t, 0, 1);
      if (Math.hypot(b.x - (ax + dx * t), b.y - (ay + dy * t)) < minD) return false;
    }
    return true;
  }
  function bestShots(cx, cy) {
    const cands = [], off = R * 0.8;
    for (let n = 1; n < NB; n++) {
      const b = balls[n]; if (!b || !b.in || !legalNow(n)) continue;
      for (const p of POCKETS) {
        const ax = p.x + (p.x < 0 ? off : p.x > W ? -off : 0), ay = p.y + (p.y < 0 ? off : p.y > H ? -off : 0);
        let ux = ax - b.x, uy = ay - b.y; const d2 = Math.hypot(ux, uy); if (d2 < 1) continue; ux /= d2; uy /= d2;
        const gx = b.x - ux * 2 * R, gy = b.y - uy * 2 * R;
        if (gx < R || gx > W - R || gy < R || gy > H - R) continue;
        let vx = gx - cx, vy = gy - cy; const d1 = Math.hypot(vx, vy); if (d1 < R) continue; vx /= d1; vy /= d1;
        const cos = vx * ux + vy * uy; if (cos < 0.3) continue;
        if (!pathClear(cx, cy, gx, gy, n, 2 * R - 0.5)) continue;
        if (!pathClear(b.x, b.y, ax, ay, n, 2 * R - 0.5)) continue;
        const score = cos * 2 - (d1 + d2) / W + (rules === "snooker" ? SN.VALUE[n] * 0.12 : 0);
        const speed = (d1 * 0.5 + (d2 * 0.5) / Math.max(cos, 0.3)) * 1.15 + 180;
        cands.push({ score, ang: Math.atan2(vy, vx), pow: clamp((speed - 60) / 1840, 0.2, 1) });
      }
    }
    cands.sort((a, b) => b.score - a.score);
    return cands;
  }
  function cpuPlaceCue() {
    let best = null, bs = -1e9;
    for (let k = 0; k < 90; k++) {
      let px, py;
      if (rules === "snooker") { px = SNL.baulkX - Math.random() * SNL.dR; py = H / 2 + (Math.random() * 2 - 1) * SNL.dR; }
      else { px = R + Math.random() * (W - 2 * R); py = R + Math.random() * (H - 2 * R); }
      if (!cueZoneOk(px, py)) continue;
      const s = bestShots(px, py), sc = s.length ? s[0].score : -5;
      if (sc > bs) { bs = sc; best = { x: px, y: py }; }
    }
    const c = balls[0]; if (best) { c.x = best.x; c.y = best.y; } else if (rules === "snooker") { const q = dSpot(); c.x = q.x; c.y = q.y; }
  }
  /** Simulasi cepat satu tembakan karambol (untuk AI): hitung kena 2 bola & jumlah bantalan. */
  function simCarom(a, pw, sx, sy) {
    const bs = [0, 1, 2].map((n) => { const b = balls[n]; return makeBall(n, b.x, b.y); });
    const c = bs[0], v = shotSpeed(pw), dx = Math.cos(a), dy = Math.sin(a), m = 1 + (sy > 0 ? 0.5 : 2.5) * sy;
    c.vx = dx * v; c.vy = dy * v; c.wx = (-dy * v / R) * m; c.wy = (dx * v / R) * m; c.wz = (-sx * 1.3 * v) / R;
    const hits = [], st = { cush: 0, at2: -1 };
    const e2 = { ball(p, q) { if (p.n === 0 && !hits.includes(q.n)) { hits.push(q.n); if (hits.length === 2) st.at2 = st.cush; } }, cushion(b) { if (b.n === 0) st.cush++; } };
    let t = 0, still = 0;
    while (t < 14) { simStep(bs, 1 / 60, cfg, e2); t += 1 / 60; if (simStopped(bs)) { still += 1 / 60; if (still > 0.2) break; } else still = 0; if (hits.length === 2) break; }
    return { ok: hits.length === 2 && st.at2 >= 3, near: hits.length === 2 ? st.at2 : hits.length - 3 };
  }
  function cpuCarom() {
    let best = null, bs = -99;
    for (let k = 0; k < 150; k++) {
      const a = Math.random() * TAU, pw = 0.45 + Math.random() * 0.5, sx = (Math.random() * 2 - 1) * 0.8, sy = (Math.random() - 0.3) * 0.8;
      const r = simCarom(a, pw, sx, sy);
      if (r.ok) { best = { ang: a, pow: pw, sx, sy }; break; }
      if (r.near > bs) { bs = r.near; best = { ang: a, pow: pw, sx, sy }; }
    }
    return best || { ang: Math.random() * TAU, pow: 0.6, sx: 0, sy: 0 };
  }
  function cpuPrepare() {
    const c = balls[0];
    if (rules === "carom") {
      const plan = cpuCarom(), sg = [0.03, 0.012, 0.004, 0.0015][cpuDiff] || 0.01;
      const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 0.75;
      cpuPlan = { from: aim, to: plan.ang + gauss() * sg, pow: plan.pow, sx: plan.sx, sy: plan.sy };
      cpuT = 0; state = "cpuAim"; return;
    }
    if (ballInHand) { cpuPlaceCue(); ballInHand = false; }
    let plan;
    if (breakShot && rules !== "snooker") plan = { ang: Math.atan2(H / 2 - c.y, FOOT_X - c.x), pow: 1 };
    else {
      const list = bestShots(c.x, c.y);
      if (list.length) {
        const pick = cpuDiff === 0 ? Math.floor(Math.random() * Math.min(3, list.length)) : 0;
        plan = list[pick];
      } else {
        // tidak ada tembakan masuk: mainkan aman ke bola sah terdekat
        let best = null, bd = 1e9;
        for (let n = 1; n < NB; n++) { const b = balls[n]; if (!b || !b.in || !legalNow(n)) continue; const d = Math.hypot(b.x - c.x, b.y - c.y); if (d < bd) { bd = d; best = b; } }
        plan = best ? { ang: Math.atan2(best.y - c.y, best.x - c.x), pow: rules === "snooker" ? 0.32 : 0.5 } : { ang: 0, pow: 0.5 };
      }
    }
    const sg = [0.05, 0.02, 0.006, 0.0025][cpuDiff] ?? 0.02;
    const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 0.75;
    let pw = clamp(plan.pow + (cpuDiff === 0 ? (Math.random() - 0.5) * 0.3 : (Math.random() - 0.5) * 0.08), 0.15, 1);
    // gaya lawan karier: agresif (lebih keras), bertahan (main aman bila sulit), spin (pakai follow/draw & english)
    const style = career && career.style;
    let sx = 0, sy = 0;
    if (style === "agresif") pw = clamp(pw + 0.15, 0.15, 1);
    if (style === "spin" && !breakShot) { sy = (Math.random() < 0.5 ? -1 : 1) * (0.3 + Math.random() * 0.4); sx = (Math.random() - 0.5) * 0.6; }
    if (style === "bertahan" && !breakShot && (!plan.score || plan.score < 1.2)) pw = Math.min(pw, 0.38);
    cpuPlan = { from: aim, to: plan.ang + gauss() * sg * (rules === "snooker" ? 0.6 : 1), pow: pw, sx, sy };
    cpuT = 0; state = "cpuAim";
  }

  /* ====== Efek neon ====== */
  let trails = [], rings = [], flashes = [], shakeAmp = 0, shakeX = 0, shakeY = 0;
  const NEON = () => [nA(), nB(), tintH(nA(), 0.5), tintH(nB(), 0.5)];
  function neonCue() {
    const a = nA(), b = nB();
    return { id: "neon", tip: tintH(a, 0.7), ferrule: tintH(a, 0.9), shaft: [tintH(a, 0.5), shadeH(a, 0.7)], butt: [shadeH(b, 0.3), shadeH(b, 0.12)], accent: a, glow: a };
  }
  function neonHit(x, y, v) {
    const k = clamp(v / 900, 0.08, 1);
    rings.push({ x, y, t: 0, l: 0.35 + 0.3 * k, r0: R * 0.8, r1: R * (2 + 3.5 * k), c: NEON()[(Math.random() * 2) | 0] });
    if (k > 0.3) puff(x, y, 4, 70 + k * 90, NEON()[(Math.random() * 4) | 0]);
    shakeAmp = Math.max(shakeAmp, k * 2.2);
  }
  function neonPot(x, y, n) {
    const st = styleOf(n), col = n === 0 ? "#ffffff" : `rgb(${st.col.map((v) => Math.min(255, v * 1.2 + 30) | 0).join(",")})`;
    flashes.push({ x, y, t: 0, l: 0.65, c: col });
    rings.push({ x, y, t: 0, l: 0.7, r0: R, r1: R * 8, c: col });
    puff(x, y, 18, 200, col); shakeAmp = Math.max(shakeAmp, 4.5);
  }
  function updateFx(fdt, view) {
    if (!neon) return;
    for (const r of rings) r.t += fdt; rings = rings.filter((r) => r.t < r.l);
    for (const f of flashes) f.t += fdt; flashes = flashes.filter((f) => f.t < f.l);
    for (let n = 0; n < NB; n++) {
      const b = view[n], tl = trails[n] || (trails[n] = []);
      if (b && b.in) {
        const l = tl[tl.length - 1];
        if (!l || Math.hypot(b.x - l.x, b.y - l.y) > 1.5) { tl.push({ x: b.x, y: b.y }); if (tl.length > 16) tl.shift(); }
        else if (tl.length > 1 && fdt > 0) tl.shift();
      } else tl.length = 0;
    }
  }

  /* ====== Kamera ====== */
  const camTouch = () => { lastCamChange = performance.now(); };
  function applyCamMode(instant) {
    if (camMode === "top" || camMode === "tilt") {
      const fit = L.view ? R3.fitView(camMode === "top" ? 0 : 0.82, 0) : { yaw: 0, tilt: camMode === "top" ? 0 : 0.82, zoom: 1, fx: W / 2, fy: H / 2 };
      Object.assign(camT, fit);
    }
    if (instant) Object.assign(cam, camT);
    camTouch();
  }
  let cineF = null;
  function updateCamera(dt) {
    if (rp && settings.cine !== false && !rp.paused) {
      // replay sinematik: kamera rendah mengikuti bola yang bergerak, berputar pelan
      let sx = 0, sy = 0, sw = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const v of rp.view) if (v && v.in && v.sp > 25) { const w = v.sp + (v.n === 0 ? 200 : 0); sx += v.x * w; sy += v.y * w; sw += w; x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
      if (sw > 0) cineF = { x: sx / sw, y: sy / sw, spread: Math.hypot(x1 - x0, y1 - y0) };
      const f = cineF || { x: W / 2, y: H / 2, spread: 400 };
      Object.assign(camT, {
        yaw: -Math.PI / 2 - rp.rec.aim + Math.sin(rp.t * 0.35) * 0.45, tilt: 1.02,
        zoom: clamp(2.3 - f.spread / 420, 1.05, 2.3), fx: clamp(f.x, 0, W), fy: clamp(f.y, 0, H),
      });
    } else if (camMode === "cue") {
      const view = rp ? rp.view : balls, c = view[0], a = rp ? rp.rec.aim : aim;
      const placing = ballInHand && !rp && gameActive;
      if (placing) Object.assign(camT, { yaw: 0, tilt: 0, zoom: 1, fx: W / 2, fy: H / 2 });
      else if (c) {
        const moving = !!rp || state === "moving" || state === "strike";
        camT.yaw = -Math.PI / 2 - a; camT.tilt = moving ? 0.9 : 1.08;
        camT.zoom = moving ? 1.3 : 2.0;
        camT.fx = clamp(moving ? c.x : c.x + Math.cos(a) * 150, 0, W); camT.fy = clamp(moving ? c.y : c.y + Math.sin(a) * 150, 0, H);
      }
    }
    const k = 1 - Math.exp(-dt * 6.5), oy = cam.yaw, ot = cam.tilt, oz = cam.zoom, ox = cam.fx, oyy = cam.fy;
    cam.yaw += angDiff(camT.yaw, cam.yaw) * k; cam.tilt += (camT.tilt - cam.tilt) * k; cam.zoom += (camT.zoom - cam.zoom) * k;
    cam.fx += (camT.fx - cam.fx) * k; cam.fy += (camT.fy - cam.fy) * k;
    if (Math.abs(cam.yaw - oy) > 5e-4 || Math.abs(cam.tilt - ot) > 5e-4) for (const b of balls) if (b) b.d = true;
    if (Math.abs(cam.zoom - oz) > 1e-4 || Math.abs(cam.fx - ox) > 1e-3 || Math.abs(cam.fy - oyy) > 1e-3 || Math.abs(cam.yaw - oy) > 5e-4 || Math.abs(cam.tilt - ot) > 5e-4) camTouch();
  }
  function setCamMode(m) { camMode = m; if (m !== "free") applyCamMode(false); else camTouch(); notify(true); }
  function setCam(p) {
    camMode = "free";
    if (p.yaw != null) camT.yaw = p.yaw;
    if (p.tilt != null) camT.tilt = clamp(p.tilt, 0, 1.15);
    if (p.zoom != null) camT.zoom = clamp(p.zoom, 0.6, 2.5);
    if (p.fx != null) camT.fx = clamp(p.fx, 0, W);
    if (p.fy != null) camT.fy = clamp(p.fy, 0, H);
    camTouch(); notify(true);
  }

  /* ====== Update ====== */
  function update(dt) {
    sfx.roll(state === "moving" && !menuOpen && !overOpen && !rp ? maxSpeed(balls) : 0);
    sfx.ambience((gameActive || !!rp || overOpen) && !menuOpen);
    if (rp && !rp.paused) {
      // gerak lambat menjelang bola masuk (hanya pada kecepatan 1×)
      let want = 1;
      if (settings.cine !== false && rp.speed === 1) for (const e of rp.rec.ev) if (e.k === "p" && e.t > rp.t - 0.25 && e.t < rp.t + 0.35) { want = 0.35; break; }
      rp.slow = (rp.slow || 1) + (want - (rp.slow || 1)) * (1 - Math.exp(-dt * 8));
    }
    const fdt = rp ? (rp.paused ? 0 : dt * rp.speed * (rp.slow || 1)) : dt;
    for (const f of fx) { f.t += fdt; f.x += f.vx * fdt; f.y += f.vy * fdt; f.vx *= 0.94; f.vy *= 0.94; }
    fx = fx.filter((f) => f.t < f.l);
    for (const s of sinking) s.t += fdt;
    sinking = sinking.filter((s) => s.t < 0.3);
    updateFx(fdt, rp ? rp.view : balls);
    if (neon) { shakeAmp *= Math.exp(-dt * 9); shakeX = (Math.random() - 0.5) * shakeAmp; shakeY = (Math.random() - 0.5) * shakeAmp; } else shakeX = shakeY = 0;
    updateCamera(dt);
    // batas waktu giliran online: tetap berjalan walau menu dibuka; yang memutuskan habis = HP pemain aktif
    if (net && gameActive && !overOpen && !rp && (state === "aim" || state === "netAim")) {
      turnT = Math.max(0, turnT - dt);
      if (turnT <= 0 && state === "aim" && localTurn()) netTimeout();
      else if (turnT <= 0 && state === "netAim" && net.me >= 0 && !remoteShot && !netQ.length) {
        // waktu lawan habis tapi HP-nya tidak memutuskan (koneksi putus / aplikasi di latar): ambil alih keputusannya
        tmoGrace += dt;
        if (tmoGrace > (peerOk ? 6 : 2.5)) { tmoGrace = 0; netTimeout(); }
      } else tmoGrace = 0;
    } else tmoGrace = 0;
    if (menuOpen) return;
    if (rp) {
      if (!rp.paused) {
        rp.t += fdt; replayEvents();
        const dur = rpDur();
        if (rp.t >= dur) { if (rp.onEnd && !rp.clip) { closeReplay(); return; } rp.t = Math.min(dur, rp.rec.t); rp.paused = true; applyReplay(); }
      }
      applyReplay();
      return;
    }
    if (overOpen) return;
    if (gameActive) {
      playAcc += dt;
      if (rules === "time") {
        timeLeft -= dt;
        if (timeLeft <= 0) { timeLeft = 0; timeUp = true; if (state !== "moving" && state !== "strike") { endTime(); return; } }
      }
    }
    if (notice) { notice.t -= dt; if (notice.t <= 0) notice = null; }
    if (net) netUpdate(dt);
    if (state === "moving") {
      stepPhysics(balls, dt, cfg, ev); spinBalls(balls, dt, R); movingT += dt; recFrame(dt);
      if (allStopped(balls)) stopT += dt; else stopT = 0;
      if (stopT > 0.35 || movingT > 30) {
        for (const b of balls) { if (!b) continue; b.vx = 0; b.vy = 0; b.wx = b.wy = b.wz = 0; b.slip = false; }
        crowdReact();
        if (net && remoteShot) { state = "netWait"; }
        else if (net) {
          // penembak = sumber kebenaran: kirim posisi akhir + catatan tembakan + status setelah aturan
          const k = netShotK, pre = netState(), sh = { first: shot.first, potted: shot.potted.slice(), scratch: shot.scratch };
          resolveShot();
          netVer++;
          const post = netState();
          net.link.send("res", { k, pre, shot: sh, post, ver: netVer });
          if (gameActive) { applyBalls(post.b); saveNet(); } // pakai nilai yang sama persis dengan lawan
        } else resolveShot();
      }
    } else if (state === "strike") {
      strike.t += dt; const e = Math.min(1, strike.t / 0.11); power = strike.pw * (1 - e * e); if (e >= 1) doShot(strike.pw);
    } else if (state === "netAim") {
      if (netAimT != null) aim += angDiff(netAimT, aim) * (1 - Math.exp(-dt * 16));
    } else if (state === "cpuThink") {
      thinkT += dt; if (thinkT > 1.0) cpuPrepare();
    } else if (state === "cpuAim") {
      cpuT += dt;
      const d = angDiff(cpuPlan.to, cpuPlan.from);
      if (cpuT < 0.8) {
        const e = cpuT / 0.8, ee = e * e * (3 - 2 * e);
        aim = cpuPlan.from + d * ee;
      } else {
        aim = cpuPlan.from + d;
        power = cpuPlan.pow * clamp((cpuT - 0.8) / 0.5, 0, 1);
        if (cpuT > 1.45) { spinX = cpuPlan.sx || 0; spinY = cpuPlan.sy || 0; shoot(cpuPlan.pow); }
      }
    }
  }

  /* ====== Proyeksi kamera (lewat kamera 3D) ====== */
  function calcCam() { R3.setCamera(cam, shakeX, shakeY); }
  const P = (x, y, h) => R3.project(x, y, h || 0);
  const toTable = (sx, sy, h = 0) => R3.toTable(sx, sy, h);
  // vektor layar -> vektor meja (di sekitar titik fokus kamera)
  function s2p(dx, dy) {
    const c = R3.project(cam.fx, cam.fy, 0), a = R3.toTable(c.x, c.y), b = R3.toTable(c.x + dx, c.y + dy);
    return { x: b.x - a.x, y: b.y - a.y };
  }

  /* ====== Render ====== */
  // Bungkus teks ke beberapa baris & kecilkan huruf sampai muat di kotak.
  function fitText(text, w, h, maxFs) {
    let fs = maxFs, lines = [];
    for (;;) {
      ctx.font = `600 ${fs}px ${SANS}`;
      lines = [];
      text.split("\n").forEach((para, pi) => {
        let cur2 = "";
        const sep = settings.lang === "ja" || settings.lang === "zh" ? "" : " ";
        for (const word of sep ? para.split(" ") : Array.from(para)) {
          const test = cur2 ? cur2 + sep + word : word;
          if (ctx.measureText(test).width <= w || !cur2) cur2 = test; else { lines.push({ s: cur2, p: pi }); cur2 = word; }
        }
        if (cur2) lines.push({ s: cur2, p: pi });
      });
      const ok = lines.length * fs * 1.2 <= h && lines.every((l) => ctx.measureText(l.s).width <= w + 0.5);
      if (ok || fs <= 8) break;
      fs -= 0.5;
    }
    return { fs, lines };
  }
  const SANS = 'ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';
  const SERIF = '"Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua","URW Palladio L",ui-serif,Georgia,serif';
  const GOLD = "#d7b46a", GOLD_HI = "#f1dca3", IVORY = "#f3efe6", MUTE = "#a7b2ac";
  const acc = () => (neon ? nA() : GOLD);
  const KINDS = {
    foul: { bg: "rgba(208,96,90,.14)", bd: "#d0605a", ac: "#f3b3ad" },
    good: { bg: "rgba(127,200,160,.12)", bd: "#7fc8a0", ac: "#cdeedb" },
    info: { bg: "rgba(215,180,106,.10)", bd: GOLD, ac: GOLD_HI },
  };
  const neonKinds = () => ({ ...KINDS, info: { bg: rgbaH(nA(), 0.14), bd: nA(), ac: tintH(nA(), 0.65) } });
  const onLabel = () => (sn.on === "red" ? tr("snRed") : sn.on === "colour" ? tr("snColour") : tr("col_" + sn.on));
  const fmtTime = (s) => { const t = Math.ceil(s); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };
  const spacing = (v) => { try { if ("letterSpacing" in ctx) ctx.letterSpacing = v; } catch (e) { /* abaikan */ } };
  // Panel kaca gelap dengan garis rambut; aktif = garis emas + pendar lembut
  function glass(x, y, w, h, r, active, col) {
    ctx.save();
    if (active) { rr(ctx, x - 1.5, y - 1.5, w + 3, h + 3, r + 1.5); ctx.strokeStyle = rgbaH(col || GOLD, 0.16); ctx.lineWidth = 3; ctx.stroke(); }
    rr(ctx, x, y, w, h, r);
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, neon ? "rgba(20,14,40,.78)" : "rgba(30,38,35,.80)"); g.addColorStop(1, neon ? "rgba(6,4,16,.86)" : "rgba(9,12,11,.86)");
    ctx.fillStyle = g; ctx.fill(); ctx.restore();
    ctx.save(); rr(ctx, x + 0.5, y + 0.5, w - 1, h - 1, r - 0.5);
    if (active) {
      const sg = ctx.createLinearGradient(x, y, x + w, y + h);
      sg.addColorStop(0, col || GOLD_HI); sg.addColorStop(0.5, rgbaH(col || GOLD, 0.55)); sg.addColorStop(1, col || GOLD);
      ctx.strokeStyle = sg; ctx.lineWidth = 1.3;
    } else { ctx.strokeStyle = "rgba(255,255,255,.08)"; ctx.lineWidth = 1; }
    ctx.stroke();
    // kilau tipis di tepi atas
    ctx.beginPath(); ctx.moveTo(x + r, y + 1.2); ctx.lineTo(x + w - r, y + 1.2);
    const hg = ctx.createLinearGradient(x, 0, x + w, 0); hg.addColorStop(0, "rgba(255,255,255,0)"); hg.addColorStop(0.5, "rgba(255,255,255,.10)"); hg.addColorStop(1, "rgba(255,255,255,0)");
    ctx.strokeStyle = hg; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
  }
  function drawHUD() {
    const x0 = L.x0, x1 = L.cw - L.ins.r - 54, y = L.ins.t + 5, h = L.hudH - 10, gap = 10;
    const cwid = clamp((x1 - x0) * 0.34, 150, 320);
    const pw = (x1 - x0 - cwid - gap * 2) / 2;
    if (players.length) { panel(0, x0, y, pw, h); panel(1, x1 - pw, y, pw, h); }
    const cx0 = x0 + pw + gap, cx = cx0 + cwid / 2;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    if (rp) {
      const txt = tr("rpBadge") + "  ×" + rp.speed;
      glass(cx0, y, cwid, h, h / 2, true, "#d0605a");
      const { fs } = fitText(txt, cwid - 40, h - 6, Math.max(11, Math.min(14, h * 0.32)));
      ctx.font = `700 ${fs}px ${SANS}`; spacing("1.5px"); const tw = ctx.measureText(txt).width; spacing("0px");
      const pulse = 0.55 + 0.45 * Math.sin(Math.floor(performance.now() / 130) * 0.5);
      ctx.beginPath(); ctx.arc(cx - tw / 2 - 10, y + h / 2, 4, 0, TAU); ctx.fillStyle = `rgba(230,80,70,${pulse})`; ctx.fill();
      spacing("1.5px"); ctx.fillStyle = "#f3b3ad"; ctx.fillText(txt, cx + 4, y + h / 2); spacing("0px");
      return;
    }
    if (notice) {
      const k = (neon ? neonKinds() : KINDS)[notice.kind] || KINDS.info;
      const inn = clamp((notice.max - notice.t) / 0.22, 0, 1), out = clamp(notice.t / 0.35, 0, 1), a = Math.min(inn, out);
      const e = 1 - Math.pow(1 - inn, 3);
      ctx.save();
      ctx.globalAlpha = a; ctx.translate(0, (1 - e) * -8);
      glass(cx0, y, cwid, h, 14, false);
      rr(ctx, cx0, y, cwid, h, 14); ctx.fillStyle = k.bg; ctx.fill();
      // garis aksen di kiri
      ctx.save(); rr(ctx, cx0, y, cwid, h, 14); ctx.clip(); ctx.fillStyle = k.bd; ctx.fillRect(cx0, y, 3, h); ctx.restore();
      const { fs, lines } = fitText(notice.text, cwid - 24, h - 6, Math.max(11, Math.min(15, h * 0.34)));
      const lh = fs * 1.22, top = y + h / 2 - (lines.length * lh) / 2 + lh / 2;
      lines.forEach((l, i) => {
        ctx.font = l.p === 0 ? `600 ${fs + 1}px ${SERIF}` : `500 ${fs}px ${SANS}`;
        ctx.fillStyle = l.p === 0 ? k.ac : "rgba(243,239,230,.88)";
        ctx.fillText(l.s, cx + 2, top + i * lh);
      });
      ctx.restore();
      return;
    }
    let txt = "";
    if (gameActive) {
      if (state === "cpuThink" || state === "cpuAim" || state === "netAim") txt = tr("aiming", { name: pname(players[cur]) }) + (state === "netAim" && ballInHand ? "\n" + tr("ballInHand") : "");
      else if (state === "netWait") txt = "";
      else if (state === "moving") txt = "";
      else if (ballInHand) txt = rules === "snooker" ? tr("snPlace") : tr("ballInHand");
      else if (rules === "snooker") txt = tr("turn", { name: pname(players[cur]) }) + "\n" + onLabel();
      else if (rules === "9ball") txt = tr("turn", { name: pname(players[cur]) }) + "\n" + tr("lowestHint");
      else if (rules === "trick" || rules === "time" || rules === "practice" || rules === "editor") txt = "";
      else if (rules === "carom") txt = tr("turn", { name: pname(players[cur]) }) + "\n" + tr("caromHint");
      else txt = tr("turn", { name: pname(players[cur]) });
    }
    if (txt) {
      const { fs, lines } = fitText(txt, cwid, h, Math.max(11, Math.min(16, L.hudH * 0.27)));
      const lh = fs * 1.22, top = y + h / 2 - (lines.length * lh) / 2 + lh / 2;
      lines.forEach((l, i) => { ctx.fillStyle = i ? MUTE : IVORY; ctx.font = i ? `500 ${fs - 1}px ${SANS}` : `600 ${fs + 1}px ${SERIF}`; ctx.fillText(l.s, cx, top + i * lh); });
    }
  }
  function panelInfo(i) {
    const p = players[i], solo = rules === "trick" || rules === "time" || rules === "practice" || rules === "editor";
    const o = { title: pname(p), right: "", sub: "", icons: null, onIcons: null, bar: -1, active: gameActive && !solo && cur === i };
    if (net && o.active && (state === "aim" || state === "netAim")) o.bar = Math.ceil(turnT * 2) / 2 / TURN;
    if (rules === "8ball") {
      if (p.group) { o.right = tr(p.group === "solid" ? "solid" : "stripe"); o.icons = p.group === "solid" ? [1, 2, 3, 4, 5, 6, 7] : [9, 10, 11, 12, 13, 14, 15]; }
      else o.sub = tr("openTable");
    } else if (rules === "9ball") o.icons = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    else if (rules === "snooker") {
      o.right = String(p.score);
      if (o.active) { o.sub = tr("snBreak", { n: sn.brk }); o.onIcons = sn.on === "red" ? [1] : sn.on === "colour" ? [16, 17, 18, 19, 20, 21] : [sn.on]; }
      else o.sub = tr("snHigh", { n: sn.high[i] });
    } else if (rules === "trick") {
      const lv = trick.lv;
      if (i === 0) { o.title = trick.kind === "level" ? tr("trLevel", { n: trick.level + 1, lv: lvName(lv, settings.lang) }) : lvName(lv, settings.lang); o.sub = tr("trShots", { a: trick.shots, b: trick.max }); }
      else { o.title = tr("trLeft", { n: trickTargets().length }); o.sub = condText() || (trick.kind === "custom" ? "" : "★★★ ≤ " + (lv.ideal + 1) + "  ★★ ≤ " + (lv.ideal + 3)); }
    } else if (rules === "editor") {
      if (i === 0) { o.title = tr("edTitle"); o.sub = tr(editDel ? "edDelHint" : "edHint"); }
      else { o.title = tr("trLeft", { n: objCount() }); }
    } else if (rules === "carom") {
      o.right = String(p.score); o.icons = [i === 0 ? 0 : 1]; o.sub = tr("caromTo", { n: caromTarget });
    } else if (rules === "time") {
      if (i === 0) { o.title = tr("tmScore"); o.right = String(modeScore); o.sub = tr("tmBestIs", { n: store.profile.timeBest }); }
      else { o.title = tr("tmTime"); o.right = fmtTime(timeLeft); o.bar = timeLeft / 90; }
    } else if (rules === "practice") {
      if (i === 0) { o.title = tr("prTitle"); o.sub = tr("prShots", { n: shotsInGame }); } else { o.title = tr("prFree"); }
    }
    return o;
  }
  /** foto profil per sisi pemain (HTMLImageElement) + warna bingkai tier; diatur dari App */
  const avatars = [null, null], avFrame = ["", ""];
  let avVer = 0;
  const panelRects = [null, null];
  function panel(i, x, y, w, h) {
    panelRects[i] = { x, y, w, h };
    const o = panelInfo(i), a = acc(), solo = rules === "trick" || rules === "time" || rules === "practice" || rules === "editor";
    glass(x, y, w, h, 14, o.active, neon ? a : GOLD);
    const fs = Math.max(11, Math.min(15, L.hudH * 0.26));
    let tx = x + 12;
    // avatar: lingkaran dengan inisial (hanya untuk duel)
    if (!solo) {
      const ar = Math.min(h * 0.32, 17), acx = x + 10 + ar, acy = y + h / 2;
      const ag = ctx.createRadialGradient(acx - ar * 0.4, acy - ar * 0.5, 1, acx, acy, ar);
      ag.addColorStop(0, o.active ? "#4a4128" : "#2c3531"); ag.addColorStop(1, o.active ? "#1d190f" : "#121715");
      ctx.beginPath(); ctx.arc(acx, acy, ar, 0, TAU); ctx.fillStyle = ag; ctx.fill();
      ctx.lineWidth = 1.2; ctx.strokeStyle = o.active ? a : "rgba(255,255,255,.16)"; ctx.stroke();
      const p = players[i], ini = p.cpu && !p.name ? "AI" : (pname(p) || "?").trim().charAt(0).toUpperCase();
      const im = avatars[i];
      if (im && im.complete && im.naturalWidth) {
        ctx.save(); ctx.beginPath(); ctx.arc(acx, acy, ar - 0.6, 0, TAU); ctx.clip();
        ctx.drawImage(im, acx - ar, acy - ar, ar * 2, ar * 2); ctx.restore();
        ctx.beginPath(); ctx.arc(acx, acy, ar, 0, TAU); ctx.lineWidth = 1.6; ctx.strokeStyle = o.active ? a : avFrame[i] || "rgba(255,255,255,.3)"; ctx.stroke();
      } else {
        ctx.fillStyle = o.active ? GOLD_HI : "rgba(243,239,230,.75)"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.font = `600 ${ar * (ini.length > 1 ? 0.78 : 1.05)}px ${SERIF}`; ctx.fillText(ini, acx, acy + 1);
      }
      tx = acx + ar + 9;
      if (o.active) { // penanda giliran: titik emas
        ctx.beginPath(); ctx.arc(acx + ar * 0.72, acy - ar * 0.72, 3.4, 0, TAU); ctx.fillStyle = neon ? nA() : "#e8c87a"; ctx.fill();
        ctx.lineWidth = 1.2; ctx.strokeStyle = "rgba(10,12,11,.9)"; ctx.stroke();
      }
    }
    ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.fillStyle = IVORY;
    ctx.font = `600 ${fs + 1}px ${SERIF}`;
    const tw = x + w - tx - 10;
    let title = o.title; while (title.length > 3 && ctx.measureText(title).width > tw * 0.66) title = title.slice(0, -2) + "…";
    ctx.fillText(title, tx, y + h * 0.32);
    if (o.right) {
      ctx.textAlign = "right";
      const big = rules === "snooker" || rules === "time";
      ctx.fillStyle = big ? (neon ? a : GOLD_HI) : GOLD; ctx.font = big ? `600 ${fs + 4}px ${SERIF}` : `600 ${fs - 3}px ${SANS}`;
      if (!big) spacing("1.2px");
      ctx.fillText(big ? o.right : o.right.toUpperCase(), x + w - 12, y + h * 0.32 + (big ? 1 : 0)); spacing("0px");
    }
    ctx.textAlign = "left";
    if (o.icons) {
      const cnt = o.icons.length, rad = Math.min(8.5, (tw) / (cnt * 2.4)), sz = (2 * rad * (2 * R + 4)) / (2 * R);
      o.icons.forEach((n, k) => {
        if (!sprites[n]) return;
        const on = balls[n] && balls[n].in;
        ctx.globalAlpha = on ? 1 : 0.18;
        ctx.drawImage(sprites[n], tx + k * (rad * 2 + 3.5) - (sz - 2 * rad) / 2, y + h * 0.7 - sz / 2, sz, sz);
      });
      ctx.globalAlpha = 1;
    } else if (o.sub) {
      ctx.fillStyle = MUTE; ctx.font = `500 ${fs - 3}px ${SANS}`;
      ctx.fillText(o.sub, tx, y + h * 0.7);
      if (o.onIcons) {
        const sw = ctx.measureText(o.sub).width, rad = Math.min(7, (tw - sw - 20) / (o.onIcons.length * 2.4)), sz = (2 * rad * (2 * R + 4)) / (2 * R);
        o.onIcons.forEach((n, k) => { if (sprites[n] && rad > 2) ctx.drawImage(sprites[n], tx + 8 + sw + k * (rad * 2 + 2.5), y + h * 0.7 - sz / 2, sz, sz); });
      }
    }
    if (o.bar >= 0) {
      const bw = w - 24, by = y + h - 8;
      rr(ctx, x + 12, by, bw, 3, 1.5); ctx.fillStyle = "rgba(255,255,255,.10)"; ctx.fill();
      const bg2 = ctx.createLinearGradient(x + 12, 0, x + 12 + bw, 0); bg2.addColorStop(0, o.bar < 0.2 ? "#d0605a" : GOLD); bg2.addColorStop(1, o.bar < 0.2 ? "#f3b3ad" : GOLD_HI);
      rr(ctx, x + 12, by, Math.max(3, bw * clamp(o.bar, 0, 1)), 3, 1.5); ctx.fillStyle = bg2; ctx.fill();
    }
  }
  function ray(px, py, dx, dy, skip = -1) {
    let bt = 1e9, hb = null;
    for (let i = 1; i < NB; i++) {
      const b = balls[i]; if (!b || !b.in || i === skip) continue;
      const fx2 = px - b.x, fy = py - b.y, bq = fx2 * dx + fy * dy, cc = fx2 * fx2 + fy * fy - 4 * R * R, disc = bq * bq - cc;
      if (disc >= 0) { const t = -bq - Math.sqrt(disc); if (t > 0 && t < bt) { bt = t; hb = b; } }
    }
    let tw = 1e9;
    if (dx > 1e-9) tw = Math.min(tw, (W - R - px) / dx); else if (dx < -1e-9) tw = Math.min(tw, (R - px) / dx);
    if (dy > 1e-9) tw = Math.min(tw, (H - R - py) / dy); else if (dy < -1e-9) tw = Math.min(tw, (R - py) / dy);
    if (tw < bt) { bt = tw; hb = null; }
    return { t: Math.max(0, bt), b: hb };
  }
  function line(x0, y0, x1, y1) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
  /** Lintasan lurus dengan maksimal 1 pantulan bantalan; berhenti di bola lain. */
  function tracePath(x, y, dx, dy, len, skip) {
    const segs = [];
    for (let k = 0; k < 2 && len > 1; k++) {
      const r = ray(x, y, dx, dy, skip), t = Math.min(r.t, len), ex = x + dx * t, ey = y + dy * t;
      segs.push([x, y, ex, ey]); len -= t;
      if (r.b || t < r.t) break;
      if (ex <= R + 0.5 || ex >= W - R - 0.5) dx = -dx; else dy = -dy;
      x = ex; y = ey; skip = -1;
    }
    return segs;
  }
  function guideData() {
    const c = balls[0], dx = Math.cos(aim), dy = Math.sin(aim), r = ray(c.x, c.y, dx, dy);
    const ex = c.x + dx * r.t, ey = c.y + dy * r.t;
    const g = { x0: c.x + dx * R, y0: c.y + dy * R, ex, ey, neonA: neon ? nA() : null, ob: null, tan: null, obCol: neon ? nB() : "#f0d696" };
    if (r.b) {
      const b = r.b; let nx = b.x - ex, ny = b.y - ey; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
      g.ob = [b.x + nx * R, b.y + ny * R, b.x + nx * 95, b.y + ny * 95];
      const dot = dx * nx + dy * ny; let tx = dx - dot * nx, ty = dy - dot * ny; const tl = Math.hypot(tx, ty);
      if (tl > 0.05) { tx /= tl; ty /= tl; g.tan = [ex + tx * R * 0.2, ey + ty * R * 0.2, ex + tx * 50, ey + ty * 50]; }
      if (settings.path !== false) {
        // arah bola putih setelah kena: komponen tangensial + dorongan follow/draw dari spin
        const cs = Math.abs(dot), sn2 = Math.sqrt(Math.max(0, 1 - cs * cs)), f = clamp(2 / 7 + spinY * 0.34, -0.62, 0.62);
        let qx = tl > 0.05 ? tx * sn2 : 0, qy = tl > 0.05 ? ty * sn2 : 0;
        qx += dx * f * cs; qy += dy * f * cs;
        const ql = Math.hypot(qx, qy);
        if (ql > 0.06) g.path = tracePath(ex, ey, qx / ql, qy / ql, 230 * Math.min(1, ql + 0.3), b.n);
      }
    } else if (settings.path !== false) {
      // tanpa bola sasaran: tampilkan pantulan dari bantalan
      g.path = tracePath(c.x, c.y, dx, dy, r.t + 170, -1).slice(1);
    }
    return g;
  }
  // HUD di-cache: hanya digambar ulang bila isinya berubah, lalu disalin per wilayah (atas, power, spin)
  let hudCv = null, hudKey = "";
  function hudSig() {
    const q = (v, k) => Math.round(v * k);
    const n = notice ? [notice.text, notice.kind, q(clamp((notice.max - notice.t) / 0.22, 0, 1), 20), q(clamp(notice.t / 0.35, 0, 1), 20)] : 0;
    let mask = 0; for (let i = 1; i < NB; i++) if (balls[i] && balls[i].in) mask += 2 ** i;
    return JSON.stringify([
      n, rp ? [rp.speed, Math.floor(performance.now() / 130)] : 0, players.length ? [panelInfo(0), panelInfo(1)] : 0, mask, state, cur, ballInHand, gameActive, rules, neon, settings.lang,
      q(power, 400), q(spinX, 200), q(spinY, 200), q(elev, 100), L.cw, L.ch, dpr, neon ? nA() + nB() : "", players.map((p) => p.cpu), peerOk, avVer,
      // posisi panel ikut menentukan cache: berubah saat HP diputar 180° (notch pindah sisi)
      Math.round(L.sl.x), Math.round(L.sl.y), Math.round(L.sp.cx), Math.round(L.sp.cy), Math.round(L.ox), Math.round(L.oy),
    ]);
  }
  function drawOverlayUI() {
    if (!hudCv || hudCv.width !== cv.width || hudCv.height !== cv.height) { hudCv = document.createElement("canvas"); hudCv.width = cv.width; hudCv.height = cv.height; hudKey = ""; }
    const key = hudSig();
    if (key !== hudKey) {
      hudKey = key;
      const hc = hudCv.getContext("2d"), keep = ctx;
      hc.setTransform(1, 0, 0, 1, 0, 0); hc.clearRect(0, 0, hudCv.width, hudCv.height); hc.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx = hc; try { drawHUD(); drawSlider(); drawSpin(); } finally { ctx = keep; }
    }
    const blit = (x, y, w, h) => {
      const sx = Math.max(0, Math.floor(x * dpr)), sy = Math.max(0, Math.floor(y * dpr)), sw = Math.min(hudCv.width - sx, Math.ceil(w * dpr)), sh = Math.min(hudCv.height - sy, Math.ceil(h * dpr));
      if (sw > 0 && sh > 0) ctx.drawImage(hudCv, sx, sy, sw, sh, sx / dpr, sy / dpr, sw / dpr, sh / dpr);
    };
    blit(0, 0, L.cw, L.ins.t + L.hudH);
    if (net && net.me < 0) return; // penonton: tanpa bar tenaga & tombol spin
    const s = L.sl; blit(s.x - 8, s.y - 10, s.w + 16, s.h + 30);
    const sp = L.sp; blit(sp.cx - sp.r - sp.pad - 4, sp.cy - sp.r - 30, (sp.r + sp.pad) * 2 + 8, sp.r * 2 + sp.pad + 76);
  }
  function drawSlider() {
    const s = L.sl, cx = s.x + s.w / 2, ty = s.y + 26, by = s.y + s.h - 14;
    const enabled = gameActive && state === "aim" && localTurn() && !rp;
    const showP = power;
    ctx.save();
    ctx.globalAlpha = enabled || state === "cpuAim" || state === "netAim" || state === "strike" ? 1 : 0.55;
    glass(s.x - 4, s.y - 6, s.w + 8, s.h + 12, 18, false);
    ctx.fillStyle = "rgba(215,180,106,.9)"; ctx.font = `600 9px ${SANS}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    spacing("1.6px"); ctx.fillText(tr("power").toUpperCase(), cx + 0.8, s.y + 10); spacing("0px");
    // alur
    const gw = 8;
    rr(ctx, cx - gw / 2, ty - 4, gw, by - ty + 8, gw / 2); ctx.fillStyle = "rgba(0,0,0,.55)"; ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.07)"; ctx.lineWidth = 1; ctx.stroke();
    // skala
    for (let i = 0; i <= 10; i++) {
      const yy = ty + ((by - ty) * i) / 10, big = i % 5 === 0, l = big ? 7 : 4;
      ctx.strokeStyle = big ? "rgba(215,180,106,.55)" : "rgba(255,255,255,.18)"; ctx.lineWidth = 1;
      line(cx - gw / 2 - 4 - l, yy, cx - gw / 2 - 4, yy); line(cx + gw / 2 + 4, yy, cx + gw / 2 + 4 + l, yy);
    }
    const ky = ty + (by - ty) * showP;
    if (showP > 0.005) {
      const g = ctx.createLinearGradient(0, ty, 0, by);
      if (neon) { g.addColorStop(0, nA()); g.addColorStop(1, nB()); } else { g.addColorStop(0, "#7fc8a0"); g.addColorStop(0.55, GOLD); g.addColorStop(1, "#d0605a"); }
      ctx.save(); rr(ctx, cx - gw / 2 + 1.5, ty - 2.5, gw - 3, by - ty + 5, (gw - 3) / 2); ctx.clip();
      ctx.fillStyle = g; ctx.fillRect(cx - gw, ty - 3, gw * 2, ky - ty + 3); ctx.restore();
    }
    // kenop kuningan berbentuk pil dengan alur pegangan
    const kw = Math.min(34, s.w * 0.66), kh = 15;
    ctx.save();
    rr(ctx, cx - kw / 2 - 1, ky - kh / 2 + 1.5, kw + 2, kh + 1.5, kh / 2); ctx.fillStyle = "rgba(0,0,0,.4)"; ctx.fill();
    rr(ctx, cx - kw / 2, ky - kh / 2, kw, kh, kh / 2);
    const kg = ctx.createLinearGradient(0, ky - kh / 2, 0, ky + kh / 2);
    if (neon) { kg.addColorStop(0, tintH(nA(), 0.6)); kg.addColorStop(1, shadeH(nA(), 0.6)); } else { kg.addColorStop(0, "#f6e6b8"); kg.addColorStop(0.5, "#d4b066"); kg.addColorStop(1, "#9c7a3c"); }
    ctx.fillStyle = kg; ctx.fill(); ctx.restore();
    rr(ctx, cx - kw / 2 + 0.5, ky - kh / 2 + 0.5, kw - 1, kh - 1, kh / 2); ctx.strokeStyle = "rgba(255,250,230,.55)"; ctx.lineWidth = 0.8; ctx.stroke();
    ctx.strokeStyle = "rgba(60,40,10,.45)"; ctx.lineWidth = 1;
    for (const o of [-4, 0, 4]) line(cx + o, ky - kh * 0.26, cx + o, ky + kh * 0.26);
    ctx.restore();
    if (showP > 0.02) {
      ctx.fillStyle = IVORY; ctx.font = `600 12px ${SERIF}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(Math.round(showP * 100) + "%", cx, s.y + s.h + 2 > L.ch ? s.y + s.h - 2 : s.y + s.h + 2);
    }
  }
  function drawSpin() {
    const q = L.sp, en = gameActive && state === "aim" && localTurn() && !rp;
    const px = q.cx - q.r - q.pad, py = q.cy - q.r - 26, pw = (q.r + q.pad) * 2, ph = q.r * 2 + 26 + q.pad + 2 + 34;
    ctx.save(); ctx.globalAlpha = en ? 1 : 0.55;
    glass(px, py, pw, ph, 18, false);
    ctx.fillStyle = "rgba(215,180,106,.9)"; ctx.font = `600 9px ${SANS}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    spacing("1.6px"); ctx.fillText(tr("spin").toUpperCase(), q.cx + 0.8, py + 13); spacing("0px");
    // bola putih yang realistis
    ctx.save();
    const sg0 = ctx.createRadialGradient(q.cx, q.cy + 3, q.r * 0.8, q.cx, q.cy + 3, q.r * 1.25);
    sg0.addColorStop(0, "rgba(0,0,0,.5)"); sg0.addColorStop(1, "rgba(0,0,0,0)"); ctx.fillStyle = sg0; ctx.fillRect(q.cx - q.r * 1.3, q.cy - q.r * 1.3 + 3, q.r * 2.6, q.r * 2.6);
    const g = ctx.createRadialGradient(q.cx - q.r * 0.35, q.cy - q.r * 0.4, q.r * 0.05, q.cx, q.cy, q.r);
    g.addColorStop(0, "#ffffff"); g.addColorStop(0.45, "#f1ede2"); g.addColorStop(0.85, "#c9c3b4"); g.addColorStop(1, "#8f8a7e");
    ctx.beginPath(); ctx.arc(q.cx, q.cy, q.r, 0, TAU); ctx.fillStyle = g; ctx.fill(); ctx.restore();
    ctx.beginPath(); ctx.arc(q.cx, q.cy, q.r + 3, 0, TAU); ctx.strokeStyle = neon ? rgbaH(nA(), 0.7) : "rgba(215,180,106,.7)"; ctx.lineWidth = 1; ctx.stroke();
    ctx.strokeStyle = "rgba(60,50,30,.22)"; ctx.lineWidth = 0.8;
    line(q.cx - q.r + 4, q.cy, q.cx + q.r - 4, q.cy); line(q.cx, q.cy - q.r + 4, q.cx, q.cy + q.r - 4);
    ctx.beginPath(); ctx.arc(q.cx, q.cy, q.r * 0.8, 0, TAU); ctx.setLineDash([1.5, 3]); ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(q.cx, q.cy, q.r * 0.4, 0, TAU); ctx.setLineDash([1.5, 3]); ctx.stroke(); ctx.setLineDash([]);
    const dx = q.cx + spinX * q.r * 0.8, dy = q.cy - spinY * q.r * 0.8, dr = Math.max(4.5, q.r * 0.17);
    ctx.save();
    const rg = ctx.createRadialGradient(dx - dr * 0.35, dy - dr * 0.35, 0.5, dx, dy, dr);
    rg.addColorStop(0, "#ff6b6b"); rg.addColorStop(1, "#b3101f");
    ctx.beginPath(); ctx.arc(dx, dy, dr, 0, TAU); ctx.fillStyle = rg; ctx.fill(); ctx.restore();
    ctx.lineWidth = 1.4; ctx.strokeStyle = "rgba(255,255,255,.95)"; ctx.beginPath(); ctx.arc(dx, dy, dr, 0, TAU); ctx.stroke();
    // slider angkat stik (massé / jump shot)
    const ey = elevY(), ex0 = q.cx - q.r, ew = q.r * 2, ek = ex0 + ew * (elev / ELMAX), deg = Math.round((elev * 180) / Math.PI);
    ctx.fillStyle = elev > 0.01 ? (neon ? nA() : GOLD_HI) : "rgba(215,180,106,.9)"; ctx.font = `600 8.5px ${SANS}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    spacing("1.2px"); ctx.fillText(tr("elevLbl").toUpperCase() + " " + deg + "°", q.cx + 0.6, ey - 11); spacing("0px");
    rr(ctx, ex0, ey - 2.5, ew, 5, 2.5); ctx.fillStyle = "rgba(0,0,0,.55)"; ctx.fill();
    if (elev > 0.01) { rr(ctx, ex0, ey - 2.5, Math.max(5, ek - ex0), 5, 2.5); ctx.fillStyle = neon ? nA() : GOLD; ctx.fill(); }
    ctx.beginPath(); ctx.arc(ek, ey, 6.5, 0, TAU); ctx.fillStyle = neon ? tintH(nA(), 0.5) : "#ead39a"; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = "rgba(40,30,10,.6)"; ctx.stroke();
    ctx.restore();
  }
  const showCueStates = { aim: 1, strike: 1, cpuThink: 1, cpuAim: 1, netAim: 1 };
  function draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    calcCam();
    const view = rp ? rp.view : balls, now = performance.now();
    const humanAim = gameActive && state === "aim" && localTurn() && !rp;
    const c0 = balls[0];
    const cueOn = !rp && gameActive && showCueStates[state] && c0 && c0.in;
    R3.render({
      time: now, balls: view, sinking,
      cue: cueOn ? { x: c0.x, y: c0.y, aim, pull: power * 80, spinX, spinY, elev, side: cur } : rp ? replayCue() : null,
      guide: (humanAim || (state === "netAim" && settings.guide)) && settings.guide && c0 && c0.in ? guideData() : null,
      bih: (humanAim || state === "netAim") && ballInHand && c0 && c0.in
        ? { x: c0.x, y: c0.y, pulse: 1 + 0.08 * Math.sin(now / 180), col: acc(), d: rules === "snooker" ? { x: SNL.baulkX, y: H / 2, r: SNL.dR } : null } : null,
      parts: fx,
      swap01: rp ? !!rp.rec.swap : caromSwap,
      marks: trick ? { zone: (trick.lv.cond || {}).zone || null, avoid: ((trick.lv.cond || {}).avoid || []).map((n) => view[n]).filter((b) => b && b.in) } : null,
      neonFx: neon ? { trails, rings, flashes, colOf: (n) => (n === 0 ? tintH(nA(), 0.7) : `rgb(${styleOf(n).col.map((v) => Math.min(255, v * 1.2 + 40) | 0).join(",")})`) } : null,
    });
    if (humanAim && c0.in && (spinX !== 0 || spinY !== 0)) {
      // penanda titik pukul pada bola putih (kanan = kanan pemukul, atas = arah bidik / top spin)
      const ca = Math.cos(aim), sa = Math.sin(aim), o = P(c0.x, c0.y, R);
      const pr = P(c0.x - sa, c0.y + ca, R), pu = P(c0.x, c0.y, R + 1);
      let rx = pr.x - o.x, ry = pr.y - o.y, ux = pu.x - o.x, uy = pu.y - o.y; const rl = Math.hypot(rx, ry) || 1, ul = Math.hypot(ux, uy) || 1;
      rx /= rl; ry /= rl; ux /= ul; uy /= ul;
      const rad = Math.abs(P(c0.x - sa * R, c0.y + ca * R, R).x - o.x) + Math.abs(P(c0.x - sa * R, c0.y + ca * R, R).y - o.y);
      const k = Math.max(6, rad) * 0.62, mx = o.x + (rx * spinX + ux * spinY) * k, my = o.y + (ry * spinX + uy * spinY) * k, mr = Math.max(2.6, k * 0.32);
      ctx.beginPath(); ctx.arc(mx, my, mr + 1.2, 0, TAU); ctx.fillStyle = "rgba(0,0,0,.45)"; ctx.fill();
      ctx.beginPath(); ctx.arc(mx, my, mr, 0, TAU); ctx.fillStyle = "#e11d2e"; ctx.fill(); ctx.lineWidth = 1.3; ctx.strokeStyle = "#fff"; ctx.stroke();
    }
    if (neon) { // vinyet berdenyut di tepi layar
      const g = ctx.createRadialGradient(L.cw / 2, L.ch / 2, Math.min(L.cw, L.ch) * 0.45, L.cw / 2, L.ch / 2, Math.hypot(L.cw, L.ch) * 0.62);
      g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, rgbaH(nB(), 0.16 + 0.06 * Math.sin(now / 600))); ctx.fillStyle = g; ctx.fillRect(0, 0, L.cw, L.ch);
    }
    drawOverlayUI();
    if (rp) { // bilah kemajuan replay
      const prog = clamp((rp.t - rpT0(rp.rec)) / (rpDur() - rpT0(rp.rec)), 0, 1), bx = L.view.x + 10, bw = L.view.w - 20, by = L.view.y + L.view.h - 8;
      rr(ctx, bx, by, bw, 4, 2); ctx.fillStyle = "rgba(255,255,255,.15)"; ctx.fill();
      rr(ctx, bx, by, Math.max(4, bw * prog), 4, 2); ctx.fillStyle = "#ef4444"; ctx.fill();
    }
  }

  /* ====== Input ====== */
  const ptrs = new Map(), allP = new Map();
  let gest = null;
  function setPowerFromY(y) { const s = L.sl, ty = s.y + 24, by = s.y + s.h - 12; power = clamp((y - ty) / (by - ty), 0, 1); }
  const elevY = () => L.sp.cy + L.sp.r + L.sp.pad + 22;
  function setElev(x) { elev = clamp((x - (L.sp.cx - L.sp.r)) / (2 * L.sp.r), 0, 1) * ELMAX; if (elev < 0.03) elev = 0; }
  function setSpin(x, y) { let sx = (x - L.sp.cx) / (L.sp.r * 0.8), sy = -(y - L.sp.cy) / (L.sp.r * 0.8); const l = Math.hypot(sx, sy); if (l > 1) { sx /= l; sy /= l; } spinX = sx; spinY = sy; }
  const localTurn = () => !!players[cur] && !players[cur].cpu && !players[cur].remote;
  function canInput() { return !menuOpen && !overOpen && !rp && gameActive && state === "aim" && localTurn(); }
  function toFree() { if (camMode !== "free") { Object.assign(camT, cam); camMode = "free"; notify(true); } }
  const syncCam = () => { Object.assign(cam, camT); for (const b of balls) if (b) b.d = true; camTouch(); };
  /** zona kontrol (bar tenaga, spin, angkat stik): sentuhan di sini tidak pernah dihitung sebagai gerakan kamera */
  const CTL = { power: 1, spin: 1, elev: 1 };
  function ctlZone(x, y) {
    if (!L.sl || (net && net.me < 0) || rules === "editor") return null;
    const s = L.sl;
    if (Math.abs(y - elevY()) < 15 && Math.abs(x - L.sp.cx) < L.sp.r + L.sp.pad + 6) return "elev";
    if (Math.hypot(x - L.sp.cx, y - L.sp.cy) <= L.sp.r + 14) return "spin";
    if (x >= s.x - 12 && x <= s.x + s.w + 12 && y >= s.y - 8 && y <= s.y + s.h + 8) return "power";
    return null;
  }
  cv.addEventListener("pointerdown", (e) => {
    e.preventDefault(); sfx.init();
    if (menuOpen) return;
    // ketuk panel pemain di HUD → buka profil
    if (hooks.onPanelTap && allP.size === 0 && players.length && !(rules === "trick" || rules === "time" || rules === "practice" || rules === "editor")) {
      for (let i = 0; i < 2; i++) {
        const r = panelRects[i];
        if (r && e.clientX >= r.x && e.clientX <= r.x + r.w && e.clientY >= r.y && e.clientY <= r.y + r.h) { try { hooks.onPanelTap(i); } catch (_) { /* abaikan */ } return; }
      }
    }
    const ctl = e.pointerType === "mouse" && e.button !== 0 ? null : ctlZone(e.clientX, e.clientY);
    if (!ctl) allP.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (e.pointerType === "mouse" && (e.button === 1 || e.button === 2)) {
      toFree(); gest = { type: e.button === 2 ? "orbit" : "pan", id: e.pointerId, x: e.clientX, y: e.clientY };
      try { cv.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      return;
    }
    if (!ctl && allP.size === 2) {
      // dua jari di meja = cubit/putar kamera; jari yang sedang memegang bar tenaga/spin tetap berfungsi
      let held = false;
      for (const [id, q] of ptrs) { if (CTL[q.mode]) held = true; else ptrs.delete(id); }
      if (!held) power = 0;
      toFree();
      const [a, b] = [...allP.values()];
      gest = { type: "pinch", d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, a0: Math.atan2(b.y - a.y, b.x - a.x), z0: camT.zoom, yaw0: camT.yaw, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      return;
    }
    if (rules === "editor" && state === "edit" && !overOpen && !gest) {
      // editor: seret bola mana pun (termasuk bola putih); mode hapus: ketuk bola untuk membuangnya
      let hit = -1, hd = 1e9;
      for (let n = 0; n < NB; n++) { const b = balls[n]; if (!b || !b.in) continue; const q = P(b.x, b.y, R), d = Math.hypot(q.x - e.clientX, q.y - e.clientY); if (d < hd) { hd = d; hit = n; } }
      const pr = P(W / 2 + R, H / 2, R), pc = P(W / 2, H / 2, R), lim = Math.max(26, Math.hypot(pr.x - pc.x, pr.y - pc.y) * 1.8);
      if (hit >= 0 && hd < lim) { ptrs.set(e.pointerId, { mode: "edball", n: hit, sx: e.clientX, sy: e.clientY, moved: 0 }); try { cv.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } }
      return;
    }
    if (!canInput() || (gest && !ctl)) return;
    const x = e.clientX, y = e.clientY;
    if (ctl === "elev") { ptrs.set(e.pointerId, { mode: "elev" }); setElev(x); }
    else if (ctl === "spin") { ptrs.set(e.pointerId, { mode: "spin" }); setSpin(x, y); }
    else if (ctl === "power") { ptrs.set(e.pointerId, { mode: "power" }); setPowerFromY(y); }
    else {
      const c = balls[0], pc = P(c.x, c.y, R), pe = P(c.x + R, c.y, R), rpx = Math.hypot(pe.x - pc.x, pe.y - pc.y);
      if (ballInHand && Math.hypot(x - pc.x, y - pc.y) < Math.max(40, rpx * 2.6)) ptrs.set(e.pointerId, { mode: "cue" });
      else ptrs.set(e.pointerId, { mode: "aim", lx: x, ly: y, sx: x, sy: y, t0: performance.now(), moved: 0 });
    }
    try { cv.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  }, { passive: false, signal: ac.signal });
  cv.addEventListener("pointermove", (e) => {
    const camPtr = allP.has(e.pointerId);
    if (camPtr) allP.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gest && (camPtr || !ptrs.has(e.pointerId))) {
      e.preventDefault();
      if (gest.type === "pinch" && allP.size >= 2) {
        const [a, b] = [...allP.values()], d = Math.hypot(a.x - b.x, a.y - b.y) || 1, ang = Math.atan2(b.y - a.y, b.x - a.x), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        camT.zoom = clamp(gest.z0 * (d / gest.d0), 0.6, 2.5); camT.yaw = gest.yaw0 + (ang - gest.a0);
        const v = s2p(mx - gest.mx, my - gest.my); camT.fx = clamp(camT.fx - v.x, 0, W); camT.fy = clamp(camT.fy - v.y, 0, H);
        gest.mx = mx; gest.my = my; syncCam();
      } else if ((gest.type === "orbit" || gest.type === "pan") && e.pointerId === gest.id) {
        const dx = e.clientX - gest.x, dy = e.clientY - gest.y; gest.x = e.clientX; gest.y = e.clientY;
        if (gest.type === "orbit") { camT.yaw += dx * 0.008; camT.tilt = clamp(camT.tilt + dy * 0.006, 0, 1.15); }
        else { const v = s2p(dx, dy); camT.fx = clamp(camT.fx - v.x, 0, W); camT.fy = clamp(camT.fy - v.y, 0, H); }
        syncCam();
      }
      return;
    }
    const p = ptrs.get(e.pointerId);
    if (p && p.mode === "edball") {
      e.preventDefault(); p.moved = Math.max(p.moved, Math.hypot(e.clientX - p.sx, e.clientY - p.sy));
      if (editDel) return;
      const t = toTable(e.clientX, e.clientY, R), nx = clamp(t.x, R, W - R), ny = clamp(t.y, R, H - R);
      let ok = true;
      for (let n = 0; n < NB; n++) { const b = balls[n]; if (n === p.n || !b || !b.in) continue; if (Math.hypot(b.x - nx, b.y - ny) < 2 * R + 1) { ok = false; break; } }
      if (ok) { const b = balls[p.n]; b.x = nx; b.y = ny; b.d = true; }
      return;
    }
    if (!p || !canInput()) return;
    e.preventDefault();
    if (p.mode === "spin") setSpin(e.clientX, e.clientY);
    else if (p.mode === "elev") setElev(e.clientX);
    else if (p.mode === "power") setPowerFromY(e.clientY);
    else if (p.mode === "cue") {
      const t = toTable(e.clientX, e.clientY, R);
      let nx = clamp(t.x, R, W - R), ny = clamp(t.y, R, H - R);
      if (rules === "snooker") { const q = clampToD(nx, ny); nx = q.x; ny = q.y; }
      if (freeOk(nx, ny)) { balls[0].x = nx; balls[0].y = ny; balls[0].d = true; }
    } else {
      p.moved = Math.max(p.moved, Math.hypot(e.clientX - p.sx, e.clientY - p.sy));
      if (camMode === "cue" && cam.tilt > 0.5) aim += (e.clientX - p.lx) * 0.0021; // kamera belakang stik: geser horizontal = putar
      else {
        const t = toTable(e.clientX, e.clientY, R), t0 = toTable(p.lx, p.ly, R), c = balls[0];
        const mx = t.x - t0.x, my = t.y - t0.y, ex = t.x - c.x, ey = t.y - c.y, dist = Math.hypot(ex, ey) || 1;
        aim += (mx * (-ey / dist) + my * (ex / dist)) / Math.max(dist, 140);
      }
      p.lx = e.clientX; p.ly = e.clientY;
    }
  }, { passive: false, signal: ac.signal });
  function endPtr(e, cancel) {
    const camPtr = allP.delete(e.pointerId);
    if (gest && (camPtr || !ptrs.has(e.pointerId))) {
      if (gest.type === "pinch") { if (allP.size < 2) { gest = null; for (const [id, q] of ptrs) if (!CTL[q.mode]) ptrs.delete(id); } }
      else if (e.pointerId === gest.id) gest = null;
      notify(true); return;
    }
    const p = ptrs.get(e.pointerId); if (!p) return;
    ptrs.delete(e.pointerId);
    if (p.mode === "edball") {
      if (editDel && p.n !== 0 && p.moved < 10) { balls[p.n] = undefined; sfx.place(); } else sfx.place();
      return;
    }
    if (!canInput()) { power = 0; return; }
    if (p.mode === "power") { if (!cancel && power > 0.05) shoot(power); else power = 0; }
    else if (p.mode === "cue") sfx.place();
    else if (p.mode === "aim" && !cancel) {
      if (p.moved < 8 && performance.now() - p.t0 < 350) {
        const t = toTable(e.clientX, e.clientY, R), c = balls[0];
        aim = Math.atan2(t.y - c.y, t.x - c.x);
      }
    }
  }
  cv.addEventListener("pointerup", (e) => endPtr(e, false), sig);
  cv.addEventListener("pointercancel", (e) => endPtr(e, true), sig);
  cv.addEventListener("wheel", (e) => {
    if (menuOpen) return;
    e.preventDefault(); toFree();
    camT.zoom = clamp(camT.zoom * Math.exp(-e.deltaY * 0.0015), 0.6, 2.5); syncCam(); notify(true);
  }, { passive: false, signal: ac.signal });
  document.addEventListener("contextmenu", (e) => e.preventDefault(), sig);
  document.addEventListener("gesturestart", (e) => e.preventDefault(), sig);

  /* ====== Status untuk UI ====== */
  let lastSig = "";
  function notify(force) {
    if (!hooks.onState) return;
    const solo = rules === "trick" || rules === "time" || rules === "practice" || rules === "editor";
    const s = {
      active: gameActive, rules, solo, canReplay: replays.length > 0 && !menuOpen && !overOpen, replaying: !!rp, paused: rp ? rp.paused : false,
      speed: rp ? rp.speed : 1, ridx: rp ? rp.idx : replays.length - 1, rcount: replays.length,
      rprog: rp ? Math.round(clamp((rp.t - rpT0(rp.rec)) / (rpDur() - rpT0(rp.rec)), 0, 1) * 50) / 50 : 0,
      cam: camMode, tilt: +camT.tilt.toFixed(2), yaw: +camT.yaw.toFixed(2), zoom: +camT.zoom.toFixed(2),
    };
    const sg = JSON.stringify(s);
    if (force || sg !== lastSig) { lastSig = sg; hooks.onState(s); }
  }

  /* ====== Mulai ====== */
  window.addEventListener("resize", layout, sig);
  // HP diputar landscape kiri ↔ kanan: ukuran layar sama sehingga "resize" tidak terpicu, padahal notch pindah sisi.
  // Hitung ulang beberapa kali (WebView memperbarui safe-area agak terlambat) dan pantau perubahan inset.
  let orTs = [];
  const relayout = () => { orTs.forEach(clearTimeout); orTs = [120, 450, 1000].map((ms) => window.setTimeout(layout, ms)); };
  window.addEventListener("orientationchange", relayout, sig);
  try { screen.orientation && screen.orientation.addEventListener("change", relayout, sig); } catch (e) { /* abaikan */ }
  const insWatch = window.setInterval(() => {
    const a = insets(), b = L.ins || {};
    if (Math.abs(a.l - (b.l || 0)) > 0.5 || Math.abs(a.r - (b.r || 0)) > 0.5 || Math.abs(a.t - (b.t || 0)) > 0.5 || Math.abs(a.b - (b.b || 0)) > 0.5) layout();
  }, 700);
  ac.signal.addEventListener("abort", () => { clearInterval(insWatch); orTs.forEach(clearTimeout); });
  window.addEventListener("pagehide", () => { store.addPlay(flushPlay()); store.save(); }, sig);
  neon = false; setGeometry();
  players = [{ nk: "you", cpu: false, group: null, score: 0 }, { nk: "cpu", cpu: true, group: null, score: 0 }];
  rack();
  camMode = settings.cam === "free" ? "top" : settings.cam || "top"; applyCamMode(true);
  layout(); applyCamMode(true); calcCam();
  let last = performance.now(), raf = 0, dead = false, dbgSpeed = 1;
  let recHook = null;
  function frame(now) {
    if (dead) return;
    let dt = (now - last) / 1000; last = now; if (dt > 0.05) dt = 0.05; if (dt < 0) dt = 0;
    for (let i = 0; i < dbgSpeed; i++) update(dt);
    draw();
    // perekam video: salin gambar WebGL tepat setelah digambar (sebelum buffer dibersihkan browser)
    if (recHook) { try { recHook(glc); } catch (e) { /* abaikan */ } }
    notify(); raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  return {
    newGame,
    audio: () => sfx.init(),
    ui: () => sfx.ui(),
    isActive: () => gameActive,
    resign,
    restart: () => newGame(lastMode, lastOpts),
    nextLevel: () => newGame("trick", { level: (trick ? trick.level : 0) + 1 }),
    setUi(menu: boolean, over: boolean) {
      menuOpen = menu; overOpen = over;
      if (menu) { store.addPlay(flushPlay()); store.save(); if (rp) rp.paused = true; }
      notify(true);
    },
    setSettings(s: Settings) {
      const old = { cloth: settings.cloth, wood: settings.wood, na: settings.neonA, nb: settings.neonB, cue: settings.cue, gfx: settings.gfx, venue: settings.venue, crowd: settings.crowdOn, balls: settings.balls };
      Object.assign(settings, s);
      applyVol();
      if (!net && players[0] && !players[0].cpu) players[0].name = myNick();
      if (!s.sound) sfx.roll(0);
      if (old.cloth !== s.cloth || old.wood !== s.wood || old.na !== s.neonA || old.nb !== s.neonB || old.venue !== s.venue) { buildTable(); }
      else if (old.cue !== s.cue) buildTable();
      else if (old.balls !== s.balls) buildAll();
      if (old.gfx !== s.gfx) R3.setQuality(s.gfx || "high");
    },
    getTrick: () => trick,
    /** foto profil di panel HUD (null = inisial) */
    setAvatar(side: number, img: HTMLImageElement | null, frame = "") {
      if (side !== 0 && side !== 1) return;
      avatars[side] = img; avFrame[side] = frame; avVer++;
      if (img && !img.complete) img.onload = () => { avVer++; };
    },
    playerInfo: (i: number) => (players[i] ? { name: pname(players[i]), cpu: !!players[i].cpu, remote: !!players[i].remote, cue: cueIds[i] || settings.cue, diff: cpuDiff, net: net ? net.me : null } : null),
    /** putar rekaman sorotan (membuka meja mode yang sama) */
    playHighlight(r: any, onEnd?: () => void) {
      if (!r || !r.frames || !r.frames.length) return false;
      const m = ["8ball", "9ball", "snooker", "carom"].includes(r.rules) ? r.rules : "practice";
      newGame(m, { vs: "two" });
      if (r.frames[0].length !== NB * STRIDE) return false;
      replays = [r]; menuOpen = false;
      return startReplay(0, onEnd || null);
    },
    /** stik pemain lain berubah (online) */
    setPlayerCue(side: number, id: string) {
      if (side !== 0 && side !== 1 || !net || side === net.me) return;
      if (cueIds[side] === id) return;
      cueIds[side] = id; buildTable();
    },
    cueOf: (side: number) => cueIds[side] || settings.cue,
    /* editor level */
    editorAdd() {
      if (rules !== "editor") return false;
      for (let n = 1; n <= 15; n++) if (!balls[n] || !balls[n].in) { const q = freeSpot(W / 2, H / 2); balls[n] = mkBall(n, q.x, q.y); sfx.place(); return true; }
      return false;
    },
    editorDelete(on: boolean) { editDel = on; },
    editorLayout() {
      const out = { cue: { x: Math.round(balls[0].x), y: Math.round(balls[0].y) }, balls: [] };
      for (let n = 1; n < NB; n++) { const b = balls[n]; if (b && b.in) out.balls.push({ n, x: Math.round(b.x), y: Math.round(b.y) }); }
      editLayout = out; return out;
    },
    /* replay ke video: mulai ulang replay pada kecepatan 1× */
    replayForRecord() {
      if (!rp) startReplay(null); if (!rp) return 0;
      rp.t = rpT0(rp.rec); rp.i0 = 0; rp.ev = 0; rp.paused = true; rp.speed = 1; rp.clip = clipEnd(rp.rec); sinking = []; trails = []; applyReplay(); notify(true);
      return (rp.clip + CUE_PRE) / 0.35; // batas aman (gerak lambat sinematik memperpanjang durasi)
    },
    /** Mode rekam: setiap frame disalin ke kanvas video berukuran tetap. */
    setRecordHook(fn: ((src: HTMLCanvasElement) => void) | null) { recHook = fn; R3.setRecording(!!fn); },
    replayGo() { if (rp) { rp.paused = false; notify(true); } },
    replayClipEnd() { if (rp) { rp.clip = 0; notify(true); } },
    audioStream: () => sfx.stream(),
    /** konteks audio + kanal musik (dipakai pemutar musik di App) */
    musicBus() { const c = sfx.init(); return c ? { ctx: c, out: sfx.music } : null; },
    isNeon: () => neon,
    /* online */
    netMessage, netPeer, netSnapshot: () => netState(), isNet: () => !!net, netSyncState, netApplySync,
    netActive: () => !!net && gameActive,
    appPause() { try { if (sfx.ctx && sfx.ctx.state === "running") sfx.ctx.suspend(); } catch (e) { /* abaikan */ } store.addPlay(flushPlay()); store.save(); },
    appResume() { try { if (sfx.ctx && sfx.ctx.state === "suspended" && settings.sound) sfx.ctx.resume(); } catch (e) { /* abaikan */ } },
    netDetach() { const sp = !!(net && net.me < 0); net = null; if (sp) layout(); },
    /* replay */
    replay: () => startReplay(null),
    replayAt: (i: number) => startReplay(i),
    closeReplay: () => closeReplay(),
    replaySpeed(v: number) { if (rp) { rp.speed = v; notify(true); } },
    replayPause() { if (rp) { if (rp.paused && rp.t >= rp.rec.t) { rp.t = rpT0(rp.rec); rp.i0 = 0; rp.ev = 0; sinking = []; } rp.paused = !rp.paused; notify(true); } },
    replayRestart() { if (rp) { rp.t = rpT0(rp.rec); rp.i0 = 0; rp.ev = 0; rp.paused = false; sinking = []; notify(true); } },
    /* kamera */
    setCamMode, setCam,
    resetCam() { camMode = "top"; applyCamMode(false); notify(true); },
    /** Hook uji (dipakai lewat ?debug): percepat waktu, biarkan AI main kedua sisi, intip state. */
    debug: {
      Sfx, R3,
      speed(k: number) { dbgSpeed = k; },
      hl(o: any) { // uji aturan sorotan: kembalikan jenis sorotan atau null
        const sv = { shot, rules, trick }, H = hooks.onHighlight; let got = null;
        shot = { local: true, scratch: false, cush: new Set(o.cush || []), first: o.first ?? null, potted: o.potted, breakShot: !!o.brk, preGroup: o.g || null, preRem: o.rem ?? 7, jump: !!o.jump, masse: !!o.masse };
        rules = o.rules || "8ball"; hooks.onHighlight = (h) => { got = h.kind; };
        try { checkHighlight({ frames: [1, 2, 3] }, o.foul || null); } finally { shot = sv.shot; rules = sv.rules; trick = sv.trick; hooks.onHighlight = H; }
        return got;
      },
      cam(o: any) { camMode = "free"; Object.assign(camT, o); Object.assign(cam, o); camTouch(); },
      cpuBoth() { players[0].cpu = true; if (state === "aim") { state = "cpuThink"; thinkT = 0; } },
      set(o: any) { if (o.elev != null) elev = o.elev; if (o.spinX != null) spinX = o.spinX; if (o.spinY != null) spinY = o.spinY; if (o.aim != null) aim = o.aim; if (o.turnT != null) turnT = o.turnT; if (o.cx != null) { balls[0].x = o.cx; balls[0].y = o.cy; } if (o.power != null) power = o.power; },
      maxZ: () => Math.max(0, ...Array.from(balls, (b) => (b ? b.z || 0 : 0))),
      shoot(a: number, pw: number) { if (state !== "aim" || !localTurn()) return false; aim = a; power = pw; shoot(pw); return true; },
      snap: () => ({
        state, rules, cur, power: r2(power), over: overOpen, net: net ? net.me : null, netQ: netQ.map((m) => m.t), link: net ? { rx: net.link.rx, seq: net.link.seq, out: net.link.out ? net.link.out.size : 0, peer: net.link.peerId } : null, remoteShot, players: players.map((p) => p.name || p.nk), active: gameActive, on: sn.on, brk: sn.brk, sudden: sn.sudden, timeLeft, modeScore, ballInHand,
        scores: players.map((p) => p.score), groups: players.map((p) => p.group), notice: notice && notice.text, trick: trick && { ...trick },
        balls: balls.map((b) => b && { n: b.n, in: b.in, x: Math.round(b.x), y: Math.round(b.y) }), replays: replays.length, rp: rp ? { t: +rp.t.toFixed(2), clip: rp.clip || 0, len: +rp.rec.t.toFixed(2), pots: rp.rec.ev.filter((e) => e.k === "p").map((e) => +e.t.toFixed(2)) } : false,
        cam: { ...cam }, camMode,
      }),
      force(fn: string) { if (fn === "stopAll") { for (const b of balls) if (b) { b.vx = b.vy = 0; } } if (fn === "clearTable") { for (const b of balls) if (b && b.n) b.in = false; } },
    },
    destroy() {
      dead = true; cancelAnimationFrame(raf); clearTimeout(overTimer); clearTimeout(orT);
      store.addPlay(flushPlay()); store.save();
      ac.abort(); probe.remove(); sfx.close(); R3.dispose(); glc.remove();
    },
  };
}
