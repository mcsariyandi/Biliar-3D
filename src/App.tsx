import { useEffect, useRef, useState } from "react";
import { createEngine, type CamMode, type OverInfo, type Settings, type UiState } from "./game/engine";
import { LANGS, detectLang, isLang, translate, type Key } from "./i18n";
import { LEVELS } from "./game/levels";
import * as store from "./game/store";
import { ROUND_KEYS, champion, newTournament, report, yourMatch, type TState } from "./game/tournament";
import { CLOTHS, CUES, NEONS, WOODS, clothPalette, cueSwatch, neonSwatch, woodSwatch } from "./game/themes";
import { Link, Matchmaker, NET_VERSION, cleanCode, newRoomCode, type Role } from "./game/net";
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
  Tabs,
  Tile,
  Toggle,
} from "./ui";

type Engine = ReturnType<typeof createEngine>;
type StartOpts = { vs?: "cpu" | "two"; level?: number; oppName?: string; oppSkill?: number };
type Tab = "home" | "stats" | "custom" | "settings" | "help";
type Opp = "cpu" | "two" | "online";
type Online = {
  role: Role; code: string; mode: string; status: "lobby" | "playing" | "full" | "badver";
  server: boolean; peer: boolean; peerName: string; waitAgain?: boolean; gid?: string; resuming?: boolean; mm?: boolean;
};
const ONLINE_MODES = ["8ball", "9ball", "snooker"] as const;
type AppSettings = Settings & { name: string; path: boolean; vibe: boolean; cine: boolean };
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
type View = Tab | "trick" | "tour";

