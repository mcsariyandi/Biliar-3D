// Simulator tembakan untuk solver Trick Shot (meniru doShot di engine.ts persis).
import { stepPhysics, allStopped, poolPockets, makeBall, shotSpeed } from "../src/game/physics.ts";

export const W = 920, H = 460, R = 12.5;
export const POCKETS = poolPockets(W, H);
export type Cond = { avoid?: number[]; zone?: { x: number; y: number; r: number }; bank?: boolean; order?: boolean; max?: number };
export type Layout = { cue: { x: number; y: number }; balls: { n: number; x: number; y: number }[]; cond?: Cond };
export type Shot = { a: number; pw: number; sx: number; sy: number; el: number };
export type State = { cue: { x: number; y: number }; balls: { n: number; x: number; y: number }[] };

const cfg = { W, H, R, pockets: POCKETS };

/** Hasil satu tembakan: posisi akhir, bola masuk (sah/tidak), sentuhan bola terlarang. */
export function simulate(st: State, s: Shot, cond: Cond = {}) {
  const balls: any[] = [makeBall(0, st.cue.x, st.cue.y)];
  for (const b of st.balls) balls.push(makeBall(b.n, b.x, b.y));
  const c = balls[0], v = shotSpeed(s.pw), se = Math.sin(s.el), vh = v * (1 - 0.35 * se);
  const dx = Math.cos(s.a), dy = Math.sin(s.a), m = 1 + (s.sy > 0 ? 0.5 : 2.5) * s.sy;
  c.vx = dx * vh; c.vy = dy * vh;
  c.wx = (-dy * v / R) * m; c.wy = (dx * v / R) * m; c.wz = (-s.sx * 1.3 * v) / R;
  if (s.el > 0.05 && s.sx) { const ws = (-s.sx * se * v / R) * 1.6; c.wx += dx * ws; c.wy += dy * ws; }
  if (s.el >= 0.33 && s.sy <= 0.2) { c.vz = v * se * (0.42 + 0.25 * Math.max(0, -s.sy)); c.z = 0.01; }
  const potted: number[] = [], cush = new Set<number>(), touched = new Set<number>();
  let first: number | null = null, scratch = false;
  const ev = {
    ball(a: any, b: any) { if (a.n === 0 && first === null) first = b.n; touched.add(a.n); touched.add(b.n); },
    cushion(b: any) { cush.add(b.n); },
    pot(b: any) { b.in = false; b.vx = b.vy = 0; if (b.n === 0) scratch = true; else potted.push(b.n); },
  };
  // cushion() di physics hanya dipanggil untuk benturan > 40; untuk syarat "bank" itu cukup
  const dt = 1 / 60;
  let t = 0, still = 0;
  while (t < 30) {
    stepPhysics(balls, dt, cfg, ev); t += dt;
    if (allStopped(balls)) { still += dt; if (still > 0.35) break; } else still = 0;
  }
  const avoid = cond.avoid || [];
  const fouledAvoid = avoid.some((n) => touched.has(n) || potted.includes(n));
  const targetsBefore = st.balls.filter((b) => !avoid.includes(b.n)).map((b) => b.n).sort((a, b) => a - b);
  let valid = potted.filter((n) => !avoid.includes(n));
  const invalid: number[] = [];
  if (cond.bank) for (const n of valid.slice()) if (!cush.has(n)) { invalid.push(n); valid = valid.filter((k) => k !== n); }
  if (cond.order) {
    // bola harus masuk berurutan: hanya bola terkecil yang tersisa (lalu berikutnya, dst.) yang sah
    const ok: number[] = []; let rest = targetsBefore.slice();
    for (const n of valid.slice().sort((a, b) => a - b)) { if (n === rest[0]) { ok.push(n); rest = rest.slice(1); } else invalid.push(n); }
    valid = ok;
  }
  const remaining = balls.filter((b) => b.n !== 0 && b.in).map((b) => ({ n: b.n, x: b.x, y: b.y }));
  for (const n of invalid) { const o = st.balls.find((b) => b.n === n)!; remaining.push({ n, x: o.x, y: o.y }); } // dikembalikan ke posisi awal
  return { cue: { x: c.x, y: c.y }, cueIn: c.in, balls: remaining, valid, invalid, fouledAvoid, scratch, first };
}
