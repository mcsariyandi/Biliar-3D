/* Jaringan online: klien MQTT 3.1.1 mini di atas WebSocket (broker publik, tanpa server sendiri).
   Dua HP bertemu di topik berdasarkan kode room. Pesan penting dikirim lewat kanal andal
   (nomor urut + ack + kirim ulang) dan disebar ke beberapa broker sekaligus untuk cadangan. */

const BROKERS = [
  "wss://broker.emqx.io:8084/mqtt",
  "wss://broker.hivemq.com:8884/mqtt",
  "wss://test.mosquitto.org:8081/mqtt",
];
const TOPIC = "biliar3d/v12";
export const NET_VERSION = 1;
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function newRoomCode() {
  const a = new Uint32Array(4);
  crypto.getRandomValues(a);
  return Array.from(a, (v) => ALPHA[v % ALPHA.length]).join("");
}
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/[IO01]/g, (c) => ({ I: "J", O: "Q", "0": "Q", "1": "J" } as Record<string, string>)[c]).slice(0, 4);

function brokerList(): string[] {
  try {
    const q = new URLSearchParams(location.search).get("broker");
    if (q) return q.split(",");
  } catch { /* abaikan */ }
  return BROKERS;
}

/* ---------- MQTT minimal ---------- */
const te = new TextEncoder(), td = new TextDecoder();
function encLen(n: number) { const o: number[] = []; do { let b = n % 128; n = Math.floor(n / 128); if (n > 0) b |= 128; o.push(b); } while (n > 0); return o; }
function str(s: string) { const b = te.encode(s); return [b.length >> 8, b.length & 255, ...b]; }
function packet(type: number, body: number[] | Uint8Array) { const b = Array.from(body); return new Uint8Array([type, ...encLen(b.length), ...b]); }

class MqttWs {
  ws: WebSocket | null = null;
  ready = false;
  dead = false;
  buf = new Uint8Array(0);
  pid = 1;
  ping = 0;
  retry = 0;
  backoff = 1500;
  constructor(public url: string, public subs: string[], public onMsg: (topic: string, payload: string) => void, public onState: () => void) { this.open(); }
  open() {
    if (this.dead) return;
    let ws: WebSocket;
    try { ws = new WebSocket(this.url, "mqtt"); } catch { this.later(); return; }
    this.ws = ws; ws.binaryType = "arraybuffer";
    ws.onopen = () => {
      const id = "b3d_" + Math.random().toString(36).slice(2, 12);
      ws.send(packet(0x10, [...str("MQTT"), 4, 0x02, 0, 40, ...str(id)]));
    };
    ws.onmessage = (e) => this.data(new Uint8Array(e.data as ArrayBuffer));
    ws.onclose = () => { const was = this.ready; this.ready = false; clearInterval(this.ping); if (was) this.onState(); this.later(); };
    ws.onerror = () => { try { ws.close(); } catch { /* abaikan */ } };
  }
  later() { if (this.dead) return; clearTimeout(this.retry); this.retry = window.setTimeout(() => this.open(), this.backoff); this.backoff = Math.min(this.backoff * 1.6, 10000); }
  data(chunk: Uint8Array) {
    const b = new Uint8Array(this.buf.length + chunk.length); b.set(this.buf); b.set(chunk, this.buf.length); this.buf = b;
    for (;;) {
      if (this.buf.length < 2) return;
      let mul = 1, len = 0, i = 1, byte = 0;
      do { if (i >= this.buf.length) return; byte = this.buf[i++]; len += (byte & 127) * mul; mul *= 128; } while (byte & 128);
      if (this.buf.length < i + len) return;
      const type = this.buf[0] >> 4, body = this.buf.slice(i, i + len);
      this.buf = this.buf.slice(i + len);
      this.handle(type, body);
    }
  }
  handle(type: number, body: Uint8Array) {
    if (type === 2) { // CONNACK
      if (body[1] !== 0) { this.ws?.close(); return; }
      const subs: number[] = [this.pid >> 8, this.pid & 255]; this.pid++;
      for (const s of this.subs) subs.push(...str(s), 0);
      this.ws!.send(packet(0x82, subs));
      this.ready = true; this.backoff = 1500;
      clearInterval(this.ping); this.ping = window.setInterval(() => { try { this.ws?.send(new Uint8Array([0xc0, 0])); } catch { /* abaikan */ } }, 25000);
      this.onState();
    } else if (type === 3) { // PUBLISH (QoS 0)
      const tl = (body[0] << 8) | body[1], topic = td.decode(body.slice(2, 2 + tl));
      this.onMsg(topic, td.decode(body.slice(2 + tl)));
    }
  }
  publish(topic: string, payload: string) {
    if (!this.ready || !this.ws) return false;
    try { this.ws.send(packet(0x30, [...str(topic), ...te.encode(payload)])); return true; } catch { return false; }
  }
  close() {
    this.dead = true; clearTimeout(this.retry); clearInterval(this.ping);
    try { if (this.ready) this.ws?.send(new Uint8Array([0xe0, 0])); this.ws?.close(); } catch { /* abaikan */ }
    this.ready = false;
  }
}