const isTouch = () => { try { return navigator.maxTouchPoints > 0; } catch { return false; } };
const DEFAULTS = (): AppSettings => ({
  guide: true, sound: true, diff: 1, lang: detectLang(),
  cloth: "green", wood: "mahogany", cue: "classic", cam: "tilt", autoReplay: true, neonA: "#31e6ff", neonB: "#ff3df0",
  gfx: isTouch() ? "med" : "high", name: "", path: true, vibe: true, cine: true,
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
    for (const k of ["path", "vibe", "cine"] as const) d[k] = d[k] !== false;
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
const HELP_MODES = ["helpOnline", "helpElev", "helpProg", "help9", "helpSn", "helpTrick", "helpTour", "helpTime", "helpNeon", "helpCam", "helpReplay"] as const;

const MODES: { id: string; opp: boolean }[] = [
  { id: "8ball", opp: true },
  { id: "9ball", opp: true },
  { id: "snooker", opp: true },
  { id: "neon", opp: true },
  { id: "tournament", opp: false },
  { id: "trick", opp: false },
  { id: "time", opp: false },
  { id: "practice", opp: false },
];

const overlay =
  "fixed inset-0 z-10 flex items-center justify-center bg-[radial-gradient(ellipse_at_center,rgba(6,9,8,.55),rgba(3,5,4,.88))] p-2.5 backdrop-blur-[3px]";
const card = "glass relative rounded-[26px]";
const topBase = "calc(env(safe-area-inset-top, 0px) + clamp(46px, 15dvh, 66px) + 8px)";
const rightPos = "calc(env(safe-area-inset-right, 0px) + 8px)";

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

  const t = (k: Key, p?: Record<string, string | number>) => translate(settings.lang, k, p);
  const td = (k: string, p?: Record<string, string | number>) => translate(settings.lang, k as Key, p);

  useEffect(() => {
    const eng = createEngine(
      canvasRef.current!,
      {
        onOver: (info) => {
          setActive(false);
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
        },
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

  useEffect(() => {
    engineRef.current?.setUi(menu, over !== null);
  }, [menu, over]);

  useEffect(() => {
    settingsRef.current = settings;
    engineRef.current?.setSettings(settings);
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
    if (linkRef.current) leaveOnline();
    if (mmRef.current) stopSearch();
    setPending(null);
    e.audio();
    goFullscreen();
    lastStart.current = { m, o };
    e.newGame(m, o);
    setActive(true);
    setOver(null);
    setMenu(false);
    setCamOpen(false);
  };

  const click = (fn: () => void) => () => {
    engineRef.current?.audio();
    engineRef.current?.ui();
    fn();
  };

  const upd = (p: Partial<AppSettings>) => setSettings((s) => ({ ...s, ...p }));

  /* ---------------- Online ---------------- */
  const myName = (role: Role) => (settingsRef.current.name || "").trim().slice(0, 14) || t(role === "host" ? "p1" : "p2");
  const clearSession = () => { try { localStorage.removeItem(SESSION_KEY); } catch { /* abaikan */ } };
  const saveSession = (st: any) => {
    const o = onlineRef.current;
    if (!st || !o) { if (!st) clearSession(); return; }
    const sess: Session = {
      code: o.code, role: o.role, mode: st.mode || o.mode, gid: o.gid || "", first: firstRef.current, gameNo: gameNo.current,
      names: namesRef.current, peerName: peerNameRef.current, t: Date.now(), st,
    };
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(sess)); } catch { /* abaikan */ }
  };
  const saveSessionRef = useRef(saveSession);
  saveSessionRef.current = saveSession;
  const leaveOnline = () => {
    linkRef.current?.close();
    linkRef.current = null;
    engineRef.current?.netDetach();
    setOnline(null); setEmoOpen(false);
    clearSession();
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
    if (!o || !link) return;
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
    else engineRef.current?.netMessage(tp, d);
  };
  const onNetRef = useRef(onNet);
  onNetRef.current = onNet;
  const openRoom = (role: Role, code: string, mode: string, resume?: Session, mmName?: string) => {
    leaveOnline();
    engineRef.current?.audio();
    gameNo.current = resume ? resume.gameNo : 0;
    peerNameRef.current = resume ? resume.peerName : "";
    namesRef.current = resume ? resume.names : []; firstRef.current = resume ? resume.first : 0;
    const link = new Link(code, role, {
      onMessage: (tp, d) => onNetRef.current(tp, d),
      onStatus: (st) => {
        setOnline((o) => o && { ...o, server: st.server, peer: st.peer });
        engineRef.current?.netPeer(st.peer);
      },
    });
    linkRef.current = link;
    if (mmName != null) peerNameRef.current = mmName;
    const o: Online = { role, code, mode, status: "lobby", server: false, peer: false, peerName: peerNameRef.current, gid: resume?.gid, resuming: !!resume, mm: mmName != null };
    onlineRef.current = o;
    setOnline(o);
    if (resume) {
      try { localStorage.setItem(SESSION_KEY, JSON.stringify(resume)); } catch { /* abaikan */ }
      link.send("hello", { gid: resume.gid, ver: resume.st?.ver || 0, active: false, name: myName(role), v: NET_VERSION });
    } else if (role === "guest") link.send("join", { name: myName("guest"), v: NET_VERSION });
  };
  /* ---- Main cepat (matchmaking) ---- */
  const [mm, setMm] = useState<{ mode: string; n: number; server: boolean } | null>(null);
  const mmRef = useRef<Matchmaker | null>(null);
  const stopSearch = () => { mmRef.current?.close(); mmRef.current = null; setMm(null); };
  const startSearch = (mode: string) => {
    leaveOnline(); mmRef.current?.close();
    engineRef.current?.audio();
    setMm({ mode, n: 0, server: false });
    mmRef.current = new Matchmaker(mode, myName("host"), {
      onMatch: (r) => { mmRef.current = null; setMm(null); openRoom(r.role, r.code, mode, undefined, r.oppName || ""); },
      onCount: (n, server) => setMm((x) => x && { ...x, n, server }),
    });
  };
  useEffect(() => () => { mmRef.current?.close(); }, []);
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
  useEffect(() => () => { linkRef.current?.close(); }, []);

  /* ---------------- Tombol Back Android & siklus aplikasi ---------------- */
  const backRef = useRef<() => boolean>(() => false);
  useEffect(() => {
    const w = window as any;
    w.__onBack = () => backRef.current();
    w.__onAppPause = () => engineRef.current?.appPause();
    w.__onAppResume = () => engineRef.current?.appResume();
    const vis = () => { if (document.hidden) engineRef.current?.appPause(); else engineRef.current?.appResume(); };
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
  const tab: Tab = view === "trick" || view === "tour" ? "home" : view;

  /* ---------------- Konten tiap tab ---------------- */
  const inputCls = "w-full rounded-xl border border-white/12 bg-black/35 px-3 py-2 text-[15px] text-ivory placeholder:text-white/30 outline-none focus:border-gold/70 [-webkit-user-select:text] [user-select:text]";
  const onlinePanel = (
    <div className="flex flex-col gap-3">
      <div>
        <FieldLabel>{t("onName")}</FieldLabel>
        <input className={inputCls} value={settings.name} maxLength={14} placeholder={t("onNamePh")} onChange={(e) => upd({ name: e.target.value })} />
      </div>
      <div>
        <FieldLabel>{t("onMode")}</FieldLabel>
        <Segmented label={t("onMode")} value={onMode} options={ONLINE_MODES.map((m) => ({ value: m as string, label: td("m_" + m) }))} onChange={(v) => click(() => setOnMode(v))()} />
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-gold/40 bg-gold/[.07] p-3">
        <div className="min-w-[180px] flex-1">
          <div className="font-display text-[17px] font-semibold text-gold-hi">⚡ {t("mmTitle")}</div>
          <div className="text-[12px] text-ivory/75">{t("mmDesc")}</div>
        </div>
        <div className="w-full min-[560px]:w-[220px]">
          <ActionButton variant="gold" onClick={click(() => { goFullscreen(); startSearch(onMode); })}>{t("mmBtn")}</ActionButton>
        </div>
      </div>
      <div className="grid gap-3 min-[640px]:grid-cols-2">
        <div className="flex flex-col gap-2 rounded-2xl border border-white/[.07] bg-black/25 p-3">
          <div className="font-display text-[16px] font-semibold text-ivory">{t("onCreate")}</div>
          <p className="text-[11.5px] text-mute">{td("m_" + onMode)}</p>
          <ActionButton variant="green" onClick={click(createRoom)}>{t("onCreateBtn")}</ActionButton>
        </div>
        <div className="flex flex-col gap-2 rounded-2xl border border-white/[.07] bg-black/25 p-3">
          <div className="font-display text-[16px] font-semibold text-ivory">{t("onJoin")}</div>
          <input
            className={`${inputCls} text-center font-mono text-[22px] font-bold tracking-[.45em] uppercase`}
            value={joinCode} maxLength={4} placeholder={t("onJoinPh")} autoCapitalize="characters" autoCorrect="off" spellCheck={false}
            onChange={(e) => setJoinCode(cleanCode(e.target.value))}
            onKeyDown={(e) => { if (e.key === "Enter") click(joinRoom)(); }}
          />
          <ActionButton variant="green" onClick={click(joinRoom)}>{t("onJoinBtn")}</ActionButton>
        </div>
      </div>
      <p className="text-[11px] leading-relaxed text-mute">{t("onNote")}</p>
    </div>
  );
  const homeView = (
    <div className="flex flex-col gap-3">
      <div>
        <FieldLabel>{t("opponent")}</FieldLabel>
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
      <div className="grid grid-cols-2 gap-2 min-[700px]:grid-cols-3">
        {MODES.map((m) => (
          <Tile
            key={m.id}
            id={m.id}
            title={td("m_" + m.id)}
            desc={td("d_" + m.id)}
            badge={m.id === "trick" ? `${store.totalStars()}★` : m.id === "tournament" && tour?.status === "active" ? "▶" : undefined}
            onClick={click(() => {
              if (m.id === "trick") setView("trick");
              else if (m.id === "tournament") setView("tour");
              else start(m.id, { vs: opp });
            })}
          />
        ))}
      </div>
      )}
    </div>
  );

  const trickView = (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-mute">{t("trickIntro")}</p>
      <div className="grid grid-cols-2 gap-2 min-[700px]:grid-cols-3">
        {LEVELS.map((lv, i) => {
          const s = store.profile.trick[lv.id] || 0;
          return (
            <button
              key={lv.id}
              onClick={click(() => start("trick", { level: i }))}
              className="tile flex min-w-0 cursor-pointer touch-manipulation flex-col gap-1 rounded-2xl px-3.5 py-2.5 text-left transition duration-200 hover:-translate-y-px active:scale-[.985]"
            >
              <span className="flex items-center justify-between gap-2">
                <span className="truncate font-display text-[15px] font-semibold"><span className="text-gold">{String(i + 1).padStart(2, "0")}</span> · {lv.name[settings.lang]}</span>
                <span className="shrink-0 text-[13px] tracking-widest text-gold" aria-label={`${s}/3`}>
                  {"★".repeat(s)}<span className="text-white/20">{"★".repeat(3 - s)}</span>
                </span>
              </span>
              <span className="line-clamp-2 text-[11px] leading-snug text-mute">{lv.hint[settings.lang]}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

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
        <div className="flex items-center gap-3 rounded-2xl border border-gold/30 bg-gold/[.06] px-3 py-2.5">
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full border border-gold/60 bg-black/40 font-display text-[20px] font-bold text-gold-hi">{li.lv}</div>
          <div className="min-w-0 flex-1">
            <div className="font-display text-[16px] font-semibold text-ivory">{t("lvl", { n: li.lv })}</div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-[#d7b46a] to-[#f1dca3]" style={{ width: `${Math.round(li.prog * 100)}%` }} /></div>
            <div className="mt-1 text-[10.5px] text-mute">{t("xpTo", { a: li.cur, b: li.need })}</div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 min-[560px]:grid-cols-4">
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
        </div>
        <div>
          <FieldLabel>{t("stModes")}</FieldLabel>
          <div className="grid grid-cols-2 gap-1.5 min-[560px]:grid-cols-4">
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
      <p className="text-[11px] text-mute">{t("cuNote")}</p>
    </div>
  );

  const settingsView = (
    <div className="flex flex-col gap-3">
      <div>
        <FieldLabel icon={<GlobeIcon className="text-[14px]" />}>{t("language")}</FieldLabel>
        <Segmented label={t("language")} value={settings.lang} options={LANGS.map((l) => ({ value: l.code, label: l.label }))} onChange={(lang) => click(() => upd({ lang }))()} />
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
      <div className="grid grid-cols-1 gap-2 min-[560px]:grid-cols-3">
        <Toggle label={t("guideLine")} checked={settings.guide} onChange={click(() => upd({ guide: !settings.guide }))} />
        <Toggle label={t("sound")} checked={settings.sound} onChange={() => upd({ sound: !settings.sound })} />
        <Toggle label={t("autoReplay")} checked={settings.autoReplay} onChange={click(() => upd({ autoReplay: !settings.autoReplay }))} />
        <Toggle label={t("pathLine")} checked={settings.path} onChange={click(() => upd({ path: !settings.path }))} />
        <Toggle label={t("cine")} checked={settings.cine} onChange={click(() => upd({ cine: !settings.cine }))} />
        <Toggle label={t("vibe")} checked={settings.vibe} onChange={click(() => upd({ vibe: !settings.vibe }))} />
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

  const body: Record<View, JSX.Element> = {
    home: homeView, trick: trickView, tour: tourView, stats: statsView, custom: customView, settings: settingsView, help: helpView,
  };

  backRef.current = () => {
    if (mm) { stopSearch(); return true; }
    if (emoOpen) { setEmoOpen(false); return true; }
    if (camOpen) { setCamOpen(false); return true; }
    if (pending) { setPending(null); return true; }
    if (confirmReset) { setConfirmReset(false); return true; }
    if (online && online.status !== "playing") { leaveOnline(); return true; }
    if (st?.replaying) { engineRef.current?.closeReplay(); return true; }
    if (over) return true;
    if (!menu && active) { setMenu(true); return true; }
    if (menu && view !== "home") { setView("home"); return true; }
    if (menu && active) { setMenu(false); return true; }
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
        className="fixed z-5 grid h-10 w-10 cursor-pointer touch-manipulation place-items-center rounded-full border border-white/[.12] bg-[rgba(14,19,17,.66)] text-ivory/90 shadow-[0_4px_14px_rgba(0,0,0,.45),inset_0_1px_0_rgba(255,255,255,.06)] backdrop-blur-md transition duration-200 hover:border-gold/60 hover:text-gold-hi active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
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
            <RoundBtn label={t("camera")} active={camOpen || st?.cam !== "top"} onClick={click(() => { setCamOpen((v) => !v); setEmoOpen(false); })}>
              <CameraIcon className="text-[20px]" />
            </RoundBtn>
          </div>
        </>
      )}

      {/* Emote (online) */}
      {showTools && !st?.replaying && online?.status === "playing" && (
        <div className="fixed z-5" style={{ top: `calc(${topBase} + 92px)`, right: rightPos }}>
          <RoundBtn label={t("emoteBtn")} active={emoOpen} onClick={click(() => { setEmoOpen((v) => !v); setCamOpen(false); })}>
            <span className="text-[19px] leading-none">😀</span>
          </RoundBtn>
        </div>
      )}
      {showTools && emoOpen && online?.status === "playing" && (
        <div className="glass rise fixed z-6 grid w-[236px] grid-cols-2 gap-1.5 rounded-2xl p-2" style={{ top: `calc(${topBase} + 46px)`, right: `calc(${rightPos} + 48px)` }}>
          {EMOTES.map((e, i) => (
            <button key={i} onClick={click(() => sendEmote(i))} className="btn-ghost flex cursor-pointer items-center gap-1.5 rounded-xl px-2 py-1.5 text-left text-[12px] font-semibold">
              <span className="text-[17px]">{e}</span><span className="truncate">{td("emo" + (i + 1))}</span>
            </button>
          ))}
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
          <RoundBtn label={t("rpClose")} className="!h-9 !w-9" onClick={click(() => engineRef.current?.closeReplay())}><CloseIcon /></RoundBtn>
        </div>
      )}

      {menu && (
        <div className={overlay} role="dialog" aria-modal="true" aria-label={t("appTitle")}>
          <div className={`rise flex max-h-[96dvh] w-full max-w-[880px] flex-col overflow-hidden ${card}`}>
            <span className="gold-rule" />
            <div className="flex shrink-0 flex-wrap items-end justify-between gap-x-4 gap-y-1 border-b border-white/[.07] px-5 pt-3">
              <h1 className="flex items-center gap-2.5 pb-2.5 font-display text-[24px] font-semibold leading-none tracking-[.01em] max-[420px]:text-xl">
                <BallIcon n={8} size={30} />
                <span className="bg-gradient-to-b from-[#fbf3dc] to-[#d7b46a] bg-clip-text text-transparent">{t("appTitle")}</span>
              </h1>
              <div className="max-w-full min-w-0">
                <Tabs value={tab} options={tabs} onChange={(v) => click(() => setView(v))()} />
              </div>
            </div>

            <div key={view} className="scroll-fade rise min-h-0 flex-1 overflow-y-auto px-5 py-4 [touch-action:pan-y]">
              {(view === "trick" || view === "tour") && (
                <button onClick={click(() => setView("home"))} className="mb-3 flex cursor-pointer items-center gap-1 text-[13px] font-semibold tracking-[.02em] text-gold hover:text-gold-hi">
                  <PrevIcon className="text-[14px]" /> {t("back")} · {td("m_" + (view === "trick" ? "trick" : "tournament"))}
                </button>
              )}
              {body[view]}
            </div>

            {active && (
              <div className="flex shrink-0 gap-2 border-t border-white/[.07] bg-black/20 px-5 py-3">
                <ActionButton variant="ghost" icon={<PlayIcon className="text-[16px]" />} onClick={click(() => setMenu(false))}>
                  {t("resume")}
                </ActionButton>
                <ActionButton
                  variant="ghost"
                  onClick={click(() => {
                    engineRef.current?.resign();
                    if (st?.rules === "practice") { setActive(false); setView("home"); }
                  })}
                >
                  {solo ? t("endGame") : t("resign")}
                </ActionButton>
              </div>
            )}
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
            <div className="flex w-full flex-col gap-2">
              {over.mode === "tournament" ? (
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
                  setView(over.mode === "trick" ? "trick" : "home");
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
        <div className="fixed inset-0 z-[40] grid place-items-center bg-black/65 p-3 backdrop-blur-sm" role="dialog" aria-modal="true">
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
        <div className="fixed inset-0 z-[40] grid place-items-center bg-black/65 p-3 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="glass rise relative flex w-full max-w-[400px] flex-col items-center gap-2 rounded-[24px] px-5 pb-4 pt-5 text-center">
            <span className="gold-rule" />
            <div className="label-caps text-gold">{online.mm ? t("mmTitle") : online.resuming ? t("resumeTitle") : online.role === "host" ? t("onRoomHost") : t("onRoomGuest")} · {td("m_" + online.mode)}</div>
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
                  <span className="text-ivory/85">{!online.server ? t("onConnecting") : online.mm ? t("mmConnecting") : online.resuming ? (online.peer ? t("onResuming") : t("onWaitBack")) : online.role === "host" ? t("onWaiting") : t("onJoining")}</span>
                </>
              )}
            </div>
            <div className="mt-2 w-full">
              <ActionButton variant="ghost" onClick={click(leaveOnline)}>{t("onCancel")}</ActionButton>
            </div>
          </div>
        </div>
      )}

      {pending && (
        <div className="fixed inset-0 z-[45] grid place-items-center bg-black/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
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
