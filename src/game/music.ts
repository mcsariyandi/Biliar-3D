// @ts-nocheck
/* Musik latar: 3 lagu bawaan yang disintesis langsung (bebas hak cipta, tanpa file) +
   lagu milik pemain sendiri dari penyimpanan HP (disimpan di IndexedDB agar tetap ada saat dibuka lagi). */

export type MusicSrc = "auto" | "lounge" | "chill" | "neon" | "mine";
export type Track = { id: string; name: string; size: number };

/* ---------------- penyimpanan lagu sendiri (IndexedDB) ---------------- */
const DBN = "biliar3d-music";
function openDb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DBN, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("tracks", { keyPath: "id" });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function tx(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void) {
  const db = await openDb();
  return new Promise<any>((res, rej) => {
    const t = db.transaction("tracks", mode), st = t.objectStore("tracks"), q = fn(st);
    t.oncomplete = () => res(q ? (q as IDBRequest).result : undefined); t.onerror = () => rej(t.error);
  });
}
export async function listTracks(): Promise<Track[]> {
  try {
    const all = await tx("readonly", (s) => s.getAll());
    return (all || []).sort((a, b) => a.t - b.t).map((x) => ({ id: x.id, name: x.name, size: x.size }));
  } catch { return []; }
}
export async function addTracks(files: File[]) {
  for (const f of files) {
    if (!f.type.startsWith("audio") && !/\.(mp3|m4a|aac|ogg|oga|wav|flac|opus|webm)$/i.test(f.name)) continue;
    const id = Math.random().toString(36).slice(2, 10);
    await tx("readwrite", (s) => s.put({ id, name: f.name.replace(/\.[^.]+$/, ""), size: f.size, type: f.type, blob: f, t: Date.now() }));
  }
}
export async function removeTrack(id: string) { await tx("readwrite", (s) => s.delete(id)); }
async function getBlob(id: string): Promise<Blob | null> { const x = await tx("readonly", (s) => s.get(id)); return x ? x.blob : null; }

/* ---------------- sintesis ---------------- */
const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
type Style = { bpm: number; swing: number; bars: number[][]; step: (m: Music, t: number, i: number, chord: number[], bar: number) => void };

