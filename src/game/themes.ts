/* Tema meja (kain & rel kayu) dan stik. Dipakai engine (menggambar) dan menu (pratinjau CSS). */

export type Rarity = "common" | "rare" | "epic" | "legendary";
export type ClothPattern = "royal" | "galaxy" | "camo" | "ocean" | "lava" | "carbon" | "sakura";
export type Cloth = { id: string; h: number; s: number; l?: number; pattern?: ClothPattern; price?: number; rarity?: Rarity };
export type Wood = { id: string; stops: [string, string, string, string, string] };
export type CueSkin = {
  id: string;
  tip: string; ferrule: string;
  shaft: [string, string]; butt: [string, string];
  accent?: string; glow?: string;
  /** kayu forearm, warna "points" (sisipan runcing), lilitan pegangan, cincin hias */
  fore?: string; points?: string; wrap?: string; ring?: string;
  /** motif di forearm & pangkal, efek animasi/partikel, harga koin */
  pattern?: CuePattern; patCol?: string; fx?: CueFx; fxCol?: string[];
  rarity?: Rarity; price?: number;
};
export type CuePattern = "stars" | "flames" | "camo" | "lightning" | "scales" | "waves" | "stripes" | "petals" | "hex" | "marble" | "rainbow" | "nebula";
export type CueFx = "pulse" | "rainbow" | "fire" | "electric" | "galaxy" | "frost" | "sparkle" | "smoke" | "petals";

export const CLOTHS: Cloth[] = [
  { id: "green", h: 147, s: 72 },
  { id: "blue", h: 212, s: 66 },
  { id: "red", h: 356, s: 58 },
  { id: "teal", h: 176, s: 60 },
  { id: "purple", h: 268, s: 44 },
  { id: "grey", h: 205, s: 7 },
  { id: "navy", h: 226, s: 52, l: 21, price: 300, rarity: "common" },
  { id: "pink", h: 332, s: 46, price: 300, rarity: "common" },
  { id: "orange", h: 22, s: 62, l: 29, price: 300, rarity: "common" },
  { id: "black", h: 220, s: 8, l: 12, price: 600, rarity: "rare" },
  { id: "camo", h: 95, s: 30, l: 24, pattern: "camo", price: 800, rarity: "rare" },
  { id: "carbon", h: 215, s: 6, l: 17, pattern: "carbon", price: 900, rarity: "rare" },
  { id: "sakura", h: 338, s: 40, l: 30, pattern: "sakura", price: 1300, rarity: "epic" },
  { id: "royal", h: 228, s: 55, l: 22, pattern: "royal", price: 1400, rarity: "epic" },
  { id: "ocean", h: 192, s: 62, l: 26, pattern: "ocean", price: 1500, rarity: "epic" },
  { id: "galaxy", h: 262, s: 45, l: 14, pattern: "galaxy", price: 2500, rarity: "legendary" },
  { id: "lava", h: 12, s: 30, l: 10, pattern: "lava", price: 2600, rarity: "legendary" },
];

export const WOODS: Wood[] = [
  { id: "mahogany", stops: ["#9a653b", "#82502a", "#693c1e", "#4f2b14", "#38200e"] },
  { id: "ebony", stops: ["#55555b", "#3d3d43", "#2b2b30", "#1d1d21", "#111113"] },
  { id: "maple", stops: ["#dcb87f", "#c89f64", "#ad8349", "#8c6536", "#6e4b25"] },
  { id: "walnut", stops: ["#7a5540", "#654432", "#4f3426", "#3b261b", "#291a12"] },
  { id: "cherry", stops: ["#b24c32", "#963b25", "#782d1b", "#5b2114", "#3e150c"] },
];

