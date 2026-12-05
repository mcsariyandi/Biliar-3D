import { CUES, CLOTHS, BALLSETS, itemKey, type ShopKind } from "./themes";
/* Penyimpanan permanen (localStorage): statistik, progres trick shot, turnamen. */

export type ModeRec = { played: number; won: number };
export type HistoryItem = { t: number; mode: string; won: boolean | null; note: string };

export type Profile = {
  v: 1;
  totals: {
    shots: number; pots: number; fouls: number; scratches: number;
    playMs: number; games: number; wins: number; losses: number;
    bestRun: number; // bola terbanyak dalam satu giliran
    snookerHighBreak: number; snookerPoints: number;
  };
  modes: Record<string, ModeRec>;
  trick: Record<string, number>; // id level → bintang (1–3)
  timeBest: number;
  tour: { titles: number; played: number; saved: unknown | null };
  history: HistoryItem[];
  /** progres v12: XP/level, pencapaian (id → waktu), rekor lawan online (nama → menang/kalah) */
  xp: number;
  ach: Record<string, number>;
  online: Record<string, { w: number; l: number; t: number }>;
  /** v13: rating peringkat (Elo), karier, rekor tantangan harian */
  rating: number; ranked: { w: number; l: number };
  career: { stage: number; wins: Record<string, number> };
  daily: Record<string, { shots: number; ms: number }>;
  /** v13.17: koin, item toko yang dimiliki, hadiah login harian, musim peringkat */
  coins: number; owned: string[];
  login: { day: string; streak: number };
  season: string; seasonBest: number; sWL: { w: number; l: number };
  /** v13.21: jumlah kemenangan untuk papan "kemenangan terbanyak": lawan pemain & lawan komputer per tingkat (0 Mudah … 3 Legenda) */
  wins: { pvp: number; c0: number; c1: number; c2: number; c3: number };
};

const KEY = "biliar8.profile.v1";

const blank = (): Profile => ({
  v: 1,
  totals: { shots: 0, pots: 0, fouls: 0, scratches: 0, playMs: 0, games: 0, wins: 0, losses: 0, bestRun: 0, snookerHighBreak: 0, snookerPoints: 0 },
  modes: {}, trick: {}, timeBest: 0, tour: { titles: 0, played: 0, saved: null }, history: [],
  xp: 0, ach: {}, online: {},
  rating: 1000, ranked: { w: 0, l: 0 }, career: { stage: 0, wins: {} }, daily: {},
  coins: 0, owned: [], login: { day: "", streak: 0 }, season: "", seasonBest: 1000, sWL: { w: 0, l: 0 },
  wins: { pvp: 0, c0: 0, c1: 0, c2: 0, c3: 0 },
});

function load(): Profile {
  const d = blank();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null");
    if (raw && raw.v === 1) {
      Object.assign(d.totals, raw.totals || {});
      d.modes = raw.modes || {};
      d.trick = raw.trick || {};
      d.timeBest = Number(raw.timeBest) || 0;
      d.tour = { ...d.tour, ...(raw.tour || {}) };
      d.history = Array.isArray(raw.history) ? raw.history.slice(0, 30) : [];
      d.ach = raw.ach && typeof raw.ach === "object" ? raw.ach : {};
      d.online = raw.online && typeof raw.online === "object" ? raw.online : {};
      d.rating = Number.isFinite(raw.rating) ? raw.rating : 1000;
      d.ranked = raw.ranked && typeof raw.ranked === "object" ? { w: raw.ranked.w || 0, l: raw.ranked.l || 0 } : { w: 0, l: 0 };
      d.career = raw.career && typeof raw.career === "object" ? { stage: raw.career.stage || 0, wins: raw.career.wins || {} } : { stage: 0, wins: {} };
      d.daily = raw.daily && typeof raw.daily === "object" ? raw.daily : {};
      d.owned = Array.isArray(raw.owned) ? raw.owned.filter((x: unknown) => typeof x === "string") : [];
      d.login = raw.login && typeof raw.login === "object" ? { day: String(raw.login.day || ""), streak: Number(raw.login.streak) || 0 } : { day: "", streak: 0 };
      d.season = typeof raw.season === "string" ? raw.season : "";
      d.seasonBest = Number.isFinite(raw.seasonBest) ? raw.seasonBest : d.rating;
      d.sWL = raw.sWL && typeof raw.sWL === "object" ? { w: raw.sWL.w || 0, l: raw.sWL.l || 0 } : { w: 0, l: 0 };
      if (raw.wins && typeof raw.wins === "object") for (const k of ["pvp", "c0", "c1", "c2", "c3"] as const) d.wins[k] = Math.max(0, Math.floor(Number(raw.wins[k]) || 0));
      // pemain lama: kemenangan online yang sudah tercatat ikut dihitung (tingkat komputer belum pernah dicatat → mulai dari 0)
      else d.wins.pvp = Object.values(d.online).reduce((a: number, r: any) => a + (Number(r?.w) || 0), 0);
      // pemain lama mendapat koin awal sesuai progresnya
      d.coins = Number.isFinite(raw.coins) ? Math.max(0, Math.floor(raw.coins)) : Math.min(3000, (raw.totals?.wins || 0) * 30 + Object.keys(d.ach).length * 50 + 200);
      // pemain lama: XP awal dihitung dari statistik yang sudah ada
      d.xp = Number.isFinite(raw.xp) ? raw.xp : d.totals.wins * 100 + d.totals.losses * 30 + d.totals.pots * 5;
    }
  } catch { /* abaikan data rusak */ }
  return d;
}

