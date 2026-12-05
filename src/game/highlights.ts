/* Sorotan pukulan terbaik: replay pukulan keren disimpan otomatis di IndexedDB (maks. 24),
   daftar ringkasnya di localStorage agar menu tampil cepat. */

export type HlKind = "multi" | "bank" | "combo" | "jump" | "masse";
export type HlMeta = { id: string; t: number; kind: HlKind; n: number; mode: string; rules: string };
type Stored = HlMeta & { stride: number; nf: number; data: Float32Array; times: Float32Array; ev: unknown[]; cue: unknown; aim: number; swap: boolean; dur: number };

const META = "biliar3d.hl";
const MAX = 24;
let dbp: Promise<IDBDatabase> | null = null;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    try {
      const r = indexedDB.open("biliar3d", 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains("hl")) r.result.createObjectStore("hl", { keyPath: "id" }); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    } catch (e) { rej(e); }
  });
  return dbp;
}
const tx = async (mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void) => {
  const d = await db();
  return new Promise<any>((res, rej) => {
    const t = d.transaction("hl", mode), s = t.objectStore("hl"), q = fn(s);
    t.oncomplete = () => res(q ? (q as IDBRequest).result : undefined); t.onerror = () => rej(t.error);
  });
};

export function listHighlights(): HlMeta[] {
  try { const a = JSON.parse(localStorage.getItem(META) || "[]"); return Array.isArray(a) ? a : []; } catch { return []; }
}
const saveMeta = (l: HlMeta[]) => { try { localStorage.setItem(META, JSON.stringify(l)); } catch { /* abaikan */ } };

/** Simpan rekaman replay engine (frame diperjarang jadi ±30 fps supaya hemat ruang). */
export async function addHighlight(rec: any, kind: HlKind, n: number, mode: string, rules: string): Promise<HlMeta | null> {
  try {
    const fr: Float32Array[] = rec.frames, ts: number[] = rec.times;
    if (!fr || fr.length < 3) return null;
    const keep: number[] = [];
    let last = -1;
    for (let i = 0; i < fr.length; i++) if (i === 0 || i === fr.length - 1 || ts[i] - last >= 1 / 31) { keep.push(i); last = ts[i]; }
    const stride = fr[0].length, data = new Float32Array(keep.length * stride), times = new Float32Array(keep.length);
    keep.forEach((k, j) => { data.set(fr[k], j * stride); times[j] = ts[k]; });
    const meta: HlMeta = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: Date.now(), kind, n, mode, rules };
    const st: Stored = { ...meta, stride, nf: keep.length, data, times, ev: rec.ev, cue: rec.cue, aim: rec.aim, swap: !!rec.swap, dur: rec.t };
    await tx("readwrite", (s) => s.put(st));
    const l = [meta, ...listHighlights()];
    while (l.length > MAX) { const old = l.pop()!; tx("readwrite", (s) => s.delete(old.id)).catch(() => {}); }
    saveMeta(l);
    return meta;
  } catch { return null; }
}

/** Ambil rekaman dalam format replay engine. */
export async function getHighlight(id: string): Promise<any | null> {
  try {
    const st: Stored | undefined = await tx("readonly", (s) => s.get(id));
    if (!st) return null;
    const frames: Float32Array[] = [];
    for (let j = 0; j < st.nf; j++) frames.push(st.data.slice(j * st.stride, (j + 1) * st.stride));
    return { frames, times: Array.from(st.times), ev: st.ev, t: st.dur, aim: st.aim, mode: st.mode, rules: st.rules, swap: st.swap, cue: st.cue, stride: st.stride };
  } catch { return null; }
}

export async function removeHighlight(id: string) {
  saveMeta(listHighlights().filter((h) => h.id !== id));
  try { await tx("readwrite", (s) => s.delete(id)); } catch { /* abaikan */ }
}
