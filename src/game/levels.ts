/* Level Trick Shot. Setiap level sudah diverifikasi dengan solver fisika (sapu semua sudut & tenaga):
   `ideal` = jumlah tembakan minimum yang ditemukan solver. Bintang: ≤ ideal+1 = 3★, ≤ ideal+3 = 2★, ≤ maxShots = 1★. */
import type { Lang } from "../i18n";

type L3 = Record<Lang, string>;
export type Level = {
  id: string;
  name: L3;
  hint: L3;
  cue: { x: number; y: number };
  balls: { n: number; x: number; y: number }[];
  ideal: number;
};

const mk = (id: string, name: L3, hint: L3, ideal: number, cue: { x: number; y: number }, balls: Level["balls"]): Level => ({
  id, name, hint, ideal, cue, balls,
});

export const LEVELS: Level[] = [
  mk("warm",
    { id: "Pemanasan", en: "Warm-up", ja: "ウォームアップ" },
    { id: "Dua bola dekat lubang. Bidik lurus lewat garis bantu.", en: "Two balls near the pockets. Line up with the aim guide.", ja: "ポケット近くの2球。ガイド線で狙おう。" },
    2, { x: 300, y: 230 }, [{ n: 1, x: 730, y: 120 }, { n: 2, x: 190, y: 350 }]),
  mk("combo",
    { id: "Kombinasi", en: "Combo", ja: "コンビネーション" },
    { id: "Dua bola menempel di garis lubang: pukul yang belakang.", en: "Two balls touch on the pocket line: hit the rear one.", ja: "ポケットの直線上に2球が接触。後ろの球を撃とう。" },
    3, { x: 300, y: 330 }, [{ n: 1, x: 830, y: 42 }, { n: 2, x: 808, y: 53.4 }, { n: 3, x: 220, y: 380 }]),
  mk("tri",
    { id: "Segitiga", en: "Triangle", ja: "トライアングル" },
    { id: "Empat bola rapat di dekat sisi kanan. Cari tembakan yang memasukkan dua bola.", en: "Four balls bunched on the right. Look for a two-ball shot.", ja: "右側に4球が密集。2球同時を狙おう。" },
    3, { x: 200, y: 230 }, [{ n: 1, x: 760, y: 150 }, { n: 2, x: 786, y: 162 }, { n: 3, x: 760, y: 176 }, { n: 4, x: 786, y: 188 }]),
  mk("block",
    { id: "Barikade", en: "Roadblock", ja: "ロードブロック" },
    { id: "Bola berbaris di satu garis. Pantulkan bola ke bola lain.", en: "Balls lined up in a row. Use one ball to move another.", ja: "球が一直線に並ぶ。球で球を動かそう。" },
    3, { x: 200, y: 230 }, [{ n: 1, x: 330, y: 230 }, { n: 2, x: 460, y: 232 }, { n: 3, x: 590, y: 228 }, { n: 4, x: 720, y: 230 }]),
  mk("center",
    { id: "Gugusan Tengah", en: "Center Cluster", ja: "センタークラスター" },
    { id: "Gugusan di tengah meja. Pecahkan dengan hati-hati.", en: "A cluster in the middle. Break it up carefully.", ja: "テーブル中央の塊。慎重に崩そう。" },
    3, { x: 180, y: 230 }, [{ n: 1, x: 440, y: 215 }, { n: 2, x: 470, y: 232 }, { n: 3, x: 440, y: 250 }, { n: 4, x: 500, y: 200 }, { n: 5, x: 500, y: 262 }]),
  mk("rail",
    { id: "Menempel Rel", en: "Rail Huggers", ja: "レール際" },
    { id: "Bola menempel di rel. Gunakan sudut tipis.", en: "Balls frozen near the rails. Use thin cuts.", ja: "レール際の球。薄く切って狙おう。" },
    4, { x: 460, y: 300 }, [{ n: 1, x: 120, y: 30 }, { n: 2, x: 460, y: 26 }, { n: 3, x: 800, y: 432 }, { n: 4, x: 600, y: 435 }]),
  mk("zig",
    { id: "Zig-zag", en: "Zig-zag", ja: "ジグザグ" },
    { id: "Lima bola selang-seling atas dan bawah.", en: "Five balls alternating top and bottom.", ja: "上下に交互に並ぶ5球。" },
    4, { x: 150, y: 230 }, [{ n: 1, x: 300, y: 80 }, { n: 2, x: 420, y: 380 }, { n: 3, x: 560, y: 90 }, { n: 4, x: 690, y: 370 }, { n: 5, x: 800, y: 230 }]),
  mk("ring",
    { id: "Cincin", en: "The Ring", ja: "リング" },
    { id: "Enam bola melingkar. Satu tembakan bisa memasukkan dua.", en: "Six balls in a circle. One shot can sink two.", ja: "円状に並ぶ6球。1打で2球も可能。" },
    4, { x: 130, y: 230 }, [1, 2, 3, 4, 5, 6].map((n, k) => ({ n, x: Math.round(560 + 95 * Math.cos((k * Math.PI) / 3)), y: Math.round(230 + 95 * Math.sin((k * Math.PI) / 3)) }))),
  mk("far",
    { id: "Sudut Jauh", en: "Far Corners", ja: "遠いコーナー" },
    { id: "Bola tersebar ke semua sudut. Rencanakan posisi bola putih.", en: "Balls spread to every corner. Plan your cue ball position.", ja: "四隅に散らばる球。手球の位置を考えよう。" },
    4, { x: 460, y: 230 }, [{ n: 1, x: 80, y: 80 }, { n: 2, x: 840, y: 80 }, { n: 3, x: 80, y: 380 }, { n: 4, x: 840, y: 380 }, { n: 5, x: 460, y: 90 }, { n: 6, x: 460, y: 370 }]),
  mk("gaunt",
    { id: "Ujian Akhir", en: "The Gauntlet", ja: "ガントレット" },
    { id: "Sembilan bola, enam tembakan ideal. Untuk para ahli.", en: "Nine balls, six ideal shots. For experts.", ja: "9球・理想は6打。上級者向け。" },
    6, { x: 120, y: 120 }, [{ n: 1, x: 260, y: 300 }, { n: 2, x: 340, y: 210 }, { n: 3, x: 420, y: 120 }, { n: 4, x: 500, y: 230 }, { n: 5, x: 580, y: 340 }, { n: 6, x: 660, y: 250 }, { n: 7, x: 740, y: 160 }, { n: 8, x: 820, y: 70 }, { n: 9, x: 800, y: 390 }]),
];

export const maxShots = (l: Level) => l.ideal + 4;
export const starsFor = (l: Level, shots: number) => (shots <= l.ideal + 1 ? 3 : shots <= l.ideal + 3 ? 2 : 1);
