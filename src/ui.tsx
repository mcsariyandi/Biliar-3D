import { useState, type ReactNode } from "react";
import { cn } from "./utils/cn";

/* ---------- Ikon (SVG, mengikuti warna teks) ---------- */
type IconProps = { className?: string };
const svg = (className: string | undefined, children: ReactNode, sw = 1.8) => (
  <svg
    viewBox="0 0 24 24"
    width="1.25em"
    height="1.25em"
    fill="none"
    stroke="currentColor"
    strokeWidth={sw}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={cn("shrink-0", className)}
  >
    {children}
  </svg>
);

export const MenuIcon = ({ className }: IconProps) => svg(className, <path d="M5 7h14M5 12h14M5 17h9" />);
export const PlayIcon = ({ className }: IconProps) => svg(className, <path d="M8 5.5l11 6.5-11 6.5V5.5z" fill="currentColor" />);
export const GlobeIcon = ({ className }: IconProps) =>
  svg(
    className,
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9S14.6 18.4 12 21c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z" />
    </>
  );
export const ReplayIcon = ({ className }: IconProps) =>
  svg(className, <><path d="M3 12a9 9 0 109-9 9 9 0 00-6.4 2.6L3 8" /><path d="M3 3v5h5" /></>);
export const CameraIcon = ({ className }: IconProps) =>
  svg(className, <><path d="M3.5 8.5h3l2-3h7l2 3h3v10h-17z" /><circle cx="12" cy="13" r="3.4" /></>);
export const CloseIcon = ({ className }: IconProps) => svg(className, <path d="M6 6l12 12M18 6L6 18" />);
export const PauseIcon = ({ className }: IconProps) => svg(className, <path d="M8.5 5.5v13M15.5 5.5v13" strokeWidth="2.6" />);
export const PrevIcon = ({ className }: IconProps) => svg(className, <path d="M15 5l-7 7 7 7" />);
export const NextIcon = ({ className }: IconProps) => svg(className, <path d="M9 5l7 7-7 7" />);
export const PhoneIcon = ({ className }: IconProps) =>
  svg(className, <><rect x="7" y="2.5" width="10" height="19" rx="2.4" /><path d="M11 18.5h2" /></>, 1.4);
export const TrophyIcon = ({ className }: IconProps) =>
  svg(
    className,
    <>
      <path d="M8 4h8v5a4 4 0 01-8 0V4z" />
      <path d="M8 6H5a3 3 0 003 4M16 6h3a3 3 0 01-3 4M12 13v4M8.5 20.5h7M9.5 17h5" />
    </>,
    1.5
  );

/* ---------- Bola biliar mini (SVG, gradien mengilap) ---------- */
export function BallIcon({ n, size = 28, className }: { n: number | "red" | "cue"; size?: number; className?: string }) {
  const colors: Record<string, string> = { 1: "#f2c21a", 8: "#121212", 9: "#f2c21a", red: "#c4141f", cue: "#f4f1e8" };
  const key = String(n), stripe = n === 9, base = stripe ? "#f4f1e8" : colors[key] || "#c4141f", id = "bi" + key;
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true" className={cn("shrink-0 drop-shadow-[0_3px_4px_rgba(0,0,0,.55)]", className)}>
      <defs>
        <radialGradient id={id + "s"} cx="36%" cy="30%" r="75%">
          <stop offset="0" stopColor="#fff" stopOpacity=".85" />
          <stop offset=".18" stopColor="#fff" stopOpacity=".12" />
          <stop offset=".6" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".55" />
        </radialGradient>
        <clipPath id={id + "c"}><circle cx="20" cy="20" r="18" /></clipPath>
      </defs>
      <circle cx="20" cy="20" r="18" fill={base} />
      {stripe && <rect x="0" y="11" width="40" height="18" fill={colors[key]} clipPath={`url(#${id}c)`} />}
      {typeof n === "number" && (
        <>
          <circle cx="20" cy="20" r="8.2" fill="#f7f4ea" />
          <text x="20" y="20.5" textAnchor="middle" dominantBaseline="central" fontSize="10.5" fontWeight="800" fill="#111" fontFamily="system-ui,sans-serif">{n}</text>
        </>
      )}
      <circle cx="20" cy="20" r="18" fill={`url(#${id}s)`} />
    </svg>
  );
}