export const CUES: CueSkin[] = [
  { id: "classic", tip: "#8ecbff", ferrule: "#f3f0e6", shaft: ["#f2dcaa", "#d9b072"], butt: ["#2b1a10", "#140b06"], fore: "#7a3e1d", points: "#15100c", wrap: "#1d1c1f", ring: "#efe6d0" },
  { id: "ebony", tip: "#8ecbff", ferrule: "#e8e2d0", shaft: ["#7a6650", "#4a3b2c"], butt: ["#0e0e10", "#050506"], accent: "#d4af37", fore: "#1a1512", points: "#d4af37", wrap: "#2c1d12", ring: "#d4af37", rarity: "rare", price: 500 },
  { id: "maple", tip: "#8ecbff", ferrule: "#ffffff", shaft: ["#f7e6bb", "#e2bf7d"], butt: ["#8a5428", "#4f2e12"], accent: "#c0392b", fore: "#efd9a8", points: "#8c2a1c", wrap: "#d9d2c3", ring: "#1a1a1a" },
  { id: "carbon", tip: "#8ecbff", ferrule: "#cfd3da", shaft: ["#3d4048", "#22242a"], butt: ["#17181c", "#08090b"], accent: "#ff3b3b", fore: "#1e2026", points: "#ff3b3b", wrap: "#0d0e11", ring: "#c9ccd2", pattern: "hex", patCol: "#2c2f36", rarity: "rare", price: 700 },
  { id: "gold", tip: "#8ecbff", ferrule: "#fff6d6", shaft: ["#ffe08a", "#d4a017"], butt: ["#5c3c00", "#2e1d00"], accent: "#fff2b8", fore: "#3a2a08", points: "#ffe08a", wrap: "#141008", ring: "#fff2b8", fx: "sparkle", fxCol: ["#fff2b8", "#ffd34d"], rarity: "epic", price: 1500 },
  { id: "ice", tip: "#bff6ff", ferrule: "#eaffff", shaft: ["#8af3ff", "#1db6d6"], butt: ["#0c2038", "#050b16"], accent: "#31e6ff", glow: "#31e6ff", fore: "#0f2d4a", points: "#31e6ff", wrap: "#08131f", ring: "#bff6ff", fx: "frost", fxCol: ["#bff6ff", "#7fe3ff"], rarity: "epic", price: 1200 },
  // ---- toko (v13.17) ----
  { id: "rosewood", tip: "#8ecbff", ferrule: "#f5f1e6", shaft: ["#f1d7a6", "#d7a868"], butt: ["#5a1f14", "#2e0d07"], fore: "#7c2a18", points: "#f3ead5", wrap: "#24140e", ring: "#f3ead5", pattern: "marble", patCol: "#a04a2e", rarity: "common", price: 300 },
  { id: "camo", tip: "#8ecbff", ferrule: "#e9e5d4", shaft: ["#e4d2a2", "#c2a36a"], butt: ["#3c4426", "#1f2412"], fore: "#4a5530", points: "#1f2412", wrap: "#222616", ring: "#b8ad7e", pattern: "camo", patCol: "#6b7342", rarity: "common", price: 400 },
  { id: "tiger", tip: "#8ecbff", ferrule: "#fff3dd", shaft: ["#f6deac", "#e0b26a"], butt: ["#e07b12", "#a24d06"], fore: "#f08c1c", points: "#111", wrap: "#141210", ring: "#fff3dd", pattern: "stripes", patCol: "#121010", rarity: "rare", price: 800 },
  { id: "ocean", tip: "#bfefff", ferrule: "#eefcff", shaft: ["#d7f4ff", "#7fc7e8"], butt: ["#0b4f7a", "#042640"], fore: "#0d6aa1", points: "#c8f4ff", wrap: "#06263a", ring: "#c8f4ff", accent: "#3fd0ff", glow: "#3fd0ff", pattern: "waves", patCol: "#7fe1ff", fx: "pulse", fxCol: ["#3fd0ff"], rarity: "rare", price: 900 },
  { id: "jade", tip: "#8ecbff", ferrule: "#f6f3e4", shaft: ["#d9f0d2", "#8fc58a"], butt: ["#0f5a3a", "#06301e"], fore: "#1d7a51", points: "#e6c45a", wrap: "#0b2a1b", ring: "#e6c45a", accent: "#4dffa3", glow: "#4dffa3", pattern: "marble", patCol: "#bff2cf", fx: "pulse", fxCol: ["#4dffa3"], rarity: "rare", price: 900 },
  { id: "sakura", tip: "#ffd1e3", ferrule: "#fff4f8", shaft: ["#ffe6ef", "#f5b8cf"], butt: ["#f28db4", "#b74a78"], fore: "#ffc2d8", points: "#fff4f8", wrap: "#5a2340", ring: "#fff4f8", pattern: "petals", patCol: "#ffffff", fx: "petals", fxCol: ["#ffc2db", "#ff8fbf", "#ffffff"], rarity: "epic", price: 1400 },
  { id: "royal", tip: "#8ecbff", ferrule: "#ffffff", shaft: ["#fbf6ea", "#e8dcc0"], butt: ["#f7f3ea", "#d9cfb6"], fore: "#ffffff", points: "#d4af37", wrap: "#1a1712", ring: "#d4af37", accent: "#ffe9a3", pattern: "scales", patCol: "#d4af37", fx: "sparkle", fxCol: ["#ffe9a3", "#fff8dc"], rarity: "epic", price: 1500 },
  { id: "inferno", tip: "#ffb27a", ferrule: "#ffe3c7", shaft: ["#3a1a12", "#1d0a06"], butt: ["#160604", "#060101"], fore: "#1d0805", points: "#ff5a1f", wrap: "#0c0302", ring: "#ff8a3d", accent: "#ff6a1f", glow: "#ff5a1f", pattern: "flames", patCol: "#ff7a1f", fx: "fire", fxCol: ["#ffe27a", "#ff8a1f", "#ff3b0f"], rarity: "epic", price: 1800 },
  { id: "thunder", tip: "#cfe6ff", ferrule: "#e8f2ff", shaft: ["#2a3550", "#141a2a"], butt: ["#0b1020", "#03050b"], fore: "#111a33", points: "#7ab8ff", wrap: "#070a14", ring: "#9fd0ff", accent: "#6fb6ff", glow: "#6fb6ff", pattern: "lightning", patCol: "#bfe0ff", fx: "electric", fxCol: ["#e8f4ff", "#7ab8ff", "#4d7cff"], rarity: "epic", price: 1800 },
  { id: "galaxy", tip: "#e0c8ff", ferrule: "#f2e9ff", shaft: ["#2a1748", "#120826"], butt: ["#0d0620", "#040109"], fore: "#1a0d38", points: "#c79bff", wrap: "#06030f", ring: "#d9c2ff", accent: "#b77bff", glow: "#9d6bff", pattern: "nebula", patCol: "#ff7ad9", fx: "galaxy", fxCol: ["#ffffff", "#d9b8ff", "#8fd1ff"], rarity: "legendary", price: 3000 },
  { id: "rainbow", tip: "#ffffff", ferrule: "#ffffff", shaft: ["#fdfdfd", "#e6e6ef"], butt: ["#1b1b24", "#0a0a10"], fore: "#14141c", points: "#ffffff", wrap: "#0b0b10", ring: "#ffffff", accent: "#ff6ad5", glow: "#ffffff", pattern: "rainbow", fx: "rainbow", fxCol: ["#ff4d4d", "#ffb84d", "#fff04d", "#5dff6a", "#4dc3ff", "#a34dff"], rarity: "legendary", price: 3000 },
  { id: "dragon", tip: "#ffd27a", ferrule: "#fff0c8", shaft: ["#f3d7a1", "#c79a52"], butt: ["#7a0d0d", "#3a0303"], fore: "#8f1010", points: "#ffcc4d", wrap: "#1a0404", ring: "#ffcc4d", accent: "#ffb020", glow: "#ff9a1f", pattern: "scales", patCol: "#ffcc4d", fx: "fire", fxCol: ["#fff2a8", "#ffcc4d", "#ff8a1f"], rarity: "legendary", price: 3200 },
  { id: "phantom", tip: "#c9a8ff", ferrule: "#d8d0e8", shaft: ["#2a2433", "#141019"], butt: ["#08060c", "#020103"], fore: "#0e0a14", points: "#8a4dff", wrap: "#040306", ring: "#a77bff", accent: "#8a4dff", glow: "#8a4dff", pattern: "hex", patCol: "#8a4dff", fx: "smoke", fxCol: ["#8a4dff", "#3b1d6b"], rarity: "legendary", price: 3200 },
];

