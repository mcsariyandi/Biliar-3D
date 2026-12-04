/* Turnamen 8-Ball: 8 peserta, sistem gugur (perempat final → semifinal → final).
   Lawan lain disimulasikan dengan peluang berdasarkan level kemampuan. */

export type TPlayer = { name: string; skill: number; you?: boolean };
export type TMatch = { a: number; b: number; w: number | null };
export type TState = {
  players: TPlayer[];
  rounds: TMatch[][];
  round: number;
  status: "active" | "won" | "lost";
};

export const ROUND_KEYS = ["tQF", "tSF", "tFinal"] as const;

const ROSTER: [string, number][] = [
  ["Rizky", 0], ["Sari", 0], ["Bagas", 1], ["Putri", 1], ["Dimas", 1], ["Maya", 2], ["Raka", 2],
];

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
function shuffle<T>(a: T[], rnd: () => number) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/** @param base level komputer dari pengaturan (0–2): menggeser semua lawan */
export function newTournament(youName: string, base = 1, rnd: () => number = Math.random): TState {
  const opp = ROSTER.map(([name, s]) => ({ name, skill: clamp(s + base - 1, 0, 2) }));
  const players: TPlayer[] = [{ name: youName, skill: 1, you: true }, ...shuffle(opp, rnd)];
  const round0: TMatch[] = [];
  for (let i = 0; i < 8; i += 2) round0.push({ a: i, b: i + 1, w: null });
  return { players, rounds: [round0], round: 0, status: "active" };
}

export function yourMatch(t: TState): { round: number; idx: number; opp: number } | null {
  if (t.status !== "active") return null;
  const ms = t.rounds[t.round];
  for (let i = 0; i < ms.length; i++) {
    const m = ms[i];
    if (m.w === null && (m.a === 0 || m.b === 0)) return { round: t.round, idx: i, opp: m.a === 0 ? m.b : m.a };
  }
  return null;
}

function simulate(t: TState, m: TMatch, rnd: () => number) {
  const sa = t.players[m.a].skill, sb = t.players[m.b].skill;
  const p = 1 / (1 + Math.exp(-(sa - sb) * 1.1));
  m.w = rnd() < p ? m.a : m.b;
}

function nextRound(t: TState) {
  const ms = t.rounds[t.round], nxt: TMatch[] = [];
  for (let i = 0; i < ms.length; i += 2) nxt.push({ a: ms[i].w as number, b: ms[i + 1].w as number, w: null });
  t.rounds.push(nxt); t.round++;
}

/** Catat hasil pertandingan kamu; sisanya disimulasikan. Mengembalikan state baru. */
export function report(t0: TState, youWon: boolean, rnd: () => number = Math.random): TState {
  const t: TState = JSON.parse(JSON.stringify(t0));
  const ym = yourMatch(t);
  if (!ym) return t;
  t.rounds[t.round][ym.idx].w = youWon ? 0 : ym.opp;
  for (const m of t.rounds[t.round]) if (m.w === null) simulate(t, m, rnd);
  if (!youWon) {
    t.status = "lost";
    while (t.rounds[t.round].length > 1) { nextRound(t); for (const m of t.rounds[t.round]) simulate(t, m, rnd); }
    return t;
  }
  if (t.rounds[t.round].length === 1) { t.status = "won"; return t; }
  nextRound(t);
  return t;
}

export const champion = (t: TState) => {
  const last = t.rounds[t.rounds.length - 1];
  return last.length === 1 && last[0].w !== null ? last[0].w : null;
};
