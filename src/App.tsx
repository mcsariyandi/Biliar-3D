import { useEffect, useRef, useState, type ReactElement } from "react";
import { createEngine, type CamMode, type OverInfo, type Settings, type UiState } from "./game/engine";
import { LANGS, detectLang, isLang, translate, lvName, lvHint, cityName, type Key } from "./i18n";
import { LEVELS, WORLDS, levelsOf, dailyLevel, dailyKey, encodeLevel, decodeLevel } from "./game/levels";
import { STAGES } from "./game/career";
import { Music, listTracks, addTracks, removeTrack, type Track, type MusicSrc } from "./game/music";
import * as store from "./game/store";
import { ROUND_KEYS, champion, newTournament, report, yourMatch, type TState } from "./game/tournament";
import { CLOTHS, CUES, NEONS, WOODS, clothPalette, cueSwatch, neonSwatch, woodSwatch } from "./game/themes";
import { Link, Matchmaker, Spectator, watchLive, NET_VERSION, claimNick, nickKey, cleanCode, newRoomCode, postDaily, fetchDaily, myDeviceId, type Role, type DailyEntry, type LiveMatch } from "./game/net";
import { cleanChat, CHAT_MAX, QUICK_CHAT } from "./game/chat";
import {
  ActionButton,
  BallIcon,
  ModeIcon,
  PhoneIcon,
  TrophyIcon,
  CameraIcon,
  CloseIcon,
  FieldLabel,
  GlobeIcon,
  MenuIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PrevIcon,
  ReplayIcon,
  Rich,
  RoundBtn,
  Segmented,
  Stat,
  Swatch,
  NavIcon,
  LangPicker,
  Tile,
  Toggle,
} from "./ui";

type Engine = ReturnType<typeof createEngine>;
type StartOpts = { vs?: "cpu" | "two"; level?: number; oppName?: string; oppSkill?: number; daily?: boolean; custom?: any; layout?: any; career?: any; race?: number };
type Tab = "home" | "stats" | "custom" | "settings" | "help";
type Opp = "cpu" | "two" | "online";
type Online = {
  role: Role | "spectator"; code: string; mode: string; status: "lobby" | "playing" | "full" | "badver";
  server: boolean; peer: boolean; peerName: string; waitAgain?: boolean; gid?: string; resuming?: boolean; mm?: boolean; oppRating?: number; viewers?: number;
};
const ONLINE_MODES = ["8ball", "9ball", "snooker"] as const;
type AppSettings = Settings & {
  name: string; path: boolean; vibe: boolean; cine: boolean;
  sfxVol: number; crowdOn: boolean; crowdVol: number; musicOn: boolean; musicVol: number; musicSrc: MusicSrc; venue: string; listed: boolean;
};
type Session = {
  code: string; role: Role; mode: string; gid: string; first: number; gameNo: number;
  names: string[]; peerName: string; t: number; st: any;
};
const SESSION_KEY = "biliar3d.online";
const loadSession = (): Session | null => {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    if (s && s.code && s.gid && s.st && Date.now() - s.t < 6 * 3600 * 1000) return s;
  } catch { /* abaikan */ }
  return null;
};
const EMOTES = ["👍", "😅", "🔥", "😮", "🙏", "🤝", "⏳", "😂"];
type View = Tab | "trick" | "tour" | "career";

const isTouch = () => { try { return navigator.maxTouchPoints > 0; } catch { return false; } };
const DEFAULTS = (): AppSettings => ({
  guide: true, sound: true, diff: 1, lang: detectLang(),
  cloth: "green", wood: "mahogany", cue: "classic", cam: "tilt", autoReplay: true, neonA: "#31e6ff", neonB: "#ff3df0",
  gfx: isTouch() ? "med" : "high", name: "", path: true, vibe: true, cine: true,
  sfxVol: 1, crowdOn: true, crowdVol: 0.7, musicOn: true, musicVol: 0.35, musicSrc: "auto", venue: "classic", listed: true,
});

function loadSettings(): AppSettings {
  const d = DEFAULTS();
  try {
    Object.assign(d, JSON.parse(localStorage.getItem("biliar8") || "{}"));
    if (!isLang(d.lang)) d.lang = detectLang();
    if (!CLOTHS.some((c) => c.id === d.cloth)) d.cloth = "green";
    if (!WOODS.some((c) => c.id === d.wood)) d.wood = "mahogany";
    if (!CUES.some((c) => c.id === d.cue)) d.cue = "classic";
    if (!["top", "tilt", "cue", "free"].includes(d.cam)) d.cam = "top";
    d.autoReplay = d.autoReplay !== false;
    if (!["high", "med", "low"].includes(d.gfx as string)) d.gfx = DEFAULTS().gfx;
    if (typeof d.name !== "string") d.name = "";
    for (const k of ["path", "vibe", "cine", "crowdOn", "musicOn"] as const) d[k] = d[k] !== false;
    for (const k of ["sfxVol", "crowdVol", "musicVol"] as const) if (!Number.isFinite(d[k])) d[k] = DEFAULTS()[k];
    if (!["auto", "lounge", "chill", "neon", "mine"].includes(d.musicSrc)) d.musicSrc = "auto";
    if (!["classic", "bar", "lux", "rooftop"].includes(d.venue)) d.venue = "classic";
    if (!store.cueUnlocked(d.cue)) d.cue = "classic";
  } catch {
    /* ignore */
  }
  return d;
}

function goFullscreen() {
  try {
    const el: any = document.documentElement;
    const p = (el.requestFullscreen || el.webkitRequestFullscreen || function () {}).call(el);
    if (p && p.catch) p.catch(() => {});
    const o: any = screen.orientation;
    if (o && o.lock) o.lock("landscape").catch(() => {});
  } catch {
    /* ignore */
  }
}

const HOW: Key[][] = [
  ["how1h", "how1t"],
  ["how2h", "how2t"],
  ["how3h", "how3t"],
  ["how4h", "how4t"],
  ["how5h", "how5t"],
];
const HELP_MODES = ["helpOnline", "helpElev", "helpProg", "help9", "helpSn", "helpTrick", "helpDaily", "helpCareer", "helpCarom", "helpTour", "helpTime", "helpNeon", "helpCam", "helpReplay"] as const;

const MODES: { id: string; opp: boolean }[] = [
  { id: "8ball", opp: true },
  { id: "9ball", opp: true },
  { id: "snooker", opp: true },
  { id: "carom", opp: true },
  { id: "neon", opp: true },
  { id: "career", opp: false },
  { id: "tournament", opp: false },
  { id: "trick", opp: false },
  { id: "time", opp: false },
  { id: "practice", opp: false },
];

const overlay =
  "fixed inset-0 z-10 flex items-center justify-center bg-[radial-gradient(ellipse_at_center,rgba(6,9,8,.55),rgba(3,5,4,.88))] p-2.5";
const card = "glass relative rounded-[22px]";
const menuOverlay =
  "fixed inset-0 z-10 flex items-center justify-center bg-black/35 px-[max(10px,env(safe-area-inset-left))] py-[max(8px,env(safe-area-inset-top))]";
const pillGold = "btn-gold flex h-8 cursor-pointer touch-manipulation items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-bold active:scale-95";
const pillGhost = "btn-ghost flex h-8 cursor-pointer touch-manipulation items-center rounded-full px-3 text-[12px] font-semibold active:scale-95";
const topBase = "calc(env(safe-area-inset-top, 0px) + clamp(46px, 15dvh, 66px) + 8px)";
const rightPos = "calc(env(safe-area-inset-right, 0px) + 8px)";

