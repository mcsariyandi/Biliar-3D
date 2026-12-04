// Generator + solver level Trick Shot.
// Jalankan: node --experimental-strip-types scripts/trick-gen.ts <grup> > hasil.json
// Setiap level dibuat dari "resep" + seed acak, lalu diselesaikan solver (beam search). Hanya layout yang
// terbukti bisa diselesaikan — dengan tembakan yang tetap berhasil walau sedikit meleset — yang diterima.
import { simulate, POCKETS, W, H, R, type Layout, type Cond, type Shot, type State } from "./trick-sim.ts";

type Tools = { spin?: boolean; masse?: boolean; jump?: boolean };
type L3 = { id: string; en: string; ja: string };
type Spec = { id: string; world: number; name: L3; tools: Tools; cond?: Cond; ideal: [number, number]; gen: (r: () => number) => Layout | null };

function rng(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let z = Math.imul(seed ^ (seed >>> 15), 1 | seed); z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z; return ((z ^ (z >>> 14)) >>> 0) / 4294967296; };
}
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const nearPocket = (p: { x: number; y: number }, d = 48) => POCKETS.some((q) => dist(p, q) < d);
const inside = (p: { x: number; y: number }, m = R + 4) => p.x > m && p.x < W - m && p.y > m && p.y < H - m;

/** Titik acak yang tidak menimpa bola lain & tidak terlalu dekat lubang. */
function place(r: () => number, taken: { x: number; y: number }[], box = { x0: 50, x1: W - 50, y0: 40, y1: H - 40 }, gap = 2 * R + 8) {
  for (let k = 0; k < 200; k++) {
    const p = { x: Math.round(box.x0 + r() * (box.x1 - box.x0)), y: Math.round(box.y0 + r() * (box.y1 - box.y0)) };
    if (!nearPocket(p) && inside(p) && taken.every((q) => dist(p, q) > gap)) return p;
  }
  return null;
}
/** Layout dasar: bola putih + n bola sasaran (+ bola penghalang). */
function basic(r: () => number, n: number, extra: (taken: any[], L: Layout) => boolean = () => true, cond?: Cond): Layout | null {
  const taken: { x: number; y: number }[] = [];
  const cue = place(r, taken, { x0: 80, x1: W - 80, y0: 60, y1: H - 60 }); if (!cue) return null; taken.push(cue);
  const balls: Layout["balls"] = [];
  for (let i = 1; i <= n; i++) { const p = place(r, taken); if (!p) return null; taken.push(p); balls.push({ n: i, ...p }); }
  const L: Layout = { cue, balls, cond: cond ? JSON.parse(JSON.stringify(cond)) : undefined };
  return extra(taken, L) ? L : null;
}
/** Tambah bola penghalang (dilarang disentuh) di antara bola putih & sebuah sasaran. */
function blocker(L: Layout, taken: any[], target: number, num: number, t0 = 0.35, t1 = 0.65, off = 6) {
  const b = L.balls.find((q) => q.n === target)!, c = L.cue, r = Math.random;
  const t = t0 + (t1 - t0) * 0.5, dx = b.x - c.x, dy = b.y - c.y, l = Math.hypot(dx, dy);
  if (l < 140) return false;
  const p = { x: Math.round(c.x + dx * t + (-dy / l) * off), y: Math.round(c.y + dy * t + (dx / l) * off) };
  if (!inside(p) || nearPocket(p) || taken.some((q) => dist(p, q) < 2 * R + 4)) return false;
  taken.push(p); L.balls.push({ n: num, ...p }); void r;
  L.cond = { ...(L.cond || {}), avoid: [...((L.cond && L.cond.avoid) || []), num] };
  return true;
}
function zoneAt(L: Layout, taken: any[], r: () => number, rad = 46) {
  const p = place(r, taken, { x0: 70, x1: W - 70, y0: 60, y1: H - 60 }, rad + R);
  if (!p) return false;
  L.cond = { ...(L.cond || {}), zone: { x: p.x, y: p.y, r: rad } };
  return true;
}

