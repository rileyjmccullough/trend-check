// The Trend Builder's filter controls, grouped into collapsible sections.
import { DEFAULTS, type Filters } from "../lib/filters";
import { RangeInput, Section, Segmented, Select } from "./ui";

interface Props {
  f: Filters;
  setF: (f: Filters) => void;
  firstSeason: number;
  lastSeason: number;
}

const TRI = [
  { value: "any", label: "Any" },
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
] as const;

/** How many filters in this list are not at their default value. */
const countActive = (f: Filters, keys: (keyof Filters)[]) => keys.filter((k) => f[k] !== DEFAULTS[k]).length;

export function FilterPanel({ f, setF, firstSeason, lastSeason }: Props) {
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => setF({ ...f, [key]: value });
  const num = (v: string) => (v === "" ? null : Number(v));
  const seasons = Array.from({ length: lastSeason - firstSeason + 1 }, (_, i) => String(firstSeason + i));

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
        {f.mode === "ats" ? (
          <Segmented
            label="Your bet"
            value={f.side}
            options={[
              { value: "on", label: "Bet on them" },
              { value: "against", label: "Bet against" },
            ]}
            onChange={(v) => set("side", v)}
          />
        ) : (
          <Segmented
            label="Your bet"
            value={f.side}
            options={[
              { value: "over", label: "Over" },
              { value: "under", label: "Under" },
            ]}
            onChange={(v) => set("side", v)}
          />
        )}
      </Section>

      <Section title="Matchup" open active={countActive(f, ["site", "role", "spMin", "spMax", "div", "prime"])}>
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
        <RangeInput
          label="Spread size (points)"
          min={f.spMin}
          max={f.spMax}
          placeholder={["0", "30"]}
          onChange={(a, b) => setF({ ...f, spMin: a, spMax: b })}
        />
        <div className="grid grid-cols-2 gap-3">
          <Segmented label="Division game" value={f.div} options={[...TRI]} onChange={(v) => set("div", v)} />
          <Segmented label="Primetime" value={f.prime} options={[...TRI]} onChange={(v) => set("prime", v)} />
        </div>
      </Section>

      <Section title="Last week" active={countActive(f, ["last", "pmMin", "pmMax", "lastAts", "streak", "rematch"])}>
        <Segmented
          label="Last week's result"
          value={f.last}
          options={[
            { value: "any", label: "Any" },
            { value: "W", label: "Won" },
            { value: "L", label: "Lost" },
          ]}
          onChange={(v) => set("last", v)}
        />
        <RangeInput
          label="Last week's margin (negative = lost by)"
          min={f.pmMin}
          max={f.pmMax}
          step={1}
          placeholder={["-50", "50"]}
          onChange={(a, b) => setF({ ...f, pmMin: a, pmMax: b })}
        />
        <Select
          label="Last week vs the spread"
          value={f.lastAts}
          options={[
            { value: "any", label: "Any" },
            { value: "cover", label: "Covered" },
            { value: "miss", label: "Didn't cover" },
          ]}
          onChange={(v) => set("lastAts", v as Filters["lastAts"])}
        />
        <Select
          label="Spread streak"
          value={f.streak}
          options={[
            { value: "any", label: "Any" },
            { value: "c2", label: "Covered 2+ straight" },
            { value: "c3", label: "Covered 3+ straight" },
            { value: "f2", label: "Failed to cover 2+ straight" },
            { value: "f3", label: "Failed to cover 3+ straight" },
          ]}
          onChange={(v) => set("streak", v as Filters["streak"])}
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
          onChange={(v) => set("rematch", v as Filters["rematch"])}
        />
      </Section>

      <Section title="Rest" active={countActive(f, ["short", "bye", "restAdv"])}>
        <div className="grid grid-cols-2 gap-3">
          <Segmented label="Short week" value={f.short} options={[...TRI]} onChange={(v) => set("short", v)} />
          <Segmented label="Off a bye" value={f.bye} options={[...TRI]} onChange={(v) => set("bye", v)} />
        </div>
        <Select
          label="Rest vs opponent"
          value={f.restAdv}
          options={[
            { value: "any", label: "Any" },
            { value: "p3", label: "3+ more days" },
            { value: "p1", label: "More rest" },
            { value: "even", label: "Same rest" },
            { value: "m1", label: "Less rest" },
            { value: "m3", label: "3+ fewer days" },
          ]}
          onChange={(v) => set("restAdv", v as Filters["restAdv"])}
        />
      </Section>

      <Section title="When" active={countActive(f, ["from", "to", "gt", "wd", "kick", "wkMin", "wkMax"])}>
        <div className="grid grid-cols-2 gap-3">
          <Select
            label="From season"
            value={String(f.from ?? "")}
            options={[{ value: "", label: String(firstSeason) }, ...seasons.slice(1).map((s) => ({ value: s, label: s }))]}
            onChange={(v) => set("from", num(v))}
          />
          <Select
            label="To season"
            value={String(f.to ?? "")}
            options={[{ value: "", label: String(lastSeason) }, ...seasons.slice(0, -1).reverse().map((s) => ({ value: s, label: s }))]}
            onChange={(v) => set("to", num(v))}
          />
        </div>
        <Segmented
          label="Games"
          value={f.gt}
          options={[
            { value: "all", label: "All" },
            { value: "reg", label: "Regular" },
            { value: "post", label: "Playoffs" },
          ]}
          onChange={(v) => set("gt", v)}
        />
        <div className="grid grid-cols-2 gap-3">
          <Select
            label="Day"
            value={f.wd}
            options={["any", "Thursday", "Saturday", "Sunday", "Monday"].map((d) => ({ value: d, label: d === "any" ? "Any" : d }))}
            onChange={(v) => set("wd", v as Filters["wd"])}
          />
          <Select
            label="Kickoff (ET)"
            value={f.kick}
            options={[
              { value: "any", label: "Any" },
              { value: "early", label: "Before 3 pm" },
              { value: "late", label: "3–6 pm" },
              { value: "night", label: "6 pm or later" },
            ]}
            onChange={(v) => set("kick", v as Filters["kick"])}
          />
        </div>
        <RangeInput
          label="Weeks"
          min={f.wkMin}
          max={f.wkMax}
          step={1}
          placeholder={["1", "22"]}
          onChange={(a, b) => setF({ ...f, wkMin: a, wkMax: b })}
        />
      </Section>

      <Section title="Weather" active={countActive(f, ["roof", "wind", "tempMin", "tempMax"])}>
        <Segmented
          label="Stadium"
          value={f.roof}
          options={[
            { value: "any", label: "Any" },
            { value: "outdoors", label: "Outdoors" },
            { value: "indoors", label: "Dome" },
          ]}
          onChange={(v) => set("roof", v)}
        />
        <Select
          label="Wind"
          value={String(f.wind ?? "")}
          options={[
            { value: "", label: "Any" },
            { value: "10", label: "10+ mph" },
            { value: "15", label: "15+ mph" },
            { value: "20", label: "20+ mph" },
          ]}
          onChange={(v) => set("wind", num(v))}
        />
        <RangeInput
          label="Temperature (°F)"
          min={f.tempMin}
          max={f.tempMax}
          step={1}
          placeholder={["-10", "100"]}
          onChange={(a, b) => setF({ ...f, tempMin: a, tempMax: b })}
        />
        <p className="text-xs text-muted">
          Weather is recorded at game time, and domes have none. Weather filters skip games with no reading.
        </p>
      </Section>

      <Section
        title="Refs, QBs & more"
        active={countActive(f, ["ref", "qb", "oppQb", "newCoach", "prevOt", "record", "nextGame", "climate", "alt", "surface"])}
      >
        <Select
          label="Referee tendency (earlier seasons)"
          value={f.ref}
          options={[
            { value: "any", label: "Any" },
            { value: "over", label: "Over-leaning (55%+ overs)" },
            { value: "under", label: "Under-leaning (45% or less)" },
          ]}
          onChange={(v) => set("ref", v as Filters["ref"])}
        />
        <div className="grid grid-cols-2 gap-3">
          <Segmented label="New starting QB" value={f.qb} options={[...TRI]} onChange={(v) => set("qb", v)} />
          <Segmented label="Opponent new QB" value={f.oppQb} options={[...TRI]} onChange={(v) => set("oppQb", v)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Segmented label="First-year coach" value={f.newCoach} options={[...TRI]} onChange={(v) => set("newCoach", v)} />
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
              { value: "bad", label: "Under .400" },
            ]}
            onChange={(v) => set("record", v as Filters["record"])}
          />
          <Select
            label="Next game (look-ahead)"
            value={f.nextGame}
            options={[
              { value: "any", label: "Any" },
              { value: "div", label: "Division game" },
              { value: "prime", label: "Night game" },
            ]}
            onChange={(v) => set("nextGame", v as Filters["nextGame"])}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Select
            label="Team type"
            value={f.climate}
            options={[
              { value: "any", label: "Any" },
              { value: "dome", label: "Dome team" },
              { value: "warm", label: "Warm-weather" },
              { value: "soft", label: "Dome or warm" },
              { value: "cold", label: "Cold-weather" },
            ]}
            onChange={(v) => set("climate", v as Filters["climate"])}
          />
          <Select
            label="Field"
            value={f.surface}
            options={[
              { value: "any", label: "Any" },
              { value: "grass", label: "Grass" },
              { value: "turf", label: "Turf" },
            ]}
            onChange={(v) => set("surface", v as Filters["surface"])}
          />
        </div>
        <Segmented label="Road game at Denver (altitude)" value={f.alt} options={[...TRI]} onChange={(v) => set("alt", v)} />
        <p className="text-xs text-muted">
          Referee tendencies use only earlier seasons (50+ games), so they're what you'd have known before kickoff.
        </p>
      </Section>

      <Section title="More" active={countActive(f, ["tlMin", "tlMax", "tz", "oppTz", "travel"])}>
        <RangeInput
          label="Game total (points)"
          min={f.tlMin}
          max={f.tlMax}
          placeholder={["30", "60"]}
          onChange={(a, b) => setF({ ...f, tlMin: a, tlMax: b })}
        />
        <Select
          label="Team's home time zone"
          value={f.tz}
          options={[
            { value: "any", label: "Any" },
            { value: "ET", label: "Eastern" },
            { value: "CT", label: "Central" },
            { value: "MT", label: "Mountain" },
            { value: "PT", label: "Pacific (West Coast)" },
          ]}
          onChange={(v) => set("tz", v as Filters["tz"])}
        />
        <Select
          label="Opponent's home time zone"
          value={f.oppTz}
          options={[
            { value: "any", label: "Any" },
            { value: "ET", label: "Eastern" },
            { value: "CT", label: "Central" },
            { value: "MT", label: "Mountain" },
            { value: "PT", label: "Pacific (West Coast)" },
          ]}
          onChange={(v) => set("oppTz", v as Filters["oppTz"])}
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
          onChange={(v) => set("travel", v as Filters["travel"])}
        />
      </Section>
    </div>
  );
}