const REPO = "mcsariyandi/Biliar-3D";
/** link unduhan permanen APK terbaru (aset bernama tetap di setiap rilis) */
const APK_URL = `https://github.com/${REPO}/releases/latest/download/Biliar3D.apk`;
const WEB_CHOICE_KEY = "biliar3d.webchoice";
/** true bila versi a lebih baru dari b (mis. "13.9" > "13.8", "14.1" > "13.20") */
function isNewer(a: string, b: string) {
  const x = a.split(".").map((v) => parseInt(v, 10) || 0), y = b.split(".").map((v) => parseInt(v, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; }
  return false;
}
/** Ambil poin "Baru di versi ini" dari catatan rilis GitHub (markdown) */
function releaseNotes(body: string) {
  const lines = body.split(/\r?\n/);
  let i = lines.findIndex((l) => /^#+\s*(baru|new)/i.test(l.trim()));
  if (i < 0) i = 0; else i++;
  const out: string[] = [];
  for (; i < lines.length && out.length < 6; i++) {
    const l = lines[i].trim();
    if (/^#/.test(l) && out.length) break;
    if (/^[-*]\s+/.test(l)) out.push(l.replace(/^[-*]\s+/, "").replace(/\*\*/g, "").replace(/\*/g, "").slice(0, 160));
  }
  return out;
}

const fmtDur = (ms: number) => {
  const m = Math.floor(ms / 60000);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const [settings, setSettings] = useState<AppSettings>(loadSettings);
  const settingsRef = useRef(settings);
  const [menu, setMenu] = useState(true);
  const [view, setView] = useState<View>("home");
  const [active, setActive] = useState(false);
  const [over, setOver] = useState<OverInfo | null>(null);
  const roomParam = (() => { try { return cleanCode(new URLSearchParams(location.search).get("room") || ""); } catch { return ""; } })();
  const [opp, setOpp] = useState<Opp>(roomParam || loadSession() ? "online" : "cpu");
  const [online, setOnline] = useState<Online | null>(null);
  const onlineRef = useRef<Online | null>(null);
  onlineRef.current = online;
  const linkRef = useRef<Link | null>(null);
  const peerNameRef = useRef("");
  const namesRef = useRef<string[]>([]);
  const firstRef = useRef(0);
  const [resumeOffer, setResumeOffer] = useState<Session | null>(() => loadSession());
  const gameNo = useRef(0);
  const [onMode, setOnMode] = useState<string>("8ball");
  const [joinCode, setJoinCode] = useState(roomParam);
  const [copied, setCopied] = useState(false);
  const [cueHint, setCueHint] = useState("");
  const [st, setSt] = useState<UiState | null>(null);
  const [camOpen, setCamOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [tour, setTour] = useState<TState | null>(() => (store.profile.tour.saved as TState | null) || null);
  const tourRef = useRef(tour);
  const lastStart = useRef<{ m: string; o: StartOpts }>({ m: "8ball", o: {} });
  const [board, setBoard] = useState<{ list: DailyEntry[] | null } | null>(null);
  const [codeIn, setCodeIn] = useState("");
  const [codeErr, setCodeErr] = useState(false);
  const [myLv, setMyLv] = useState(() => store.myLevels());
  const editSrc = useRef<{ cue: { x: number; y: number }; balls: { n: number; x: number; y: number }[] } | null>(null);
  const [openWorld, setOpenWorld] = useState(1);
  /* ---- Keluar dari aplikasi (khusus APK Android) ---- */
  const isApp = !!(window as any).AndroidBridge?.exitApp;
  const [confirmExit, setConfirmExit] = useState(false);
  const exitApp = () => {
    setConfirmExit(false);
    try { if (linkRef.current || specRef.current) leaveOnline(); } catch { /* abaikan */ }
    if (mmRef.current) stopSearch();
    musicRef.current?.pause();
    engineRef.current?.appPause(); // simpan waktu main & statistik
    window.setTimeout(() => { try { (window as any).AndroidBridge.exitApp(); } catch { /* abaikan */ } }, 300);
  };
  /* ---- Cek versi APK terbaru di GitHub Releases (sekali tiap aplikasi dibuka) ---- */
  const [newVer, setNewVer] = useState<{ ver: string; cur: string; apk: string; page: string; notes: string[] } | null>(null);
  useEffect(() => {
    const br = (window as any).AndroidBridge;
    const force = /[?&]updcheck=([\d.]+)/.exec(location.search);
    let cur = force ? force[1] : "";
    try { if (!cur && br?.version) cur = String(br.version() || ""); } catch { /* abaikan */ }
    if (!cur) cur = String(import.meta.env.VITE_APP_VERSION || "");
    if (!(br?.isApp || force) || !/^\d+(\.\d+)*$/.test(cur)) return; // hanya di aplikasi Android
    const ctl = new AbortController();
    const tm = window.setTimeout(() => {
      fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { signal: ctl.signal, headers: { Accept: "application/vnd.github+json" } })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!d || d.draft || d.prerelease) return;
          const ver = String(d.tag_name || "").replace(/^v/i, "");
          if (!isNewer(ver, cur)) return;
          const apk = (d.assets || []).find((a: { name: string }) => /\.apk$/i.test(a.name));
          setNewVer({ ver, cur, apk: apk ? apk.browser_download_url : "", page: d.html_url || `https://github.com/${REPO}/releases/latest`, notes: releaseNotes(String(d.body || "")) });
        })
        .catch(() => { /* tanpa internet: dicek lagi saat aplikasi dibuka berikutnya */ });
    }, 2500);
    return () => { clearTimeout(tm); ctl.abort(); };
  }, []);
  /* ---- Dibuka lewat web (mis. Vercel): tawarkan pasang APK atau main langsung di browser ---- */
  const isAndroidUA = /Android/i.test(navigator.userAgent);
  const [webChoice, setWebChoice] = useState(() => {
    if ((window as any).AndroidBridge) return false;
    const q = location.search;
    if (/[?&]webchoice\b/.test(q)) return true;
    if (/[?&]debug\b/.test(q)) return false;
    try { if (localStorage.getItem(WEB_CHOICE_KEY) === "web") return false; } catch { /* abaikan */ }
    return true;
  });
  const [webRemember, setWebRemember] = useState(false);
  const [apkStarted, setApkStarted] = useState(false);
  const chooseWeb = () => {
    if (webRemember) { try { localStorage.setItem(WEB_CHOICE_KEY, "web"); } catch { /* abaikan */ } }
    setWebChoice(false);
  };
  const openExternal = (url: string) => {
    const br = (window as any).AndroidBridge;
    try { if (br?.openUrl && br.openUrl(url)) return; } catch { /* lanjut */ }
    window.open(url, "_blank", "noopener");
  };
  /* ---- Nickname wajib saat pertama membuka aplikasi ---- */
  const nickOk = (v: string) => v.trim().length >= 2;
  const [nickDraft, setNickDraft] = useState("");
  const [nameDraft, setNameDraft] = useState(settings.name);
  const [nickBusy, setNickBusy] = useState(false);
  const [nickErr, setNickErr] = useState<"" | "taken" | "offline">("");
  const [nameMsg, setNameMsg] = useState<"" | "taken" | "offline" | "saved">("");
  // nickname yang sudah ada ternyata dipakai orang lain → wajib pilih nama baru
  const [nickLost, setNickLost] = useState("");
  const needNick = !nickOk(settings.name) || !!nickLost;
  const NICK_OK_KEY = "biliar3d.nickok";
  const markNick = (n: string) => { try { localStorage.setItem(NICK_OK_KEY, nickKey(n)); } catch { /* abaikan */ } };
  const submitNick = async () => {
    const n = nickDraft.trim().slice(0, 14);
    if (!nickOk(n) || nickBusy) return;
    engineRef.current?.audio();
    setNickBusy(true); setNickErr("");
    const r = await claimNick(n);
    setNickBusy(false);
    if (r === "taken") { setNickErr("taken"); return; }
    // tanpa internet tetap boleh main; nama dicek ulang begitu tersambung
    if (r === "ok") markNick(n); else { try { localStorage.removeItem(NICK_OK_KEY); } catch { /* abaikan */ } }
    setNickLost(""); upd({ name: n });
  };
  // setiap aplikasi dibuka: perbarui klaim nickname; ulangi berkala bila belum tersambung
  useEffect(() => {
    let alive = true, tm = 0;
    const check = async (tries: number) => {
      const n = settingsRef.current.name.trim();
      if (!alive || !nickOk(n)) return;
      const r = await claimNick(n);
      if (!alive || settingsRef.current.name.trim() !== n) return;
      if (r === "ok") markNick(n);
      else if (r === "taken") { setNickLost(n); setNickDraft(""); setNickErr(""); }
      else if (tries < 20) tm = window.setTimeout(() => check(tries + 1), 30000);
    };
    tm = window.setTimeout(() => check(0), 2500);
    return () => { alive = false; clearTimeout(tm); };
  }, []);
  const saveName = async () => {
    const n = nameDraft.trim().slice(0, 14), old = settings.name;
    if (!nickOk(n) || nickBusy) return;
    if (nickKey(n) === nickKey(old)) { upd({ name: n }); setNameMsg("saved"); return; }
    setNickBusy(true); setNameMsg("");
    const r = await claimNick(n, old);
    setNickBusy(false);
    if (r === "ok") { markNick(n); upd({ name: n }); setNameMsg("saved"); }
    else setNameMsg(r);
  };
  useEffect(() => { setNameDraft(settings.name); }, [settings.name]);
  // ganti nickname: perbarui juga nama di papan skor harian hari ini (kalau sudah main)
  useEffect(() => {
    if (!nickOk(settings.name)) return;
    const key = dailyKey(), rec = store.profile.daily[key];
    if (!rec) return;
    const tm = window.setTimeout(() => postDaily(key, { name: settings.name.trim().slice(0, 14), shots: rec.shots, ms: rec.ms, u: myDeviceId() }), 1500);
    return () => clearTimeout(tm);
  }, [settings.name]);
  /* ---- Musik latar ---- */
  const musicRef = useRef<Music | null>(null);
  const [nowPlaying, setNowPlaying] = useState("");
  const [tracks, setTracks] = useState<Track[]>([]);
  const [addingMusic, setAddingMusic] = useState(false);
  const musicFile = useRef<HTMLInputElement>(null);
  useEffect(() => { listTracks().then(setTracks).catch(() => {}); }, []);
  const syncMusic = () => {
    let m = musicRef.current;
    if (!m) {
      const bus = engineRef.current?.musicBus();
      if (!bus) return;
      m = new Music(); m.attach(bus.ctx, bus.out); m.onChange = (x) => setNowPlaying(x.title);
      musicRef.current = m;
    }
    const s = settingsRef.current;
    m.setVolume(s.musicVol);
    m.set({ on: s.musicOn, src: s.musicSrc, neon: !!engineRef.current?.isNeon() });
  };
  const restartMine = async () => {
    const m = musicRef.current;
    if (m && m.on && m.style() === "mine") { m.stopAll(); await m.start(); }
  };
  const onMusicFiles = async (fl: FileList | null) => {
    if (!fl || !fl.length) return;
    setAddingMusic(true);
    try { await addTracks(Array.from(fl)); setTracks(await listTracks()); } catch { /* abaikan */ }
    setAddingMusic(false);
    if (musicFile.current) musicFile.current.value = "";
    if (settingsRef.current.musicSrc !== "mine") upd({ musicSrc: "mine" }); else restartMine();
  };

  const t = (k: Key, p?: Record<string, string | number>) => translate(settings.lang, k, p);
  const td = (k: string, p?: Record<string, string | number>) => translate(settings.lang, k as Key, p);

  useEffect(() => {
    const eng = createEngine(
      canvasRef.current!,
      {
        onOver: (info) => onOverRef.current(info),
        onState: setSt,
        onNetSave: (st) => saveSessionRef.current(st),
      },
      settingsRef.current
    );
    engineRef.current = eng;
    if (location.search.includes("debug")) { (window as any).__eng = eng; (window as any).__setMenu = setMenu; }
    return () => {
      eng.destroy();
      engineRef.current = null;
    };
  }, []);
  const onOverRef = useRef<(info: OverInfo) => void>(() => {});
  onOverRef.current = (info: any) => {
          setActive(false);
          // tantangan harian: simpan rekor & kirim ke papan skor online
          if (info.mode === "trick" && info.kind === "daily" && info.won) {
            const best = store.recordDaily(info.key, info.shots, info.ms);
            if (best) postDaily(info.key, { name: myName("host"), shots: info.shots, ms: info.ms, u: myDeviceId() });
          }
          // karier: buka tahap berikutnya
          if (info.mode === "career" && info.won && info.stage != null) store.careerWin(info.stage, STAGES[info.stage].id);
          // peringkat: hanya untuk pertandingan Main cepat
          const o = onlineRef.current;
          if (info.online && o?.mm && info.won != null && o.oppRating != null) {
            const d = store.rateGame(o.oppRating, !!info.won);
            info = { ...info, extra: t("ratingDelta", { d: (d > 0 ? "+" : "") + d, r: store.profile.rating }) };
          }
          if (info.mode === "tournament" && info.won !== null && tourRef.current) {
            const nt = report(tourRef.current, !!info.won);
            store.profile.tour.saved = nt;
            if (nt.status !== "active") {
              store.profile.tour.played++;
              if (nt.status === "won") { store.profile.tour.titles++; store.unlock("champ"); }
            }
            store.save();
            tourRef.current = nt;
            setTour(nt);
          }
          setOver(info);
  };

  useEffect(() => {
    engineRef.current?.setUi(menu, over !== null);
  }, [menu, over]);

  useEffect(() => {
    settingsRef.current = settings;
    engineRef.current?.setSettings(settings);
    if (musicRef.current) syncMusic();
    document.documentElement.lang = settings.lang;
    document.title = translate(settings.lang, "docTitle");
    try {
      localStorage.setItem("biliar8", JSON.stringify(settings));
    } catch {
      /* ignore */
    }
  }, [settings]);

  const [pending, setPending] = useState<{ m: string; o: StartOpts } | null>(null);
  // Saat permainan masih berjalan, mulai mode lain harus dikonfirmasi dulu
  const start = (m: string, o: StartOpts = {}) => {
    if (active && menu && !over) { setPending({ m, o }); return; }
    doStart(m, o);
  };
  const doStart = (m: string, o: StartOpts = {}) => {
    const e = engineRef.current;
    if (!e) return;
    if (linkRef.current || specRef.current) leaveOnline();
    if (mmRef.current) stopSearch();
    setPending(null);
    e.audio();
    goFullscreen();
    lastStart.current = { m, o };
    e.newGame(m, o);
    syncMusic();
    setActive(true);
    setOver(null);
    setMenu(false);
    setCamOpen(false);
  };

  const click = (fn: () => void) => () => {
    engineRef.current?.audio();
    engineRef.current?.ui();
    fn();
    syncMusic();
  };

  const upd = (p: Partial<AppSettings>) => setSettings((s) => ({ ...s, ...p }));

  /* ---------------- Online ---------------- */
  const myName = (role: Role) => (settingsRef.current.name || "").trim().slice(0, 14) || t(role === "host" ? "p1" : "p2");
  const clearSession = () => { try { localStorage.removeItem(SESSION_KEY); } catch { /* abaikan */ } };
  const saveSession = (st: any) => {
    const o = onlineRef.current;
    if (!st || !o) { if (!st) clearSession(); return; }
    const sess: Session = {
      code: o.code, role: o.role as Role, mode: st.mode || o.mode, gid: o.gid || "", first: firstRef.current, gameNo: gameNo.current,
      names: namesRef.current, peerName: peerNameRef.current, t: Date.now(), st,
    };
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(sess)); } catch { /* abaikan */ }
  };
  const saveSessionRef = useRef(saveSession);
  saveSessionRef.current = saveSession;
  const specRef = useRef<Spectator | null>(null);
  const leaveOnline = () => {
    linkRef.current?.close();
    linkRef.current = null;
    if (specRef.current) { specRef.current.close(); specRef.current = null; setActive(false); }
    engineRef.current?.netDetach();
    setOnline(null); setEmoOpen(false);
    clearSession();
    specSeen.current.clear(); liveT0.current = 0; peerPriv.current = false;
    setChatLog([]); setChatOpen(false); setUnread(0); setChatPeek([]); setChatDraft("");
  };
  const enterGame = () => {
    setOnline((o) => o && { ...o, status: "playing", waitAgain: false, resuming: false });
    setActive(true); setOver(null); setMenu(false); setCamOpen(false); setPending(null); setResumeOffer(null);
  };
  const newGid = () => Math.random().toString(36).slice(2, 10);
  const hostStart = () => {
    const o = onlineRef.current, e = engineRef.current, link = linkRef.current;
    if (!o || !e || !link) return;
    const names = [myName("host"), peerNameRef.current || t("p2")];
    const first = gameNo.current % 2; gameNo.current++;
    const gid = newGid();
    namesRef.current = names; firstRef.current = first;
    onlineRef.current = { ...o, gid };
    setOnline((x) => x && { ...x, gid });
    e.audio();
    e.newGame(o.mode, { net: { link, me: 0, names, first } } as any);
    link.send("start", { mode: o.mode, names, first, gid, gameNo: gameNo.current, snap: e.netSnapshot(), v: NET_VERSION });
    lastStart.current = { m: o.mode, o: {} };
    enterGame();
    pubLive();
  };
  const startFrom = (d: any, sync: any) => {
    const e = engineRef.current, link = linkRef.current, o = onlineRef.current;
    if (!e || !link || !d || !o) return;
    if (d.v !== NET_VERSION) { setOnline((x) => x && { ...x, status: "badver" }); return; }
    const me = o.role === "host" ? 0 : 1;
    peerNameRef.current = d.names?.[1 - me] || "";
    namesRef.current = d.names || []; firstRef.current = d.first || 0;
    if (typeof d.gameNo === "number") gameNo.current = d.gameNo;
    onlineRef.current = { ...o, gid: d.gid, mode: d.mode };
    setOnline((x) => x && { ...x, mode: d.mode, gid: d.gid, peerName: peerNameRef.current });
    e.audio();
    e.newGame(d.mode, { net: { link, me, names: d.names, first: d.first, snap: sync ? { b: sync.b } : d.snap } } as any);
    if (sync) e.netApplySync(sync);
    lastStart.current = { m: d.mode, o: {} };
    enterGame();
    pubLive();
  };
  /** Status game kita untuk dicocokkan dengan lawan saat menyambung ulang. */
  const myGameState = (gid: string) => {
    const e = engineRef.current;
    if (e?.netActive() && onlineRef.current?.gid === gid) return e.netSyncState();
    const sv = loadSession();
    return sv && sv.gid === gid ? sv.st : null;
  };
  const sendSync = (st: any) => {
    const o = onlineRef.current, link = linkRef.current;
    if (!o || !link || !st) return;
    link.send("sync", { gid: o.gid, mode: st.mode || o.mode, names: namesRef.current, first: firstRef.current, gameNo: gameNo.current, st, v: NET_VERSION });
  };
  const onNet = (tp: string, d: any) => {
    const o = onlineRef.current, link = linkRef.current;
    if (!o || !link || tp === "specsync") return;
    if ((tp === "join" || tp === "hello") && o.role === "host") peerPriv.current = !!d?.priv;
    if (tp === "join" && o.role === "host") {
      if (d?.v !== NET_VERSION) { link.send("badver", {}); return; }
      peerNameRef.current = String(d?.name || "").slice(0, 14);
      setOnline((x) => x && { ...x, peerName: peerNameRef.current });
      hostStart();
    } else if (tp === "hello") {
      // lawan menyambung ulang: yang statusnya lebih baru (atau host bila sama) mengirim sinkron
      if (d?.v !== NET_VERSION) { link.send("badver", {}); return; }
      if (d?.name) peerNameRef.current = String(d.name).slice(0, 14);
      const mine = o.gid && d.gid === o.gid ? myGameState(d.gid) : null;
      if (!mine) { if (o.role === "host" && !engineRef.current?.netActive()) hostStart(); return; }
      // yang game-nya masih berjalan selalu jadi sumber; kalau sama-sama (tidak) berjalan: versi lebih baru, seri → host
      const myActive = !!engineRef.current?.netActive(), theirActive = !!d.active;
      const iSend = myActive !== theirActive ? myActive
        : (mine.ver || 0) !== (d.ver || 0) ? (mine.ver || 0) > (d.ver || 0) : o.role === "host";
      if (iSend) sendSync(mine); else link.send("needsync", {});
    } else if (tp === "needsync") {
      const mine = o.gid ? myGameState(o.gid) : null;
      if (mine) sendSync(mine);
    } else if (tp === "sync") {
      if (!d?.st) return;
      const e = engineRef.current;
      if (e?.netActive() && onlineRef.current?.gid === d.gid) e.netApplySync(d.st);
      else startFrom(d, d.st);
    } else if (tp === "start" && o.role === "guest") startFrom(d, null);
    else if (tp === "again" && o.role === "host") hostStart();
    else if (tp === "full" && o.role === "guest") setOnline((x) => x && { ...x, status: "full" });
    else if (tp === "badver") setOnline((x) => x && { ...x, status: "badver" });
    else if (tp === "emo") showEmote(o.role === "host" ? 1 : 0, Number(d?.i) || 0);
    else if (tp === "chat") addChat(o.role === "host" ? 1 : 0, peerNameRef.current || t(o.role === "host" ? "p2" : "p1"), d, false);
    else if (tp === "viewers") setViewers(Number(d?.n) || 0);
    else engineRef.current?.netMessage(tp, d);
  };
  const onNetRef = useRef(onNet);
  onNetRef.current = onNet;
  /* ---- Daftar live & jumlah penonton (dikelola host) ---- */
  const specSeen = useRef(new Map<string, number>());
  const liveT0 = useRef(0);
  const peerPriv = useRef(false);
  const setViewers = (n: number) => {
    n = Math.max(0, Math.min(999, Math.round(n)));
    if (onlineRef.current) onlineRef.current = { ...onlineRef.current, viewers: n };
    setOnline((x) => (x && x.viewers !== n ? { ...x, viewers: n } : x));
  };
  const viewerCount = () => {
    const now = Date.now();
    for (const [k, v] of specSeen.current) if (now - v > 26000) specSeen.current.delete(k);
    return specSeen.current.size;
  };
  const pubLive = () => {
    const o = onlineRef.current, link = linkRef.current;
    if (!o || !link || o.role !== "host") return;
    if (!settingsRef.current.listed || peerPriv.current || !o.peer || !engineRef.current?.netActive()) { link.setLive(null); return; }
    if (!liveT0.current) liveT0.current = Date.now();
    link.setLive({ mode: o.mode, names: namesRef.current, t0: liveT0.current, w: viewerCount() });
  };
  const countViewers = () => {
    const o = onlineRef.current, link = linkRef.current;
    if (!o || !link || o.role !== "host") return;
    const n = viewerCount();
    if (n === (o.viewers || 0)) return;
    setViewers(n);
    link.send("viewers", { n }, false); // lawan & penonton ikut tahu
    pubLive();
  };
  const liveFns = useRef({ pubLive, countViewers });
  liveFns.current = { pubLive, countViewers };
  // penonton yang pergi tanpa pamit: hitung ulang berkala; ganti pengaturan "tampilkan di daftar" langsung berlaku
  useEffect(() => {
    if (online?.role !== "host" || online.status !== "playing") return;
    liveFns.current.pubLive();
    const iv = window.setInterval(() => liveFns.current.countViewers(), 5000);
    return () => clearInterval(iv);
  }, [online?.role, online?.status, settings.listed]);
  const openRoom = (role: Role, code: string, mode: string, resume?: Session, mmName?: string, oppRating?: number) => {
    leaveOnline();
    engineRef.current?.audio();
    gameNo.current = resume ? resume.gameNo : 0;
    peerNameRef.current = resume ? resume.peerName : "";
    namesRef.current = resume ? resume.names : []; firstRef.current = resume ? resume.first : 0;
    const link = new Link(code, role, {
      onMessage: (tp, d) => onNetRef.current(tp, d),
      // penonton baru minta status meja: host kirim gambaran lengkap (tidak andal, diulang sampai penonton tersinkron)
      onSpec: (raw) => {
        const e = engineRef.current, oo = onlineRef.current;
        if (!e?.netActive() || !oo || oo.role !== "host") return;
        let m: any = null; try { m = JSON.parse(raw); } catch { /* abaikan */ }
        if (m && typeof m.i === "string") { specSeen.current.set(m.i.slice(0, 16), Date.now()); countViewers(); }
        if (m?.s) return; // penonton ini sudah tersinkron, hanya kabar "masih menonton"
        link.send("specsync", { gid: oo.gid, mode: oo.mode, names: namesRef.current, first: firstRef.current, st: e.netSyncState(), v: NET_VERSION }, false);
      },
      onStatus: (st) => {
        const was = onlineRef.current?.peer;
        setOnline((o) => o && { ...o, server: st.server, peer: st.peer });
        if (onlineRef.current) onlineRef.current = { ...onlineRef.current, server: st.server, peer: st.peer };
        engineRef.current?.netPeer(st.peer);
        if (st.peer !== was) liveFns.current.pubLive(); // lawan putus/kembali: sembunyikan/tampilkan lagi di daftar live
        // lawan kembali setelah putus: cocokkan status game (yang versinya lebih baru / host jadi acuan)
        const e = engineRef.current, oo = onlineRef.current;
        if (st.peer && was === false && e?.netActive() && oo?.gid) {
          link.send("hello", { gid: oo.gid, ver: e.netSyncState().ver || 0, active: true, name: myName(oo.role as Role), v: NET_VERSION, priv: !settingsRef.current.listed });
        }
      },
    });
    linkRef.current = link;
    if (mmName != null) peerNameRef.current = mmName;
    const o: Online = { role, code, mode, status: "lobby", server: false, peer: false, peerName: peerNameRef.current, gid: resume?.gid, resuming: !!resume, mm: mmName != null, oppRating };
    onlineRef.current = o;
    setOnline(o);
    if (resume) {
      try { localStorage.setItem(SESSION_KEY, JSON.stringify(resume)); } catch { /* abaikan */ }
      link.send("hello", { gid: resume.gid, ver: resume.st?.ver || 0, active: false, name: myName(role), v: NET_VERSION, priv: !settingsRef.current.listed });
    } else if (role === "guest") link.send("join", { name: myName("guest"), v: NET_VERSION, priv: !settingsRef.current.listed });
  };
  /* ---- Main cepat (matchmaking) ---- */
  const [mm, setMm] = useState<{ mode: string; n: number; server: boolean } | null>(null);
  const mmRef = useRef<Matchmaker | null>(null);
  const stopSearch = () => { mmRef.current?.close(); mmRef.current = null; setMm(null); };
  const startSearch = (mode: string) => {
    leaveOnline(); mmRef.current?.close();
    engineRef.current?.audio();
    setMm({ mode, n: 0, server: false });
    mmRef.current = new Matchmaker(mode, myName("host"), store.profile.rating, {
      onMatch: (r) => { mmRef.current = null; setMm(null); openRoom(r.role, r.code, mode, undefined, r.oppName || "", r.oppRating); },
      onCount: (n, server) => setMm((x) => x && { ...x, n, server }),
    });
  };
  useEffect(() => () => { mmRef.current?.close(); }, []);
  /* ---- Mode penonton ---- */
  const [watchCode, setWatchCode] = useState("");
  const specGid = useRef("");
  const specStart = (d: any, st: any) => {
    const e = engineRef.current;
    if (!e || !d || d.v !== NET_VERSION) return;
    specGid.current = d.gid || "";
    namesRef.current = d.names || [];
    const dummy = { send() { /* penonton tidak mengirim apa pun */ }, close() { /* - */ } };
    e.audio();
    e.newGame(d.mode, { net: { link: dummy, me: -1, names: d.names, first: d.first || 0, snap: st ? { b: st.b } : d.snap } } as any);
    if (st) e.netApplySync(st);
    setOnline((x) => x && { ...x, mode: d.mode, status: "playing", gid: d.gid });
    setActive(true); setOver(null); setMenu(false); setCamOpen(false);
  };
  const startWatch = (codeArg?: string) => {
    const code = cleanCode(codeArg ?? watchCode);
    if (code.length !== 4) return;
    leaveOnline(); stopSearch(); goFullscreen();
    engineRef.current?.audio();
    const o: Online = { role: "spectator", code, mode: "8ball", status: "lobby", server: false, peer: false, peerName: "" };
    onlineRef.current = o; setOnline(o);
    specRef.current = new Spectator(code, {
      onStatus: (server) => setOnline((x) => x && { ...x, server }),
      onMessage: (tp, d, from) => {
        const e = engineRef.current;
        if (!e) return;
        if (tp === "specsync") { if (specGid.current !== d?.gid || !e.netActive()) specStart(d, d?.st); }
        else if (tp === "start") specStart(d, null);
        else if (tp === "sync") { if (e.netActive() && specGid.current === d?.gid) e.netApplySync(d.st); else specStart(d, d?.st); }
        else if (tp === "emo") showEmote(from, Number(d?.i) || 0);
        else if (tp === "chat") addChat(from, namesRef.current[from] || t(from ? "p2" : "p1"), d, false);
        else if (tp === "viewers") setViewers(Number(d?.n) || 0);
        else if (["hello", "join", "needsync", "again", "full", "badver"].includes(tp)) return;
        else (e.netMessage as unknown as (t: string, d: unknown, f: number) => void)(tp, d, from);
      },
    });
  };
  // pasangan acak yang tidak jadi tersambung (lawan sudah dapat pasangan lain): cari lagi otomatis
  useEffect(() => {
    if (!online?.mm || online.status !== "lobby") return;
    const code = online.code, mode = online.mode;
    const tm = window.setTimeout(() => {
      const o = onlineRef.current;
      if (o && o.code === code && o.status === "lobby") startSearch(mode);
    }, 14000);
    return () => clearTimeout(tm);
  }, [online?.mm, online?.status, online?.code]);
  const createRoom = () => { goFullscreen(); openRoom("host", newRoomCode(), onMode); };
  const joinRoom = () => { const c = cleanCode(joinCode); if (c.length === 4) { goFullscreen(); openRoom("guest", c, "8ball"); } };
  const resumeRoom = (sv: Session) => { goFullscreen(); setOpp("online"); openRoom(sv.role, sv.code, sv.mode, sv); };
  const flash = () => { setCopied(true); setTimeout(() => setCopied(false), 1600); };
  const copyText = async (text: string) => {
    try { const b = (window as any).AndroidBridge; if (b?.copy && b.copy(text)) return true; } catch { /* abaikan */ }
    try { await navigator.clipboard.writeText(text); return true; } catch { /* lanjut ke cara lama */ }
    try {
      const ta = document.createElement("textarea"); ta.value = text; ta.style.cssText = "position:fixed;opacity:0;left:0;top:0";
      document.body.appendChild(ta); ta.select(); const ok = document.execCommand("copy"); ta.remove(); return ok;
    } catch { return false; }
  };
  const shareCode = async (code: string) => {
    const text = t("onShareText", { code });
    const bridge = (window as any).AndroidBridge;
    if (bridge?.share) { try { bridge.share(text); return; } catch { /* abaikan */ } }
    const url = /^https?:/.test(location.protocol) && !/androidplatform/.test(location.host) ? `${location.origin}${location.pathname}?room=${code}` : undefined;
    try { if (navigator.share) { await navigator.share({ text, url }); return; } } catch { /* dibatalkan */ }
    if (await copyText(url ? `${text}\n${url}` : text)) flash();
  };
  const copyCode = async (code: string) => { if (await copyText(code)) flash(); };

  /* ---------------- Rekam replay jadi video ---------------- */
  const [rec, setRec] = useState(false);
  const recRef = useRef<MediaRecorder | null>(null);
  const [video, setVideo] = useState<{ blob: Blob; url: string; mime: string; name: string } | null>(null);
  const stopRec = () => { const r = recRef.current; if (r && r.state !== "inactive") r.stop(); };
  const recordReplay = () => {
    const e = engineRef.current, glc = document.querySelector("canvas.gl") as HTMLCanvasElement | null;
    if (!e || !glc || typeof MediaRecorder === "undefined") { toast(t("videoNo")); return; }
    // kanvas video berukuran tetap & kelipatan 16 (aman untuk encoder H.264), tidak ikut berubah walau resolusi layar berubah
    const aspect = glc.width / Math.max(1, glc.height);
    const maxW = (navigator.hardwareConcurrency || 4) <= 4 ? 960 : 1280;
    let vw = maxW, vh = Math.round(vw / aspect / 16) * 16;
    if (vh > 720) { vh = 720; vw = Math.round((vh * aspect) / 16) * 16; }
    const rc = document.createElement("canvas"); rc.width = vw; rc.height = vh;
    const rx = rc.getContext("2d", { alpha: false });
    if (!rx || !(rc as any).captureStream) { toast(t("videoNo")); return; }
    rx.fillStyle = "#0a0b0a"; rx.fillRect(0, 0, vw, vh);
    const vs: MediaStream = (rc as any).captureStream(0);
    const vt = vs.getVideoTracks()[0] as any;
    const manual = !!(vt && vt.requestFrame);
    const vs2: MediaStream = manual ? vs : (rc as any).captureStream(30);
    const dur = e.replayForRecord();
    if (!dur) return;
    const as = e.audioStream() as MediaStream | null;
    const stream = new MediaStream([...vs2.getVideoTracks(), ...(as ? as.getAudioTracks() : [])]);
    const mime = [
      'video/mp4;codecs="avc1.42E01F,mp4a.40.2"', "video/mp4;codecs=avc1", "video/mp4",
      "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm",
    ].find((m) => { try { return MediaRecorder.isTypeSupported(m); } catch { return false; } }) || "";
    let mr: MediaRecorder;
    try { mr = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: vw >= 1280 ? 6_000_000 : 4_000_000, audioBitsPerSecond: 128_000 } : undefined); }
    catch { toast(t("videoNo")); return; }
    // salin setiap frame yang digambar game ke kanvas video
    // maksimal 30 fps: beban encoder lebih ringan sehingga game tetap lancar saat merekam
    let lastCap = 0;
    e.setRecordHook((src) => {
      const now = performance.now();
      if (now - lastCap < 31) return;
      lastCap = now;
      rx.drawImage(src, 0, 0, vw, vh);
      if (manual) vt.requestFrame();
    });
    const chunks: Blob[] = [];
    mr.ondataavailable = (ev) => { if (ev.data && ev.data.size) chunks.push(ev.data); };
    mr.onstop = () => {
      engineRef.current?.setRecordHook(null);
      vs.getTracks().forEach((x) => x.stop()); if (vs2 !== vs) vs2.getTracks().forEach((x) => x.stop());
      recRef.current = null; setRec(false);
      const type = (mr.mimeType || mime || "video/webm").split(";")[0];
      const blob = new Blob(chunks, { type });
      if (!blob.size) { toast(t("videoNo")); return; }
      setVideo({ blob, url: URL.createObjectURL(blob), mime: type, name: `Biliar3D-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, "")}.${type.includes("mp4") ? "mp4" : "webm"}` });
    };
    recRef.current = mr;
    mr.start(500); setRec(true);
    // mulai putar tepat setelah perekam siap: video dimulai dari ayunan stik
    window.setTimeout(() => e.replayGo(), 250);
    window.setTimeout(stopRec, Math.min(90, dur + 2) * 1000);
  };
  // berhenti merekam saat replay selesai / ditutup
  useEffect(() => {
    if (!rec) return;
    if (!st?.replaying || st.rprog >= 1) { const tm = window.setTimeout(stopRec, 300); return () => clearTimeout(tm); }
  }, [rec, st?.replaying, st?.rprog]);
  const closeVideo = () => { if (video) URL.revokeObjectURL(video.url); setVideo(null); };
  const blobB64 = (b: Blob) => new Promise<string>((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result).split(",")[1] || "");
    fr.onerror = rej; fr.readAsDataURL(b);
  });
  const download = (v: { url: string; name: string }) => { const a = document.createElement("a"); a.href = v.url; a.download = v.name; document.body.appendChild(a); a.click(); a.remove(); };
  const saveVideo = async () => {
    if (!video) return;
    const br = (window as any).AndroidBridge;
    if (br?.saveVideo) { const ok = br.saveVideo(await blobB64(video.blob), video.name, video.mime); toast(ok ? t("videoSaved") : t("videoNo")); return; }
    download(video);
  };
  const shareVideo = async () => {
    if (!video) return;
    const br = (window as any).AndroidBridge;
    if (br?.shareVideo) { br.shareVideo(await blobB64(video.blob), video.name, video.mime); return; }
    const f = new File([video.blob], video.name, { type: video.mime });
    try { if (navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f], text: "Biliar 3D" }); return; } } catch { return; }
    download(video);
  };

  /* ---------------- Editor level ---------------- */
  const [edDel, setEdDel] = useState(false);
  const edLayout = () => {
    const L = engineRef.current?.editorLayout() as { cue: { x: number; y: number }; balls: { n: number; x: number; y: number }[] } | undefined;
    if (!L || !L.balls.length) { toast(t("edNeed")); return null; }
    return L;
  };
  const edTest = () => {
    const L = edLayout(); if (!L) return;
    const lv = decodeLevel(encodeLevel(L.cue, L.balls));
    if (!lv) return;
    editSrc.current = L; setEdDel(false);
    start("trick", { custom: lv });
  };
  const edSave = () => {
    const L = edLayout(); if (!L) return;
    const code = encodeLevel(L.cue, L.balls);
    if (!store.myLevels().some((m) => m.code === code)) store.saveMyLevel(code, `Level ${store.myLevels().length + 1}`);
    setMyLv(store.myLevels()); toast(t("edSaved"), code);
  };
  const edShare = () => { const L = edLayout(); if (L) shareLevel(encodeLevel(L.cue, L.balls)); };
  const edExit = () => { setEdDel(false); engineRef.current?.editorDelete(false); setActive(false); setView("trick"); setMenu(true); };
  useEffect(() => () => { linkRef.current?.close(); }, []);

  /* ---------------- Tombol Back Android & siklus aplikasi ---------------- */
  const backRef = useRef<() => boolean>(() => false);
  useEffect(() => {
    const w = window as any;
    w.__onBack = () => backRef.current();
    const pause = () => { engineRef.current?.appPause(); musicRef.current?.pause(); };
    const resume = () => { engineRef.current?.appResume(); musicRef.current?.resume(); };
    w.__onAppPause = pause;
    w.__onAppResume = resume;
    const vis = () => { if (document.hidden) pause(); else resume(); };
    document.addEventListener("visibilitychange", vis);
    let onPop: (() => void) | null = null;
    if (!w.AndroidBridge) {
      // browser biasa: tombol back HP ditangkap lewat riwayat halaman
      try { history.pushState({ b3d: 1 }, ""); } catch { /* abaikan */ }
      onPop = () => { if (backRef.current()) { try { history.pushState({ b3d: 1 }, ""); } catch { /* abaikan */ } } else history.back(); };
      window.addEventListener("popstate", onPop);
    }
    return () => { document.removeEventListener("visibilitychange", vis); if (onPop) window.removeEventListener("popstate", onPop); };
  }, []);

  /* ---------------- Emote ---------------- */
  const [emoOpen, setEmoOpen] = useState(false);
  const [bubbles, setBubbles] = useState<{ id: number; side: number; i: number }[]>([]);
  const emoT = useRef(0);
  const showEmote = (side: number, i: number) => {
    const id = Math.random();
    setBubbles((b) => [...b.filter((x) => x.side !== side), { id, side, i: Math.max(0, Math.min(EMOTES.length - 1, i)) }]);
    setTimeout(() => setBubbles((b) => b.filter((x) => x.id !== id)), 2800);
  };
  const sendEmote = (i: number) => {
    const o = onlineRef.current;
    if (!o || !linkRef.current || Date.now() - emoT.current < 900) return;
    emoT.current = Date.now();
    linkRef.current.send("emo", { i });
    showEmote(o.role === "host" ? 0 : 1, i);
    setEmoOpen(false);
  };

  /* ---------------- Chat dalam pertandingan ---------------- */
  type ChatMsg = { id: number; side: number; name: string; text: string; q: number; me: boolean };
  const [chatLog, setChatLog] = useState<ChatMsg[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const chatOpenRef = useRef(false);
  chatOpenRef.current = chatOpen;
  const [unread, setUnread] = useState(0);
  const [chatDraft, setChatDraft] = useState("");
  const [chatPeek, setChatPeek] = useState<ChatMsg[]>([]);
  const [chatMuted, setChatMuted] = useState(false);
  const chatMutedRef = useRef(false);
  chatMutedRef.current = chatMuted;
  const chatT = useRef(0);
  const addChat = (side: number, name: string, d: any, me: boolean) => {
    const q = Number.isInteger(d?.q) && d.q >= 1 && d.q <= QUICK_CHAT ? d.q : 0;
    const text = q ? "" : cleanChat(d?.m);
    if (!q && !text) return;
    if (!me && chatMutedRef.current) return;
    const msg: ChatMsg = { id: Math.random(), side, name: String(name).slice(0, 14), text, q, me };
    setChatLog((l) => [...l.slice(-59), msg]);
    if (!me && !chatOpenRef.current) {
      setUnread((n) => Math.min(99, n + 1));
      setChatPeek((p) => [...p.filter((x) => x.side !== side).slice(-1), msg]);
      setTimeout(() => setChatPeek((p) => p.filter((x) => x.id !== msg.id)), 4500);
      engineRef.current?.ui();
    }
  };
  const sendChat = (d: { m?: string; q?: number }) => {
    const o = onlineRef.current, link = linkRef.current;
    if (!o || !link || o.role === "spectator" || Date.now() - chatT.current < 900) return;
    const payload = d.q ? { q: d.q } : { m: cleanChat(d.m) };
    if (!payload.q && !payload.m) return;
    chatT.current = Date.now();
    link.send("chat", payload);
    addChat(o.role === "host" ? 0 : 1, myName(o.role), payload, true);
    if (!d.q) setChatDraft("");
  };
  const chatText = (m: ChatMsg) => (m.q ? td("chatQ" + m.q) : m.text);
  const openChat = (v: boolean) => { setChatOpen(v); if (v) { setUnread(0); setChatPeek([]); setEmoOpen(false); setCamOpen(false); } };

  /* ---------------- Daftar pertandingan live (untuk ditonton) ---------------- */
  const [live, setLive] = useState<{ list: LiveMatch[]; server: boolean; ready: boolean } | null>(null);
  const liveOn = menu && opp === "online" && view === "home" && !mm && (!online || online.role === "spectator");
  useEffect(() => {
    if (!liveOn) { setLive(null); return; }
    setLive({ list: [], server: false, ready: false });
    const stop = watchLive((list, server) => setLive((x) => ({ list, server, ready: x?.ready || list.length > 0 })));
    const tm = window.setTimeout(() => setLive((x) => x && { ...x, ready: true }), 3000);
    return () => { clearTimeout(tm); stop(); };
  }, [liveOn]);

  /* ---------------- Toast pencapaian / naik level ---------------- */
  const [toasts, setToasts] = useState<{ id: number; title: string; sub: string }[]>([]);
  useEffect(() => {
    store.onProgress((ev) => {
      const tt = (k: string, p?: Record<string, string | number>) => translate(settingsRef.current.lang, k as Key, p);
      const item = ev.type === "ach"
        ? { id: Math.random(), title: tt("achNew"), sub: `${tt("ach_" + ev.id)} · ${tt("achd_" + ev.id)}` }
        : { id: Math.random(), title: tt("levelUp", { n: ev.lv }), sub: "" };
      setToasts((x) => [...x.slice(-2), item]);
      setTimeout(() => setToasts((x) => x.filter((y) => y.id !== item.id)), 3600);
    });
    return () => store.onProgress(null);
  }, []);
  const toast = (title: string, sub = "") => {
    const item = { id: Math.random(), title, sub };
    setToasts((x) => [...x.slice(-2), item]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== item.id)), 3000);
  };
  const startCareer = (i: number) => {
    const sg = STAGES[i];
    start(sg.mode, { vs: "cpu", oppName: sg.name, oppSkill: sg.skill, career: { stage: i, style: sg.style, venue: sg.venue }, race: sg.race });
  };

  const startTour = (ts: TState) => {
    const ym = yourMatch(ts);
    if (!ym) return;
    const o = ts.players[ym.opp];
    start("tournament", { oppName: o.name, oppSkill: o.skill });
  };
  const newTour = () => {
    const ts = newTournament(t("you"), settings.diff);
    store.profile.tour.saved = ts;
    store.save();
    tourRef.current = ts;
    setTour(ts);
    startTour(ts);
  };

  const setCam = (m: CamMode) => {
    engineRef.current?.setCamMode(m);
    if (m !== "free") upd({ cam: m });
  };

  const tabs: { value: Tab; label: string }[] = [
    { value: "home", label: t("tabPlay") },
    { value: "stats", label: t("tabStats") },
    { value: "custom", label: t("tabCustom") },
    { value: "settings", label: t("tabSettings") },
    { value: "help", label: t("tabHelp") },
  ];
  const tab: Tab = view === "trick" || view === "tour" || view === "career" ? "home" : view;

  /* ---------------- Konten tiap tab ---------------- */
  const inputCls = "w-full rounded-xl border border-white/12 bg-black/35 px-3 py-2 text-[15px] text-ivory placeholder:text-white/30 outline-none focus:border-gold/70 [-webkit-user-select:text] [user-select:text]";
  const onlinePanel = (
    <div className="flex flex-col gap-2.5">
      <div className="grid gap-2.5 min-[600px]:grid-cols-[1fr_1.4fr]">
        <div>
          <FieldLabel>{t("onName")}</FieldLabel>
          <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); saveName(); }}>
            <input
              className={`${inputCls} min-w-0 flex-1 !py-1.5 !text-[14px]`} value={nameDraft} maxLength={14} placeholder={t("onNamePh")}
              onChange={(e) => { setNameDraft(e.target.value); setNameMsg(""); }}
            />
            {nameDraft.trim() !== settings.name.trim() && (
              <button type="submit" disabled={!nickOk(nameDraft) || nickBusy} className={`${pillGold} !h-auto disabled:opacity-40`}>{nickBusy ? "…" : t("nickSave")}</button>
            )}
          </form>
          <p className={`mt-1 text-[10.5px] ${nameMsg === "taken" || nameMsg === "offline" || !nickOk(nameDraft) ? "text-[#f3b3ad]" : nameMsg === "saved" ? "text-[#8fd9b0]" : "text-mute"}`}>
            {!nickOk(nameDraft) ? t("nickShort") : nickBusy ? t("nickChecking") : nameMsg === "taken" ? t("nickTaken") : nameMsg === "offline" ? t("nickOffline") : nameMsg === "saved" ? t("nickSaved") : t("nickHint")}
          </p>
        </div>
        <div>
          <FieldLabel>{t("onMode")}</FieldLabel>
          <Segmented label={t("onMode")} value={onMode} options={ONLINE_MODES.map((m) => ({ value: m as string, label: td("m_" + m) }))} onChange={(v) => click(() => setOnMode(v))()} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-gold/40 bg-gold/[.07] px-3 py-2.5">
        <div className="min-w-[180px] flex-1">
          <div className="font-display text-[15.5px] font-semibold text-gold-hi">⚡ {t("mmTitle")}</div>
          <div className="text-[11px] leading-snug text-ivory/75">{t("mmDesc")}</div>
          <div className="mt-0.5 text-[11.5px] font-semibold text-gold">
            🏅 {t("rating", { r: store.profile.rating, tier: td("tier_" + store.tierOf()) })} · {store.profile.ranked.w}–{store.profile.ranked.l}
          </div>
        </div>
        <div className="w-full min-[560px]:w-[190px]">
          <ActionButton variant="gold" onClick={click(() => { goFullscreen(); startSearch(onMode); })}>{t("mmBtn")}</ActionButton>
        </div>
      </div>
      <div className="grid gap-2 min-[640px]:grid-cols-3">
        <div className="flex flex-col gap-1.5 rounded-2xl border border-white/[.07] bg-black/25 p-2.5">
          <div className="font-display text-[14.5px] font-semibold text-ivory">{t("onCreate")}</div>
          <p className="flex-1 text-[11px] text-mute">{td("m_" + onMode)}</p>
          <ActionButton variant="green" onClick={click(createRoom)}>{t("onCreateBtn")}</ActionButton>
        </div>
        <div className="flex flex-col gap-1.5 rounded-2xl border border-white/[.07] bg-black/25 p-2.5">
          <div className="font-display text-[14.5px] font-semibold text-ivory">{t("onJoin")}</div>
          <input
            className={`${inputCls} !py-1 text-center font-mono !text-[18px] font-bold tracking-[.4em] uppercase`}
            value={joinCode} maxLength={4} placeholder={t("onJoinPh")} autoCapitalize="characters" autoCorrect="off" spellCheck={false}
            onChange={(e) => setJoinCode(cleanCode(e.target.value))}
            onKeyDown={(e) => { if (e.key === "Enter") click(joinRoom)(); }}
          />
          <ActionButton variant="green" onClick={click(joinRoom)}>{t("onJoinBtn")}</ActionButton>
        </div>
        <div className="flex flex-col gap-1.5 rounded-2xl border border-white/[.07] bg-black/25 p-2.5">
          <div className="font-display text-[14.5px] font-semibold text-ivory">👀 {t("watch")}</div>
          <input
            className={`${inputCls} !py-1 text-center font-mono !text-[18px] font-bold tracking-[.4em] uppercase`}
            value={watchCode} maxLength={4} placeholder={t("onJoinPh")} autoCapitalize="characters" autoCorrect="off" spellCheck={false}
            aria-label={t("watchDesc")}
            onChange={(e) => setWatchCode(cleanCode(e.target.value))}
            onKeyDown={(e) => { if (e.key === "Enter") click(() => startWatch())(); }}
          />
          <ActionButton variant="ghost" onClick={click(() => startWatch())}>{t("watchBtn")}</ActionButton>
        </div>
      </div>
      <div className="flex flex-col gap-1.5 rounded-2xl border border-white/[.07] bg-black/25 p-2.5">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 animate-pulse rounded-full bg-[#ff4d4d]" />
          <div className="font-display text-[14.5px] font-semibold text-ivory">{t("liveTitle")}</div>
          {live && live.list.length > 0 && <span className="rounded-full bg-white/10 px-2 text-[11px] font-bold text-ivory/80">{live.list.length}</span>}
        </div>
        {!live || (!live.ready && live.list.length === 0) ? (
          <p className="text-[11.5px] text-mute">{t("liveLoading")}</p>
        ) : live.list.filter((m) => m.code !== online?.code).length === 0 ? (
          <p className="text-[11.5px] text-mute">{live.server ? t("liveEmpty") : t("liveOffline")}</p>
        ) : (
          <div className="flex max-h-[230px] flex-col gap-1 overflow-y-auto">
            {live.list.filter((m) => m.code !== online?.code).map((m) => {
              const mins = Math.max(0, Math.floor((Date.now() - m.t0) / 60000));
              return (
                <button
                  key={m.code} onClick={click(() => { setWatchCode(m.code); goFullscreen(); startWatch(m.code); })}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-xl border border-white/[.05] bg-white/[.04] px-2.5 py-1.5 text-left transition hover:border-gold/40 hover:bg-white/[.08] touch-manipulation"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-semibold text-ivory">{m.names[0] || "?"} <span className="px-0.5 text-[11px] font-bold text-gold">VS</span> {m.names[1] || "?"}</div>
                    <div className="truncate text-[11px] text-mute">{td("m_" + m.mode)} · {mins < 1 ? t("liveNew") : t("liveMin", { n: mins })}{m.w > 0 ? ` · 👀 ${m.w}` : ""}</div>
                  </div>
                  <span className={`${pillGold} shrink-0`}>{t("watchBtn")}</span>
                </button>
              );
            })}
          </div>
        )}
        <Toggle label={t("listMe")} checked={settings.listed} onChange={click(() => upd({ listed: !settings.listed }))} />
      </div>
      <p className="text-[10.5px] leading-relaxed text-mute">{t("onNote")}</p>
    </div>
  );
  const homeView = (
    <div className="flex flex-col gap-2.5">
      <div>
        <Segmented
          label={t("opponent")}
          value={opp}
          options={[
            { value: "cpu" as const, label: t("vsCpu") },
            { value: "two" as const, label: t("twoPlayers") },
            { value: "online" as const, label: t("online") },
          ]}
          onChange={(v) => click(() => setOpp(v))()}
        />
      </div>
      {resumeOffer && !online && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-gold/40 bg-gold/[.08] px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <div className="font-display text-[15px] font-semibold text-gold-hi">{t("resumeTitle")}</div>
            <div className="truncate text-[12px] text-ivory/80">{t("resumeBody", { code: resumeOffer.code, name: resumeOffer.peerName || "?", mode: td("m_" + resumeOffer.mode) })}</div>
          </div>
          <button className="btn-gold cursor-pointer rounded-full px-4 py-1.5 text-[13px] font-bold" onClick={click(() => resumeRoom(resumeOffer))}>{t("resumeBtn")}</button>
          <button className="btn-ghost cursor-pointer rounded-full px-3 py-1.5 text-[12px]" onClick={click(() => { clearSession(); setResumeOffer(null); })}>{t("resumeSkip")}</button>
        </div>
      )}
      {opp === "online" ? onlinePanel : (
      <div className="grid grid-cols-3 gap-2 min-[560px]:grid-cols-4 min-[700px]:grid-cols-5">
        {MODES.map((m) => (
          <Tile
            key={m.id}
            id={m.id}
            title={td("m_" + m.id)}
            desc={td("d_" + m.id)}
            badge={m.id === "trick" ? `${store.totalStars()}★` : m.id === "career" ? `${Math.min(store.profile.career.stage, STAGES.length)}/${STAGES.length}` : m.id === "tournament" && tour?.status === "active" ? "▶" : undefined}
            onClick={click(() => {
              if (m.id === "trick") setView("trick");
              else if (m.id === "career") setView("career");
              else if (m.id === "tournament") setView("tour");
              else start(m.id, { vs: opp });
            })}
          />
        ))}
      </div>
      )}
    </div>
  );

  const condChips = (c?: { avoid?: number[]; zone?: unknown; bank?: boolean; order?: boolean; max?: number }) => {
    if (!c) return null;
    const out: string[] = [];
    if (c.max === 1) out.push("🎯 " + t("cdOne"));
    if (c.order) out.push("🔢 " + t("cdOrder"));
    if (c.bank) out.push("↩️ " + t("cdBank"));
    if (c.avoid && c.avoid.length) out.push("⛔ " + t("cdAvoid"));
    if (c.zone) out.push("🟢 " + t("cdZone"));
    if (!out.length) return null;
    return (
      <span className="flex flex-wrap gap-1">
        {out.map((x) => <span key={x} className="rounded-full border border-white/10 bg-black/30 px-1.5 py-px text-[10px] text-ivory/80">{x}</span>)}
      </span>
    );
  };
  const openBoard = () => {
    setBoard({ list: null });
    fetchDaily(dailyKey()).then((list) => setBoard((b) => (b ? { list } : b)));
  };
  const playCode = () => {
    const lv = decodeLevel(codeIn);
    if (!lv) { setCodeErr(true); return; }
    setCodeErr(false); editSrc.current = null;
    start("trick", { custom: lv });
  };
  const shareLevel = (code: string) => {
    const txt = `Biliar 3D · ${t("myLevels")}: ${code}`;
    const br = (window as any).AndroidBridge;
    if (br?.share) br.share(txt);
    else if (navigator.share) navigator.share({ text: txt }).catch(() => copyText(code).then((ok) => ok && toast(t("edCodeCopied"))));
    else copyText(code).then((ok) => ok && toast(t("edCodeCopied")));
  };

  const trickView = (() => {
    const stars = store.totalStars();
    const dk = dailyKey(), today = store.profile.daily[dk], streak = store.dailyStreak();
    const dl = dailyLevel();
    return (
      <div className="flex flex-col gap-3">
        {/* Tantangan harian */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-gold/40 bg-gold/[.07] px-3 py-2.5">
          <div className="min-w-[200px] flex-1">
            <div className="flex items-center gap-2 font-display text-[15.5px] font-semibold text-gold-hi">
              📅 {t("daily")}
              {streak > 0 && <span className="rounded-full bg-black/35 px-2 py-px font-sans text-[10.5px] font-normal text-gold">🔥 {t("dailyStreak", { n: streak })}</span>}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11.5px] text-ivory/85">
              {today ? t("dailyBest", { n: today.shots }) : t("dailyNone")} {condChips(dl.cond)}
            </div>
          </div>
          <div className="flex shrink-0 gap-1.5">
            <button className={pillGhost} onClick={click(openBoard)}>🏆 {t("board")}</button>
            <button className={pillGold} onClick={click(() => start("trick", { daily: true }))}><PlayIcon className="text-[13px]" /> {t("dailyPlay")}</button>
          </div>
        </div>

        <p className="text-[11px] text-mute">{t("trickIntro")} · <span className="text-gold">★ {stars}</span></p>
        {WORLDS.map((w) => {
          const locked = stars < w.need, list = levelsOf(w.n);
          const got = list.reduce((a, x) => a + (store.profile.trick[x.l.id] || 0), 0);
          const open = openWorld === w.n && !locked;
          return (
            <div key={w.n} className={`overflow-hidden rounded-2xl border ${locked ? "border-white/[.06] opacity-60" : "border-white/[.1]"} bg-black/20`}>
              <button
                onClick={click(() => !locked && setOpenWorld(open ? 0 : w.n))}
                className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left touch-manipulation"
              >
                <span className="min-w-0 truncate">
                  <span className="label-caps text-gold">{t("world", { n: w.n })}</span>
                  <span className="ml-2 font-display text-[15px] font-semibold">{td("world" + w.n)}</span>
                </span>
                <span className="shrink-0 text-[12px] text-ivory/80">
                  {locked ? "🔒 " + t("worldLock", { n: w.need, s: stars }) : `★ ${got}/${list.length * 3} ${open ? "▴" : "▾"}`}
                </span>
              </button>
              {open && (
                <div className="grid grid-cols-2 gap-2 px-2.5 pb-2.5 min-[700px]:grid-cols-3">
                  {list.map(({ l: lv, i }) => {
                    const sc = store.profile.trick[lv.id] || 0;
                    return (
                      <button
                        key={lv.id}
                        onClick={click(() => start("trick", { level: i }))}
                        className="tile flex min-w-0 cursor-pointer touch-manipulation flex-col gap-1 rounded-2xl px-3 py-2 text-left transition duration-200 hover:-translate-y-px active:scale-[.985]"
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="truncate font-display text-[14.5px] font-semibold"><span className="text-gold">{String(i + 1).padStart(2, "0")}</span> · {lvName(lv, settings.lang)}</span>
                          <span className="shrink-0 text-[12px] tracking-widest text-gold" aria-label={`${sc}/3`}>
                            {"★".repeat(sc)}<span className="text-white/20">{"★".repeat(3 - sc)}</span>
                          </span>
                        </span>
                        {lv.hint && <span className="line-clamp-2 text-[11px] leading-snug text-mute">{lvHint(lv, settings.lang)}</span>}
                        {condChips(lv.cond)}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {/* Level buatan sendiri */}
        <div className="rounded-2xl border border-white/[.1] bg-black/20 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="font-display text-[16px] font-semibold">🛠️ {t("myLevels")}</div>
            <button onClick={click(() => { editSrc.current = null; start("editor", {}); })} className="cursor-pointer rounded-full border border-gold/50 px-3 py-1 text-[12px] font-semibold text-gold touch-manipulation">+ {t("newLevel")}</button>
          </div>
          {myLv.map((m) => (
            <div key={m.code} className="mb-1.5 flex items-center gap-1.5 rounded-xl bg-black/25 px-2.5 py-1.5">
              <span className="min-w-0 flex-1 truncate text-[13px]">{m.name} <span className="font-mono text-[10px] text-mute">{m.code.slice(0, 12)}…</span></span>
              <button aria-label={t("dailyPlay")} onClick={click(() => { const lv = decodeLevel(m.code); if (lv) { editSrc.current = { cue: lv.cue, balls: lv.balls }; start("trick", { custom: lv }); } })} className="cursor-pointer rounded-lg bg-felt/40 px-2 py-1 text-[12px] touch-manipulation">▶</button>
              <button aria-label={t("edAgain")} onClick={click(() => { const lv = decodeLevel(m.code); if (lv) start("editor", { layout: { cue: lv.cue, balls: lv.balls } }); })} className="cursor-pointer rounded-lg bg-white/10 px-2 py-1 text-[12px] touch-manipulation">✏️</button>
              <button aria-label={t("edShare")} onClick={click(() => shareLevel(m.code))} className="cursor-pointer rounded-lg bg-white/10 px-2 py-1 text-[12px] touch-manipulation">📤</button>
              <button aria-label={t("edDel")} onClick={click(() => { store.removeMyLevel(m.code); setMyLv(store.myLevels()); })} className="cursor-pointer rounded-lg bg-white/10 px-2 py-1 text-[12px] touch-manipulation">🗑️</button>
            </div>
          ))}
          <div className="mt-1 flex gap-2">
            <input
              value={codeIn}
              onChange={(e) => { setCodeIn(e.target.value.trim()); setCodeErr(false); }}
              placeholder={t("codePh")}
              className="min-w-0 flex-1 rounded-xl border border-white/15 bg-black/35 px-3 py-2 font-mono text-[12.5px] text-ivory outline-none focus:border-gold/60"
            />
            <button onClick={click(playCode)} disabled={!codeIn} className="cursor-pointer rounded-xl bg-gold/90 px-3 text-[12.5px] font-bold text-black disabled:opacity-40 touch-manipulation">{t("codePlay")}</button>
          </div>
          {codeErr && <p className="mt-1 text-[11.5px] text-[#f3b3ad]">{t("codeBad")}</p>}
        </div>
      </div>
    );
  })();

  const careerView = (() => {
    const cur = store.profile.career.stage;
    return (
      <div className="flex flex-col gap-2">
        <p className="text-[12px] text-mute">{t("careerIntro")}</p>
        {cur >= STAGES.length && <div className="rounded-xl border border-gold/70 bg-gold/[.12] px-3 py-2 text-center text-[14px] font-bold text-gold-hi">🏆 {t("careerDone")}</div>}
        {STAGES.map((sg, i) => {
          const locked = i > cur, done = i < cur, wins = store.profile.career.wins[sg.id] || 0;
          return (
            <button
              key={sg.id}
              disabled={locked}
              onClick={click(() => startCareer(i))}
              className={`tile flex min-w-0 items-center gap-3 rounded-2xl px-3 py-2.5 text-left touch-manipulation ${locked ? "opacity-45" : "cursor-pointer active:scale-[.985]"} ${i === cur ? "ring-1 ring-gold/70" : ""}`}
            >
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full font-display text-[15px] font-bold ${done ? "bg-gold text-black" : "bg-black/40 text-gold"}`}>{locked ? "🔒" : done ? "✓" : i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-display text-[15px] font-semibold">{sg.name} <span className="text-[11px] font-normal text-mute">· {cityName(i, sg.city, settings.lang)}</span></span>
                <span className="block truncate text-[11px] text-ivory/75">
                  {td("m_" + sg.mode)}{sg.race ? ` · ${t("caromTo", { n: sg.race })}` : ""} · {td("style_" + sg.style)} · {td("skill" + sg.skill)} · {td("venue_" + sg.venue)}
                </span>
              </span>
              {wins > 0 && <span className="shrink-0 text-[11px] text-gold">🏆 {wins}</span>}
            </button>
          );
        })}
      </div>
    );
  })();

  const tourView = (() => {
    const finished = tour && tour.status !== "active";
    const ym = tour && !finished ? yourMatch(tour) : null;
    const champ = tour && finished ? champion(tour) : null;
    return (
      <div className="flex flex-col gap-3">
        <p className="flex items-center gap-1.5 text-[12px] text-mute">{t("tourIntro")} · <TrophyIcon className="text-[14px] text-gold" /> {store.profile.tour.titles}</p>
        {tour && (
          <div className="grid grid-cols-3 gap-2">
            {tour.rounds.concat(Array.from({ length: 3 - tour.rounds.length }, () => [])).map((ms, r) => (
              <div key={r} className="flex flex-col gap-1.5">
                <div className="label-caps text-center">{td(ROUND_KEYS[r])}</div>
                {ms.length === 0 && <div className="rounded-xl border border-dashed border-white/[.12] p-2 text-center text-[11px] text-white/30">…</div>}
                {ms.map((m, i) => (
                  <div key={i} className="overflow-hidden rounded-xl border border-white/[.08] bg-black/25 text-[12px]">
                    {[m.a, m.b].map((pi) => {
                      const p = tour.players[pi];
                      const won = m.w === pi, lost = m.w !== null && m.w !== pi;
                      return (
                        <div key={pi} className={`flex items-center justify-between gap-1 px-2 py-1 ${p.you ? "bg-gold/[.12]" : ""} ${lost ? "text-white/35 line-through" : ""} ${won ? "font-bold text-gold-hi" : ""}`}>
                          <span className="truncate">{p.you ? t("you") : p.name}</span>
                          <span className="shrink-0 text-[10px] text-white/45">{"●".repeat(p.skill + 1)}</span>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
        {finished && (
          <div className={`rounded-xl border px-3 py-2 text-center text-[14px] font-bold ${tour!.status === "won" ? "border-gold/70 bg-gold/[.12] text-gold-hi" : "border-white/15 bg-white/5"}`}>
            {tour!.status === "won" ? t("tourWon") : t("tourLost", { name: champ != null ? tour!.players[champ].name : "" })}
          </div>
        )}
        {ym && tour ? (
          <ActionButton variant="gold" icon={<PlayIcon className="text-[16px]" />} onClick={click(() => startTour(tour))}>
            {t("tourPlay", { round: td(ROUND_KEYS[ym.round]), name: tour.players[ym.opp].name })}
          </ActionButton>
        ) : (
          <ActionButton variant="gold" onClick={click(newTour)}>
            {finished ? t("tourAgain") : t("tourStart")}
          </ActionButton>
        )}
      </div>
    );
  })();

  const statsView = (() => {
    const p = store.profile, tt = p.totals;
    const win = tt.wins + tt.losses ? Math.round((tt.wins / (tt.wins + tt.losses)) * 100) + "%" : "–";
    const acc = tt.shots ? Math.round((tt.pots / tt.shots) * 100) + "%" : "–";
    const li = store.levelInfo();
    const recs = Object.entries(p.online).sort((a, b) => b[1].t - a[1].t).slice(0, 8);
    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3 rounded-2xl border border-gold/30 bg-gold/[.06] px-3 py-2">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-gold/60 bg-black/40 font-display text-[20px] font-bold text-gold-hi">{li.lv}</div>
          <div className="min-w-0 flex-1">
            <div className="font-display text-[16px] font-semibold text-ivory">{t("lvl", { n: li.lv })}</div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-[#d7b46a] to-[#f1dca3]" style={{ width: `${Math.round(li.prog * 100)}%` }} /></div>
            <div className="mt-1 text-[10.5px] text-mute">{t("xpTo", { a: li.cur, b: li.need })}</div>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 min-[560px]:grid-cols-4 min-[700px]:grid-cols-5">
          <Stat label={t("stGames")} value={tt.games} sub={fmtDur(tt.playMs)} />
          <Stat label={t("stWins")} value={tt.wins} sub={`${t("stLosses")} ${tt.losses} · ${win}`} />
          <Stat label={t("stShots")} value={tt.shots} sub={`${t("stAccuracy")} ${acc}`} />
          <Stat label={t("stPots")} value={tt.pots} />
          <Stat label={t("stFouls")} value={tt.fouls} sub={`${t("stScratch")} ${tt.scratches}`} />
          <Stat label={t("stRun")} value={tt.bestRun} />
          <Stat label={t("stBreak")} value={tt.snookerHighBreak} sub={`${t("stSnPts")} ${tt.snookerPoints}`} />
          <Stat label={t("stTime")} value={p.timeBest} />
          <Stat label={t("stStars")} value={`${store.totalStars()}/${LEVELS.length * 3}`} />
          <Stat label={t("stTitles")} value={p.tour.titles} sub={`${t("stPlayed")} ${p.tour.played}`} />
          <Stat label={t("ranked")} value={p.rating} sub={`${td("tier_" + store.tierOf())} · ${p.ranked.w}–${p.ranked.l}`} />
          <Stat label={t("career")} value={`${Math.min(p.career.stage, STAGES.length)}/${STAGES.length}`} />
          <Stat label={t("daily")} value={Object.keys(p.daily).length} sub={`🔥 ${store.dailyStreak()}`} />
        </div>
        <div>
          <FieldLabel>{t("stModes")}</FieldLabel>
          <div className="grid grid-cols-3 gap-1.5 min-[560px]:grid-cols-4 min-[700px]:grid-cols-5">
            {MODES.map((m) => {
              const r = p.modes[m.id] || { played: 0, won: 0 };
              return (
                <div key={m.id} className="flex items-center gap-2 rounded-xl border border-white/[.06] bg-black/25 px-2.5 py-1.5 text-[12px]">
                  <ModeIcon id={m.id} size={20} />
                  <div className="min-w-0">
                    <div className="truncate">{td("m_" + m.id)}</div>
                    <div className="text-[10.5px] text-mute">{r.played} · {r.won}✓</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div>
          <FieldLabel>{t("achTitle")} · {Object.keys(p.ach).length}/{store.ACHIEVEMENTS.length}</FieldLabel>
          <div className="grid grid-cols-1 gap-1.5 min-[560px]:grid-cols-2">
            {store.ACHIEVEMENTS.map((id) => {
              const on = !!p.ach[id];
              return (
                <div key={id} className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-[12px] ${on ? "border-gold/40 bg-gold/[.07]" : "border-white/[.06] bg-black/25 opacity-55"}`}>
                  <span className="text-[16px]">{on ? "🏆" : "🔒"}</span>
                  <div className="min-w-0">
                    <div className={`truncate font-semibold ${on ? "text-gold-hi" : ""}`}>{td("ach_" + id)}</div>
                    <div className="truncate text-[10.5px] text-mute">{td("achd_" + id)}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        {recs.length > 0 && (
          <div>
            <FieldLabel>{t("onlineRec")}</FieldLabel>
            <ul className="grid grid-cols-1 gap-1.5 text-[12px] min-[560px]:grid-cols-2">
              {recs.map(([name, r]) => (
                <li key={name} className="flex items-center justify-between gap-2 rounded-xl border border-white/[.06] bg-black/25 px-2.5 py-1.5">
                  <span className="truncate font-semibold">{name}</span>
                  <span className={`shrink-0 tabular-nums ${r.w >= r.l ? "text-felt" : "text-[#f3b3ad]"}`}>{t("recRow", { w: r.w, l: r.l })}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {p.history.length > 0 && (
          <div>
            <FieldLabel>{t("stRecent")}</FieldLabel>
            <ul className="space-y-1 text-[12px]">
              {p.history.slice(0, 6).map((h, i) => (
                <li key={i} className="flex items-center justify-between gap-2 rounded-xl border border-white/[.06] bg-black/25 px-2.5 py-1.5">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${h.won === true ? "bg-felt shadow-[0_0_6px_#7fc8a0]" : h.won === false ? "bg-[#d0605a]" : "bg-white/30"}`} />
                    <span className="truncate">{td("m_" + h.mode)} <span className="text-white/40">· {h.note}</span></span>
                  </span>
                  <span className="shrink-0 text-[10px] text-white/40">{new Date(h.t).toLocaleDateString(settings.lang)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-[10px] text-white/40">{t("stNote")}</p>
      </div>
    );
  })();

  const customView = (
    <div className="flex flex-col gap-3">
      <div>
        <FieldLabel>{t("cuCloth")}</FieldLabel>
        <div role="radiogroup" className="flex flex-wrap gap-1.5">
          {CLOTHS.map((c) => (
            <Swatch key={c.id} label={td("cloth_" + c.id)} bg={clothPalette(c).swatch} on={settings.cloth === c.id} onClick={click(() => upd({ cloth: c.id }))} />
          ))}
        </div>
      </div>
      <div>
        <FieldLabel>{t("cuWood")}</FieldLabel>
        <div role="radiogroup" className="flex flex-wrap gap-1.5">
          {WOODS.map((c) => (
            <Swatch key={c.id} label={td("wood_" + c.id)} bg={woodSwatch(c)} on={settings.wood === c.id} onClick={click(() => upd({ wood: c.id }))} />
          ))}
        </div>
      </div>
      <div>
        <FieldLabel>{t("cuCue")}{cueHint && <span className="ml-2 normal-case tracking-normal text-[#f3b3ad]">{cueHint}</span>}</FieldLabel>
        <div role="radiogroup" className="flex flex-wrap gap-1.5">
          {CUES.map((c) => (
            <Swatch
              key={c.id} wide label={td("cue_" + c.id)} bg={cueSwatch(c)} on={settings.cue === c.id}
              locked={store.cueUnlocked(c.id) ? undefined : store.CUE_LOCKS[c.id]?.lv ? "Lv " + store.CUE_LOCKS[c.id].lv : td("ach_" + store.CUE_LOCKS[c.id]?.ach)}
              onClick={click(() => {
                if (store.cueUnlocked(c.id)) { upd({ cue: c.id }); setCueHint(""); return; }
                const r = store.CUE_LOCKS[c.id];
                setCueHint(r?.lv ? t("lockedLv", { n: r.lv }) : t("lockedAch", { name: td("ach_" + r?.ach) + " — " + td("achd_" + r?.ach) }));
              })}
            />
          ))}
        </div>
      </div>
      <div>
        <FieldLabel>{t("cuNeon")}</FieldLabel>
        <div role="radiogroup" className="flex flex-wrap gap-1.5">
          {NEONS.map((n) => (
            <Swatch key={n.id} label={td("neon_" + n.id)} bg={neonSwatch(n)} on={settings.neonA === n.a && settings.neonB === n.b} onClick={click(() => upd({ neonA: n.a, neonB: n.b }))} />
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-4 text-[12px] text-ivory/85">
          <label className="flex items-center gap-2">
            <input type="color" aria-label={t("cuNeonA")} value={settings.neonA || "#31e6ff"} onChange={(e) => upd({ neonA: e.target.value })} className="h-9 w-12 cursor-pointer rounded-xl border border-white/15 bg-transparent p-0.5" />
            {t("cuNeonA")}
          </label>
          <label className="flex items-center gap-2">
            <input type="color" aria-label={t("cuNeonB")} value={settings.neonB || "#ff3df0"} onChange={(e) => upd({ neonB: e.target.value })} className="h-9 w-12 cursor-pointer rounded-xl border border-white/15 bg-transparent p-0.5" />
            {t("cuNeonB")}
          </label>
        </div>
      </div>
      <div>
        <FieldLabel>{t("venue")}</FieldLabel>
        <Segmented
          label={t("venue")}
          value={settings.venue}
          options={(["classic", "bar", "lux", "rooftop"] as const).map((v) => ({ value: v, label: td("venue_" + v) }))}
          onChange={(venue) => click(() => upd({ venue }))()}
        />
      </div>
      <p className="text-[11px] text-mute">{t("cuNote")}</p>
    </div>
  );

  const settingsView = (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 min-[640px]:grid-cols-2">
      <div>
        <FieldLabel icon={<GlobeIcon className="text-[14px]" />}>{t("language")}</FieldLabel>
        <LangPicker title={t("language")} value={settings.lang} options={LANGS} onChange={(lang) => click(() => isLang(lang) && upd({ lang }))()} />
      </div>
      <div>
        <FieldLabel>{t("gfx")}</FieldLabel>
        <Segmented
          label={t("gfx")}
          value={settings.gfx || "high"}
          options={(["high", "med", "low"] as const).map((v) => ({ value: v, label: t(v === "high" ? "gfxHigh" : v === "med" ? "gfxMed" : "gfxLow") }))}
          onChange={(gfx) => click(() => upd({ gfx }))()}
        />
        <p className="mt-1 text-[10.5px] text-mute">{t("gfxNote")}</p>
      </div>
      <div>
        <FieldLabel>{t("cpuLevel")}</FieldLabel>
        <Segmented
          label={t("cpuLevel")}
          value={settings.diff}
          options={(["easy", "medium", "hard"] as Key[]).map((k, i) => ({ value: i, label: t(k) }))}
          onChange={(diff) => click(() => upd({ diff }))()}
        />
      </div>
      </div>
      <div className="grid grid-cols-1 gap-2 min-[560px]:grid-cols-3">
        <Toggle label={t("guideLine")} checked={settings.guide} onChange={click(() => upd({ guide: !settings.guide }))} />
        <Toggle label={t("autoReplay")} checked={settings.autoReplay} onChange={click(() => upd({ autoReplay: !settings.autoReplay }))} />
        <Toggle label={t("pathLine")} checked={settings.path} onChange={click(() => upd({ path: !settings.path }))} />
        <Toggle label={t("cine")} checked={settings.cine} onChange={click(() => upd({ cine: !settings.cine }))} />
        <Toggle label={t("vibe")} checked={settings.vibe} onChange={click(() => upd({ vibe: !settings.vibe }))} />
      </div>
      <div className="flex flex-col gap-2 rounded-2xl border border-white/[.07] bg-black/20 p-2.5">
        <FieldLabel>🔊 {t("audio")}</FieldLabel>
        {([
          ["sfxLbl", "sound", "sfxVol"],
          ["crowdLbl", "crowdOn", "crowdVol"],
          ["musicLbl", "musicOn", "musicVol"],
        ] as const).map(([lbl, on, vol]) => (
          <div key={on} className="flex items-center gap-3">
            <div className="w-[150px] shrink-0">
              <Toggle label={t(lbl)} checked={!!settings[on]} onChange={click(() => upd({ [on]: !settings[on] } as Partial<AppSettings>))} />
            </div>
            <input
              type="range" min={0} max={1} step={0.05} aria-label={t(lbl)}
              value={settings[vol]} disabled={!settings[on]}
              onChange={(e) => upd({ [vol]: Number(e.target.value) } as Partial<AppSettings>)}
              className="h-2 min-w-0 flex-1 cursor-pointer accent-[#d7b46a] disabled:opacity-35"
            />
            <span className="w-9 shrink-0 text-right text-[11px] tabular-nums text-mute">{settings[on] ? Math.round(settings[vol] * 100) : 0}%</span>
          </div>
        ))}
        {settings.musicOn && (
          <>
            <div>
              <FieldLabel>{t("musicSrc")}</FieldLabel>
              <Segmented
                label={t("musicSrc")}
                value={settings.musicSrc}
                options={(["auto", "lounge", "chill", "neon", "mine"] as const).map((v) => ({ value: v, label: t(("ms" + v[0].toUpperCase() + v.slice(1)) as Key) }))}
                onChange={(musicSrc) => click(() => upd({ musicSrc }))()}
              />
            </div>
            {nowPlaying && <p className="truncate text-[12px] text-gold">♪ {t("musicNow", { t: nowPlaying })}</p>}
            {settings.musicSrc === "mine" && (
              <div className="flex flex-col gap-1.5">
                {tracks.length === 0 && <p className="text-[11.5px] text-mute">{t("musicEmpty")}</p>}
                {tracks.map((tr) => (
                  <div key={tr.id} className="flex items-center gap-2 rounded-xl bg-black/25 px-2.5 py-1.5 text-[12.5px]">
                    <span className="min-w-0 flex-1 truncate">{nowPlaying === tr.name ? "▶ " : "♪ "}{tr.name}</span>
                    <span className="shrink-0 text-[10.5px] text-mute">{(tr.size / 1048576).toFixed(1)} MB</span>
                    <button
                      aria-label={t("edDel")}
                      onClick={click(async () => { await removeTrack(tr.id); setTracks(await listTracks()); restartMine(); })}
                      className="cursor-pointer rounded-lg bg-white/10 px-2 py-0.5 touch-manipulation"
                    >🗑️</button>
                  </div>
                ))}
                <div className="flex gap-2">
                  <ActionButton variant="green" onClick={() => musicFile.current?.click()}>{addingMusic ? "…" : "＋ " + t("musicAdd")}</ActionButton>
                  {tracks.length > 1 && <div className="w-[140px] shrink-0"><ActionButton variant="ghost" onClick={click(() => musicRef.current?.next())}>⏭ {t("musicNext")}</ActionButton></div>}
                </div>
                <input ref={musicFile} type="file" accept="audio/*" multiple className="hidden" onChange={(e) => onMusicFiles(e.target.files)} />
              </div>
            )}
          </>
        )}
      </div>
      <div>
        <FieldLabel>{t("stReset")}</FieldLabel>
        {confirmReset ? (
          <div className="flex gap-2">
            <ActionButton variant="ghost" onClick={click(() => setConfirmReset(false))}>{t("cancel")}</ActionButton>
            <ActionButton
              variant="gold"
              onClick={click(() => {
                store.resetProfile();
                tourRef.current = null;
                setTour(null);
                setConfirmReset(false);
              })}
            >
              {t("stResetYes")}
            </ActionButton>
          </div>
        ) : (
          <ActionButton variant="ghost" onClick={click(() => setConfirmReset(true))}>{t("stReset")}</ActionButton>
        )}
      </div>
    </div>
  );

  const helpView = (
    <ul className="space-y-1.5 text-[13px] leading-normal text-ivory/85">
      {HOW.map(([h, d]) => (
        <li key={h} className="flex gap-2">
          <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rotate-45 bg-gold" />
          <span><b className="font-semibold text-ivory">{t(h)}:</b> <Rich text={t(d)} /></span>
        </li>
      ))}
      {HELP_MODES.map((k) => (
        <li key={k} className="flex gap-2">
          <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rotate-45 bg-felt" />
          <span><Rich text={t(k)} /></span>
        </li>
      ))}
    </ul>
  );

  const body: Record<View, ReactElement> = {
    home: homeView, trick: trickView, tour: tourView, career: careerView, stats: statsView, custom: customView, settings: settingsView, help: helpView,
  };

  backRef.current = () => {
    if (!nickOk(settingsRef.current.name) || nickLost) return false;
    if (confirmExit) { setConfirmExit(false); return true; }
    if (newVer) { setNewVer(null); return true; }
    if (webChoice) { chooseWeb(); return true; }
    if (video) { closeVideo(); return true; }
    if (board) { setBoard(null); return true; }
    if (rec) { stopRec(); return true; }
    if (mm) { stopSearch(); return true; }
    if (emoOpen) { setEmoOpen(false); return true; }
    if (chatOpen) { setChatOpen(false); return true; }
    if (camOpen) { setCamOpen(false); return true; }
    if (pending) { setPending(null); return true; }
    if (confirmReset) { setConfirmReset(false); return true; }
    if (online && online.status !== "playing") { leaveOnline(); return true; }
    if (st?.replaying) { engineRef.current?.closeReplay(); return true; }
    if (over) return true;
    if (!menu && active && st?.rules === "editor") { edExit(); return true; }
    if (!menu && active) { setMenu(true); return true; }
    if (menu && view !== "home") { setView("home"); return true; }
    if (menu && active) { setMenu(false); return true; }
    // tombol back di menu utama: tampilkan konfirmasi keluar dalam bahasa pemain
    if (isApp && !needNick && !webChoice) { setConfirmExit(true); return true; }
    return false;
  };
  const solo = st?.solo;
  const showTools = !menu && !over && active;

  return (
    <>
      <canvas ref={canvasRef} className="game" />

      {/* Tombol menu di pojok: sejajar vertikal dengan panel HUD */}
      <button
        aria-label={t("menuBtn")}
        title={t("menuBtn")}
        onClick={click(() => !over && setMenu(true))}
        className="fixed z-5 grid h-10 w-10 cursor-pointer touch-manipulation place-items-center rounded-full border border-white/[.12] bg-[rgba(14,19,17,.82)] text-ivory/90 shadow-[0_4px_14px_rgba(0,0,0,.45),inset_0_1px_0_rgba(255,255,255,.06)] transition duration-200 hover:border-gold/60 hover:text-gold-hi active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
        style={{
          top: "calc(env(safe-area-inset-top, 0px) + clamp(46px, 15dvh, 66px) / 2 - 20px)",
          right: rightPos,
        }}
      >
        <MenuIcon className="text-[20px]" />
      </button>

      {/* Alat saat bermain: replay & kamera */}
      {showTools && !st?.replaying && (
        <>
          {st?.canReplay && (
            <div className="fixed z-5" style={{ top: topBase, right: rightPos }}>
              <RoundBtn label={t("replayShot")} onClick={click(() => engineRef.current?.replay())}>
                <ReplayIcon className="text-[20px]" />
              </RoundBtn>
            </div>
          )}
          <div className="fixed z-5" style={{ top: `calc(${topBase} + 46px)`, right: rightPos }}>
            <RoundBtn label={t("camera")} active={camOpen || st?.cam !== "top"} onClick={click(() => { setCamOpen((v) => !v); setEmoOpen(false); setChatOpen(false); })}>
              <CameraIcon className="text-[20px]" />
            </RoundBtn>
          </div>
        </>
      )}

      {/* Chat (pemain & penonton) */}
      {showTools && !st?.replaying && online?.status === "playing" && (
        <div className="fixed z-5" style={{ top: `calc(${topBase} + 92px)`, right: rightPos }}>
          <RoundBtn label={t("chatBtn")} active={chatOpen} onClick={click(() => openChat(!chatOpen))}>
            <span className="text-[18px] leading-none">💬</span>
          </RoundBtn>
          {unread > 0 && !chatOpen && (
            <span className="pointer-events-none absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#e5483b] px-1 text-[10.5px] font-bold text-white shadow">{unread > 9 ? "9+" : unread}</span>
          )}
        </div>
      )}
      {showTools && chatOpen && online?.status === "playing" && (
        <div
          className="glass rise fixed z-6 flex w-[min(300px,calc(100vw-84px))] flex-col gap-1.5 rounded-2xl p-2"
          style={{ top: topBase, right: `calc(${rightPos} + 48px)`, maxHeight: `calc(100dvh - ${topBase} - 10px)` }}
        >
          <div className="flex shrink-0 items-center gap-1.5">
            <div className="flex-1 font-display text-[14px] font-semibold text-ivory">💬 {t("chatBtn")}</div>
            <button
              aria-label={chatMuted ? t("chatUnmute") : t("chatMute")} title={chatMuted ? t("chatUnmute") : t("chatMute")}
              onClick={click(() => setChatMuted((v) => !v))}
              className={`cursor-pointer rounded-full px-2 py-0.5 text-[13px] touch-manipulation ${chatMuted ? "bg-[#c0392b]/80" : "btn-ghost"}`}
            >{chatMuted ? "🔇" : "🔔"}</button>
            <button aria-label={"✕ " + t("chatBtn")} onClick={click(() => openChat(false))} className="btn-ghost cursor-pointer rounded-full px-2 py-0.5 text-[13px] touch-manipulation">✕</button>
          </div>
          {online.role !== "spectator" && (
            <>
              <form className="flex shrink-0 gap-1.5" onSubmit={(e) => { e.preventDefault(); sendChat({ m: chatDraft }); }}>
                <input
                  className={`${inputCls} min-w-0 flex-1 !rounded-full !py-1 !text-[13.5px]`} value={chatDraft} maxLength={CHAT_MAX} placeholder={t("chatPh")}
                  enterKeyHint="send" autoComplete="off" onChange={(e) => setChatDraft(e.target.value)}
                />
                <button type="submit" disabled={!chatDraft.trim()} className={`${pillGold} !h-auto disabled:opacity-40`}>{t("chatSend")}</button>
              </form>
              <div className="flex shrink-0 justify-between gap-0.5">
                {EMOTES.map((e, i) => (
                  <button key={i} aria-label={td("emo" + (i + 1))} title={td("emo" + (i + 1))} onClick={click(() => { sendEmote(i); openChat(false); })} className="grid h-8 w-8 cursor-pointer place-items-center rounded-full text-[18px] leading-none transition hover:bg-white/10 active:scale-90 touch-manipulation">{e}</button>
                ))}
              </div>
              <div className="flex shrink-0 gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none]">
                {Array.from({ length: QUICK_CHAT }, (_, i) => (
                  <button key={i} onClick={click(() => sendChat({ q: i + 1 }))} className="btn-ghost shrink-0 cursor-pointer whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-semibold touch-manipulation">
                    {td("chatQ" + (i + 1))}
                  </button>
                ))}
              </div>
            </>
          )}
          {chatMuted && <div className="text-[11px] text-[#f3b3ad]">🔇 {t("chatMuted")}</div>}
          <div className="flex min-h-[40px] flex-col gap-1 overflow-y-auto rounded-xl bg-black/30 p-1.5 [-webkit-user-select:text] [user-select:text]">
            {chatLog.length === 0 ? (
              <div className="py-1 text-center text-[11.5px] text-mute">{t("chatEmpty")}</div>
            ) : [...chatLog].reverse().map((m) => (
              <div key={m.id} className="break-words text-[12.5px] leading-snug">
                <span className={`font-bold ${m.me ? "text-gold-hi" : m.side === 0 ? "text-[#9fd6ff]" : "text-[#ffb4a8]"}`}>{m.name}:</span>{" "}
                <span className={m.q ? "italic text-ivory/90" : "text-ivory"}>{chatText(m)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {showTools && !chatOpen && chatPeek.length > 0 && (
        <div className="fixed left-1/2 z-7 flex w-max max-w-[min(420px,80vw)] -translate-x-1/2 flex-col items-center gap-1" style={{ top: topBase }}>
          {chatPeek.map((m) => (
            <button
              key={m.id} onClick={click(() => openChat(true))}
              className="rise max-w-full cursor-pointer truncate rounded-2xl border border-white/15 bg-[rgba(14,19,17,.92)] px-3 py-1.5 text-[13px] text-ivory shadow-[0_6px_20px_rgba(0,0,0,.5)]"
            >
              <span className={`font-bold ${m.side === 0 ? "text-[#9fd6ff]" : "text-[#ffb4a8]"}`}>💬 {m.name}:</span> {chatText(m)}
            </button>
          ))}
        </div>
      )}
      {showTools && online?.status === "playing" && online.role !== "spectator" && (online.viewers || 0) > 0 && (
        <div className="pointer-events-none fixed bottom-3 left-3 z-5 rounded-full bg-black/55 px-3 py-1 text-[12px] font-semibold text-gold" style={{ marginBottom: "env(safe-area-inset-bottom, 0px)", marginLeft: "env(safe-area-inset-left, 0px)" }}>
          👀 {t("viewers", { n: online.viewers || 0 })}
        </div>
      )}
      {bubbles.map((b) => (
        <div
          key={b.id}
          className="rise pointer-events-none fixed z-7 flex items-center gap-1.5 rounded-2xl border border-gold/50 bg-[rgba(14,19,17,.92)] px-3 py-1.5 text-[13px] font-semibold text-ivory shadow-[0_6px_20px_rgba(0,0,0,.5)]"
          style={b.side === 0
            ? { top: topBase, left: "calc(env(safe-area-inset-left, 0px) + clamp(44px, 12dvh, 64px) + 36px)" }
            : { top: topBase, right: "calc(env(safe-area-inset-right, 0px) + 64px)" }}
        >
          <span className="text-[20px]">{EMOTES[b.i]}</span>{td("emo" + (b.i + 1))}
        </div>
      ))}

      {/* Toast pencapaian / naik level */}
      <div className="pointer-events-none fixed bottom-3 left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-1.5" style={{ marginBottom: "env(safe-area-inset-bottom, 0px)" }}>
        {toasts.map((x) => (
          <div key={x.id} className="rise flex items-center gap-2 rounded-2xl border border-gold/60 bg-[rgba(20,17,10,.94)] px-3.5 py-2 shadow-[0_8px_26px_rgba(0,0,0,.55)]">
            <TrophyIcon className="text-[20px] text-gold-hi" />
            <div>
              <div className="text-[13px] font-bold text-gold-hi">{x.title}</div>
              {x.sub && <div className="text-[11.5px] text-ivory/85">{x.sub}</div>}
            </div>
          </div>
        ))}
      </div>

      {showTools && camOpen && st && (
        <div
          className="glass rise fixed z-6 w-[220px] rounded-2xl p-2.5"
          style={{ top: `calc(${topBase} + 46px)`, right: `calc(${rightPos} + 48px)` }}
        >
          <div className="grid grid-cols-2 gap-1.5">
            {(["top", "tilt", "cue", "free"] as CamMode[]).map((m) => (
              <button
                key={m}
                onClick={click(() => setCam(m))}
                className={`cursor-pointer rounded-full px-2 py-1.5 text-[12px] font-semibold transition ${st.cam === m ? "btn-gold" : "btn-ghost text-ivory/85"}`}
              >
                {td("cam_" + m)}
              </button>
            ))}
          </div>
          {st.cam === "free" && (
            <div className="mt-2 space-y-1.5 text-[11px] text-mute">
              <label className="flex items-center gap-2">
                <span className="w-12 shrink-0">{t("camRotate")}</span>
                <input type="range" min={-3.14} max={3.14} step={0.02} value={st.yaw} className="min-w-0 flex-1 accent-[#d7b46a]" onChange={(e) => engineRef.current?.setCam({ yaw: +e.target.value })} />
              </label>
              <label className="flex items-center gap-2">
                <span className="w-12 shrink-0">{t("camTilt")}</span>
                <input type="range" min={0} max={1.15} step={0.01} value={st.tilt} className="min-w-0 flex-1 accent-[#d7b46a]" onChange={(e) => engineRef.current?.setCam({ tilt: +e.target.value })} />
              </label>
              <label className="flex items-center gap-2">
                <span className="w-12 shrink-0">{t("camZoom")}</span>
                <input type="range" min={0.6} max={2.5} step={0.02} value={st.zoom} className="min-w-0 flex-1 accent-[#d7b46a]" onChange={(e) => engineRef.current?.setCam({ zoom: +e.target.value })} />
              </label>
              <button onClick={click(() => engineRef.current?.resetCam())} className="btn-ghost w-full cursor-pointer rounded-full py-1 text-[12px] font-semibold">{t("camReset")}</button>
              <p className="text-[10px] text-white/45">{t("camHint")}</p>
            </div>
          )}
        </div>
      )}

      {/* Toolbar editor level */}
      {showTools && st?.rules === "editor" && (
        <div className="glass rise fixed bottom-2 left-1/2 z-6 flex w-max max-w-[96vw] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-[22px] p-1" style={{ marginBottom: "env(safe-area-inset-bottom, 0px)" }}>
          {[
            { k: "edAdd", f: () => { if (!engineRef.current?.editorAdd()) toast("15 / 15"); }, on: false },
            { k: "edDel", f: () => { const v = !edDel; setEdDel(v); engineRef.current?.editorDelete(v); }, on: edDel },
            { k: "edTest", f: edTest, on: false, gold: true },
            { k: "edSave", f: edSave, on: false },
            { k: "edShare", f: edShare, on: false },
            { k: "edExit", f: edExit, on: false },
          ].map((b) => (
            <button
              key={b.k}
              onClick={click(b.f)}
              className={`cursor-pointer rounded-full px-3 py-1 text-[12px] font-bold touch-manipulation ${b.gold ? "btn-gold" : b.on ? "bg-[#c0392b] text-white" : "btn-ghost"}`}
            >
              {t(b.k as Key)}
            </button>
          ))}
        </div>
      )}
      {showTools && online?.role === "spectator" && (
        <div className="pointer-events-none fixed bottom-3 left-3 z-5 rounded-full bg-black/55 px-3 py-1 text-[12px] font-semibold text-gold" style={{ marginBottom: "env(safe-area-inset-bottom, 0px)" }}>
          👀 {t("watching")} · {online.code}{(online.viewers || 0) > 1 ? ` · ${t("viewers", { n: online.viewers || 0 })}` : ""}
        </div>
      )}

      {/* Kontrol replay */}
      {st?.replaying && !menu && (
        <div
          className="glass rise fixed bottom-3 left-1/2 z-6 flex -translate-x-1/2 items-center gap-1.5 rounded-full p-1.5"
          style={{ marginBottom: "env(safe-area-inset-bottom, 0px)" }}
        >
          <RoundBtn label={t("rpPrev")} className="!h-9 !w-9" onClick={click(() => engineRef.current?.replayAt(st.ridx - 1))}><PrevIcon /></RoundBtn>
          <RoundBtn label={t("rpPause")} className="!h-9 !w-9" onClick={click(() => engineRef.current?.replayPause())}>
            {st.paused ? <PlayIcon /> : <PauseIcon />}
          </RoundBtn>
          <RoundBtn label={t("rpNext")} className="!h-9 !w-9" onClick={click(() => engineRef.current?.replayAt(st.ridx + 1))}><NextIcon /></RoundBtn>
          <RoundBtn label={t("rpRestart")} className="!h-9 !w-9" onClick={click(() => engineRef.current?.replayRestart())}><ReplayIcon /></RoundBtn>
          <div className="flex gap-0.5 rounded-full border border-white/[.07] bg-black/35 p-0.5">
            {[0.25, 0.5, 1].map((s) => (
              <button
                key={s}
                onClick={click(() => engineRef.current?.replaySpeed(s))}
                className={`cursor-pointer rounded-full px-2.5 py-1 text-[12px] font-bold ${st.speed === s ? "btn-gold" : "text-ivory/75"}`}
              >
                {s === 1 ? "1×" : s === 0.5 ? "½×" : "¼×"}
              </button>
            ))}
          </div>
          <span className="px-1 text-[11px] tabular-nums text-mute">{st.ridx + 1}/{st.rcount}</span>
          <button
            onClick={click(() => (rec ? stopRec() : recordReplay()))}
            aria-label={t("recVideo")}
            className={`flex h-9 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[12px] font-bold touch-manipulation ${rec ? "animate-pulse bg-[#c0392b] text-white" : "btn-ghost"}`}
          >
            <span className="h-2.5 w-2.5 rounded-full bg-[#ff4d4d]" />{rec ? t("recording") : t("recVideo")}
          </button>
          <RoundBtn label={t("rpClose")} className="!h-9 !w-9" onClick={click(() => engineRef.current?.closeReplay())}><CloseIcon /></RoundBtn>
        </div>
      )}

      {menu && (
        <div className={menuOverlay} role="dialog" aria-modal="true" aria-label={t("appTitle")}>
          <div className={`rise flex h-full max-h-[540px] w-full max-w-[min(800px,94vw)] overflow-hidden ${card}`}>
            <span className="gold-rule" />
            {/* navigasi samping: hemat ruang vertikal di layar landscape */}
            <nav role="tablist" aria-label={t("appTitle")} className="flex w-[66px] shrink-0 flex-col items-center gap-0.5 overflow-y-auto border-r border-white/[.07] bg-black/25 py-2 [scrollbar-width:none]">
              <div className="mb-1 grid h-9 place-items-center" title={t("appTitle")}><BallIcon n={8} size={28} /></div>
              {tabs.map((o) => {
                const on = tab === o.value;
                return (
                  <button
                    key={o.value}
                    role="tab"
                    aria-selected={on}
                    onClick={click(() => setView(o.value))}
                    className={`flex w-[58px] shrink-0 cursor-pointer touch-manipulation flex-col items-center gap-0.5 rounded-xl px-0.5 py-1.5 text-[9.5px] font-semibold leading-tight transition duration-200 ${on ? "bg-gold/[.14] text-gold-hi" : "text-ivory/55 hover:text-ivory"}`}
                  >
                    <NavIcon id={o.value} className="text-[19px]" />
                    <span className="line-clamp-2 w-full hyphens-auto break-words text-center [overflow-wrap:anywhere]">{o.label}</span>
                  </button>
                );
              })}
              {isApp && (
                <button
                  onClick={click(() => setConfirmExit(true))}
                  className="mt-1 flex w-[58px] shrink-0 cursor-pointer touch-manipulation flex-col items-center gap-0.5 rounded-xl border-t border-white/[.07] px-0.5 pb-1.5 pt-2 text-[9.5px] font-semibold leading-tight text-[#f3b3ad]/80 transition duration-200 hover:text-[#f3b3ad]"
                >
                  <NavIcon id="exit" className="text-[19px]" />
                  <span className="line-clamp-2 w-full break-words text-center [overflow-wrap:anywhere]">{t("exitApp")}</span>
                </button>
              )}
            </nav>

            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex h-11 shrink-0 items-center gap-2 border-b border-white/[.07] pl-4 pr-2.5">
                {view === "trick" || view === "tour" || view === "career" ? (
                  <button onClick={click(() => setView("home"))} className="flex min-w-0 cursor-pointer items-center gap-1 text-[13px] font-semibold text-gold hover:text-gold-hi">
                    <PrevIcon className="text-[14px]" /> <span className="truncate">{td("m_" + (view === "trick" ? "trick" : view === "career" ? "career" : "tournament"))}</span>
                  </button>
                ) : (
                  <h1 className="truncate font-display text-[18px] font-semibold leading-none">
                    <span className="bg-gradient-to-b from-[#fbf3dc] to-[#d7b46a] bg-clip-text text-transparent">{view === "home" ? t("appTitle") : tabs.find((x) => x.value === tab)?.label}</span>
                  </h1>
                )}
                <div className="ml-auto flex shrink-0 items-center gap-1.5">
                  {active && (
                    <>
                      {online?.role === "spectator" ? (
                        <button className={pillGhost} onClick={click(() => { leaveOnline(); setView("home"); })}>{t("onLeave")}</button>
                      ) : st?.rules === "editor" ? (
                        <button className={pillGhost} onClick={click(edExit)}>{t("edExit")}</button>
                      ) : (
                        <button
                          className={pillGhost}
                          onClick={click(() => {
                            engineRef.current?.resign();
                            if (st?.rules === "practice") { setActive(false); setView("home"); }
                          })}
                        >
                          {solo ? t("endGame") : t("resign")}
                        </button>
                      )}
                      <button className={pillGold} onClick={click(() => setMenu(false))}>
                        <PlayIcon className="text-[13px]" /> {t("resume")}
                      </button>
                    </>
                  )}
                </div>
              </div>
              <div key={view} className="scroll-fade rise min-h-0 flex-1 overflow-y-auto px-4 py-3 [touch-action:pan-y]">
                {body[view]}
              </div>
            </div>
          </div>
        </div>
      )}

      {over && !st?.replaying && (
        <div className={overlay} role="dialog" aria-modal="true">
          <div className={`rise flex w-full max-w-[420px] flex-col items-center gap-2.5 px-6 pb-5 pt-6 text-center ${card}`}>
            <span className="gold-rule" />
            <div className={`well grid h-16 w-16 place-items-center rounded-full ${over.won !== false ? "shadow-[0_0_30px_rgba(215,180,106,.35),inset_0_0_0_1px_rgba(215,180,106,.5)]" : ""}`}>
              {over.won !== false ? <TrophyIcon className="text-[30px] text-gold-hi" /> : <BallIcon n={8} size={34} />}
            </div>
            <h1 className="font-display text-[28px] font-semibold leading-tight text-ivory">{over.title.replace(/\p{Extended_Pictographic}\uFE0F?/gu, "").trim()}</h1>
            {over.mode === "trick" && over.won && over.stars != null && (
              <div className="-mt-1 text-[22px] tracking-[.25em] text-gold" aria-label={`${over.stars}/3`}>
                {"★".repeat(over.stars)}<span className="text-white/15">{"★".repeat(3 - over.stars)}</span>
              </div>
            )}
            <p className="mb-2 text-[13px] leading-relaxed text-mute">{over.sub}</p>
            {over.extra && <p className="-mt-1 mb-1 rounded-full bg-gold/[.12] px-3 py-1 text-[12.5px] font-semibold text-gold-hi">🏅 {over.extra}</p>}
            {over.mode === "trick" && over.kind === "daily" && over.won && (
              <button onClick={click(openBoard)} className="-mt-1 mb-1 cursor-pointer text-[12.5px] font-semibold text-gold underline-offset-2 hover:underline">🏆 {t("board")}</button>
            )}
            <div className="flex w-full flex-col gap-2">
              {over.spectate ? null : over.mode === "career" && over.won && over.stage != null && over.stage < STAGES.length - 1 ? (
                <>
                  <ActionButton variant="gold" onClick={click(() => startCareer(over.stage! + 1))}>{t("careerNext")} · {STAGES[over.stage + 1].name}</ActionButton>
                  <ActionButton variant="green" onClick={click(() => start(lastStart.current.m, lastStart.current.o))}>{t("playAgain")}</ActionButton>
                </>
              ) : over.mode === "trick" && over.kind === "custom" && editSrc.current ? (
                <>
                  <ActionButton variant="gold" onClick={click(() => start("editor", { layout: editSrc.current }))}>✏️ {t("edAgain")}</ActionButton>
                  <ActionButton variant="green" onClick={click(() => start(lastStart.current.m, lastStart.current.o))}>{t("retry")}</ActionButton>
                </>
              ) : over.mode === "trick" && over.kind !== "level" ? (
                <ActionButton variant="gold" onClick={click(() => start(lastStart.current.m, lastStart.current.o))}>{t("retry")}</ActionButton>
              ) : over.mode === "tournament" ? (
                <ActionButton
                  variant="gold"
                  onClick={click(() => {
                    setOver(null);
                    setView("tour");
                    setMenu(true);
                  })}
                >
                  {t("tourBracket")}
                </ActionButton>
              ) : over.mode === "trick" && over.won && over.canNext ? (
                <>
                  <ActionButton variant="gold" onClick={click(() => start("trick", { level: (over.level ?? 0) + 1 }))}>{t("nextLevel")}</ActionButton>
                  <ActionButton variant="green" onClick={click(() => start("trick", { level: over.level ?? 0 }))}>{t("retry")}</ActionButton>
                </>
              ) : over.mode === "trick" ? (
                <ActionButton variant="gold" onClick={click(() => start("trick", { level: over.level ?? 0 }))}>{t("retry")}</ActionButton>
              ) : over.online && online ? (
                online.waitAgain ? (
                  <p className="text-[13px] text-gold-hi">{t("onWaitHost")}</p>
                ) : (
                  <ActionButton
                    variant="gold"
                    onClick={click(() => {
                      if (online.role === "host") hostStart();
                      else { linkRef.current?.send("again", {}); setOnline((o) => o && { ...o, waitAgain: true }); }
                    })}
                  >
                    {t("playAgain")}
                  </ActionButton>
                )
              ) : (
                <ActionButton variant="gold" onClick={click(() => start(lastStart.current.m, lastStart.current.o))}>{t("playAgain")}</ActionButton>
              )}
              {(st?.rcount ?? 0) > 0 && (
                <ActionButton variant="ghost" icon={<ReplayIcon className="text-[16px]" />} onClick={click(() => engineRef.current?.replay())}>
                  {t("replayShot")}
                </ActionButton>
              )}
              <ActionButton
                variant="ghost"
                onClick={click(() => {
                  if (over.online) leaveOnline();
                  setOver(null);
                  setView(over.mode === "trick" ? "trick" : over.mode === "career" ? "career" : "home");
                  setMenu(true);
                })}
              >
                {over.online ? t("onLeave") : t("mainMenu")}
              </ActionButton>
            </div>
          </div>
        </div>
      )}

      {mm && !online && (
        <div className="fixed inset-0 z-[40] grid place-items-center bg-black/65 p-3" role="dialog" aria-modal="true">
          <div className="glass rise relative flex w-full max-w-[400px] flex-col items-center gap-2.5 rounded-[24px] px-5 pb-4 pt-5 text-center">
            <span className="gold-rule" />
            <div className="label-caps text-gold">⚡ {t("mmTitle")} · {td("m_" + mm.mode)}</div>
            <div className="relative my-1 h-14 w-14">
              <span className="absolute inset-0 animate-ping rounded-full border-2 border-gold/50" />
              <span className="absolute inset-2 grid place-items-center rounded-full border border-gold/60 bg-black/40"><BallIcon n={8} size={30} /></span>
            </div>
            <div className="font-display text-[20px] font-semibold text-ivory">{t("mmSearching")}</div>
            <p className="text-[12.5px] text-ivory/80">{!mm.server ? t("onConnecting") : mm.n > 0 ? t("mmCount", { n: mm.n }) : t("mmNone")}</p>
            <div className="mt-1 w-full">
              <ActionButton variant="ghost" onClick={click(stopSearch)}>{t("onCancel")}</ActionButton>
            </div>
          </div>
        </div>
      )}

      {online && online.status !== "playing" && (
        <div className="fixed inset-0 z-[40] grid place-items-center bg-black/65 p-3" role="dialog" aria-modal="true">
          <div className="glass rise relative flex w-full max-w-[400px] flex-col items-center gap-2 rounded-[24px] px-5 pb-4 pt-5 text-center">
            <span className="gold-rule" />
            <div className="label-caps text-gold">{online.role === "spectator" ? "👀 " + t("watching") : online.mm ? t("mmTitle") : online.resuming ? t("resumeTitle") : online.role === "host" ? t("onRoomHost") : t("onRoomGuest")} · {td("m_" + online.mode)}</div>
            {online.mm ? (
              <div className="py-2 font-display text-[22px] font-semibold text-ivory">{t("mmFound", { name: online.peerName || "?" })}</div>
            ) : (
              <>
                <div className="text-[11px] text-mute">{t("onCode")}</div>
                <div className="select-text font-mono text-[46px] font-bold leading-none tracking-[.28em] text-ivory [user-select:text]">{online.code}</div>
              </>
            )}
            {online.role === "host" && online.status === "lobby" && !online.resuming && !online.mm && <p className="text-[12px] text-ivory/80">{t("onShareHint")}</p>}
            {online.role === "host" && online.status === "lobby" && !online.resuming && !online.mm && (
              <div className="flex w-full gap-2">
                <ActionButton variant="ghost" onClick={click(() => copyCode(online.code))}>{copied ? t("onCopied") : t("onCopy")}</ActionButton>
                <ActionButton variant="green" onClick={click(() => shareCode(online.code))}>{t("onShare")}</ActionButton>
              </div>
            )}
            <div className="mt-1 flex items-center gap-2 text-[13px]">
              {online.status === "full" ? (
                <span className="text-[#f3b3ad]">{t("onFull")}</span>
              ) : online.status === "badver" ? (
                <span className="text-[#f3b3ad]">{t("onBadVer")}</span>
              ) : (
                <>
                  <span className={`h-2 w-2 rounded-full ${online.server ? "animate-pulse bg-felt" : "animate-pulse bg-gold"}`} />
                  <span className="text-ivory/85">{!online.server ? t("onConnecting") : online.role === "spectator" ? t("watchWait") : online.mm ? t("mmConnecting") : online.resuming ? (online.peer ? t("onResuming") : t("onWaitBack")) : online.role === "host" ? t("onWaiting") : t("onJoining")}</span>
                </>
              )}
            </div>
            <div className="mt-2 w-full">
              <ActionButton variant="ghost" onClick={click(leaveOnline)}>{t("onCancel")}</ActionButton>
            </div>
          </div>
        </div>
      )}

      {board && (
        <div className="fixed inset-0 z-[46] grid place-items-center bg-black/65 p-3" role="dialog" aria-modal="true" onClick={() => setBoard(null)}>
          <div className="glass rise relative flex max-h-[88dvh] w-full max-w-[400px] flex-col gap-2 rounded-[22px] p-4" onClick={(e) => e.stopPropagation()}>
            <span className="gold-rule" />
            <div className="flex items-center justify-between">
              <div className="font-display text-[19px] font-semibold text-gold-hi">🏆 {t("board")}</div>
              <button aria-label={t("rpClose")} onClick={() => setBoard(null)} className="cursor-pointer p-1 text-ivory/70"><CloseIcon className="text-[18px]" /></button>
            </div>
            <div className="text-[11px] text-mute">{t("daily")} · {dailyKey().replace(/(\d{4})(\d\d)(\d\d)/, "$3/$2/$1")}</div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {board.list === null ? (
                <p className="py-6 text-center text-[13px] text-ivory/75">{t("boardLoading")}</p>
              ) : board.list.length === 0 ? (
                <p className="py-6 text-center text-[13px] text-ivory/75">{t("boardEmpty")}</p>
              ) : (
                board.list.map((e, i) => {
                  const me = e.u === myDeviceId();
                  return (
                    <div key={e.u} className={`mb-1 flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-[13px] ${me ? "bg-gold/[.15] text-gold-hi" : "bg-black/25"}`}>
                      <span className="w-6 shrink-0 text-center font-bold">{i < 3 ? ["🥇", "🥈", "🥉"][i] : i + 1}</span>
                      <span className="min-w-0 flex-1 truncate">{e.name}{me ? ` (${t("you")})` : ""}</span>
                      <span className="shrink-0 text-[12px]">{t("boardShots", { n: e.shots })}</span>
                      <span className="w-12 shrink-0 text-right text-[11px] tabular-nums text-mute">{(e.ms / 1000).toFixed(1)}s</span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {video && (
        <div className="fixed inset-0 z-[47] grid place-items-center bg-black/70 p-3" role="dialog" aria-modal="true">
          <div className="glass rise relative flex w-full max-w-[520px] flex-col gap-2.5 rounded-[22px] p-4">
            <span className="gold-rule" />
            <div className="flex items-center justify-between">
              <div className="font-display text-[19px] font-semibold text-ivory">🎬 {t("videoTitle")}</div>
              <button aria-label={t("rpClose")} onClick={closeVideo} className="cursor-pointer p-1 text-ivory/70"><CloseIcon className="text-[18px]" /></button>
            </div>
            <video src={video.url} controls playsInline autoPlay muted className="max-h-[52dvh] w-full rounded-xl bg-black" />
            <div className="flex gap-2">
              <ActionButton variant="green" onClick={click(saveVideo)}>💾 {t("videoSave")}</ActionButton>
              <ActionButton variant="gold" onClick={click(shareVideo)}>📤 {t("videoShare")}</ActionButton>
            </div>
          </div>
        </div>
      )}

      {webChoice && (
        <div className="fixed inset-0 z-[85] grid place-items-center bg-[radial-gradient(ellipse_at_center,rgba(6,9,8,.8),rgba(3,5,4,.96))] p-3" role="dialog" aria-modal="true" aria-label={t("wcTitle")}>
          <div className="glass rise relative flex max-h-[96dvh] w-full max-w-[560px] flex-col gap-2.5 overflow-y-auto rounded-[22px] px-5 pb-4 pt-4">
            <span className="gold-rule" />
            <div className="flex items-center justify-center gap-2.5">
              <BallIcon n={8} size={32} />
              <div className="font-display text-[21px] font-semibold text-gold-hi">{t("wcTitle")}</div>
            </div>
            <div className="grid gap-2 min-[520px]:grid-cols-2">
              <div className="flex flex-col gap-1.5 rounded-2xl border border-gold/40 bg-gold/[.07] p-3">
                <div className="font-display text-[15.5px] font-semibold text-ivory">📱 {t("wcApp")}</div>
                <p className="flex-1 text-[11.5px] leading-snug text-ivory/75">{isAndroidUA ? t("wcAppDesc") : t("wcAppOnly")}</p>
                <ActionButton variant="gold" onClick={() => { window.location.href = APK_URL; setApkStarted(true); }}>⬇️ {t("wcApk")}</ActionButton>
                {apkStarted && <p className="text-[11px] leading-snug text-[#8fd9b0]">{t("wcApkHint")}</p>}
              </div>
              <div className="flex flex-col gap-1.5 rounded-2xl border border-white/[.1] bg-black/25 p-3">
                <div className="font-display text-[15.5px] font-semibold text-ivory">🌐 {t("wcWeb")}</div>
                <p className="flex-1 text-[11.5px] leading-snug text-ivory/75">{t("wcWebDesc")}</p>
                <ActionButton variant="green" onClick={() => { engineRef.current?.audio(); chooseWeb(); goFullscreen(); }}>▶ {t("wcPlay")}</ActionButton>
              </div>
            </div>
            <label className="flex cursor-pointer items-center justify-center gap-2 text-[11.5px] text-ivory/70">
              <input type="checkbox" checked={webRemember} onChange={(e) => setWebRemember(e.target.checked)} className="h-4 w-4 accent-[#d7b46a]" />
              {t("wcRemember")}
            </label>
          </div>
        </div>
      )}

      {newVer && !needNick && (
        <div className="fixed inset-0 z-[75] grid place-items-center bg-black/70 p-3" role="dialog" aria-modal="true" aria-label={t("updTitle")}>
          <div className="glass rise relative flex max-h-[92dvh] w-full max-w-[440px] flex-col gap-2 rounded-[22px] px-5 pb-4 pt-5">
            <span className="gold-rule" />
            <div className="flex items-center gap-2.5">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-gold/60 bg-gold/[.12] text-[20px]">⬆️</span>
              <div className="min-w-0">
                <div className="font-display text-[19px] font-semibold leading-tight text-gold-hi">{t("updTitle")}</div>
                <div className="text-[12px] text-ivory/75">{t("updBody", { v: newVer.ver, c: newVer.cur })}</div>
              </div>
            </div>
            {newVer.notes.length > 0 && (
              <ul className="scroll-fade min-h-0 flex-1 space-y-1 overflow-y-auto rounded-xl bg-black/25 px-3 py-2 text-[12px] leading-snug text-ivory/85">
                {newVer.notes.map((n, i) => <li key={i}>• {n}</li>)}
              </ul>
            )}
            <div className="mt-1 flex gap-2">
              <ActionButton variant="ghost" onClick={click(() => setNewVer(null))}>{t("updLater")}</ActionButton>
              <ActionButton variant="gold" onClick={click(() => { openExternal(newVer.apk || newVer.page); toast(t("updStarted")); setNewVer(null); })}>{t("updNow")}</ActionButton>
            </div>
            <button onClick={click(() => openExternal(newVer.page))} className="cursor-pointer self-center text-[11.5px] text-gold underline-offset-2 hover:underline">{t("updGithub")}</button>
          </div>
        </div>
      )}

      {needNick && !webChoice && (
        <div className="fixed inset-0 z-[80] grid place-items-center bg-[radial-gradient(ellipse_at_center,rgba(6,9,8,.75),rgba(3,5,4,.95))] p-3" role="dialog" aria-modal="true" aria-label={t("nickTitle")}>
          <form
            className="glass rise relative flex w-full max-w-[400px] flex-col items-center gap-2.5 rounded-[22px] px-5 pb-4 pt-5 text-center"
            onSubmit={(e) => { e.preventDefault(); submitNick(); }}
          >
            <span className="gold-rule" />
            <BallIcon n={8} size={40} />
            <div className="font-display text-[22px] font-semibold text-gold-hi">{nickLost ? t("nickLostTitle") : t("nickTitle")}</div>
            <p className="text-[12px] leading-snug text-ivory/80">{nickLost ? t("nickLost", { n: nickLost }) : t("nickDesc")}</p>
            <input
              autoFocus
              className={`${inputCls} text-center !text-[17px] font-semibold`}
              value={nickDraft} maxLength={14} placeholder={t("onNamePh")} aria-label={t("onName")}
              onChange={(e) => { setNickDraft(e.target.value); setNickErr(""); }}
            />
            <p className={`-mt-1 text-[11px] ${nickErr ? "text-[#f3b3ad]" : "text-mute"}`}>
              {nickBusy ? t("nickChecking") : nickErr === "taken" ? t("nickTaken") : t("nickUnique")}
            </p>
            <div className="w-full">
              <LangPicker compact title={t("language")} value={settings.lang} options={LANGS} onChange={(lang) => isLang(lang) && upd({ lang })} />
            </div>
            <button
              type="submit"
              disabled={!nickOk(nickDraft) || nickBusy}
              className="btn-gold mt-1 flex h-10 w-full cursor-pointer items-center justify-center rounded-full text-[14px] font-bold disabled:cursor-default disabled:opacity-40"
            >
              {nickBusy ? t("nickChecking") : nickOk(nickDraft) ? t("nickBtn") : t("nickShort")}
            </button>
          </form>
        </div>
      )}

      {confirmExit && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-black/65 p-4" role="dialog" aria-modal="true" aria-label={t("exitTitle")}>
          <div className="glass rise relative w-full max-w-[360px] rounded-[22px] p-5">
            <span className="gold-rule" />
            <div className="mb-1.5 flex items-center gap-2 font-display text-[20px] font-semibold text-ivory"><NavIcon id="exit" className="text-[20px] text-[#f3b3ad]" /> {t("exitTitle")}</div>
            <p className="mb-4 text-[13px] leading-normal text-ivory/85">{online && online.status === "playing" && online.role !== "spectator" ? t("exitOnline") : t("exitBody")}</p>
            <div className="flex gap-2">
              <ActionButton variant="ghost" onClick={click(() => setConfirmExit(false))}>{t("cancel")}</ActionButton>
              <ActionButton variant="gold" onClick={exitApp}>{t("exitYes")}</ActionButton>
            </div>
          </div>
        </div>
      )}

      {pending && (
        <div className="fixed inset-0 z-[45] grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true">
          <div className="glass rise relative w-full max-w-[360px] rounded-[22px] p-5">
            <span className="gold-rule" />
            <div className="mb-1.5 font-display text-[20px] font-semibold text-ivory">{t("cnfTitle")}</div>
            <p className="mb-4 text-[13px] leading-normal text-ivory/85">
              {t("cnfBody")} <span className="font-semibold text-gold">{td("m_" + pending.m)}</span>
            </p>
            <div className="flex gap-2">
              <ActionButton variant="ghost" onClick={click(() => setPending(null))}>{t("cancel")}</ActionButton>
              <ActionButton variant="gold" onClick={click(() => doStart(pending.m, pending.o))}>{t("cnfYes")}</ActionButton>
            </div>
          </div>
        </div>
      )}

      <div className="fixed inset-0 z-50 hidden flex-col items-center justify-center gap-4 bg-[radial-gradient(ellipse_at_center,#18201c,#070908)] p-8 text-center font-display text-[19px] leading-snug text-ivory portrait:flex">
        <div className="rot-ic text-[64px] text-gold"><PhoneIcon /></div>
        <div>
          <Rich text={t("rotate1")} />
          <br />
          {t("rotate2")}
        </div>
      </div>
    </>
  );
}
