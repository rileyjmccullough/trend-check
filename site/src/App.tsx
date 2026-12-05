// App shell: NFL / NBA switch, nav, the current page and the footer.
// Each sport's data is loaded the first time you open that sport, then kept.
import { useEffect, useState } from "react";
import {
  loadDataset, loadScanner, loadTheories, type BaseRow, type Dataset, type ScannerData, type Sport, type Theory,
} from "./lib/data";
import { useRoute } from "./lib/route";
import { NBA, NFL } from "./lib/sports";
import { BuilderPage } from "./pages/BuilderPage";
import { ScannerPage } from "./pages/ScannerPage";
import { TheoriesPage } from "./pages/TheoriesPage";
import { WeekPage } from "./pages/WeekPage";

interface Loaded {
  data: Dataset<BaseRow>;
  theories: Theory[];
  scanner: ScannerData;
}

const CONFIGS = { nfl: NFL, nba: NBA };

export default function App() {
  const route = useRoute();
  // URLs: NFL pages are #/, #/week, ...; NBA pages are #/nba, #/nba/week, ...
  const sport: Sport = route.path === "/nba" || route.path.startsWith("/nba/") ? "nba" : "nfl";
  const page = sport === "nba" ? route.path.slice(4) || "/" : route.path;
  const config = CONFIGS[sport];

  const [loaded, setLoaded] = useState<Partial<Record<Sport, Loaded>>>({});
  const [error, setError] = useState<string | null>(null);
  const current = loaded[sport];

  useEffect(() => {
    if (loaded[sport]) return;
    setError(null);
    Promise.all([loadDataset(sport), loadTheories(sport), loadScanner(sport)])
      .then(([data, th, scanner]) => setLoaded((prev) => ({ ...prev, [sport]: { data, theories: th.theories, scanner } })))
      .catch((e: Error) => setError(e.message));
  }, [sport, loaded]);

  // Scroll to the top when switching pages.
  // (Skipped when a link asks to jump to one card, e.g. #/theories?focus=...)
  useEffect(() => {
    if (!route.params.get("focus")) window.scrollTo(0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.path]);

  const nav = [
    { page: "/", label: "Builder" },
    { page: "/week", label: config.upcomingLabel },
    { page: "/theories", label: "Theories" },
    { page: "/scanner", label: "Scanner" },
  ];
  const href = (p: string) => `#${config.base}${p === "/" && config.base ? "" : p}`;

  return (
    <div className="mx-auto flex min-h-screen max-w-6xl flex-col px-4 pb-24 lg:pb-6">
      <header className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div className="flex items-center gap-3">
          <a href={href("/")} className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent">
              <svg width="20" height="20" viewBox="0 0 32 32" aria-hidden>
                <path d="M5 22l7-7 5 5 10-11" stroke="white" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span className="text-lg font-extrabold tracking-tight">Trend Check</span>
          </a>
          {/* Sport switch: keeps you on the same kind of page. */}
          <div className="flex rounded-lg bg-surface p-0.5" role="radiogroup" aria-label="Sport">
            {(["nfl", "nba"] as const).map((s) => (
              <a
                key={s}
                role="radio"
                aria-checked={sport === s}
                href={`#${CONFIGS[s].base}${page === "/" && CONFIGS[s].base ? "" : page}`}
                className={`rounded-md px-2.5 py-1 text-xs font-bold ${sport === s ? "bg-accent text-white" : "text-muted hover:text-ink"}`}
              >
                {CONFIGS[s].label}
              </a>
            ))}
          </div>
        </div>
        <nav className="flex w-full rounded-xl bg-surface p-1 sm:w-auto">
          {nav.map((n) => (
            <a
              key={n.page}
              href={href(n.page)}
              className={`flex-1 rounded-lg px-3 py-2 text-center text-sm whitespace-nowrap sm:flex-none ${
                page === n.page ? "bg-surface-2 font-semibold text-ink" : "text-muted hover:text-ink"
              }`}
            >
              {n.label}
            </a>
          ))}
        </nav>
      </header>

      <main className="flex-1">
        {error ? (
          <p className="rounded-xl bg-crit/15 p-4 text-sm">Couldn't load the data: {error}</p>
        ) : !current ? (
          <p className="py-20 text-center text-sm text-muted">
            Loading every {config.label} game since {sport === "nba" ? "2012-13" : "1999"}…
          </p>
        ) : page === "/theories" ? (
          <TheoriesPage config={config} meta={current.data.meta} theories={current.theories} focus={route.params.get("focus")} />
        ) : page === "/week" ? (
          <WeekPage config={config} data={current.data} theories={current.theories} scanner={current.scanner} />
        ) : page === "/scanner" ? (
          <ScannerPage config={config} scanner={current.scanner} />
        ) : (
          <BuilderPage key={sport} config={config} data={current.data} params={route.params} />
        )}
      </main>

      <footer className="mt-10 border-t border-white/10 pt-5 text-xs leading-relaxed text-muted">
        <p className="font-medium text-ink-2">
          For research and entertainment only. Not betting advice. 21+. Gambling problem? Call 1-800-GAMBLER.
        </p>
        {current && (
          <p className="mt-1">
            Data: {sport === "nba" ? "ESPN public API (consensus of sportsbooks)" : "nflverse"} (
            {config.seasonLabel(current.data.meta.first_season)} to {config.seasonLabel(current.data.meta.last_season)}),
            updated {current.data.meta.generated}. Closing lines may differ slightly from your sportsbook.
          </p>
        )}
      </footer>
    </div>
  );
}
