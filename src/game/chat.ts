/* Chat dalam pertandingan online: pembersihan teks & sensor kata kasar sederhana. */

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