/* Ikon mode permainan */
/* ikon navigasi menu */
export const NavIcon = ({ id, className }: { id: string; className?: string }) => {
  switch (id) {
    case "home": return svg(className, <><circle cx="12" cy="12" r="8.5" /><path d="M10 8.8l5 3.2-5 3.2z" fill="currentColor" /></>);
    case "profile": return svg(className, <><circle cx="12" cy="8.6" r="3.6" /><path d="M5 20c.8-3.6 3.6-5.6 7-5.6s6.2 2 7 5.6" /></>);
    case "stats": return svg(className, <><path d="M4 20h16" /><path d="M7 20v-6M12 20V8M17 20v-9" strokeWidth="2.4" /></>);
    case "custom": return svg(className, <><path d="M4 20l9.5-9.5" strokeWidth="2.2" /><circle cx="17" cy="7" r="3.2" /><path d="M14.5 4.5l5 5" /></>);
    case "settings": return svg(className, <><circle cx="12" cy="12" r="3" /><path d="M12 2.8v2.4M12 18.8v2.4M4.2 7.5l2.1 1.2M17.7 15.3l2.1 1.2M4.2 16.5l2.1-1.2M17.7 8.7l2.1-1.2" /><circle cx="12" cy="12" r="7" /></>);
    case "exit": return svg(className, <><path d="M12 3.5v8" strokeWidth="2.2" /><path d="M7.2 6.6a7.5 7.5 0 1 0 9.6 0" /></>);
    case "help": return svg(className, <><circle cx="12" cy="12" r="8.5" /><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.5v.4" /><circle cx="12" cy="16.6" r=".6" fill="currentColor" /></>);
    default: return null;
  }
};

export function ModeIcon({ id, size = 26 }: { id: string; size?: number }) {
  const line = "text-gold";
  const s = { width: size, height: size };
  switch (id) {
    case "8ball": return <BallIcon n={8} size={size} />;
    case "9ball": return <BallIcon n={9} size={size} />;
    case "snooker": return <BallIcon n="red" size={size} />;
    case "neon":
      return (
        <svg viewBox="0 0 40 40" {...s} aria-hidden="true">
          <defs>
            <linearGradient id="neonG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#31e6ff" /><stop offset="1" stopColor="#ff3df0" /></linearGradient>
          </defs>
          <circle cx="20" cy="20" r="15" fill="none" stroke="url(#neonG)" strokeWidth="2.6" style={{ filter: "drop-shadow(0 0 4px #31e6ff)" }} />
          <circle cx="20" cy="20" r="6" fill="url(#neonG)" style={{ filter: "drop-shadow(0 0 5px #ff3df0)" }} />
        </svg>
      );
    case "tournament": return <TrophyIcon className={cn(line, "text-[24px]")} />;
    case "trick":
      return svg(cn(line, "text-[24px]"), <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r="1" fill="currentColor" /><path d="M20 4l-6.5 6.5M20 4h-3.2M20 4v3.2" /></>, 1.5);
    case "time":
      return svg(cn(line, "text-[24px]"), <><circle cx="12" cy="13.5" r="7.5" /><path d="M12 9.5v4l2.6 1.8M10 3h4M12 3v3M18.6 6.4l1.2-1.2" /></>, 1.5);
    case "carom":
      return (
        <svg viewBox="0 0 40 40" {...s} aria-hidden="true">
          <circle cx="13" cy="24" r="7" fill="#f4f2ea" /><circle cx="27" cy="24" r="7" fill="#f0c52c" /><circle cx="20" cy="12" r="7" fill="#cf2230" />
        </svg>
      );
    case "career":
      return svg(cn(line, "text-[24px]"), <><path d="M4 20h16M6 20V11l6-5 6 5v9" /><path d="M10 20v-5h4v5" /><path d="M12 3v3" /></>, 1.5);
    case "practice":
      return svg(cn(line, "text-[24px]"), <><path d="M3.5 20.5L15 9" strokeWidth="2.2" /><path d="M15 9l1.2-1.2" stroke="#8ecbff" strokeWidth="2.2" /><circle cx="18.5" cy="5.5" r="2.6" /></>, 1.5);
    default: return null;
  }
}

/* ---------- Teks dengan **tebal** ---------- */
export function Rich({ text }: { text: string }) {
  return <>{text.split("**").map((part, i) => (i % 2 ? <b key={i} className="font-semibold text-gold-hi">{part}</b> : part))}</>;
}

/* ---------- Tombol aksi utama ---------- */
const variants = { gold: "btn-gold", green: "btn-felt", ghost: "btn-ghost" } as const;

export function ActionButton({
  variant, icon, children, onClick,
}: { variant: keyof typeof variants; icon?: ReactNode; children: ReactNode; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex h-10 w-full cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-full px-4 text-[13.5px] font-semibold tracking-[.02em] transition duration-200 active:scale-[.98]",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold",
        variants[variant]
      )}
    >
      {icon}
      <span className="truncate">{children}</span>
    </button>
  );
}