export class Music {
  ctx: any = null; out: any = null;
  on = false; src: MusicSrc = "auto"; neon = false; vol = 0.5;
  timer = 0; nextT = 0; i = 0;
  audio: HTMLAudioElement | null = null; url = ""; order: string[] = []; pos = 0;
  title = ""; onChange: ((s: { title: string; src: string }) => void) | null = null;
  noiseB: any = null;
  /** naik setiap kali musik dihentikan: proses lama (yang masih menunggu file) tahu bahwa ia sudah tidak berlaku */
  private gen = 0;
  private paused = false;
  private all = new Set<HTMLAudioElement>();
  /** ctx & out diambil dari Sfx (kanal musik terpisah) */
  attach(ctx: any, out: any) { this.ctx = ctx; this.out = out; }
  style(): string { return this.src === "auto" ? (this.neon ? "neon" : "lounge") : this.src; }
  setVolume(v: number) { this.vol = v; if (this.audio) this.audio.volume = Math.max(0, Math.min(1, v)); }
  async set(o: { on?: boolean; src?: MusicSrc; neon?: boolean }) {
    const before = this.on ? this.style() : "off";
    if (o.on != null) this.on = o.on;
    if (o.src) this.src = o.src;
    if (o.neon != null) this.neon = o.neon;
    const after = this.on ? this.style() : "off";
    if (!this.on) { this.stopAll(); return; } // dimatikan: selalu hentikan semua (juga sisa pemutar yang tertinggal)
    if (before !== after) { this.stopAll(); await this.start(); }
  }
  pause() { this.paused = true; clearInterval(this.timer); this.timer = 0; for (const a of this.all) a.pause(); }
  resume() {
    this.paused = false;
    if (!this.on) return;
    if (this.style() === "mine") this.audio?.play().catch(() => {}); else if (!this.timer && this.ctx) this.loop();
  }
  stopAll() {
    this.gen++;
    clearInterval(this.timer); this.timer = 0;
    for (const a of this.all) { a.onended = a.onerror = null; a.pause(); a.removeAttribute("src"); try { a.load(); } catch { /* abaikan */ } }
    this.all.clear(); this.audio = null;
    if (this.url) { URL.revokeObjectURL(this.url); this.url = ""; }
  }
  async start() {
    const st = this.style(), g = this.gen;
    if (st === "mine") {
      const list = await listTracks();
      if (g !== this.gen || !this.on) return; // dihentikan saat menunggu
      if (!list.length) { this.emit("", "mine"); return; }
      this.order = list.map((t) => t.id).sort(() => Math.random() - 0.5); this.pos = 0;
      await this.playTrack(g);
    } else {
      if (!this.ctx) return;
      this.nextT = this.ctx.currentTime + 0.1; this.i = 0;
      this.emit(st === "lounge" ? "Lounge Jazz" : st === "chill" ? "Chill Lo-fi" : "Neon Synthwave", st);
      this.loop();
    }
  }
  async next() {
    if (this.on && this.style() === "mine" && this.order.length) { this.pos = (this.pos + 1) % this.order.length; await this.playTrack(this.gen); }
  }
  private async playTrack(g: number) {
    const id = this.order[this.pos], blob = await getBlob(id), list = await listTracks();
    // musik dimatikan / sumber diganti / lagu lain sudah mulai selama menunggu → jangan putar apa pun
    if (g !== this.gen || !this.on || this.style() !== "mine") return;
    if (!blob) return;
    for (const old of this.all) { old.onended = old.onerror = null; old.pause(); old.removeAttribute("src"); }
    this.all.clear();
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = URL.createObjectURL(blob);
    const a = new Audio(this.url); a.volume = this.vol; this.audio = a; this.all.add(a);
    a.onended = () => { if (this.audio === a) this.next(); };
    a.onerror = () => { if (this.audio === a) this.next(); };
    this.emit((list.find((t) => t.id === id) || { name: "" }).name, "mine");
    if (this.paused) return; // aplikasi di latar belakang: diputar saat kembali
    try { await a.play(); } catch { /* menunggu gestur pengguna */ }
    if (g !== this.gen || !this.on) { a.pause(); this.all.delete(a); } // dimatikan tepat saat mulai memutar
  }
  private emit(title: string, src: string) { this.title = title; this.onChange?.({ title, src }); }
  private loop() {
    clearInterval(this.timer);
    this.timer = window.setInterval(() => this.tick(), 60);
  }
  private tick() {
    const c = this.ctx; if (!c || c.state !== "running" || !this.out) return;
    const S = STYLES[this.style()]; if (!S) return;
    const spb = 60 / S.bpm / 4; // satu langkah = 1/16
    if (this.nextT < c.currentTime - 0.5) this.nextT = c.currentTime + 0.05;
    while (this.nextT < c.currentTime + 0.28) {
      const bar = Math.floor(this.i / 16), chord = S.bars[bar % S.bars.length];
      const sw = this.i % 2 ? spb * S.swing : 0;
      S.step(this, this.nextT + sw, this.i % 16, chord, bar);
      this.nextT += spb; this.i++;
    }
  }
  /* ---- instrumen ---- */
  note(t: number, m: number, dur: number, vol: number, type = "sine", cut = 0, det = 0) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = mtof(m); if (det) o.detune.value = det;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    if (cut) { const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = cut; o.connect(f); f.connect(g); } else o.connect(g);
    g.connect(this.out); o.start(t); o.stop(t + dur + 0.05);
  }
  pad(t: number, ms: number[], dur: number, vol: number, type = "triangle", cut = 1400) {
    const c = this.ctx, g = c.createGain(), f = c.createBiquadFilter();
    f.type = "lowpass"; f.frequency.value = cut; f.connect(g); g.connect(this.out);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.25); g.gain.linearRampToValueAtTime(vol * 0.8, t + dur * 0.8); g.gain.linearRampToValueAtTime(0, t + dur);
    for (const m of ms) for (const d of [-7, 7]) { const o = c.createOscillator(); o.type = type; o.frequency.value = mtof(m); o.detune.value = d; o.connect(f); o.start(t); o.stop(t + dur + 0.05); }
  }
  noise(t: number, dur: number, vol: number, type: string, f: number, q = 1) {
    const c = this.ctx;
    if (!this.noiseB) { const n = c.sampleRate; this.noiseB = c.createBuffer(1, n, c.sampleRate); const d = this.noiseB.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; }
    const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseB; fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.connect(fl); fl.connect(g); g.connect(this.out); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  kick(t: number, vol: number, f0 = 120) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.32);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + 0.35);
  }
}