/* ---------------- solver ---------------- */
const targetsOf = (st: State, cond: Cond) => st.balls.filter((b) => !(cond.avoid || []).includes(b.n));
function clearPath(st: State, ax: number, ay: number, bx: number, by: number, skip: number, minD: number) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  for (const b of st.balls) {
    if (b.n === skip) continue;
    let t = l2 ? ((b.x - ax) * dx + (b.y - ay) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
    if (Math.hypot(b.x - (ax + dx * t), b.y - (ay + dy * t)) < minD) return false;
  }
  return true;
}
/** Sudut ghost-ball ke setiap lubang untuk setiap sasaran (dipakai juga untuk heuristik mobilitas). */
function ghostAngles(st: State, cond: Cond, checkPath: boolean) {
  const out: number[] = [];
  for (const b of targetsOf(st, cond)) for (const p of POCKETS) {
    const off = R * 0.8, ax = p.x + (p.x < 0 ? off : p.x > W ? -off : 0), ay = p.y + (p.y < 0 ? off : p.y > H ? -off : 0);
    let ux = ax - b.x, uy = ay - b.y; const d2 = Math.hypot(ux, uy); if (d2 < 1) continue; ux /= d2; uy /= d2;
    const gx = b.x - ux * 2 * R, gy = b.y - uy * 2 * R;
    let vx = gx - st.cue.x, vy = gy - st.cue.y; const d1 = Math.hypot(vx, vy); if (d1 < R) continue; vx /= d1; vy /= d1;
    if (vx * ux + vy * uy < 0.15) continue;
    if (checkPath && (!clearPath(st, st.cue.x, st.cue.y, gx, gy, b.n, 2 * R - 0.5) || !clearPath(st, b.x, b.y, ax, ay, b.n, 2 * R - 0.5))) continue;
    out.push(Math.atan2(vy, vx));
  }
  return out;
}
function candidates(st: State, cond: Cond, tools: Tools): Shot[] {
  const ang = new Set<number>();
  for (const a of ghostAngles(st, cond, false)) { ang.add(a); ang.add(a + 0.007); ang.add(a - 0.007); }
  const uni: number[] = []; for (let i = 0; i < 72; i++) uni.push((i / 72) * Math.PI * 2);
  const pw = [0.32, 0.5, 0.68, 0.88];
  const out: Shot[] = [];
  const spins = tools.spin ? [[0, 0], [0, 0.65], [0, -0.65]] : [[0, 0]];
  for (const a of [...ang, ...uni]) for (const p of pw) for (const [sx, sy] of spins) out.push({ a, pw: p, sx, sy, el: 0 });
  if (tools.masse) for (const a of uni) for (const p of [0.45, 0.7]) for (const sx of [-0.9, 0.9]) out.push({ a, pw: p, sx, sy: 0, el: 0.62 });
  if (tools.jump) for (const a of [...ang]) for (const p of [0.6, 0.85]) out.push({ a, pw: p, sx: 0, sy: -0.4, el: 0.55 });
  return out;
}
const inZone = (c: { x: number; y: number }, cond: Cond) => !cond.zone || dist(c, cond.zone) <= cond.zone.r;
function good(res: ReturnType<typeof simulate>) { return !res.scratch && res.cueIn !== false && !res.fouledAvoid && res.valid.length > 0; }
function robust(st: State, s: Shot, cond: Cond, need: number, last: boolean) {
  let ok = 0;
  for (const [da, dp] of [[0.004, 0], [-0.004, 0], [0, 0.035], [0, -0.035]]) {
    const r = simulate(st, { ...s, a: s.a + da, pw: Math.min(1, Math.max(0.05, s.pw + dp)) }, cond);
    if (good(r) && r.valid.length >= need && (!last || inZone(r.cue, cond))) ok++;
  }
  return ok >= 3;
}
type Node = { st: State; shots: Shot[] };
export function solve(L: Layout, tools: Tools, maxDepth: number) {
  const cond = L.cond || {};
  let frontier: Node[] = [{ st: { cue: L.cue, balls: L.balls }, shots: [] }];
  for (let d = 1; d <= maxDepth; d++) {
    const next: { node: Node; score: number }[] = [];
    for (const node of frontier) {
      const tgt = targetsOf(node.st, cond).length;
      const found: { s: Shot; res: any; score: number }[] = [];
      for (const s of candidates(node.st, cond, tools)) {
        const res = simulate(node.st, s, cond);
        if (!good(res)) continue;
        const left = tgt - res.valid.length;
        if (left === 0 && !inZone(res.cue, cond)) continue;
        if (cond.max && d >= cond.max && left > 0) continue;
        const nst = { cue: res.cue, balls: res.balls };
        const mob = left ? ghostAngles(nst, cond, true).length : 0;
        found.push({ s, res, score: res.valid.length * 100 + Math.min(mob, 8) * 6 + (left === 0 ? 1000 : 0) });
      }
      found.sort((a, b) => b.score - a.score);
      let kept = 0;
      for (const f of found) {
        const left = tgt - f.res.valid.length;
        if (!robust(node.st, f.s, cond, f.res.valid.length, left === 0)) continue;
        if (left === 0) return { ideal: d, shots: [...node.shots, f.s] };
        next.push({ node: { st: { cue: f.res.cue, balls: f.res.balls }, shots: [...node.shots, f.s] }, score: f.score });
        if (++kept >= 4) break;
      }
    }
    if (!next.length) return null;
    next.sort((a, b) => b.score - a.score);
    frontier = next.slice(0, 4).map((x) => x.node);
  }
  return null;
}