/** Objek tunggal yang dipakai bersama engine dan UI. */
export const profile: Profile = load();

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch { /* penyimpanan penuh/diblokir */ }
}

export function resetProfile() {
  const b = blank();
  // simpan turnamen yang sedang berjalan? tidak — reset berarti bersih total
  Object.assign(profile, b);
  save();
}

export function addPlay(ms: number) {
  if (ms > 0) profile.totals.playMs += Math.round(ms);
}

export function recordShot(o: { pots: number; foul: boolean; scratch: boolean; run: number; jump?: boolean; masse?: boolean; brk?: number }) {
  const t = profile.totals;
  t.shots++; t.pots += o.pots; if (o.foul) t.fouls++; if (o.scratch) t.scratches++;
  if (o.run > t.bestRun) t.bestRun = o.run;
  addXp(o.pots * 5);
  if (o.pots >= 3 && !o.foul) unlock("multi3");
  if (t.bestRun >= 5) unlock("run5");
  if ((o.brk || 0) >= 30) unlock("break30");
  if (t.pots >= 100) unlock("pots100");
  if (o.jump && o.pots > 0 && !o.foul) unlock("jumpPot");
  if (o.masse && o.pots > 0 && !o.foul) unlock("massePot");
  if (t.shots % 5 === 0) save();
}

/* ====== Level, XP & pencapaian ====== */
/** XP minimum untuk level L (L1 = 0, L2 = 200, L3 = 600, L5 = 2000, L8 = 5600 …) */
export const xpFor = (lv: number) => 100 * lv * (lv - 1);
export function levelInfo(xp = profile.xp) {
  let lv = 1;
  while (xp >= xpFor(lv + 1)) lv++;
  const a = xpFor(lv), b = xpFor(lv + 1);
  return { lv, xp, cur: xp - a, need: b - a, prog: (xp - a) / (b - a) };
}
export const ACHIEVEMENTS = [
  "firstWin", "wins10", "wins50", "hardWin", "onlineWin", "online10", "multi3", "run5",
  "break30", "pots100", "jumpPot", "massePot", "trickAll", "time1500", "champ", "neonWin", "modes4",
] as const;
export type AchId = (typeof ACHIEVEMENTS)[number];
type Listener = (e: { type: "ach"; id: AchId } | { type: "level"; lv: number } | { type: "coins"; n: number }) => void;
let listener: Listener | null = null;
export function onProgress(fn: Listener | null) { listener = fn; }
export function unlock(id: AchId) {
  if (profile.ach[id]) return;
  profile.ach[id] = Date.now();
  addXp(50); addCoins(100, true);
  save();
  listener?.({ type: "ach", id });
}
let winsListener: (() => void) | null = null;
export function onWins(fn: (() => void) | null) { winsListener = fn; }

/* ====== Koin & toko ====== */
export function addCoins(n: number, quiet = false) {
  n = Math.round(n);
  if (!n) return;
  profile.coins = Math.max(0, profile.coins + n);
  save();
  if (!quiet && n > 0) listener?.({ type: "coins", n });
}
export function owns(key: string, price?: number) { return !price || profile.owned.includes(key); }
export function buy(key: string, price: number) {
  if (owns(key, price)) return true;
  if (profile.coins < price) return false;
  profile.coins -= price; profile.owned.push(key); save();
  return true;
}
/** Hadiah login harian: 7 hari berturut-turut, lalu berulang. Kembalikan null bila sudah diambil hari ini. */
export const LOGIN_REWARDS = [50, 75, 100, 150, 200, 250, 500];
export const dayKey = (d = new Date()) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
export function loginStatus() {
  const today = dayKey(), y = new Date(); y.setDate(y.getDate() - 1);
  if (profile.login.day === today) return null;
  const streak = profile.login.day === dayKey(y) ? profile.login.streak % 7 : 0; // hari ke-(streak+1)
  return { day: streak + 1, coins: LOGIN_REWARDS[streak] };
}
export function claimLogin() {
  const st = loginStatus();
  if (!st) return 0;
  profile.login = { day: dayKey(), streak: st.day };
  addCoins(st.coins, true);
  return st.coins;
}