/* ---------------- tiga gaya bawaan ---------------- */
const STYLES: Record<string, Style> = {
  // jazz lounge: ii–V–I dengan electric piano, walking bass, ride & brush
  lounge: {
    bpm: 92, swing: 0.32,
    bars: [[50, 53, 57, 60, 64], [43, 53, 57, 59, 64], [48, 52, 55, 59, 62], [45, 49, 55, 58, 61], [50, 53, 57, 60, 65], [43, 53, 59, 62, 64], [48, 52, 55, 59, 64], [48, 52, 55, 59, 64]],
    step(m, t, i, ch, bar) {
      if (i === 0 || i === 10) { const v = ch.slice(1).map((n) => n + 12); for (const n of v) { m.note(t, n, 1.3, 0.028, "sine"); m.note(t, n + 12, 0.5, 0.008, "sine"); } }
      if (i % 4 === 0) { const walk = [ch[0], ch[0] + 7, ch[0] + 12, ch[0] + 10]; m.note(t, walk[i / 4] - 12, 0.42, 0.11, "triangle", 900); }
      if (i % 2 === 0) m.noise(t, i % 4 === 2 ? 0.25 : 0.12, 0.022, "highpass", 7000);
      if (i === 4 || i === 12) m.noise(t, 0.22, 0.035, "bandpass", 1800, 0.7);
      if (i === 0 && bar % 2 === 0) m.kick(t, 0.22, 90);
    },
  },
  // lo-fi santai: pad maj7, beat lambat, kresek piringan hitam
  chill: {
    bpm: 76, swing: 0.18,
    bars: [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]],
    step(m, t, i, ch) {
      const spb = 60 / 76 / 4;
      if (i === 0) m.pad(t, ch.map((n) => n + 12), spb * 16, 0.03, "triangle", 1100);
      if (i === 0 || i === 6 || i === 10) m.note(t, ch[0] - 12, 0.6, 0.12, "sine");
      if (i === 0 || i === 7 || i === 10) m.kick(t, 0.3, 100);
      if (i === 4 || i === 12) m.noise(t, 0.18, 0.06, "bandpass", 1500, 0.8);
      if (i % 2 === 0) m.noise(t, 0.05, 0.016, "highpass", 8000);
      if (Math.random() < 0.3) m.noise(t + Math.random() * spb, 0.012, 0.02, "highpass", 3000);
      if (i === 8 && Math.random() < 0.6) m.note(t, ch[1 + Math.floor(Math.random() * 3)] + 24, 0.9, 0.018, "sine");
    },
  },
  // synthwave neon: Am–F–C–G, arpeggio, four-on-the-floor
  neon: {
    bpm: 108, swing: 0,
    bars: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]],
    step(m, t, i, ch) {
      const spb = 60 / 108 / 4;
      if (i === 0) m.pad(t, ch.map((n) => n + 12), spb * 16, 0.022, "sawtooth", 1600);
      m.note(t, ch[i % 3] + 24 + (i % 8 >= 4 ? 12 : 0), 0.16, 0.022, "square", 2600);
      if (i % 2 === 0) m.note(t, ch[0] - 12, 0.18, 0.09, "sawtooth", 500);
      if (i % 4 === 0) m.kick(t, 0.32, 140);
      if (i === 4 || i === 12) m.noise(t, 0.16, 0.07, "bandpass", 1200, 0.6);
      if (i % 4 === 2) m.noise(t, 0.06, 0.03, "highpass", 9000);
    },
  },
};
