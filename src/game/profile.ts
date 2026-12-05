/* Profil pemain: foto/avatar, bio, negara, mode favorit. Disimpan di HP dan diterbitkan sebagai profil publik. */
import * as store from "./store";
import { social } from "./social";
import { cleanChat } from "./chat";
import { ballSetById } from "./themes";

export type MyProfile = { av: string; bio: string; cc: string; fm: string; since: number };
const KEY = "biliar3d.me";

export function loadMe(): MyProfile {
  const d: MyProfile = { av: "", bio: "", cc: "", fm: "", since: Date.now() };
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || "null");
    if (o && typeof o === "object") {
      d.av = typeof o.av === "string" ? o.av : "";
      d.bio = typeof o.bio === "string" ? o.bio.slice(0, 120) : "";
      d.cc = typeof o.cc === "string" ? o.cc.slice(0, 2) : "";
      d.fm = typeof o.fm === "string" ? o.fm.slice(0, 12) : "";
      d.since = Number(o.since) || d.since;
    }
  } catch { /* abaikan */ }
  return d;
}
export function saveMe(p: MyProfile) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* penyimpanan penuh */ }
}

/** negara yang bisa dipilih (kode ISO); nama ditampilkan sesuai bahasa lewat Intl.DisplayNames */
export const COUNTRIES = ["ID", "MY", "SG", "BN", "PH", "TH", "VN", "MM", "KH", "LA", "TL", "JP", "KR", "CN", "TW", "HK", "IN", "PK", "BD", "LK", "SA", "AE", "QA", "EG", "MA", "NG", "ZA",
  "TR", "RU", "UA", "DE", "FR", "GB", "IE", "NL", "BE", "ES", "PT", "IT", "PL", "SE", "NO", "DK", "FI", "US", "CA", "MX", "BR", "AR", "CL", "CO", "PE", "AU", "NZ"];
export const flagOf = (cc: string) => (cc && /^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : "");
export function countryName(cc: string, lang: string) {
  try { return new (Intl as any).DisplayNames([lang], { type: "region" }).of(cc) || cc; } catch { return cc; }
}
export const guessCountry = () => { try { const r = (navigator.language || "").split("-")[1]; return r && COUNTRIES.includes(r.toUpperCase()) ? r.toUpperCase() : ""; } catch { return ""; } };

/* ---- avatar bola (tanpa foto) ---- */
const ballCache = new Map<string, string>();
export function ballAvatar(n: number, size = 128) {
  const k = n + "|" + size;
  if (ballCache.has(k)) return ballCache.get(k)!;
  const c = document.createElement("canvas"); c.width = c.height = size;
  const x = c.getContext("2d")!, r = size / 2;
  const cols = ballSetById("classic").cols, col = n === 0 ? [245, 244, 236] : cols[(n > 8 ? n - 8 : n) - 1];
  x.fillStyle = "#0e1411"; x.fillRect(0, 0, size, size);
  const bg = x.createRadialGradient(r * 0.7, r * 0.6, r * 0.1, r, r, r * 1.1); bg.addColorStop(0, "#21402f"); bg.addColorStop(1, "#08120d");
  x.fillStyle = bg; x.fillRect(0, 0, size, size);
  const br = r * 0.78;
  x.save(); x.beginPath(); x.arc(r, r, br, 0, Math.PI * 2); x.clip();
  x.fillStyle = n > 8 ? "#f4f2ea" : `rgb(${col.join(",")})`; x.fillRect(0, 0, size, size);
  if (n > 8) { x.fillStyle = `rgb(${col.join(",")})`; x.fillRect(0, r - br * 0.5, size, br); }
  const sh = x.createRadialGradient(r - br * 0.35, r - br * 0.45, br * 0.05, r, r, br * 1.05);
  sh.addColorStop(0, "rgba(255,255,255,.55)"); sh.addColorStop(0.25, "rgba(255,255,255,0)"); sh.addColorStop(0.75, "rgba(0,0,0,0)"); sh.addColorStop(1, "rgba(0,0,0,.5)");
  x.fillStyle = sh; x.fillRect(0, 0, size, size);
  x.restore();
  if (n > 0) {
    x.fillStyle = "#f6f4ec"; x.beginPath(); x.arc(r, r, br * 0.42, 0, Math.PI * 2); x.fill();
    x.fillStyle = "#151515"; x.font = `bold ${Math.round(br * (n > 9 ? 0.42 : 0.52))}px system-ui, sans-serif`; x.textAlign = "center"; x.textBaseline = "middle";
    x.fillText(String(n), r, r + br * 0.03);
  }
  const u = c.toDataURL("image/png");
  ballCache.set(k, u);
  return u;
}
/** URL gambar avatar dari nilai profil ("data:..." foto, "ball:N", atau kosong) */
export function avatarSrc(av: string) {
  if (!av) return "";
  if (av.startsWith("data:image/")) return av;
  const m = /^ball:(\d{1,2})$/.exec(av);
  return m ? ballAvatar(Math.min(15, +m[1])) : "";
}

/** potong & perkecil foto menjadi persegi JPEG kecil (zoom ≥1, geser -1..1) */
export function cropPhoto(img: HTMLImageElement, zoom: number, px: number, py: number, out = 120): string {
  const c = document.createElement("canvas"); c.width = c.height = out;
  const x = c.getContext("2d")!, s = Math.min(img.naturalWidth, img.naturalHeight) / zoom;
  const cx = img.naturalWidth / 2 + px * (img.naturalWidth - s) / 2, cy = img.naturalHeight / 2 + py * (img.naturalHeight - s) / 2;
  x.imageSmoothingQuality = "high";
  x.drawImage(img, cx - s / 2, cy - s / 2, s, s, 0, 0, out, out);
  let q = 0.82, u = c.toDataURL("image/jpeg", q);
  while (u.length > 20000 && q > 0.4) { q -= 0.1; u = c.toDataURL("image/jpeg", q); }
  return u;
}

/** susun & terbitkan profil publik (dipanggil saat aplikasi dibuka, profil diubah, dan setelah game) */
export function publishMe(name: string, cue: string) {
  if (!name) return;
  const me = loadMe(), p = store.profile, t = p.totals;
  social.publishProfile({
    n: name.slice(0, 14), av: me.av, bio: cleanChat(me.bio).slice(0, 120), cc: me.cc, fm: me.fm, cue,
    lv: store.levelInfo().lv, r: p.rating, rk: p.ranked.w + p.ranked.l, w: { ...p.wins },
    g: t.games, acc: t.shots ? Math.round((t.pots / t.shots) * 100) : 0, ach: Object.keys(p.ach).length, best: t.bestRun, since: me.since,
  });
}
