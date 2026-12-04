/* Snooker: tata letak meja + aturan & sistem skor resmi (versi ringkas yang dapat dimainkan).
   ID bola: 0 = putih, 1–15 = merah, 16 kuning(2), 17 hijau(3), 18 cokelat(4), 19 biru(5), 20 pink(6), 21 hitam(7). */

export const COLOUR_IDS = [16, 17, 18, 19, 20, 21] as const;
export const VALUE: Record<number, number> = { 16: 2, 17: 3, 18: 4, 19: 5, 20: 6, 21: 7 };
for (let i = 1; i <= 15; i++) VALUE[i] = 1;

export const isRed = (n: number) => n >= 1 && n <= 15;
export const isColour = (n: number) => n >= 16 && n <= 21;

/** "Bola on": merah, warna apa saja (setelah merah), atau satu warna tertentu (fase urutan). */
export type On = "red" | "colour" | number;

export type Pt = { x: number; y: number };
export type Layout = { baulkX: number; dR: number; spots: Record<number, Pt>; reds: Pt[]; cue: Pt };

/** Meja snooker 12 kaki berskala ke W×H (rasio 2:1, sama dengan meja pool di game ini). */
export function layout(W: number, H: number, R: number): Layout {
  const baulkX = W * 0.2, dR = W * 0.0815, cy = H / 2;
  const spots: Record<number, Pt> = {
    16: { x: baulkX, y: cy + dR }, // kuning (kanan D bila dilihat dari ujung baulk)
    17: { x: baulkX, y: cy - dR }, // hijau
    18: { x: baulkX, y: cy }, // cokelat
    19: { x: W / 2, y: cy }, // biru
    20: { x: W * 0.75, y: cy }, // pink: tengah antara biru dan bantalan atas
    21: { x: W - W * 0.0908, y: cy }, // hitam
  };
  const reds: Pt[] = [];
  const dx = 2 * R * 0.866 + 0.35, dy = 2 * R + 0.35, ax = spots[20].x + 2 * R + 0.35;
  for (let i = 0; i < 5; i++) for (let j = 0; j <= i; j++) reds.push({ x: ax + i * dx, y: cy + (j - i / 2) * dy });
  return { baulkX, dR, spots, reds, cue: { x: baulkX - dR * 0.55, y: cy + dR * 0.2 } };
}

/** Bola putih harus berada di dalam "D". */
export function inD(L: Layout, x: number, y: number, H: number, R: number) {
  return x <= L.baulkX && Math.hypot(x - L.baulkX, y - H / 2) <= L.dR - 0.5 && x >= R;
}

/** Tempat menaruh ulang warna: titik aslinya → titik kosong bernilai tertinggi → terdekat ke arah bantalan atas. */
export function findRespot(
  id: number, balls: any[], L: Layout, W: number, H: number, R: number
): Pt {
  const free = (x: number, y: number) => {
    if (x < R || x > W - R || y < R || y > H - R) return false;
    for (const b of balls) if (b && b.in && b.n !== id && Math.hypot(b.x - x, b.y - y) < 2 * R - 0.001) return false;
    return true;
  };
  const own = L.spots[id];
  if (free(own.x, own.y)) return { ...own };
  for (let c = 21; c >= 16; c--) if (free(L.spots[c].x, L.spots[c].y)) return { ...L.spots[c] };
  for (let x = own.x; x <= W - R; x += 0.5) if (free(x, own.y)) return { x, y: own.y };
  for (let x = own.x; x >= R; x -= 0.5) if (free(x, own.y)) return { x, y: own.y };
  return { ...own };
}

export type SnShot = { first: number | null; potted: number[] };
export type SnFoulReason = "noHit" | "wrongFirst" | "wrongPot" | "inOff";
export type SnResult = {
  foul: boolean;
  foulPts: number; // poin untuk lawan
  pts: number; // poin sah untuk penembak
  reason: SnFoulReason | null;
  cueOff: boolean;
  keep: boolean; // penembak lanjut
  respot: number[]; // warna yang ditaruh kembali
  nextOn: On; // bola on untuk tembakan berikutnya
  over: boolean; // frame selesai (hitam terakhir)
  redsPotted: number;
};

