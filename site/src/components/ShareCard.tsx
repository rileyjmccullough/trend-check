// Share card: a 1080x1920 image (TikTok / Shorts / Reels size) of any result.
// The card is drawn off-screen at full size, then turned into a PNG with the
// html-to-image library. Inline styles keep it pixel-exact.
import { toPng } from "html-to-image";
import { useRef, useState, type CSSProperties } from "react";
import type { RealOrLuck } from "../lib/realOrLuck";
import { BREAK_EVEN, pct, record, signedPct, type Summary } from "../lib/stats";
import type { SeasonPoint } from "./SeasonChart";

interface CardProps {
  title: string;
  details: string[];
  all: Summary;
  disc: Summary;
  test: Summary;
  verdict: RealOrLuck;
  seasons: SeasonPoint[];
  discLabel: string; // e.g. "1999–2015"
  testLabel: string;
  sport: string; // "NFL" / "NBA", shown on the card
  note?: string;
}

const C = {
  page: "#0d0d0d", surface: "#1a1a19", surface2: "#242422", ink: "#f0efec", ink2: "#c3c2b7",
  muted: "#898781", accent: "#3987e5", neg: "#e66767", good: "#0ca30c", warn: "#fab219", crit: "#d03b3b",
};
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

const VERDICT_STYLE = {
  real: { color: C.good, icon: "✓" },
  maybe: { color: C.warn, icon: "?" },
  luck: { color: C.crit, icon: "✕" },
  small: { color: C.crit, icon: "✕" },
};

/** Simple diverging season bars as plain SVG (no chart library in the image). */
function MiniBars({ seasons, width, height }: { seasons: SeasonPoint[]; width: number; height: number }) {
  if (!seasons.length) return null;
  const lim = Math.max(10, ...seasons.map((s) => Math.abs(s.diff)));
  const mid = height / 2;
  const step = width / seasons.length;
  const barW = Math.max(4, step - 6);
  const beY = mid - ((BREAK_EVEN - 0.5) * 100 * mid) / lim;
  return (
    <svg width={width} height={height}>
      <line x1={0} x2={width} y1={mid} y2={mid} stroke="#383835" strokeWidth={2} />
      {seasons.map((s, i) => {
        const h = (Math.abs(s.diff) / lim) * (mid - 4);
        const up = s.diff >= 0;
        return (
          <rect
            key={s.season} x={i * step + (step - barW) / 2} y={up ? mid - h : mid} width={barW}
            height={Math.max(h, 1)} rx={4} fill={up ? C.accent : C.neg}
          />
        );
      })}
      <line x1={0} x2={width} y1={beY} y2={beY} stroke={C.ink2} strokeWidth={2} strokeDasharray="10 10" />
    </svg>
  );
}

function ShareCardBody(p: CardProps) {
  const v = VERDICT_STYLE[p.verdict.level];
  const box: CSSProperties = { background: C.surface, borderRadius: 32, padding: 36 };
  const era = (label: string, s: Summary) => (
    <div style={{ ...box, flex: 1 }}>
      <div style={{ fontSize: 28, color: C.muted }}>{label}</div>
      <div style={{ fontSize: 84, fontWeight: 800, marginTop: 4 }}>{pct(s.winPct)}</div>
      <div style={{ fontSize: 30, color: C.ink2 }}>{record(s)}</div>
    </div>
  );
  return (
    <div
      style={{
        width: 1080, height: 1920, background: C.page, color: C.ink, fontFamily: FONT,
        padding: 80, boxSizing: "border-box", display: "flex", flexDirection: "column", gap: 44,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        <div style={{ width: 64, height: 64, borderRadius: 16, background: C.accent, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg width="40" height="40" viewBox="0 0 32 32">
            <path d="M5 22l7-7 5 5 10-11" stroke="white" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <div style={{ fontSize: 40, fontWeight: 800, letterSpacing: 2 }}>TREND CHECK</div>
        <div style={{ marginLeft: "auto", fontSize: 32, fontWeight: 800, color: C.accent, letterSpacing: 2 }}>{p.sport}</div>
      </div>

      <div>
        <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05 }}>{p.title}</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 14, marginTop: 28 }}>
          {p.details.slice(0, 7).map((d) => (
            <span key={d} style={{ fontSize: 30, background: C.surface2, color: C.ink2, borderRadius: 999, padding: "10px 24px" }}>
              {d}
            </span>
          ))}
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "flex-end", gap: 36 }}>
        <div style={{ fontSize: 220, fontWeight: 900, lineHeight: 0.9, letterSpacing: -6 }}>{pct(p.all.winPct)}</div>
        <div style={{ paddingBottom: 14 }}>
          <div style={{ fontSize: 44, fontWeight: 700 }}>{record(p.all)}</div>
          <div style={{ fontSize: 32, color: C.ink2, whiteSpace: "nowrap" }}>ROI {signedPct(p.all.roi)} at -110</div>
        </div>
      </div>

      <div style={{ ...box, borderLeft: `12px solid ${v.color}` }}>
        <div style={{ fontSize: 30, color: C.muted, letterSpacing: 2 }}>REAL OR LUCK?</div>
        <div style={{ fontSize: 64, fontWeight: 800, color: v.color, marginTop: 4 }}>
          {v.icon} {p.verdict.label}
        </div>
        <div style={{ fontSize: 32, color: C.ink2, lineHeight: 1.35, marginTop: 12 }}>{p.verdict.sentence}</div>
        {p.note && (
          <div style={{ fontSize: 28, color: C.warn, lineHeight: 1.35, marginTop: 16 }}>⚠ {p.note}</div>
        )}
      </div>

      <div style={{ display: "flex", gap: 24 }}>
        {era(p.discLabel, p.disc)}
        {era(p.testLabel, p.test)}
      </div>

      <div style={{ ...box, paddingBottom: 28 }}>
        <div style={{ fontSize: 28, color: C.muted, marginBottom: 16 }}>Win % by season (dashed = break-even)</div>
        <MiniBars seasons={p.seasons} width={848} height={p.note ? 200 : 300} />
      </div>

      <div style={{ marginTop: "auto", fontSize: 26, color: C.muted, lineHeight: 1.4 }}>
        For research and entertainment only. Not betting advice. 21+. Gambling problem? Call 1-800-GAMBLER.
      </div>
    </div>
  );
}

export function ShareButton(props: CardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);

  async function makeImage() {
    if (!cardRef.current) return;
    setBusy(true);
    try {
      const dataUrl = await toPng(cardRef.current, { width: 1080, height: 1920, pixelRatio: 1, cacheBust: true });
      const blob = await (await fetch(dataUrl)).blob();
      const file = new File([blob], "trend-check.png", { type: "image/png" });
      // Phones: open the share sheet. Computers: download the file.
      const isPhone = window.matchMedia("(pointer: coarse)").matches;
      if (isPhone && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "Trend Check" });
      } else {
        const a = document.createElement("a");
        a.href = dataUrl;
        a.download = "trend-check.png";
        a.click();
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") alert("Sorry, the image couldn't be created.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={makeImage}
        disabled={busy}
        className="flex-1 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
      >
        {busy ? "Creating image…" : "Share image"}
      </button>
      {/* Off-screen, full-size copy of the card used to make the image. */}
      <div style={{ position: "fixed", left: -20000, top: 0 }} aria-hidden>
        <div ref={cardRef}>
          <ShareCardBody {...props} />
        </div>
      </div>
    </>
  );
}