/* ---------- Kanal room ---------- */
export type Role = "host" | "guest";
type Env = { i: string; u?: string; s: number; n: number; a: number; t: string; d?: unknown };
/** id perangkat tetap: pemain yang membuka ulang aplikasi dikenali sebagai orang yang sama */
function deviceId() {
  try { let u = localStorage.getItem("biliar3d.uid"); if (!u) { u = Math.random().toString(36).slice(2, 12); localStorage.setItem("biliar3d.uid", u); } return u; } catch { return Math.random().toString(36).slice(2, 12); }
}
export type LinkEvents = {
  onMessage: (t: string, d: any) => void;
  onStatus?: (s: { server: boolean; peer: boolean }) => void;
};

export class Link {
  id = Math.random().toString(36).slice(2, 10);
  peerId: string | null = null;
  peerU: string | null = null;
  uid = deviceId();
  conns: MqttWs[];
  seq = 0; nonce = 0;
  out = new Map<number, string>();       // pesan andal yang belum di-ack
  rx = 0;                                 // nomor urut terakhir berurutan dari lawan
  hold = new Map<number, Env>();          // pesan andal yang datang tidak berurutan
  lastN = 0; lastSeen = 0; lastAck = 0;
  timers: number[] = [];
  closed = false;
  server = false; peer = false;
  ackT = 0;
  constructor(public code: string, public role: Role, public ev: LinkEvents) {
    const mine = `${TOPIC}/${code}/${role}`, theirs = `${TOPIC}/${code}/${role === "host" ? "guest" : "host"}`;
    this.mine = mine;
    this.conns = brokerList().map((u) => new MqttWs(u, [theirs], (_t, p) => this.recv(p), () => this.status()));
    this.timers.push(window.setInterval(() => this.tick(), 700));
  }
  mine: string;
  status() {
    const server = this.conns.some((c) => c.ready), peer = Date.now() - this.lastSeen < 7000;
    if (server !== this.server || peer !== this.peer) { this.server = server; this.peer = peer; this.ev.onStatus?.({ server, peer }); }
    if (server && this.out.size) this.flush();
  }
  private pub(env: Env) {
    const s = JSON.stringify(env);
    let ok = false;
    for (const c of this.conns) ok = c.publish(this.mine, s) || ok;
    return ok;
  }
  /** Kirim pesan. reliable=true → dijamin sampai & berurutan. */
  send(t: string, d?: unknown, reliable = true) {
    if (this.closed) return;
    const env: Env = { i: this.id, u: this.uid, s: reliable ? ++this.seq : 0, n: ++this.nonce, a: this.rx, t, d };
    if (reliable) this.out.set(env.s, JSON.stringify(env));
    this.pub(env);
  }
  private flush() {
    for (const [s, raw] of this.out) {
      const env = JSON.parse(raw) as Env; env.n = ++this.nonce; env.a = this.rx; void s;
      this.pub(env);
    }
  }
  private tick() {
    if (this.closed) return;
    this.pub({ i: this.id, u: this.uid, s: 0, n: ++this.nonce, a: this.rx, t: "hb" });
    if (this.out.size) this.flush();
    this.status();
  }
  private recv(raw: string) {
    let m: Env;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.i !== "string" || m.i === this.id) return;
    if (this.peerId !== m.i) {
      if (this.peerId && Date.now() - this.lastSeen < 15000 && m.u !== this.peerU) {
        // pemain ketiga di room yang sama: tolak dengan sopan
        if (this.role === "host" && m.t === "join") this.pub({ i: this.id, u: this.uid, s: 0, n: ++this.nonce, a: 0, t: "full" });
        return;
      }
      // lawan baru (atau lawan yang memuat ulang halaman): mulai ulang penomoran
      // lawan pengganti: mulai ulang penomoran kedua arah (kontak pertama tidak mereset antrean kita)
      if (this.peerId) { this.seq = 0; this.out.clear(); }
      this.peerId = m.i; this.peerU = m.u || null; this.rx = 0; this.hold.clear(); this.lastN = 0;
    }
    this.lastSeen = Date.now();
    if (m.a) for (const s of [...this.out.keys()]) if (s <= m.a) this.out.delete(s);
    if (m.n <= this.lastN && m.s === 0) return; // duplikat/usang dari broker lain
    if (m.s === 0) {
      this.lastN = Math.max(this.lastN, m.n);
      if (m.t === "bye") { this.lastSeen = 0; this.peerId = null; this.seq = 0; this.out.clear(); this.rx = 0; this.hold.clear(); }
      if (m.t !== "hb" && m.t !== "ack") this.ev.onMessage(m.t, m.d);
      this.status(); return;
    }
    this.lastN = Math.max(this.lastN, m.n);
    if (m.s > this.rx) this.hold.set(m.s, m);
    while (this.hold.has(this.rx + 1)) {
      const x = this.hold.get(this.rx + 1)!; this.hold.delete(this.rx + 1); this.rx++;
      try { this.ev.onMessage(x.t, x.d); } catch (e) { console.error(e); }
    }
    clearTimeout(this.ackT);
    this.ackT = window.setTimeout(() => this.pub({ i: this.id, u: this.uid, s: 0, n: ++this.nonce, a: this.rx, t: "ack" }), 60);
    this.status();
  }
  close() {
    if (this.closed) return;
    try { this.send("bye", null, false); } catch { /* abaikan */ }
    this.closed = true;
    this.timers.forEach(clearInterval); clearTimeout(this.ackT);
    window.setTimeout(() => this.conns.forEach((c) => c.close()), 150);
  }
}

