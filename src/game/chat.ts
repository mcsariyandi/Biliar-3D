/* Chat dalam pertandingan online: pembersihan teks, sensor kata kasar sederhana, dan enkripsi. */
import { x25519 } from "@noble/curves/ed25519.js";
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { randomBytes } from "@noble/ciphers/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";

export const CHAT_MAX = 80;
export const QUICK_CHAT = 6; // jumlah frasa cepat (chatQ1..chatQ6, diterjemahkan di HP penerima)

// kata kasar umum (Indonesia, Jawa, Inggris, Spanyol, Portugis) — disamarkan jadi bintang
const BAD = [
  "anjing", "anjeng", "anjir", "bangsat", "bajingan", "kontol", "memek", "ngentot", "entot", "goblok", "goblog", "tolol", "bego",
  "babi", "asu", "jancok", "jancuk", "cok", "kampret", "keparat", "tai", "taik", "pantek", "puki", "lonte", "pelacur", "perek", "bacot",
  "fuck", "fck", "fuk", "shit", "bitch", "bastard", "dick", "cock", "pussy", "cunt", "asshole", "motherfucker", "nigger", "nigga", "retard", "whore", "slut",
  "puta", "puto", "mierda", "pendejo", "cabron", "cabrón", "caralho", "porra", "merda", "foda", "buceta",
];
const RE = new RegExp(`(^|[^\\p{L}])(${BAD.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?=$|[^\\p{L}])`, "giu");

/** Normalisasi pesan masuk/keluar: buang karakter kontrol, rapikan spasi, potong, sensor. */
export function cleanChat(raw: unknown): string {
  let s = String(raw ?? "").normalize("NFKC").replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, " ");
  s = s.replace(/\s+/g, " ").trim();
  s = Array.from(s).slice(0, CHAT_MAX).join("");
  return s.replace(RE, (_m, pre: string, w: string) => pre + "*".repeat(Array.from(w).length));
}

/* ---- Enkripsi ujung-ke-ujung (X25519 + XChaCha20-Poly1305): penonton & broker tidak bisa membaca chat ---- */

const b64 = (u: Uint8Array) => { let s = ""; for (const b of u) s += String.fromCharCode(b); return btoa(s); };
const unb64 = (s: string) => { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
const te = new TextEncoder(), tdc = new TextDecoder();

export class ChatCrypto {
  private sk: Uint8Array;
  readonly pub: string;
  private key: Uint8Array | null = null;
  private peerPub = "";
  constructor(private room: string) {
    const kp = x25519.keygen();
    this.sk = kp.secretKey; this.pub = b64(kp.publicKey);
  }
  get ready() { return !!this.key; }
  /** kunci publik lawan diterima (dari join/hello/start) */
  setPeer(pubB64: unknown) {
    if (typeof pubB64 !== "string" || pubB64 === this.peerPub || pubB64.length > 64) return;
    try {
      const pk = unb64(pubB64);
      if (pk.length !== 32) return;
      const shared = x25519.getSharedSecret(this.sk, pk);
      this.key = sha256(new Uint8Array([...shared, ...te.encode("biliar3d-chat|" + this.room)]));
      this.peerPub = pubB64;
    } catch { /* kunci rusak: abaikan */ }
  }
  enc(obj: unknown): string | null {
    if (!this.key) return null;
    const nonce = randomBytes(24), ct = xchacha20poly1305(this.key, nonce).encrypt(te.encode(JSON.stringify(obj)));
    const out = new Uint8Array(24 + ct.length); out.set(nonce); out.set(ct, 24);
    return b64(out);
  }
  dec(e: unknown): any | null {
    if (!this.key || typeof e !== "string" || e.length > 1200) return null;
    try {
      const u = unb64(e); if (u.length < 24 + 16) return null;
      return JSON.parse(tdc.decode(xchacha20poly1305(this.key, u.slice(0, 24)).decrypt(u.slice(24))));
    } catch { return null; }
  }
}
