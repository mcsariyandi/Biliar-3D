// @ts-nocheck
/* Synthesizer suara biliar. Semua suara dibuat dari osilator & noise (tanpa file). */
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class Sfx {
  enabled = true;
  neon = false;
  ctx: any = null;
  bus: any = null;
  master: any = null;
  noiseB: any = null;
  rollG: any = null;
  rollF: any = null;
  rumG: any = null;
  rumO: any = null;
  rollLfo: any = null;
  last: Record<string, number> = {};
  /** kanal penonton (tepuk tangan, gumam, "oooh") & musik — volume terpisah dari efek suara */
  crowd: any = null;
  music: any = null;
  vol = { sfx: 1, crowd: 0.8, music: 0.5 };
  recDest: any = null;

  /** Harus dipanggil dari gestur pengguna agar audio aktif. */
  init() {
    if (!this.enabled) return null;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || (window as any).webkitAudioContext;
        const c = new AC();
        this.ctx = c;
        this.master = c.createGain();
        this.master.gain.value = 0.95;
        const comp = c.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.knee.value = 14;
        comp.ratio.value = 4;
        comp.attack.value = 0.002;
        comp.release.value = 0.16;
        this.master.connect(comp);
        comp.connect(c.destination);
        this.bus = c.createGain();
        this.bus.connect(this.master);
        this.crowd = c.createGain(); this.crowd.connect(this.master);
        this.music = c.createGain(); this.music.connect(c.destination);
        this.applyVol();
        // reverb ruangan kecil (balai biliar)
        const rev = c.createConvolver();
        rev.buffer = this.makeIR(c);
        const send = c.createGain();
        send.gain.value = 0.34;
        const wet = c.createGain();
        wet.gain.value = 0.17;
        this.bus.connect(send);
        send.connect(rev);
        rev.connect(wet);
        wet.connect(this.master);
        // siapkan sampel tumbukan lebih awal agar pukulan pertama tidak tersendat
        setTimeout(() => { try { if (this.ctx) this.buildBufs(this.ctx); } catch (e) { /* abaikan */ } }, 60);
      }
      if (this.ctx.state === "suspended") this.ctx.resume();
    } catch (e) {
      this.ctx = null;
    }
    return this.ctx;
  }

  setVolumes(v: { sfx?: number; crowd?: number; music?: number }) { Object.assign(this.vol, v); this.applyVol(); }
  private applyVol() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.bus?.gain.setTargetAtTime(this.vol.sfx, t, 0.05);
    this.crowd?.gain.setTargetAtTime(this.vol.crowd, t, 0.05);
    this.music?.gain.setTargetAtTime(this.vol.music, t, 0.08);
  }
  /** Aliran audio (efek + penonton) untuk direkam bersama video replay. */
  stream() {
    const c = this.init(); if (!c || !c.createMediaStreamDestination) return null;
    if (!this.recDest) { this.recDest = c.createMediaStreamDestination(); this.master.connect(this.recDest); }
    return this.recDest.stream;
  }
  /** Tujuan suara penonton (dengan panning). */
  private cdest(c: any, pan: number) {
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(pan || 0, -1, 1); p.connect(this.crowd); return p; }
    return this.crowd;
  }
  /** Penonton terkesiap "oooh" (bola nyaris masuk): beberapa suara vokal berformant yang turun nadanya. */
  ooh() {
    if (!this.thr("ooh", 1500)) return;
    const c = this.ready(); if (!c || !this.crowd) return;
    const t0 = c.currentTime + 0.05;
    for (let i = 0; i < 9; i++) {
      const t = t0 + Math.random() * 0.12, f = 140 + Math.random() * 120, dur = 0.9 + Math.random() * 0.4;
      const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.setValueAtTime(f * 1.1, t); o.frequency.exponentialRampToValueAtTime(f * 0.82, t + dur);
      const f1 = c.createBiquadFilter(); f1.type = "bandpass"; f1.frequency.value = 520 + Math.random() * 80; f1.Q.value = 6;
      const f2 = c.createBiquadFilter(); f2.type = "bandpass"; f2.frequency.value = 900 + Math.random() * 120; f2.Q.value = 8;
      const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.12); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
      o.connect(f1); o.connect(f2); f1.connect(g); f2.connect(g); g.connect(this.cdest(c, (Math.random() * 2 - 1) * 0.8));
      o.start(t); o.stop(t + dur + 0.05);
    }
  }
  close() {
    try {
      this.ctx && this.ctx.close();
    } catch (e) {
      /* ignore */
    }
    this.ctx = null;
    this.rollG = null;
    this.amb = null;
    this.recDest = null; this.crowd = null; this.music = null;
    this.bufs = {};
    this.noiseB = null;
  }

  private makeIR(c: any) {
    // balai biliar: pantulan awal (dinding/langit-langit) + ekor difus yang makin redam di frekuensi tinggi
    const sr = c.sampleRate, len = Math.floor(sr * 0.85), b = c.createBuffer(2, len, sr);
    const taps = [[0.007, 0.5], [0.011, 0.4], [0.017, 0.33], [0.023, 0.28], [0.031, 0.22], [0.043, 0.16]];
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr, a = 0.55 * Math.exp(-t / 0.2);
        const al = Math.max(0.06, 0.6 - t * 0.9); // lowpass makin kuat seiring waktu
        lp += ((Math.random() * 2 - 1) - lp) * al;
        d[i] = lp * a * (t < 0.02 ? t / 0.02 : 1);
      }
      for (const [tt, g] of taps) { const k = Math.floor((tt + (ch ? 0.0013 : 0)) * sr); if (k < len) d[k] += g * (ch ? -1 : 1); }
    }
    return b;
  }

  private noiseBuf(c: any) {
    if (!this.noiseB) {
      const n = Math.floor(c.sampleRate * 1.6);
      this.noiseB = c.createBuffer(1, n, c.sampleRate);
      const d = this.noiseB.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    }
    return this.noiseB;
  }

  private ready() {
    const c = this.init();
    if (!c || c.state !== "running") return null;
    return c;
  }

  private dest(c: any, pan: number) {
    if (c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = clamp(pan || 0, -1, 1);
      p.connect(this.bus);
      return p;
    }
    return this.bus;
  }

  private thr(k: string, ms: number) {
    const n = performance.now();
    if (this.last[k] && n - this.last[k] < ms) return false;
    this.last[k] = n;
    return true;
  }

  private tone(c: any, d: any, t: number, f: number, f2: number, dur: number, vol: number, type = "sine", atk = 0.0008) {
    const o = c.createOscillator(),
      g = c.createGain();
    o.type = type as OscillatorType;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, vol), t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(d);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  private noise(c: any, d: any, t: number, dur: number, vol: number, type: string, f: number, q: number, f2?: number) {
    const s = c.createBufferSource(),
      fl = c.createBiquadFilter(),
      g = c.createGain();
    s.buffer = this.noiseBuf(c);
    fl.type = type as BiquadFilterType;
    fl.frequency.setValueAtTime(f, t);
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
    fl.Q.value = q;
    g.gain.setValueAtTime(Math.max(0.0002, vol), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl);
    fl.connect(g);
    g.connect(d);
    s.start(t, Math.random() * 0.8);
    s.stop(t + dur + 0.03);
  }

  /* ---------- Sampel fisik: dirender sekali (sintesis modal), lalu diputar dengan variasi ---------- */
  bufs: Record<string, any[]> = {};

  private rng(seed: number) {
    let a = seed | 0;
    return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  // tambahkan mode-mode getar teredam (frekuensi, amplitudo, konstanta peluruhan) ke buffer pada offset t0
  private addModes(d: Float32Array, sr: number, t0: number, modes: number[][], gain: number, rnd: () => number, tilt = 1) {
    const i0 = Math.floor(t0 * sr);
    for (const [f0, a, dec] of modes) {
      const f = f0 * (1 + (rnd() - 0.5) * 0.07), ph = rnd() * 6.283, w = (6.283185 * f) / sr, n = Math.min(d.length - i0, Math.floor(sr * dec * 7));
      const g = gain * a * Math.pow(tilt, f0 > 2000 ? 1 : 0);
      for (let i = 0; i < n; i++) d[i0 + i] += g * Math.exp(-i / sr / dec) * Math.sin(w * i + ph);
    }
  }
  // letupan derau singkat (kontak) dengan lowpass satu kutub
  private addBurst(d: Float32Array, sr: number, t0: number, dur: number, gain: number, rnd: () => number, alpha: number, hp = 0) {
    const i0 = Math.floor(t0 * sr), n = Math.min(d.length - i0, Math.floor(sr * dur * 6));
    let lp = 0, prev = 0;
    for (let i = 0; i < n; i++) {
      lp += ((rnd() * 2 - 1) - lp) * alpha;
      const x = hp ? lp - prev * hp : lp; prev = lp;
      d[i0 + i] += gain * Math.exp(-i / sr / dur) * x;
    }
  }
  private norm(d: Float32Array, peak = 0.9) {
    let m = 0; for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i]));
    if (m > 0) { const k = peak / m; for (let i = 0; i < d.length; i++) d[i] *= k; }
  }
  private mk(c: any, sec: number, fill: (d: Float32Array, sr: number, rnd: () => number) => void, seed: number) {
    const sr = c.sampleRate, b = c.createBuffer(1, Math.floor(sr * sec), sr), d = b.getChannelData(0);
    fill(d, sr, this.rng(seed)); this.norm(d); return b;
  }
  // bola fenolik beradu: "tak" tajam, cincin 2-6 kHz yang cepat hilang + "tok" badan/meja
  private ballModes = [[2350, 1, 0.0065], [3850, 0.75, 0.0048], [5700, 0.45, 0.0032], [8400, 0.22, 0.002], [1300, 0.5, 0.011], [640, 0.26, 0.02], [195, 0.5, 0.028]];
  private buildBufs(c: any) {
    if (this.bufs.ball) return;
    const B: Record<string, any[]> = { ball: [], soft: [], cush: [], tip: [], pocket: [] };
    for (let v = 0; v < 8; v++) {
      B.ball.push(this.mk(c, 0.16, (d, sr, r) => { this.addBurst(d, sr, 0, 0.00025, 1.4, r, 0.9); this.addModes(d, sr, 0, this.ballModes, 1, r); }, 11 + v * 7));
      B.soft.push(this.mk(c, 0.12, (d, sr, r) => { this.addBurst(d, sr, 0, 0.0004, 0.6, r, 0.5); this.addModes(d, sr, 0, this.ballModes.map(([f, a, k]) => [f * 0.93, a, k * 1.2]), 1, r); }, 91 + v * 5));
    }
    for (let v = 0; v < 6; v++) {
      B.cush.push(this.mk(c, 0.34, (d, sr, r) => {
        this.addBurst(d, sr, 0, 0.012, 0.7, r, 0.12);
        this.addBurst(d, sr, 0, 0.0012, 0.35, r, 0.55);
        this.addModes(d, sr, 0, [[78, 1, 0.07], [128, 0.75, 0.05], [310, 0.4, 0.035], [720, 0.22, 0.02], [1500, 0.1, 0.01]], 1, r);
      }, 301 + v * 13));
      B.tip.push(this.mk(c, 0.2, (d, sr, r) => {
        this.addBurst(d, sr, 0, 0.0018, 1.1, r, 0.6, 0.6);
        this.addBurst(d, sr, 0.0015, 0.004, 0.25, r, 0.25);
        this.addModes(d, sr, 0, [[1250, 0.6, 0.012], [2700, 0.55, 0.006], [4100, 0.25, 0.004], [170, 0.95, 0.05], [420, 0.35, 0.03]], 1, r);
      }, 501 + v * 17));
    }
    for (let v = 0; v < 4; v++) {
      B.pocket.push(this.mk(c, 1.5, (d, sr, r) => {
        // 1) bola menabrak rahang (kulit + logam)
        this.addBurst(d, sr, 0, 0.004, 0.8, r, 0.35); this.addModes(d, sr, 0, [[900, 0.5, 0.012], [2100, 0.35, 0.006], [260, 0.9, 0.035]], 0.9, r);
        // 2) jatuh & menggelinding di saluran: desis rendah yang menurun nadanya
        const i0 = Math.floor(0.05 * sr), n = Math.floor(0.42 * sr); let lp = 0;
        for (let i = 0; i < n && i0 + i < d.length; i++) {
          const t = i / sr, al = 0.22 - 0.17 * (t / 0.42), env = Math.sin(Math.min(1, t / 0.06) * 1.5708) * Math.exp(-t / 0.2);
          lp += ((r() * 2 - 1) - lp) * al; d[i0 + i] += 0.55 * env * lp * (1 + 0.5 * Math.sin(t * 52 + v));
        }
        // 3) pantulan di penampung: bola memantul pada bola lain / dasar, makin rapat & pelan
        let tt = 0.5, gap = 0.1, g = 0.55;
        for (let k = 0; k < 6; k++) { this.addModes(d, sr, tt, this.ballModes.map(([f, a, dc]) => [f * 0.85, a, dc * 1.3]), g, r); this.addBurst(d, sr, tt, 0.0006, g * 0.6, r, 0.4); tt += gap; gap *= 0.72; g *= 0.72; }
        this.addModes(d, sr, tt + 0.02, this.ballModes, 0.5, r);
      }, 701 + v * 19));
    }
    this.bufs = B;
  }
  private pick(k: string) { const a = this.bufs[k]; return a[(Math.random() * a.length) | 0]; }
  // putar sampel: gain, pan, laju (nada), lowpass (kecerahan)
  private play(c: any, buf: any, vol: number, pan: number, rate = 1, lp = 0, delay = 0) {
    const s = c.createBufferSource(), g = c.createGain();
    s.buffer = buf; s.playbackRate.value = rate; g.gain.value = vol;
    let node: any = s;
    if (lp) { const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = lp; f.Q.value = 0.5; node.connect(f); node = f; }
    node.connect(g); g.connect(this.dest(c, pan)); s.start(c.currentTime + 0.001 + delay);
  }

  /** Tumbukan bola-bola: kecerahan & kekerasan mengikuti kecepatan benturan. */
  ball(v: number, pan: number) {
    if (!this.thr("b", 9)) return;
    const c = this.ready();
    if (!c) return;
    this.buildBufs(c);
    const k = clamp(v / 1100, 0.02, 1), vol = 0.07 + 0.95 * Math.pow(k, 0.85);
    this.play(c, this.pick(k < 0.12 ? "soft" : "ball"), vol, pan, 0.97 + Math.random() * 0.06 + k * 0.02, 1800 + 15000 * Math.pow(k, 1.1));
    if (this.neon) {
      const t = c.currentTime + 0.001, d = this.dest(c, pan), f0 = 520 + k * 900;
      this.tone(c, d, t, f0, f0 * 1.5, 0.16, vol * 0.2, "sawtooth", 0.002);
      this.tone(c, d, t + 0.02, f0 * 2, f0 * 3, 0.2, vol * 0.1, "sine", 0.004);
    }
  }

  /** Bola menabrak bantalan karet: dentum rendah, kayu rel bergetar. */
  cushion(v: number, pan: number) {
    if (!this.thr("w", 35)) return;
    const c = this.ready();
    if (!c) return;
    this.buildBufs(c);
    const k = clamp(v / 700, 0.04, 1), vol = 0.1 + 0.85 * Math.pow(k, 0.9);
    this.play(c, this.pick("cush"), vol, pan, 0.94 + Math.random() * 0.12, 700 + 5000 * k);
    if (this.neon) this.tone(c, this.dest(c, pan), c.currentTime + 0.001, 880, 440, 0.12, vol * 0.16, "square", 0.002);
  }

  /** Bola masuk lubang: rahang, jatuh di saluran, memantul di penampung. */
  pocket(pan: number) {
    const c = this.ready();
    if (!c) return;
    this.buildBufs(c);
    this.play(c, this.pick("pocket"), 0.8, pan, 0.97 + Math.random() * 0.06, 9000);
    if (this.neon) { const t = c.currentTime + 0.001, d = this.dest(c, pan); [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(c, d, t + 0.05 + i * 0.07, f, f * 1.02, 0.25, 0.12, "square", 0.003)); }
  }

  /** Ujung stik (berkapur) memukul bola putih; makin keras makin tajam. */
  shot(p: number) {
    const c = this.ready();
    if (!c) return;
    this.buildBufs(c);
    const vol = 0.3 + 0.7 * Math.pow(p, 0.8);
    this.play(c, this.pick("tip"), vol, 0, 0.95 + Math.random() * 0.1 + p * 0.04, 2500 + 12000 * p);
    if (this.neon) this.tone(c, this.dest(c, 0), c.currentTime + 0.001, 1800, 200, 0.18, vol * 0.22, "sawtooth", 0.002);
  }

  /** Menggelinding di atas kain: desis lembut + dengung rendah, bergetar mengikuti putaran bola. */
  roll(sp: number) {
    const c = this.ctx;
    if (!c || c.state !== "running") return;
    if (!this.rollG) {
      const n = c.createBufferSource();
      n.buffer = this.noiseBuf(c);
      n.loop = true;
      this.rollF = c.createBiquadFilter();
      this.rollF.type = "bandpass";
      this.rollF.Q.value = 0.55;
      this.rollF.frequency.value = 400;
      const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 120;
      this.rollG = c.createGain();
      this.rollG.gain.value = 0;
      // tremolo = putaran bola (permukaan & sambungan kain)
      const trem = c.createGain(); trem.gain.value = 1;
      this.rollLfo = c.createOscillator(); this.rollLfo.type = "sine"; this.rollLfo.frequency.value = 3;
      const depth = c.createGain(); depth.gain.value = 0.22; this.rollLfo.connect(depth); depth.connect(trem.gain);
      n.connect(this.rollF); this.rollF.connect(hp); hp.connect(trem); trem.connect(this.rollG); this.rollG.connect(this.bus);
      n.start(); this.rollLfo.start();
      this.rumO = c.createOscillator(); this.rumO.type = "triangle"; this.rumO.frequency.value = 55;
      const rl = c.createBiquadFilter(); rl.type = "lowpass"; rl.frequency.value = 160;
      this.rumG = c.createGain(); this.rumG.gain.value = 0;
      this.rumO.connect(rl); rl.connect(this.rumG); this.rumG.connect(this.bus); this.rumO.start();
    }
    const k = this.enabled && sp > 18 ? clamp(sp / 900, 0, 1) : 0, now = c.currentTime;
    this.rollG.gain.setTargetAtTime(0.085 * Math.pow(k, 0.75), now, 0.07);
    this.rollF.frequency.setTargetAtTime(260 + k * 900, now, 0.07);
    this.rumG.gain.setTargetAtTime(0.03 * Math.pow(k, 0.9), now, 0.1);
    this.rumO.frequency.setTargetAtTime(48 + k * 30, now, 0.1);
    this.rollLfo.frequency.setTargetAtTime(1.5 + k * 12, now, 0.1);
  }

  /** Pelanggaran: dua nada kayu teredam (sopan, tidak mengagetkan). */
  foul() {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime + 0.02, d = this.dest(c, 0);
    this.tone(c, d, t, 233, 220, 0.32, 0.16, "sine", 0.004);
    this.tone(c, d, t, 466, 440, 0.12, 0.04, "sine", 0.004);
    this.tone(c, d, t + 0.17, 175, 165, 0.42, 0.17, "sine", 0.004);
    this.tone(c, d, t + 0.17, 350, 330, 0.14, 0.04, "sine", 0.004);
  }

  /** Nada lonceng lembut (sinus + parsial tak harmonis yang cepat hilang). */
  private bell(c: any, d: any, t: number, f: number, vol: number, dur = 1.1) {
    this.tone(c, d, t, f, 0, dur, vol, "sine", 0.004);
    this.tone(c, d, t, f * 2.01, 0, dur * 0.45, vol * 0.28, "sine", 0.003);
    this.tone(c, d, t, f * 3.98, 0, dur * 0.18, vol * 0.1, "sine", 0.002);
  }

  /** Tepuk tangan penonton: ratusan tepukan pendek acak, mengembang lalu mereda. */
  applause(strength = 1, delay = 0) {
    const c = this.ready();
    if (!c) return;
    const t0 = c.currentTime + 0.05 + delay, dur = 1.6 + 2.2 * strength, n = Math.round(60 + 220 * strength);
    for (let i = 0; i < n; i++) {
      const u = Math.random(), t = t0 + Math.pow(u, 1.25) * dur, env = Math.min(1, (t - t0) / 0.35) * Math.max(0, 1 - (t - t0) / dur);
      if (env <= 0.02) continue;
      const pan = (Math.random() * 2 - 1) * 0.85, f = 900 + Math.random() * 1700;
      this.noise(c, this.crowd ? this.cdest(c, pan) : this.dest(c, pan), t, 0.012 + Math.random() * 0.022, (0.05 + Math.random() * 0.07) * env * (0.5 + 0.5 * strength), "bandpass", f, 1.1 + Math.random());
    }
  }

  win() {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime + 0.05, d = this.dest(c, 0);
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.bell(c, d, t + i * 0.11, f, 0.13));
    this.bell(c, d, t + 0.5, 1318.5, 0.08, 1.6);
    this.applause(1, 0.15);
  }

  lose() {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime + 0.05, d = this.dest(c, 0);
    [392, 349.23, 311.13, 261.63].forEach((f, i) => this.bell(c, d, t + i * 0.2, f, 0.1, 0.9));
    this.applause(0.18, 0.6);
  }

  /** Level trick shot selesai. */
  chime() {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime + 0.05, d = this.dest(c, 0);
    [659.25, 880, 1174.66, 1567.98].forEach((f, i) => this.bell(c, d, t + i * 0.08, f, 0.11, 0.8));
    this.applause(0.45, 0.25);
  }

  /** Klik antarmuka: ketukan kayu kecil yang halus. */
  ui() {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime, d = this.dest(c, 0);
    this.tone(c, d, t, 1850, 1500, 0.035, 0.08, "sine", 0.0006);
    this.tone(c, d, t, 520, 430, 0.05, 0.09, "sine", 0.0008);
    this.noise(c, d, t, 0.006, 0.03, "highpass", 4200, 0.7);
  }

  /** Ayunan stik sebelum kena bola (terdengar pada pukulan sedang-keras). */
  whoosh(p: number) {
    if (p < 0.25) return;
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime;
    this.noise(c, this.dest(c, 0), t, 0.14, 0.5 + 1.6 * p, "bandpass", 260, 0.9, 1600 + 900 * p);
  }

  /** Bola putih diletakkan di kain (ball in hand). */
  place() {
    if (!this.thr("pl", 120)) return;
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime, d = this.dest(c, 0);
    this.tone(c, d, t, 190, 120, 0.08, 0.32, "sine", 0.002);
    this.noise(c, d, t, 0.025, 0.12, "lowpass", 900, 0.6);
  }

  /** Suasana ruangan: dengung AC rendah + gumam samar balai biliar. */
  private amb: any = null;
  ambience(on: boolean) {
    const want = !!(on && this.enabled);
    const c = this.ctx;
    if (!c || c.state !== "running") return;
    if (!this.amb) {
      if (!want) return;
      const mk = (type: string, f: number, q: number, vol: number) => {
        const s = c.createBufferSource(); s.buffer = this.noiseBuf(c); s.loop = true;
        const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
        const g = c.createGain(); g.gain.value = vol; s.connect(fl); fl.connect(g); s.start(0, Math.random()); return g;
      };
      const out = c.createGain(); out.gain.value = 0; out.connect(this.crowd || this.master);
      mk("lowpass", 170, 0.5, 0.11).connect(out);
      // gumam: pita suara manusia, amplitudonya bergelombang pelan
      const mur = mk("bandpass", 480, 0.9, 0.05), mg = c.createGain(); mg.gain.value = 0.6;
      const lfo = c.createOscillator(); lfo.frequency.value = 0.23; const ld = c.createGain(); ld.gain.value = 0.4; lfo.connect(ld); ld.connect(mg.gain); lfo.start();
      mur.connect(mg); mg.connect(out);
      this.amb = { out, on: false };
    }
    if (this.amb.on === want) return;
    this.amb.on = want;
    this.amb.out.gain.setTargetAtTime(want ? 0.26 : 0, c.currentTime, want ? 1.2 : 0.25);
  }
}