/** Set bola (warna bola 1–7; bola 8 tetap gelap). Hanya untuk meja pool (8-Ball, 9-Ball, dst.). */
export type BallSet = { id: string; cols: [number, number, number][]; price?: number; rarity?: Rarity };
export const BALLSETS: BallSet[] = [
  { id: "classic", cols: [[244, 194, 13], [31, 79, 216], [216, 38, 47], [107, 47, 166], [242, 122, 15], [27, 138, 61], [122, 29, 29], [21, 21, 21]] },
  { id: "pastel", cols: [[250, 219, 120], [132, 176, 245], [242, 132, 140], [184, 150, 230], [250, 176, 120], [120, 212, 160], [196, 128, 118], [40, 40, 48]], price: 800, rarity: "rare" },
  { id: "candy", cols: [[255, 214, 0], [0, 170, 255], [255, 40, 120], [170, 60, 255], [255, 120, 0], [0, 210, 120], [255, 90, 170], [24, 18, 30]], price: 900, rarity: "rare" },
  { id: "midnight", cols: [[196, 156, 30], [20, 48, 140], [150, 20, 36], [70, 26, 116], [176, 82, 14], [16, 92, 50], [86, 22, 22], [10, 10, 12]], price: 900, rarity: "rare" },
  { id: "jewel", cols: [[255, 196, 40], [16, 110, 255], [230, 16, 64], [148, 50, 230], [255, 106, 30], [0, 176, 110], [176, 24, 60], [14, 12, 18]], price: 1500, rarity: "epic" },
  { id: "gold", cols: [[236, 192, 72], [66, 98, 170], [190, 64, 58], [124, 84, 150], [214, 138, 56], [70, 140, 96], [138, 70, 42], [26, 22, 14]], price: 2200, rarity: "legendary" },
];
export const ballSetById = (id?: string) => BALLSETS.find((b) => b.id === id) || BALLSETS[0];

