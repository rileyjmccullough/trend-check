// "Real or Luck?" - compares the discovery seasons (through 2015) with the
// test seasons (2016+) and explains the result in one plain sentence.
// Same rules as the Python verdict() so the site and the reports agree.
import { BREAK_EVEN, pct, type Summary } from "./stats";

export type Level = "real" | "maybe" | "luck" | "small";

export interface RealOrLuck {
  level: Level;
  label: string;
  sentence: string;
}

/**
 * lastDisc / firstTest: season labels on each side of the split,
 * e.g. "2015" / "2016" (NFL) or "2018-19" / "2019-20" (NBA).
 */
export function realOrLuck(all: Summary, disc: Summary, test: Summary, lastDisc: string, firstTest: string): RealOrLuck {
  const before = `through ${lastDisc}`;
  const after = `since ${firstTest}`;

  if (all.n < 100) {
    return {
      level: "small", label: "Too few games",
      sentence: `Only ${all.n} graded bets. With so few games, even a coin flip often looks this good or this bad.`,
    };
  }
  if (disc.n < 30 || test.n < 30) {
    return {
      level: "maybe", label: "Can't compare",
      sentence: `Not enough games on both sides of ${lastDisc} to check it on new seasons. Widen the season range.`,
    };
  }
  const discWins = disc.winPct > BREAK_EVEN;
  const testWins = test.winPct > BREAK_EVEN;

  if (discWins && testWins && all.pValue < 0.05) {
    return {
      level: "real", label: "Looks real",
      sentence: `It won ${pct(disc.winPct)} ${before} and kept winning (${pct(test.winPct)}) ${after}. That's what a real edge looks like, but check that the logic makes sense too.`,
    };
  }
  if (discWins && test.winPct <= 0.5) {
    return {
      level: "luck", label: "Probably luck",
      sentence: `It won ${pct(disc.winPct)} ${before}, then fell apart (${pct(test.winPct)}) ${after}. That's the classic sign of a trend found by luck.`,
    };
  }
  if (disc.winPct > 0.5 && test.winPct > 0.5 && (discWins || testWins)) {
    return {
      level: "maybe", label: "Maybe",
      sentence: `It beat a coin flip both ${before} (${pct(disc.winPct)}) and ${after} (${pct(test.winPct)}), but not by enough to rule out luck.`,
    };
  }
  return {
    level: "luck", label: "Probably luck",
    sentence: `At ${pct(all.winPct)} overall it doesn't beat the ${pct(BREAK_EVEN)} you need at -110. You'd lose money betting it.`,
  };
}