/* ---------- Pilihan segmen (level, bahasa) ---------- */
export function Segmented<T extends string | number>({
  label, value, options, onChange,
}: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-0.5 rounded-full border border-white/[.07] bg-black/35 p-[3px]">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn(
              "min-w-0 flex-1 cursor-pointer touch-manipulation truncate rounded-full px-2.5 py-1.5 text-[12.5px] font-medium transition duration-200",
              "focus-visible:outline-2 focus-visible:outline-gold",
              on ? "btn-gold font-semibold" : "text-ivory/70 hover:bg-white/[.06] hover:text-ivory"
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Saklar ---------- */
export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: () => void }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      className="tile flex min-w-0 flex-1 cursor-pointer touch-manipulation items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-[12.5px] font-medium text-ivory transition focus-visible:outline-2 focus-visible:outline-gold"
    >
      <span className="truncate">{label}</span>
      <span className={cn("relative h-[22px] w-10 shrink-0 rounded-full border transition-colors duration-200", checked ? "border-gold/60 bg-gold/35" : "border-white/15 bg-black/40")}>
        <span
          className={cn(
            "absolute left-[2px] top-[2px] h-4 w-4 rounded-full shadow-[0_1px_3px_rgba(0,0,0,.5)] transition-all duration-200",
            checked ? "translate-x-[18px] bg-gold-hi" : "bg-white/70"
          )}
        />
      </span>
    </button>
  );
}

/* ---------- Label kecil di atas kontrol ---------- */
export function FieldLabel({ children, icon }: { children: ReactNode; icon?: ReactNode }) {
  return <div className="label-caps mb-1.5 flex items-center gap-1.5">{icon}{children}</div>;
}

/* ---------- Tab menu (garis bawah emas) ---------- */
export function Tabs<T extends string>({
  value, options, onChange,
}: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="tablist" className="flex gap-0.5 overflow-x-auto [scrollbar-width:none]">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            aria-selected={on}
            onClick={() => onChange(o.value)}
            className={cn(
              "relative shrink-0 cursor-pointer touch-manipulation whitespace-nowrap px-3 pb-2 pt-1.5 text-[13px] font-medium tracking-[.02em] transition duration-200",
              "focus-visible:outline-2 focus-visible:outline-gold",
              on ? "text-gold-hi" : "text-ivory/60 hover:text-ivory"
            )}
          >
            {o.label}
            <span className={cn("absolute bottom-0 left-3 right-3 h-[2px] rounded-full bg-gradient-to-r from-transparent via-gold to-transparent transition-opacity duration-300", on ? "opacity-100" : "opacity-0")} />
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Kartu mode permainan ---------- */
export function Tile({
  id, title, desc, onClick, badge,
}: { id: string; title: string; desc?: string; onClick: () => void; badge?: string }) {
  return (
    <button
      onClick={onClick}
      className="tile group relative flex min-w-0 cursor-pointer touch-manipulation flex-col items-center gap-1 rounded-2xl px-2 pb-2 pt-2.5 text-center transition duration-200 active:scale-[.97] focus-visible:outline-2 focus-visible:outline-gold"
    >
      <span className="well grid h-10 w-10 shrink-0 place-items-center rounded-full transition duration-300 group-hover:scale-105" aria-hidden="true">
        <ModeIcon id={id} size={24} />
      </span>
      <span className="block w-full truncate font-display text-[14.5px] font-semibold leading-tight text-ivory">{title}</span>
      {desc && <span className="block w-full truncate text-[10.5px] leading-tight text-mute">{desc}</span>}
      {badge && <span className="btn-gold absolute right-1.5 top-1.5 rounded-full px-1.5 py-px text-[9.5px] font-bold">{badge}</span>}
    </button>
  );
}

/* ---------- Pilihan kustomisasi (swatch) ---------- */
export function Swatch({
  label, bg, on, onClick, wide, locked, rarity, tag, dim,
}: { label: string; bg: string; on: boolean; onClick: () => void; wide?: boolean; locked?: string; rarity?: string; tag?: string; dim?: boolean }) {
  return (
    <button
      role="radio"
      aria-checked={on}
      onClick={onClick}
      style={rarity ? { boxShadow: `inset 0 -2px 0 ${rarity}` } : undefined}
      className={cn(
        "relative flex cursor-pointer touch-manipulation flex-col items-center gap-1.5 rounded-2xl border p-1.5 text-[11px] font-medium transition duration-200 focus-visible:outline-2 focus-visible:outline-gold",
        wide ? "w-[96px]" : "w-[68px]",
        locked || dim ? "opacity-60" : "",
        on ? "border-gold/80 bg-gold/[.1] text-gold-hi shadow-[0_0_0_1px_rgba(215,180,106,.25)]" : "border-white/[.08] bg-white/[.03] text-ivory/70 hover:border-white/20"
      )}
    >
      <span
        className={cn("block w-full shadow-[inset_0_1px_0_rgba(255,255,255,.25),0_2px_6px_rgba(0,0,0,.4)]", wide ? "h-3 rounded-full" : "h-8 rounded-xl")}
        style={{ background: bg }}
      />
      <span className="w-full truncate text-center">{locked ? locked : label}</span>
      {tag && <span className="pointer-events-none absolute -right-1 -top-1.5 rounded-full bg-black/80 px-1 text-[10px] leading-[16px]">{tag}</span>}
    </button>
  );
}

/* ---------- Kotak statistik ---------- */
export function Stat({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="tile rounded-xl px-3 py-2">
      <div className="truncate text-[10px] font-semibold uppercase tracking-[.12em] text-gold/80">{label}</div>
      <div className="font-display text-[20px] font-semibold leading-tight text-ivory">{value}</div>
      {sub && <div className="text-[10.5px] text-mute">{sub}</div>}
    </div>
  );
}

/* ---------- Tombol bulat kecil di atas kanvas ---------- */
export function RoundBtn({
  label, onClick, children, active, className,
}: { label: string; onClick: () => void; children: ReactNode; active?: boolean; className?: string }) {
  return (
    <button
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "grid h-10 w-10 cursor-pointer touch-manipulation place-items-center rounded-full border bg-[rgba(14,19,17,.82)] text-ivory/90 shadow-[0_4px_14px_rgba(0,0,0,.45),inset_0_1px_0_rgba(255,255,255,.06)] transition duration-200 hover:border-gold/60 hover:text-gold-hi active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold",
        active ? "border-gold/80 text-gold-hi" : "border-white/[.12]",
        className
      )}
    >
      {children}
    </button>
  );
}