/* ---------------- resep level ---------------- */
const N = (id: string, en: string, ja: string): L3 => ({ id, en, ja });
const S1: Tools = { spin: true }, S2: Tools = { spin: true, masse: true }, S3: Tools = { spin: true, masse: true, jump: true };
export const SPECS: Spec[] = [
  // ---- Dunia 2: Pantulan & Syarat
  { id: "w2a", world: 2, name: N("Satu Pantulan", "One Bank", "ワンバンク"), tools: S1, cond: { bank: true }, ideal: [1, 2], gen: (r) => basic(r, 1, undefined, { bank: true }) },
  { id: "w2b", world: 2, name: N("Hindari Hitam", "Avoid the Black", "黒を避けて"), tools: S1, ideal: [1, 3], gen: (r) => basic(r, 2, (t, L) => blocker(L, t, 1, 8)) },
  { id: "w2c", world: 2, name: N("Parkir", "Parking", "パーキング"), tools: S1, ideal: [1, 2], gen: (r) => basic(r, 1, (t, L) => zoneAt(L, t, r, 52)) },
  { id: "w2d", world: 2, name: N("Berurutan", "In Order", "順番通り"), tools: S1, cond: { order: true }, ideal: [3, 4], gen: (r) => basic(r, 3, undefined, { order: true }) },
  { id: "w2e", world: 2, name: N("Satu Pukulan", "One Shot", "ワンショット"), tools: S1, cond: { max: 1 }, ideal: [1, 1], gen: (r) => {
    const p = POCKETS[Math.floor(r() * 6)], a = Math.atan2(H / 2 - p.y, W / 2 - p.x) + (r() - 0.5) * 0.7, d = 70 + r() * 90;
    const b1 = { n: 1, x: Math.round(p.x + Math.cos(a) * d), y: Math.round(p.y + Math.sin(a) * d) };
    const b2 = { n: 2, x: Math.round(b1.x + Math.cos(a) * (2 * R + 0.6)), y: Math.round(b1.y + Math.sin(a) * (2 * R + 0.6)) };
    if (!inside(b1) || !inside(b2)) return null;
    const cue = place(r, [b1, b2], { x0: 80, x1: W - 80, y0: 60, y1: H - 60 }, 80); if (!cue) return null;
    return { cue, balls: [b1, b2], cond: { max: 1 } };
  } },
  { id: "w2f", world: 2, name: N("Bank Ganda", "Double Bank", "ダブルバンク"), tools: S1, cond: { bank: true }, ideal: [2, 3], gen: (r) => basic(r, 2, undefined, { bank: true }) },
  { id: "w2g", world: 2, name: N("Ranjau", "Minefield", "地雷原"), tools: S1, ideal: [3, 4], gen: (r) => basic(r, 3, (t, L) => blocker(L, t, 1, 8) && blocker(L, t, 3, 9, 0.3, 0.5, -8)) },
  { id: "w2h", world: 2, name: N("Pantul & Parkir", "Bank & Park", "バンク＆パーク"), tools: S1, cond: { bank: true }, ideal: [1, 2], gen: (r) => basic(r, 1, (t, L) => zoneAt(L, t, r, 80), { bank: true }) },
  { id: "w2i", world: 2, name: N("Hitung Mundur", "Countdown", "カウントダウン"), tools: S1, cond: { order: true }, ideal: [4, 5], gen: (r) => basic(r, 4, undefined, { order: true }) },
  { id: "w2j", world: 2, name: N("Ujian Pantulan", "Bank Exam", "バンク試験"), tools: S1, cond: { bank: true }, ideal: [3, 5], gen: (r) => basic(r, 3, undefined, { bank: true }) },
  // ---- Dunia 3: Spin & Massé
  { id: "w3a", world: 3, name: N("Tarik Balik", "Draw Back", "ドローバック"), tools: S2, ideal: [1, 1], gen: (r) => {
    const L = basic(r, 1); if (!L) return null;
    L.cond = { zone: { x: Math.round(L.cue.x), y: Math.round(L.cue.y), r: 48 } }; return L;
  } },
  { id: "w3b", world: 3, name: N("Ikuti Terus", "Follow Through", "フォロースルー"), tools: S2, ideal: [1, 1], gen: (r) => basic(r, 1, (t, L) => zoneAt(L, t, r, 55)) },
  { id: "w3c", world: 3, name: N("Tikungan", "The Bend", "カーブ"), tools: S2, ideal: [1, 2], gen: (r) => basic(r, 1, (t, L) => blocker(L, t, 1, 8, 0.45, 0.55, 2)) },
  { id: "w3d", world: 3, name: N("Dua Rintangan", "Two Hurdles", "二つの障害"), tools: S2, ideal: [2, 3], gen: (r) => basic(r, 2, (t, L) => blocker(L, t, 1, 8, 0.4, 0.6, 3) && blocker(L, t, 2, 9, 0.4, 0.6, -3)) },
  { id: "w3e", world: 3, name: N("Pagar Hitam", "Black Fence", "黒い柵"), tools: S2, ideal: [3, 4], gen: (r) => basic(r, 3, (t, L) => blocker(L, t, 2, 8, 0.4, 0.6, 4) && blocker(L, t, 3, 9, 0.35, 0.55, -5)) },
  { id: "w3f", world: 3, name: N("Posisi Sempurna", "Perfect Position", "完璧なポジション"), tools: S2, ideal: [2, 3], gen: (r) => basic(r, 2, (t, L) => zoneAt(L, t, r, 48)) },
  { id: "w3g", world: 3, name: N("Urutan Berputar", "Spinning Order", "回転の順番"), tools: S2, cond: { order: true }, ideal: [3, 4], gen: (r) => basic(r, 3, (t, L) => blocker(L, t, 1, 8, 0.4, 0.6, 4), { order: true }) },
  { id: "w3h", world: 3, name: N("Kurva Ganda", "Double Curve", "ダブルカーブ"), tools: S2, ideal: [2, 3], gen: (r) => basic(r, 2, (t, L) => blocker(L, t, 1, 8, 0.45, 0.55, 2) && blocker(L, t, 2, 9, 0.45, 0.55, -2)) },
  { id: "w3i", world: 3, name: N("Labirin", "Labyrinth", "迷路"), tools: S2, ideal: [4, 5], gen: (r) => basic(r, 4, (t, L) => blocker(L, t, 1, 8, 0.4, 0.6, 3) && blocker(L, t, 3, 9, 0.4, 0.6, -3) && blocker(L, t, 4, 10, 0.3, 0.5, 5)) },
  { id: "w3j", world: 3, name: N("Master Spin", "Spin Master", "スピンマスター"), tools: S2, cond: { order: true }, ideal: [4, 5], gen: (r) => basic(r, 4, (t, L) => zoneAt(L, t, r, 52), { order: true }) },
  // ---- Dunia 4: Jump & Ahli
  { id: "w4a", world: 4, name: N("Lompatan Pertama", "First Jump", "初ジャンプ"), tools: S3, ideal: [1, 2], gen: (r) => basic(r, 1, (t, L) => blocker(L, t, 1, 8, 0.2, 0.3, 0)) },
  { id: "w4b", world: 4, name: N("Lompat Pagar", "Fence Hop", "柵越え"), tools: S3, ideal: [2, 3], gen: (r) => basic(r, 2, (t, L) => blocker(L, t, 1, 8, 0.2, 0.3, 0) && blocker(L, t, 2, 9, 0.5, 0.6, 2)) },
  { id: "w4c", world: 4, name: N("Lompat & Lanjut", "Hop & Go", "ジャンプ＆ゴー"), tools: S3, ideal: [2, 3], gen: (r) => basic(r, 2, (t, L) => blocker(L, t, 2, 8, 0.2, 0.3, 0)) },
  { id: "w4d", world: 4, name: N("Tembok Hitam", "Black Wall", "黒い壁"), tools: S3, ideal: [3, 4], gen: (r) => basic(r, 3, (t, L) => blocker(L, t, 1, 8, 0.2, 0.3, 0) && blocker(L, t, 2, 9, 0.4, 0.6, 3) && blocker(L, t, 3, 10, 0.4, 0.6, -3)) },
  { id: "w4e", world: 4, name: N("Akrobat", "Acrobat", "アクロバット"), tools: S3, cond: { order: true }, ideal: [3, 4], gen: (r) => basic(r, 3, (t, L) => blocker(L, t, 1, 8, 0.2, 0.3, 0), { order: true }) },
  { id: "w4f", world: 4, name: N("Banjir Bola", "Ball Flood", "ボールの洪水"), tools: S3, ideal: [4, 5], gen: (r) => basic(r, 5, (t, L) => blocker(L, t, 1, 8, 0.4, 0.6, 3)) },
  { id: "w4g", world: 4, name: N("Pantulan Udara", "Air Bank", "エアバンク"), tools: S3, cond: { bank: true }, ideal: [2, 3], gen: (r) => basic(r, 2, (t, L) => blocker(L, t, 1, 8, 0.4, 0.6, 3), { bank: true }) },
  { id: "w4h", world: 4, name: N("Presisi", "Precision", "精密"), tools: S3, ideal: [3, 4], gen: (r) => basic(r, 3, (t, L) => blocker(L, t, 2, 8, 0.4, 0.6, 3) && zoneAt(L, t, r, 46)) },
  { id: "w4i", world: 4, name: N("Gauntlet Hitam", "Black Gauntlet", "黒のガントレット"), tools: S3, ideal: [4, 6], gen: (r) => basic(r, 5, (t, L) => blocker(L, t, 1, 8, 0.4, 0.6, 3) && blocker(L, t, 3, 9, 0.4, 0.6, -3) && blocker(L, t, 5, 10, 0.3, 0.5, 4)) },
  { id: "w4j", world: 4, name: N("Grand Master", "Grand Master", "グランドマスター"), tools: S3, cond: { order: true }, ideal: [5, 6], gen: (r) => basic(r, 5, (t, L) => blocker(L, t, 1, 8, 0.4, 0.6, 3) && zoneAt(L, t, r, 56), { order: true }) },
];

