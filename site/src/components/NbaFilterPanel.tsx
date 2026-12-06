// The NBA Trend Builder's filter controls (same layout as the NFL panel).
import { NBA_DEFAULTS, nbaSeason, type NbaFilters } from "../lib/nbaFilters";
import { RangeInput, Section, Segmented, Select } from "./ui";

interface Props {
  f: NbaFilters;
  setF: (f: NbaFilters) => void;
  firstSeason: number;
  lastSeason: number;
}

const TRI = [
  { value: "any", label: "Any" },
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
] as const;

const countActive = (f: NbaFilters, keys: (keyof NbaFilters)[]) => keys.filter((k) => f[k] !== NBA_DEFAULTS[k]).length;

export function NbaFilterPanel({ f, setF, firstSeason, lastSeason }: Props) {
  const set = <K extends keyof NbaFilters>(key: K, value: NbaFilters[K]) => setF({ ...f, [key]: value });
  const num = (v: string) => (v === "" ? null : Number(v));
  const seasons = Array.from({ length: lastSeason - firstSeason + 1 }, (_, i) => firstSeason + i);

  return (
    <div>
      <Section title="Bet type" open>
        <Segmented
          value={f.mode}
          options={[
            { value: "ats", label: "Spread (ATS)" },
            { value: "ou", label: "Over / Under" },
          ]}
          onChange={(mode) => setF({ ...f, mode, side: mode === "ats" ? "on" : "over" })}
        />
        <Segmented
          label="Your bet"
          value={f.side}
          options={
            f.mode === "ats"
              ? [
                  { value: "on", label: "Bet on them" },
                  { value: "against", label: "Bet against" },
                ]
              : [
                  { value: "over", label: "Over" },
                  { value: "under", label: "Under" },
                ]
          }
          onChange={(v) => set("side", v)}
        />
      </Section>

      <Section title="Matchup" open active={countActive(f, ["site", "role", "spMin", "spMax", "div", "conf"])}>
        <Segmented
          label="Home / away"
          value={f.site}
          options={[
            { value: "any", label: "Any" },
            { value: "H", label: "Home" },
            { value: "A", label: "Road" },
          ]}
          onChange={(v) => set("site", v)}
        />
        <Segmented
          label="Favorite / underdog"
          value={f.role}
          options={[
            { value: "any", label: "Any" },
            { value: "fav", label: "Favorite" },
            { value: "dog", label: "Underdog" },
          ]}
          onChange={(v) => set("role", v)}
        />
        <RangeInput label="Spread size (points)" min={f.spMin} max={f.spMax} placeholder={["0", "25"]}
          onChange={(a, b) => setF({ ...f, spMin: a, spMax: b })} />
        <div className="grid grid-cols-2 gap-3">
          <Segmented label="Division game" value={f.div} options={[...TRI]} onChange={(v) => set("div", v)} />
          <Select
            label="Conference"
            value={f.conf}
            options={[
              { value: "any", label: "Any" },
              { value: "conf", label: "Same" },
              { value: "nonconf", label: "Other" },
            ]}
            onChange={(v) => set("conf", v as NbaFilters["conf"])}
          />
        </div>
      </Section>

      <Section title="Rest & schedule" open active={countActive(f, ["b2b", "oppB2b", "t34", "restMin", "restAdv", "roadTripMin", "hat"])}>
        <div className="grid grid-cols-2 gap-3">
          <Segmented label="Back-to-back" value={f.b2b} options={[...TRI]} onChange={(v) => set("b2b", v)} />
          <Segmented label="Opponent B2B" value={f.oppB2b} options={[...TRI]} onChange={(v) => set("oppB2b", v)} />
        </div>
        <Segmented label="3rd game in 4 nights" value={f.t34} options={[...TRI]} onChange={(v) => set("t34", v)} />
        <div className="grid grid-cols-2 gap-3">
          <Select
            label="Days off before game"
            value={String(f.restMin ?? "")}
            options={[
              { value: "", label: "Any" },
              { value: "1", label: "1+ days" },
              { value: "2", label: "2+ days" },
              { value: "3", label: "3+ days" },
            ]}
            onChange={(v) => set("restMin", num(v))}
          />
          <Select
            label="Rest vs opponent"
            value={f.restAdv}
            options={[
              { value: "any", label: "Any" },
              { value: "p2", label: "2+ more days" },
              { value: "p1", label: "More rest" },
              { value: "even", label: "Same rest" },
              { value: "m1", label: "Less rest" },
              { value: "m2", label: "2+ fewer days" },
            ]}
            onChange={(v) => set("restAdv", v as NbaFilters["restAdv"])}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Select
            label="Road trip"
            value={String(f.roadTripMin ?? "")}
            options={[
              { value: "", label: "Any" },
              { value: "2", label: "2nd+ straight road game" },
              { value: "3", label: "3rd+ straight" },
              { value: "5", label: "5th+ straight" },
            ]}
            onChange={(v) => set("roadTripMin", num(v))}
          />
          <Segmented label="Home after 4+ away" value={f.hat} options={[...TRI]} onChange={(v) => set("hat", v)} />
        </div>
      </Section>

      <Section title="Last game" active={countActive(f, ["last", "pmMin", "pmMax", "lastAts", "streak", "suStreak", "rematch"])}>
        <Segmented
          label="Last game's result"
          value={f.last}
          options={[
            { value: "any", label: "Any" },
            { value: "W", label: "Won" },
            { value: "L", label: "Lost" },
          ]}
          onChange={(v) => set("last", v)}
        />
        <RangeInput label="Last game's margin (negative = lost by)" min={f.pmMin} max={f.pmMax} step={1}
          placeholder={["-50", "50"]} onChange={(a, b) => setF({ ...f, pmMin: a, pmMax: b })} />
        <div className="grid grid-cols-2 gap-3">
          <Select
            label="Last game vs spread"
            value={f.lastAts}
            options={[
              { value: "any", label: "Any" },
              { value: "cover", label: "Covered" },
              { value: "miss", label: "Didn't cover" },
            ]}
            onChange={(v) => set("lastAts", v as NbaFilters["lastAts"])}
          />
          <Select
            label="Win/loss streak"
            value={f.suStreak}
            options={[
              { value: "any", label: "Any" },
              { value: "w3", label: "Won 3+ straight" },
              { value: "l3", label: "Lost 3+ straight" },
            ]}
            onChange={(v) => set("suStreak", v as NbaFilters["suStreak"])}
          />
        </div>
        <Select
          label="Spread streak"
          value={f.streak}
          options={[
            { value: "any", label: "Any" },
            { value: "c2", label: "Covered 2+ straight" },
            { value: "c3", label: "Covered 3+ straight" },
            { value: "c4", label: "Covered 4+ straight" },
            { value: "f2", label: "Failed to cover 2+ straight" },
            { value: "f3", label: "Failed to cover 3+ straight" },
            { value: "f4", label: "Failed to cover 4+ straight" },
          ]}
          onChange={(v) => set("streak", v as NbaFilters["streak"])}
        />
        <Select
          label="Earlier meeting this season"
          value={f.rematch}
          options={[
            { value: "any", label: "Any" },
            { value: "rematch", label: "Already played them" },
            { value: "lost", label: "Lost to them (revenge)" },
            { value: "won", label: "Beat them" },
          ]}
          onChange={(v) => set("rematch", v as NbaFilters["rematch"])}
        />
      </Section>

      <Section title="When" active={countActive(f, ["from", "to", "gt", "seriesMin", "gnMin", "gnMax", "wd", "tip"])}>
        <div className="grid grid-cols-2 gap-3">
          <Select
            label="From season"
            value={String(f.from ?? "")}
            options={[{ value: "", label: nbaSeason(firstSeason) }, ...seasons.slice(1).map((s) => ({ value: String(s), label: nbaSeason(s) }))]}
            onChange={(v) => set("from", num(v))}
          />
          <Select
            label="To season"
            value={String(f.to ?? "")}
            options={[{ value: "", label: nbaSeason(lastSeason) }, ...seasons.slice(0, -1).reverse().map((s) => ({ value: String(s), label: nbaSeason(s) }))]}
            onChange={(v) => set("to", num(v))}
          />
        </div>
        <Select
          label="Games"
          value={f.gt}
          options={[
            { value: "all", label: "All" },
            { value: "reg", label: "Regular season" },
            { value: "post", label: "Playoffs" },
            { value: "playin", label: "Play-in" },
          ]}
          onChange={(v) => set("gt", v as NbaFilters["gt"])}
        />
        {f.gt === "post" && (
          <Select
            label="Playoff series game"
            value={String(f.seriesMin ?? "")}
            options={[
              { value: "", label: "Any" },
              { value: "2", label: "Game 2 or later" },
              { value: "5", label: "Game 5 or later" },
              { value: "7", label: "Game 7" },
            ]}
            onChange={(v) => set("seriesMin", num(v))}
          />
        )}
        <RangeInput label="Team's game # of the season" min={f.gnMin} max={f.gnMax} step={1}
          placeholder={["1", "82"]} onChange={(a, b) => setF({ ...f, gnMin: a, gnMax: b })} />
        <div className="grid grid-cols-2 gap-3">
          <Select
            label="Day"
            value={f.wd}
            options={["any", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((d) => ({ value: d, label: d === "any" ? "Any" : d }))}
            onChange={(v) => set("wd", v as NbaFilters["wd"])}
          />
          <Select
            label="Tip-off (ET)"
            value={f.tip}
            options={[
              { value: "any", label: "Any" },
              { value: "matinee", label: "Before 5 pm" },
              { value: "late", label: "10 pm or later" },
            ]}
            onChange={(v) => set("tip", v as NbaFilters["tip"])}
          />
        </div>
      </Section>

      <Section title="Travel" active={countActive(f, ["alt", "tz", "travel"])}>
        <Segmented label="Road game at altitude (DEN / UTAH)" value={f.alt} options={[...TRI]} onChange={(v) => set("alt", v)} />
        <Select
          label="Team's home time zone"
          value={f.tz}
          options={[
            { value: "any", label: "Any" },
            { value: "ET", label: "Eastern" },
            { value: "CT", label: "Central" },
            { value: "MT", label: "Mountain" },
            { value: "PT", label: "Pacific" },
          ]}
          onChange={(v) => set("tz", v as NbaFilters["tz"])}
        />
        <Select
          label="Body clock vs game time"
          value={f.travel}
          options={[
            { value: "any", label: "Any" },
            { value: "b2", label: "2+ hrs behind (West team going East)" },
            { value: "b3", label: "3 hrs behind (coast to coast)" },
            { value: "a2", label: "2+ hrs ahead (East team going West)" },
          ]}
          onChange={(v) => set("travel", v as NbaFilters["travel"])}
        />
      </Section>

      <Section title="Refs, TV & more" active={countActive(f, ["ref", "refSide", "ntv", "prevOt", "record", "gamesLeftMax"])}>
        <Select
          label="Crew chief: totals (earlier seasons)"
          value={f.ref}
          options={[
            { value: "any", label: "Any" },
            { value: "over", label: "Over-leaning (55%+ overs)" },
            { value: "under", label: "Under-leaning (45% or less)" },
          ]}
          onChange={(v) => set("ref", v as NbaFilters["ref"])}
        />
        <Segmented label="Crew chief has favored this side (home/road)" value={f.refSide} options={[...TRI]} onChange={(v) => set("refSide", v)} />
        <div className="grid grid-cols-2 gap-3">
          <Segmented label="National TV" value={f.ntv} options={[...TRI]} onChange={(v) => set("ntv", v)} />
          <Segmented label="After overtime" value={f.prevOt} options={[...TRI]} onChange={(v) => set("prevOt", v)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Select
            label="Team record"
            value={f.record}
            options={[
              { value: "any", label: "Any" },
              { value: "winning", label: "Winning" },
              { value: "losing", label: "Losing" },
              { value: "good", label: ".600 or better" },
              { value: "bad", label: "Under .350" },
            ]}
            onChange={(v) => set("record", v as NbaFilters["record"])}
          />
          <Select
            label="Games left (reg. season)"
            value={String(f.gamesLeftMax ?? "")}
            options={[
              { value: "", label: "Any" },
              { value: "1", label: "Last 2 games" },
              { value: "4", label: "Last 5 games" },
              { value: "9", label: "Last 10 games" },
            ]}
            onChange={(v) => set("gamesLeftMax", num(v))}
          />
        </div>
        <p className="text-xs text-muted">
          Crew-chief tendencies use only earlier seasons (100+ games). "Games left" works for finished seasons only.
        </p>
      </Section>

      <Section title="More" active={countActive(f, ["tlMin", "tlMax"])}>
        <RangeInput label="Game total (points)" min={f.tlMin} max={f.tlMax} placeholder={["180", "260"]}
          onChange={(a, b) => setF({ ...f, tlMin: a, tlMax: b })} />
        <p className="text-xs text-muted">
          NBA totals rose about 30 points from 2013 to today, so a fixed total range mostly picks out certain seasons.
        </p>
      </Section>
    </div>
  );
}