export const RARITY_COL: Record<Rarity, string> = { common: "#b9c2bc", rare: "#4da3ff", epic: "#c06bff", legendary: "#ffb627" };
export const FX_ICON: Record<CueFx, string> = { pulse: "💫", rainbow: "🌈", fire: "🔥", electric: "⚡", galaxy: "🌌", frost: "❄️", sparkle: "✨", smoke: "🟣", petals: "🌸" };

export const clothById = (id: string) => CLOTHS.find((c) => c.id === id) || CLOTHS[0];
export const woodById = (id: string) => WOODS.find((c) => c.id === id) || WOODS[0];
export const cueById = (id: string) => CUES.find((c) => c.id === id) || CUES[0];

/** Palet kain turunan dari satu warna dasar (HSL). */
export function clothPalette(c: Cloth) {
  const dl = (c.l ?? 27) - 27;
  const f = (l: number, ds = 0) => `hsl(${c.h} ${Math.max(0, Math.min(100, c.s + ds))}% ${Math.max(4, l + dl)}%)`;
  return {
    base: f(27), hi: f(43, -8), mid: f(34, -3), dark: f(20, 4), lit: f(44, -6),
    bed: f(11, 4),
    cush: [f(37), f(28), f(20), f(11)] as [string, string, string, string],
    swatch: c.pattern === "galaxy" ? `radial-gradient(circle at 30% 30%, #ff7ad955, transparent 45%), radial-gradient(circle at 70% 70%, #6fb6ff55, transparent 45%), linear-gradient(135deg, ${f(30)}, ${f(10)})`
      : c.pattern === "lava" ? `radial-gradient(circle at 28% 38%, transparent 26%, #ffb14a 28%, #ff5a1f 30%, transparent 33%), radial-gradient(circle at 76% 64%, transparent 24%, #ff8a1f 26%, transparent 30%), radial-gradient(circle at 62% 12%, transparent 22%, #ff5a1f 24%, transparent 27%), linear-gradient(135deg, #2c1c15, #0b0706)`
      : c.pattern === "camo" ? `radial-gradient(circle at 25% 30%, #3a4a22 18%, transparent 19%), radial-gradient(circle at 70% 60%, #7b8550 20%, transparent 21%), radial-gradient(circle at 40% 80%, #2b3418 15%, transparent 16%), linear-gradient(135deg, ${f(36)}, ${f(22)})`
      : c.pattern === "royal" ? `radial-gradient(circle, #d4af37 12%, transparent 14%), linear-gradient(135deg, ${f(36)}, ${f(18)})`
      : c.pattern === "ocean" ? `repeating-radial-gradient(circle at 30% 40%, rgba(255,255,255,.12) 0 3px, transparent 3px 9px), linear-gradient(135deg, ${f(40)}, ${f(22)})`
      : c.pattern === "carbon" ? `repeating-linear-gradient(45deg, rgba(255,255,255,.07) 0 3px, transparent 3px 6px), repeating-linear-gradient(-45deg, rgba(0,0,0,.25) 0 3px, transparent 3px 6px), linear-gradient(135deg, ${f(32)}, ${f(16)})`
      : c.pattern === "sakura" ? `radial-gradient(circle at 30% 35%, rgba(255,255,255,.45) 6%, transparent 8%), radial-gradient(circle at 70% 65%, rgba(255,255,255,.4) 5%, transparent 7%), linear-gradient(135deg, ${f(42)}, ${f(26)})`
      : `linear-gradient(135deg, ${f(40)}, ${f(24)})`,
  };
}