/* ---------------- tantangan harian: resep acak campuran ---------------- */
export function dailySpecs(count: number): Spec[] {
  const out: Spec[] = [];
  for (let i = 0; i < count; i++) {
    const k = i % 6, n = 3 + (i % 3);
    const id = "d" + String(i + 1).padStart(2, "0"), nm = N("Harian", "Daily", "デイリー");
    if (k === 0) out.push({ id, world: 0, name: nm, tools: S1, ideal: [2, 5], gen: (r) => basic(r, n) });
    else if (k === 1) out.push({ id, world: 0, name: nm, tools: S1, cond: { order: true }, ideal: [3, 5], gen: (r) => basic(r, n, undefined, { order: true }) });
    else if (k === 2) out.push({ id, world: 0, name: nm, tools: S1, ideal: [2, 5], gen: (r) => basic(r, n, (t, L) => blocker(L, t, 1, 8, 0.4, 0.6, 4)) });
    else if (k === 3) out.push({ id, world: 0, name: nm, tools: S1, cond: { bank: true }, ideal: [2, 4], gen: (r) => basic(r, 2, undefined, { bank: true }) });
    else if (k === 4) out.push({ id, world: 0, name: nm, tools: S1, ideal: [2, 5], gen: (r) => basic(r, n, (t, L) => zoneAt(L, t, r, 60)) });
    else out.push({ id, world: 0, name: nm, tools: S2, ideal: [2, 5], gen: (r) => basic(r, n, (t, L) => blocker(L, t, 2, 8, 0.4, 0.6, 3)) });
  }
  return out;
}