export function addXp(n: number) {
  if (!n) return;
  const before = levelInfo().lv;
  profile.xp = Math.max(0, Math.round(profile.xp + n));
  const after = levelInfo().lv;
  if (after > before) { addCoins(150 * (after - before), true); listener?.({ type: "level", lv: after }); }
}
/** Stik yang perlu dibuka: level minimum atau pencapaian tertentu. */
export const CUE_LOCKS: Record<string, { lv?: number; ach?: AchId }> = {
  ebony: { lv: 3 }, carbon: { lv: 5 }, gold: { lv: 8 }, ice: { ach: "neonWin" },
};
export function cueUnlocked(id: string) {
  if (profile.owned.includes("cue:" + id)) return true;
  const r = CUE_LOCKS[id];
  if (!r) return !priceOf("cue", id);
  if (r.lv && levelInfo().lv < r.lv) return false;
  if (r.ach && !profile.ach[r.ach]) return false;
  return true;
}
/** Item bisa dipakai: gratis, sudah dibeli, atau (stik lama) syarat level/pencapaian terpenuhi. */
export function itemUnlocked(kind: ShopKind, id: string) {
  if (kind === "cue") return cueUnlocked(id);
  return !priceOf(kind, id) || profile.owned.includes(itemKey(kind, id));
}
export function priceOf(kind: ShopKind, id: string) {
  const list: { id: string; price?: number }[] = kind === "cue" ? CUES : kind === "cloth" ? CLOTHS : BALLSETS;
  return list.find((x) => x.id === id)?.price || 0;
}
export function recordOnline(name: string, won: boolean) {
  const k = (name || "?").trim().slice(0, 14) || "?";
  const r = (profile.online[k] ||= { w: 0, l: 0, t: 0 });
  if (won) r.w++; else r.l++;
  r.t = Date.now();
  const keys = Object.keys(profile.online);
  if (keys.length > 30) { keys.sort((a, b) => profile.online[a].t - profile.online[b].t); delete profile.online[keys[0]]; }
  save();
}
export function onlineWins() { return Object.values(profile.online).reduce((s, r) => s + r.w, 0); }

export function recordGame(o: {
  mode: string; won: boolean | null; ms: number; note: string;
  snooker?: { highBreak: number; points: number }; online?: { name: string } | null; cpuDiff?: number | null;
}) {
  const t = profile.totals;
  t.games++; t.playMs += Math.max(0, Math.round(o.ms));
  if (o.won === true) t.wins++; else if (o.won === false) t.losses++;
  const m = (profile.modes[o.mode] ||= { played: 0, won: 0 });
  m.played++; if (o.won) m.won++;
  if (o.snooker) {
    t.snookerHighBreak = Math.max(t.snookerHighBreak, o.snooker.highBreak);
    t.snookerPoints += o.snooker.points;
  }
  profile.history.unshift({ t: Date.now(), mode: o.mode, won: o.won, note: o.note });
  profile.history.length = Math.min(profile.history.length, 30);
  if (o.online) recordOnline(o.online.name, o.won === true);
  if (o.won === true) {
    if (o.online) profile.wins.pvp++;
    else if (o.cpuDiff != null) { const k = (["c0", "c1", "c2", "c3"] as const)[Math.max(0, Math.min(3, Math.round(o.cpuDiff)))]; profile.wins[k]++; }
    winsListener?.();
  }
  addXp(o.won === true ? (o.online ? 150 : 100) : o.won === false ? 30 : 40);
  addCoins(o.won === true ? (o.online ? 80 : 40 + (o.cpuDiff || 0) * 20) : o.won === false ? 15 : 20);
  if (t.wins >= 1) unlock("firstWin");
  if (t.wins >= 10) unlock("wins10");
  if (t.wins >= 50) unlock("wins50");
  if (o.won === true && o.cpuDiff === 2) unlock("hardWin");
  if (o.won === true && o.online) unlock("onlineWin");
  if (onlineWins() >= 10) unlock("online10");
  if (o.won === true && o.mode === "neon") unlock("neonWin");
  if (Object.keys(profile.modes).length >= 4) unlock("modes4");
  save();
}