/** Bola on di awal giliran baru. */
export function startOn(redsLeft: number): On {
  return redsLeft > 0 ? "red" : 16;
}

/**
 * Menilai satu tembakan.
 * @param on        bola on sebelum tembakan
 * @param shot      kontak pertama bola putih & semua bola yang masuk (termasuk 0 = putih)
 * @param redsLeft  jumlah merah di meja SEBELUM tembakan
 */
export function evaluate(on: On, shot: SnShot, redsLeft: number): SnResult {
  const potted = shot.potted;
  const reds = potted.filter(isRed), cols = potted.filter(isColour), cue = potted.includes(0);
  const first = shot.first, fv = first == null ? 0 : VALUE[first];
  let foul = false, value = 0, reason: SnFoulReason | null = null;
  const bump = (v: number, r: SnFoulReason) => { foul = true; value = Math.max(value, v); reason = reason ?? r; };
  const onVal = on === "red" ? 1 : typeof on === "number" ? VALUE[on] : 0;

  // 1) kontak pertama
  if (first == null) bump(onVal, "noHit");
  else if (on === "red" && !isRed(first)) bump(fv, "wrongFirst");
  else if (on === "colour" && !isColour(first)) bump(1, "wrongFirst");
  else if (typeof on === "number" && first !== on) bump(Math.max(onVal, fv), "wrongFirst");

  // 2) bola yang masuk
  if (cue) bump(onVal, "inOff");
  if (on === "red") {
    if (cols.length) bump(Math.max(...cols.map((c) => VALUE[c])), "wrongPot");
  } else if (on === "colour") {
    if (reds.length) bump(1, "wrongPot");
    const bad = cols.filter((c) => c !== first);
    if (bad.length) bump(Math.max(...bad.map((c) => VALUE[c]), first && isColour(first) ? VALUE[first] : 0), "wrongPot");
    else if (cols.length > 1) bump(Math.max(...cols.map((c) => VALUE[c])), "wrongPot");
  } else {
    if (reds.length) bump(1, "wrongPot");
    const bad = cols.filter((c) => c !== on);
    if (bad.length) bump(Math.max(...bad.map((c) => VALUE[c]), onVal), "wrongPot");
    else if (cols.length > 1) bump(onVal, "wrongPot");
  }

  const redsAfter = redsLeft - reds.length;
  const finalBlack = on === 21;
  const res: SnResult = {
    foul, foulPts: foul ? Math.max(4, value) : 0, pts: 0, reason, cueOff: cue, keep: false,
    respot: [], nextOn: startOn(redsAfter), over: false, redsPotted: reds.length,
  };

  if (foul) {
    res.respot = cols.slice().sort((a, b) => b - a); // warna yang masuk karena foul selalu ditaruh kembali
    res.nextOn = redsAfter > 0 ? "red" : typeof on === "number" ? on : 16;
    res.over = finalBlack;
    return res;
  }

  if (on === "red") {
    if (reds.length > 0) { res.pts = reds.length; res.keep = true; res.nextOn = "colour"; }
    else res.nextOn = redsAfter > 0 ? "red" : 16;
  } else if (on === "colour") {
    if (cols.length === 1) {
      res.pts = VALUE[cols[0]]; res.keep = true; res.respot = [cols[0]];
      res.nextOn = redsAfter > 0 ? "red" : 16;
    } else res.nextOn = redsAfter > 0 ? "red" : 16;
  } else {
    if (cols.length === 1) {
      res.pts = VALUE[on]; res.keep = true; res.nextOn = on === 21 ? 21 : on + 1; res.over = finalBlack;
    } else res.nextOn = on;
  }
  return res;
}

/** Poin maksimum yang masih tersedia di meja (untuk menentukan frame sudah "mati"). */
export function pointsAvailable(redsLeft: number, coloursOnTable: number[], on: On): number {
  const colSum = coloursOnTable.reduce((s, c) => s + VALUE[c], 0);
  if (redsLeft > 0) return redsLeft * 8 + colSum + (on === "colour" ? 7 : 0);
  if (on === "colour") return 7 + colSum;
  return colSum;
}