/* ---------- Pemilih bahasa: tombol ringkas yang membuka daftar bahasa dalam panel ---------- */
export function LangPicker({
  value, options, onChange, title, compact,
}: { value: string; options: { code: string; label: string; en: string }[]; onChange: (v: string) => void; title: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const cur = options.find((o) => o.code === value) || options[0];
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={title}
        onClick={() => setOpen(true)}
        className={cn(
          "flex w-full cursor-pointer touch-manipulation items-center gap-2 rounded-full border border-white/[.1] bg-black/35 pl-3 pr-2.5 text-left transition hover:border-gold/50 focus-visible:outline-2 focus-visible:outline-gold",
          compact ? "h-9 text-[12.5px]" : "h-10 text-[13px]"
        )}
      >
        <GlobeIcon className="text-[15px] text-gold" />
        <span className="min-w-0 flex-1 truncate font-semibold text-ivory">{cur.label}</span>
        {cur.label !== cur.en && <span className="shrink-0 text-[11px] text-mute">{cur.en}</span>}
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" className="shrink-0 text-ivory/60" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <div className="fixed inset-0 z-[95] grid place-items-center bg-black/70 p-3" role="dialog" aria-modal="true" aria-label={title} onClick={() => setOpen(false)}>
          <div className="glass rise relative flex max-h-[92dvh] w-full max-w-[560px] flex-col rounded-[22px] p-3" onClick={(e) => e.stopPropagation()}>
            <span className="gold-rule" />
            <div className="mb-2 flex items-center justify-between px-1">
              <div className="flex items-center gap-2 font-display text-[17px] font-semibold text-gold-hi"><GlobeIcon className="text-[17px]" /> {title}</div>
              <button type="button" aria-label="×" onClick={() => setOpen(false)} className="cursor-pointer p-1 text-ivory/70 hover:text-ivory"><CloseIcon className="text-[18px]" /></button>
            </div>
            <div role="radiogroup" aria-label={title} className="scroll-fade grid min-h-0 grid-cols-2 gap-1.5 overflow-y-auto min-[520px]:grid-cols-3">
              {options.map((o) => {
                const on = o.code === value;
                return (
                  <button
                    key={o.code}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => { onChange(o.code); setOpen(false); }}
                    className={cn(
                      "flex min-w-0 cursor-pointer touch-manipulation flex-col items-start rounded-xl border px-3 py-1.5 text-left transition",
                      on ? "border-gold/80 bg-gold/[.14]" : "border-white/[.08] bg-white/[.03] hover:border-white/25"
                    )}
                  >
                    <span className={cn("w-full truncate text-[13.5px] font-semibold", on ? "text-gold-hi" : "text-ivory")}>{on ? "✓ " : ""}{o.label}</span>
                    <span className="w-full truncate text-[10.5px] text-mute">{o.en}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