/* ---------- Matchmaking: cari lawan acak yang sedang mencari di mode yang sama ---------- */
export type MatchInfo = { role: Role; code: string; oppName: string };
type MmMsg = { t: "seek" | "offer" | "accept"; i: string; v: number; to?: string; code?: string; name?: string };

export class Matchmaker {
  id = Math.random().toString(36).slice(2, 10);
  conns: MqttWs[];
  topic: string;
  timer = 0;
  seekers = new Map<string, { t: number; name: string }>();
  tried = new Map<string, number>();
  pending: { to: string; code: string; t: number } | null = null;
  done = false;
  constructor(public mode: string, public name: string, public ev: { onMatch: (m: MatchInfo) => void; onCount?: (n: number, server: boolean) => void }) {
    this.topic = `${TOPIC}/mm/${mode}`;
    this.conns = brokerList().map((u) => new MqttWs(u, [this.topic], (_t, p) => this.recv(p), () => this.count()));
    this.timer = window.setInterval(() => this.tick(), 1100);
  }
  private pub(o: Partial<MmMsg>) {
    const s = JSON.stringify({ ...o, i: this.id, v: NET_VERSION, name: this.name });
    for (const c of this.conns) c.publish(this.topic, s);
  }
  private count() { this.ev.onCount?.(this.seekers.size, this.conns.some((c) => c.ready)); }
  private tick() {
    if (this.done) return;
    const now = Date.now();
    this.pub({ t: "seek" });
    for (const [k, v] of this.seekers) if (now - v.t > 4500) this.seekers.delete(k);
    if (this.pending && now - this.pending.t > 3500) { this.tried.set(this.pending.to, now); this.pending = null; }
    if (!this.pending) {
      // pasangan ditentukan id: id lebih kecil menawarkan room (jadi host), id lebih besar menerima (tamu)
      const cand = [...this.seekers.entries()].filter(([k]) => k > this.id && now - (this.tried.get(k) || 0) > 10000).sort((a, b) => b[1].t - a[1].t)[0];
      if (cand) {
        this.pending = { to: cand[0], code: newRoomCode(), t: now };
        this.pub({ t: "offer", to: cand[0], code: this.pending.code });
      }
    }
    this.count();
  }
  private recv(raw: string) {
    let m: MmMsg;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || m.i === this.id || this.done || m.v !== NET_VERSION) return;
    const nm = String(m.name || "").slice(0, 14);
    if (m.t === "seek") { this.seekers.set(m.i, { t: Date.now(), name: nm }); this.count(); }
    else if (m.t === "offer" && m.to === this.id && m.code) {
      const code = m.code, to = m.i;
      for (let k = 0; k < 3; k++) window.setTimeout(() => this.pub({ t: "accept", to, code }), k * 350);
      this.finish({ role: "guest", code, oppName: nm });
    } else if (m.t === "accept" && m.to === this.id && this.pending && m.code === this.pending.code) {
      this.finish({ role: "host", code: m.code, oppName: nm });
    }
  }
  private finish(r: MatchInfo) {
    this.done = true;
    window.setTimeout(() => this.close(), 1500); // beri waktu pesan "accept" terkirim
    this.ev.onMatch(r);
  }
  close() {
    this.done = true;
    clearInterval(this.timer);
    this.conns.forEach((c) => c.close());
  }
}
