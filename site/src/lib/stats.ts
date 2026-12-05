// The same statistics as pipeline/stats_utils.py, in TypeScript.

/** Win rate needed to break even when every bet is -110 (risk 110 to win 100). */
export const BREAK_EVEN = 110 / 210; // 52.38%

export interface Summary {
  w: number;
  l: number;
  p: number;
  n: number; // graded bets (wins + losses); pushes are refunds
  winPct: number;
  roi: number;
  ciLow: number;
  ciHigh: number;
  pValue: number;
}

// log(k!) table, grown as needed, for exact binomial p-values.
let logFact = new Float64Array([0]);
function ensureLogFact(n: number) {
  if (logFact.length > n) return;
  const next = new Float64Array(n + 1);
  next.set(logFact);
  for (let i = logFact.length; i <= n; i++) next[i] = next[i - 1] + Math.log(i);
  logFact = next;
}

/** Two-sided exact binomial test vs a 50% coin flip. */
export function binomialP(wins: number, n: number): number {
  if (n === 0) return NaN;
  ensureLogFact(n);
  const tail = Math.min(wins, n - wins);
  const ln2n = n * Math.LN2;
  let sum = 0;
  for (let i = 0; i <= tail; i++) {
    sum += Math.exp(logFact[n] - logFact[i] - logFact[n - i] - ln2n);
  }
  return Math.min(1, 2 * sum);
}

/** 95% Wilson confidence interval for a win rate. */
export function wilson(wins: number, n: number, z = 1.96): [number, number] {
  if (n === 0) return [NaN, NaN];
  const p = wins / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return [center - half, center + half];
}

/** Profit per dollar risked at -110. */
export function roi110(w: number, l: number): number {
  const risked = 1.1 * (w + l);
  return risked ? (w - 1.1 * l) / risked : NaN;
}

/** results: +1 win, -1 loss, 0 push */
export function summarize(results: number[]): Summary {
  let w = 0,
    l = 0,
    p = 0;
  for (const r of results) {
    if (r === 1) w++;
    else if (r === -1) l++;
    else p++;
  }
  const n = w + l;
  const [ciLow, ciHigh] = wilson(w, n);
  return {
    w, l, p, n,
    winPct: n ? w / n : NaN,
    roi: roi110(w, l),
    ciLow, ciHigh,
    pValue: binomialP(w, n),
  };
}

// ---- formatting helpers ----------------------------------------------------
export const pct = (x: number, digits = 1) =>
  Number.isFinite(x) ? `${(x * 100).toFixed(digits)}%` : "–";
export const signedPct = (x: number, digits = 1) =>
  Number.isFinite(x) ? `${x >= 0 ? "+" : ""}${(x * 100).toFixed(digits)}%` : "–";
export const record = (s: { w: number; l: number; p: number }) => `${s.w}-${s.l}-${s.p}`;
export const fmtP = (p: number) =>
  !Number.isFinite(p) ? "–" : p < 0.001 ? "<0.001" : p.toFixed(3);
export const fmtLine = (x: number | null) =>
  x === null ? "–" : x === 0 ? "PK" : `${x > 0 ? "+" : ""}${x}`;