export function recordTrick(id: string, stars: number, total = 0) {
  const old = profile.trick[id] || 0;
  if (stars > old) { profile.trick[id] = stars; addXp((stars - old) * 20); addCoins((stars - old) * 25); }
  if (total && totalStars() >= total * 3) unlock("trickAll");
  save();
}

export function recordTimeBest(score: number) {
  const isBest = score > profile.timeBest;
  if (isBest) profile.timeBest = score;
  addXp(Math.round(score / 20));
  addCoins(Math.min(150, Math.round(score / 25)));
  if (score >= 1500) unlock("time1500");
  save();
  return isBest;
}

export function totalStars() {
  return Object.values(profile.trick).reduce((s, v) => s + (v || 0), 0);
}

/* ====== Peringkat online (Elo) ====== */
export const TIERS = [
  { id: "bronze", min: 0 }, { id: "silver", min: 950 }, { id: "gold", min: 1100 }, { id: "platinum", min: 1250 }, { id: "diamond", min: 1400 },
];
export const tierOf = (r = profile.rating) => [...TIERS].reverse().find((t) => r >= t.min)!.id;
/** Perbarui rating setelah game peringkat; kembalikan perubahan poin. */
export function rateGame(opp: number, won: boolean) {
  const exp = 1 / (1 + Math.pow(10, (opp - profile.rating) / 400)), k = profile.ranked.w + profile.ranked.l < 10 ? 40 : 28;
  const d = Math.round(k * ((won ? 1 : 0) - exp));
  profile.rating = Math.max(100, profile.rating + d);
  if (won) profile.ranked.w++; else profile.ranked.l++;
  if (won) profile.sWL.w++; else profile.sWL.l++;
  profile.seasonBest = Math.max(profile.seasonBest, profile.rating);
  save();
  return d;
}

/* ====== Musim peringkat (bulanan) ======
   Musim berganti: hadiah koin sesuai tier tertinggi musim lalu, rating ditarik setengah jalan ke 1000. */
export const SEASON_REWARD: Record<string, number> = { bronze: 100, silver: 250, gold: 500, platinum: 900, diamond: 1500 };
export function seasonCheck(cur: string): { reward: number; tier: string; prev: string } | null {
  if (profile.season === cur) return null;
  const prev = profile.season;
  let out: { reward: number; tier: string; prev: string } | null = null;
  if (prev && profile.sWL.w + profile.sWL.l > 0) {
    const tier = tierOf(profile.seasonBest), reward = SEASON_REWARD[tier] || 0;
    addCoins(reward, true);
    profile.rating = Math.round(1000 + (profile.rating - 1000) / 2);
    out = { reward, tier, prev };
  }
  profile.season = cur; profile.sWL = { w: 0, l: 0 }; profile.seasonBest = profile.rating;
  save();
  return out;
}

/* ====== Karier ====== */
export function careerWin(stage: number, id: string) {
  profile.career.wins[id] = (profile.career.wins[id] || 0) + 1;
  if (stage >= profile.career.stage) profile.career.stage = stage + 1;
  addXp(80); addCoins(60);
  save();
}

/* ====== Tantangan harian ====== */
export function recordDaily(key: string, shots: number, ms: number) {
  const o = profile.daily[key];
  const best = !o || shots < o.shots || (shots === o.shots && ms < o.ms);
  if (best) profile.daily[key] = { shots, ms };
  const keys = Object.keys(profile.daily).sort();
  while (keys.length > 60) delete profile.daily[keys.shift()!];
  addXp(30); addCoins(best ? 50 : 20);
  save();
  return best;
}
export const dailyStreak = () => {
  let n = 0; const d = new Date();
  for (;;) {
    const k = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    if (!profile.daily[k]) break; n++; d.setDate(d.getDate() - 1);
  }
  return n;
};

/* ====== Level buatan sendiri (editor) ====== */
const MY_KEY = "biliar3d.mylevels";
export type MyLevel = { code: string; name: string; t: number };
export function myLevels(): MyLevel[] { try { return JSON.parse(localStorage.getItem(MY_KEY) || "[]"); } catch { return []; } }
export function saveMyLevel(code: string, name: string) {
  const l = myLevels().filter((x) => x.code !== code);
  l.unshift({ code, name: name.slice(0, 24), t: Date.now() });
  try { localStorage.setItem(MY_KEY, JSON.stringify(l.slice(0, 40))); } catch { /* abaikan */ }
}
export function removeMyLevel(code: string) {
  try { localStorage.setItem(MY_KEY, JSON.stringify(myLevels().filter((x) => x.code !== code))); } catch { /* abaikan */ }
}
