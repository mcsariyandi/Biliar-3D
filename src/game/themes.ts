/* Tema meja (kain & rel kayu) dan stik. Dipakai engine (menggambar) dan menu (pratinjau CSS). */

export type Cloth = { id: string; h: number; s: number };
export type Wood = { id: string; stops: [string, string, string, string, string] };
export type CueSkin = {
  id: string;
  tip: string; ferrule: string;
  shaft: [string, string]; butt: [string, string];
  accent?: string; glow?: string;
  /** kayu forearm, warna "points" (sisipan runcing), lilitan pegangan, cincin hias */
  fore?: string; points?: string; wrap?: string; ring?: string;
};

export const CLOTHS: Cloth[] = [
  { id: "green", h: 147, s: 72 },
  { id: "blue", h: 212, s: 66 },
  { id: "red", h: 356, s: 58 },
  { id: "teal", h: 176, s: 60 },
  { id: "purple", h: 268, s: 44 },
  { id: "grey", h: 205, s: 7 },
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
  { id: "ebony", tip: "#8ecbff", ferrule: "#e8e2d0", shaft: ["#7a6650", "#4a3b2c"], butt: ["#0e0e10", "#050506"], accent: "#d4af37", fore: "#1a1512", points: "#d4af37", wrap: "#2c1d12", ring: "#d4af37" },
  { id: "maple", tip: "#8ecbff", ferrule: "#ffffff", shaft: ["#f7e6bb", "#e2bf7d"], butt: ["#8a5428", "#4f2e12"], accent: "#c0392b", fore: "#efd9a8", points: "#8c2a1c", wrap: "#d9d2c3", ring: "#1a1a1a" },
  { id: "carbon", tip: "#8ecbff", ferrule: "#cfd3da", shaft: ["#3d4048", "#22242a"], butt: ["#17181c", "#08090b"], accent: "#ff3b3b", fore: "#1e2026", points: "#ff3b3b", wrap: "#0d0e11", ring: "#c9ccd2" },
  { id: "gold", tip: "#8ecbff", ferrule: "#fff6d6", shaft: ["#ffe08a", "#d4a017"], butt: ["#5c3c00", "#2e1d00"], accent: "#fff2b8", fore: "#3a2a08", points: "#ffe08a", wrap: "#141008", ring: "#fff2b8" },
  { id: "ice", tip: "#bff6ff", ferrule: "#eaffff", shaft: ["#8af3ff", "#1db6d6"], butt: ["#0c2038", "#050b16"], accent: "#31e6ff", glow: "#31e6ff", fore: "#0f2d4a", points: "#31e6ff", wrap: "#08131f", ring: "#bff6ff" },
];

export const clothById = (id: string) => CLOTHS.find((c) => c.id === id) || CLOTHS[0];
export const woodById = (id: string) => WOODS.find((c) => c.id === id) || WOODS[0];
export const cueById = (id: string) => CUES.find((c) => c.id === id) || CUES[0];

/** Palet kain turunan dari satu warna dasar (HSL). */
export function clothPalette(c: Cloth) {
  const f = (l: number, ds = 0) => `hsl(${c.h} ${Math.max(0, Math.min(100, c.s + ds))}% ${l}%)`;
  return {
    base: f(27), hi: f(43, -8), mid: f(34, -3), dark: f(20, 4), lit: f(44, -6),
    bed: f(11, 4),
    cush: [f(37), f(28), f(20), f(11)] as [string, string, string, string],
    swatch: `linear-gradient(135deg, ${f(40)}, ${f(24)})`,
  };
}

export const woodSwatch = (w: Wood) => `linear-gradient(135deg, ${w.stops[0]}, ${w.stops[2]} 55%, ${w.stops[4]})`;

export const cueSwatch = (c: CueSkin) =>
  `linear-gradient(90deg, ${c.tip} 0 3%, ${c.ferrule} 3% 9%, ${c.shaft[0]} 9%, ${c.shaft[1]} 60%, ${c.accent || c.butt[0]} 60% 65%, ${c.butt[0]} 65%, ${c.butt[1]})`;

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