export const woodSwatch = (w: Wood) => `linear-gradient(135deg, ${w.stops[0]}, ${w.stops[2]} 55%, ${w.stops[4]})`;

export const cueSwatch = (c: CueSkin) =>
  c.pattern === "rainbow"
    ? `linear-gradient(90deg, ${c.tip} 0 3%, ${c.ferrule} 3% 9%, ${c.shaft[0]} 9%, ${c.shaft[1]} 55%, #ff4d4d 55%, #ffb84d 62%, #fff04d 69%, #5dff6a 76%, #4dc3ff 83%, #a34dff 90%, ${c.butt[1]})`
    : `linear-gradient(90deg, ${c.tip} 0 3%, ${c.ferrule} 3% 9%, ${c.shaft[0]} 9%, ${c.shaft[1]} 55%, ${c.ring || c.accent || c.butt[0]} 55% 57%, ${c.fore || c.butt[0]} 57% 72%, ${c.points || c.accent || c.butt[0]} 72% 74%, ${c.butt[0]} 74%, ${c.butt[1]})`;

/** Item toko: id unik per kategori. */
export type ShopKind = "cue" | "cloth" | "balls";
export const itemKey = (k: ShopKind, id: string) => `${k}:${id}`;

export type NeonTheme = { id: string; a: string; b: string };
export const NEONS: NeonTheme[] = [
  { id: "cyber", a: "#31e6ff", b: "#ff3df0" },
  { id: "toxic", a: "#7dff6a", b: "#1fd6c0" },
  { id: "sunset", a: "#ffa94d", b: "#ff3d6e" },
  { id: "ultra", a: "#b583ff", b: "#4d8dff" },
  { id: "blood", a: "#ff4d4d", b: "#ff9a3d" },
  { id: "mono", a: "#f2f2ff", b: "#7f8cff" },
];
export const neonSwatch = (n: { a: string; b: string }) => `linear-gradient(135deg, ${n.a}, ${n.b})`;
