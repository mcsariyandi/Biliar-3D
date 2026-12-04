/* Mode Karier: naik dari biliar kampung ke panggung internasional, melawan karakter dengan gaya main berbeda. */
export type Stage = {
  id: string; name: string; city: { id: string; en: string; ja: string };
  mode: "8ball" | "9ball" | "snooker" | "carom"; skill: 0 | 1 | 2 | 3;
  style: "seimbang" | "agresif" | "bertahan" | "spin"; venue: "classic" | "bar" | "lux" | "rooftop"; race?: number;
};
const C = (id: string, en: string, ja: string) => ({ id, en, ja });
export const STAGES: Stage[] = [
  { id: "c1", name: "Pak Darto", city: C("Pos Ronda Kampung", "Village Guard Post", "村の詰所"), mode: "8ball", skill: 0, style: "seimbang", venue: "classic" },
  { id: "c2", name: "Bang Ucok", city: C("Warung Kopi Medan", "Medan Coffee Stall", "メダンのカフェ"), mode: "8ball", skill: 0, style: "agresif", venue: "bar" },
  { id: "c3", name: "Mbak Sari", city: C("Kafe Jogja", "Jogja Café", "ジョグジャのカフェ"), mode: "9ball", skill: 1, style: "spin", venue: "bar" },
  { id: "c4", name: "Koh Hendra", city: C("Klub Surabaya", "Surabaya Club", "スラバヤのクラブ"), mode: "8ball", skill: 1, style: "bertahan", venue: "classic" },
  { id: "c5", name: "Om Rudi", city: C("Karambol Bandung", "Bandung Carom Hall", "バンドンのキャロム場"), mode: "carom", skill: 1, style: "seimbang", venue: "classic", race: 6 },
  { id: "c6", name: "Bli Made", city: C("Rooftop Bali", "Bali Rooftop", "バリの屋上"), mode: "9ball", skill: 1, style: "agresif", venue: "rooftop" },
  { id: "c7", name: "Daeng Rahman", city: C("Kejuaraan Makassar", "Makassar Championship", "マカッサル選手権"), mode: "snooker", skill: 2, style: "bertahan", venue: "lux" },
  { id: "c8", name: "Nona Clara", city: C("Final Nasional Jakarta", "Jakarta National Final", "ジャカルタ全国決勝"), mode: "8ball", skill: 2, style: "spin", venue: "lux" },
  { id: "c9", name: "Kenji Sato", city: C("Tokyo Open", "Tokyo Open", "東京オープン"), mode: "9ball", skill: 2, style: "seimbang", venue: "rooftop" },
  { id: "c10", name: "Marco Rossi", city: C("Grand Prix Milan", "Milan Grand Prix", "ミラノGP"), mode: "carom", skill: 2, style: "spin", venue: "lux", race: 8 },
  { id: "c11", name: "James Whitmore", city: C("Masters London", "London Masters", "ロンドン・マスターズ"), mode: "snooker", skill: 3, style: "bertahan", venue: "lux" },
  { id: "c12", name: "\"The Ghost\" Lee", city: C("Final Dunia Las Vegas", "Las Vegas World Final", "ラスベガス世界決勝"), mode: "8ball", skill: 3, style: "agresif", venue: "rooftop" },
];
