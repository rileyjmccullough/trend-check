// Every game that matched the trend, newest first, with a "show more" button.
import { useState } from "react";
import type { BaseRow as Row } from "../lib/data";
import { betResult, type BetFilters as Filters } from "../lib/filters";
import { fmtLine } from "../lib/stats";

const shortDate = (d: string) => {
  const [y, m, day] = d.split("-");
  return `${Number(m)}/${Number(day)}/${y.slice(2)}`;
};

export const matchup = (r: Row) =>
  r.site === "H" ? `${r.t} vs ${r.o}` : r.site === "A" ? `${r.t} @ ${r.o}` : `${r.t} vs ${r.o} (N)`;

function ResultChip({ res }: { res: number }) {
  const s =
    res === 1
      ? { t: "W", cls: "bg-good/15 text-good" }
      : res === -1
        ? { t: "L", cls: "bg-crit/15 text-[#f08a8a]" }
        : { t: "P", cls: "bg-white/10 text-ink-2" };
  return <span className={`inline-block w-7 rounded-md py-0.5 text-center text-xs font-bold ${s.cls}`}>{s.t}</span>;
}

export function GameTable({ games, f }: { games: Row[]; f: Filters }) {
  const [shown, setShown] = useState(25);
  const sorted = [...games].sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
  const ats = f.mode === "ats";

  return (
    <div>
      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <table className="tabular w-full text-sm">
          <thead>
            <tr className="border-b border-white/10 text-left text-xs text-muted">
              <th className="py-2 pr-2 font-medium">Date</th>
              <th className="py-2 pr-2 font-medium">Game</th>
              <th className="py-2 pr-2 text-right font-medium">{ats ? "Line" : "Total"}</th>
              <th className="py-2 pr-2 text-right font-medium">Score</th>
              <th className="py-2 text-right font-medium">Bet</th>
            </tr>
          </thead>
          <tbody>
            {sorted.slice(0, shown).map((r) => (
              <tr key={r.i} className="border-b border-white/5">
                <td className="py-2 pr-2 whitespace-nowrap text-ink-2">{shortDate(r.d)}</td>
                <td className="py-2 pr-2 whitespace-nowrap">
                  {matchup(r)}
                  {r.gt !== "REG" && <span className="ml-1 text-xs text-muted">{r.gt}</span>}
                </td>
                <td className="py-2 pr-2 text-right whitespace-nowrap">{ats ? fmtLine(r.sp) : r.tl}</td>
                <td className="py-2 pr-2 text-right whitespace-nowrap text-ink-2">
                  {ats ? `${r.pf}-${r.pa}` : `${(r.pf ?? 0) + (r.pa ?? 0)}`}
                </td>
                <td className="py-2 text-right">
                  <ResultChip res={betResult(r, f)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sorted.length > shown && (
        <button
          type="button"
          onClick={() => setShown(shown + 50)}
          className="mt-3 w-full rounded-xl bg-surface-2 py-2.5 text-sm font-medium text-ink-2 hover:text-ink"
        >
          Show more ({sorted.length - shown} left)
        </button>
      )}
    </div>
  );
}