/* ---------------- main ---------------- */
const isMain = process.argv[1] && process.argv[1].endsWith("trick-gen.ts");
if (isMain) {
  const group = process.argv[2] || "all";
  const specs = group === "daily" ? dailySpecs(Number(process.argv[3] || 42)) : SPECS.filter((s) => group === "all" || s.id.startsWith(group) || String(s.world) === group);
  const out: any[] = [];
  for (const sp of specs) {
    let done = false;
    for (let seed = 1; seed <= 60 && !done; seed++) {
      const L = sp.gen(rng(seed * 7919 + sp.id.charCodeAt(1) * 131 + sp.id.charCodeAt(2) * 17 + (sp.id.charCodeAt(0) === 100 ? Number(sp.id.slice(1)) * 104729 : 0)));
      if (!L) continue;
      const t0 = Date.now();
      const sol = solve(L, sp.tools, sp.ideal[1]);
      if (sol && sol.ideal >= sp.ideal[0]) {
        out.push(group === "daily" ? { cue: L.cue, balls: L.balls, cond: L.cond || {}, ideal: sol.ideal, tools: sp.tools } : { id: sp.id, world: sp.world, name: sp.name, tools: sp.tools, cue: L.cue, balls: L.balls, cond: L.cond || {}, ideal: sol.ideal });
        console.error(`✓ ${sp.id} seed ${seed} ideal ${sol.ideal} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
        done = true;
      } else console.error(`  ${sp.id} seed ${seed}: ${sol ? "terlalu mudah (" + sol.ideal + ")" : "tidak terpecahkan"} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    }
    if (!done) console.error(`✗ ${sp.id} GAGAL`);
  }
  console.log(JSON.stringify(out));
}
