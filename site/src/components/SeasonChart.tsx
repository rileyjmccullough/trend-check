// Win % by season. Bars grow up (blue) or down (red) from 50%, so winning and
// losing seasons are obvious at a glance. Dashed line = break-even at -110.
import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BREAK_EVEN, pct, record } from "../lib/stats";

export interface SeasonPoint {
  season: number;
  w: number;
  l: number;
  p: number;
  diff: number; // win% minus 50%, in percentage points
}

const POS = "#3987e5";
const NEG = "#e66767";

/** Bar with a 4px rounded end on the data side (top for up bars, bottom for down). */
function DivergingBar(props: { x?: number; y?: number; width?: number; height?: number; payload?: SeasonPoint }) {
  const { x = 0, y = 0, width = 0, height = 0, payload } = props;
  const up = (payload?.diff ?? 0) >= 0;
  const top = Math.min(y, y + height);
  const h = Math.abs(height);
  if (h < 0.5) return null;
  const r = Math.min(4, h, width / 2);
  const right = x + width;
  const bottom = top + h;
  const d = up
    ? `M${x},${bottom} V${top + r} Q${x},${top} ${x + r},${top} H${right - r} Q${right},${top} ${right},${top + r} V${bottom} Z`
    : `M${x},${top} V${bottom - r} Q${x},${bottom} ${x + r},${bottom} H${right - r} Q${right},${bottom} ${right},${bottom - r} V${top} Z`;
  return <path d={d} fill={up ? POS : NEG} />;
}

function TooltipBox({ active, payload, fmtSeason }: {
  active?: boolean; payload?: { payload: SeasonPoint }[]; fmtSeason: (s: number) => string;
}) {
  if (!active || !payload?.length) return null;
  const s = payload[0].payload;
  const n = s.w + s.l;
  return (
    <div className="rounded-lg border border-white/10 bg-surface-2 px-3 py-2 text-xs shadow-lg">
      <div className="font-semibold text-ink">{fmtSeason(s.season)} season</div>
      <div className="tabular text-ink-2">
        {record(s)} · {pct(n ? s.w / n : NaN)}
      </div>
    </div>
  );
}

export function SeasonChart({ data, fmtSeason = String }: { data: SeasonPoint[]; fmtSeason?: (s: number) => string }) {
  const maxAbs = Math.max(10, ...data.map((d) => Math.abs(d.diff)));
  const lim = Math.ceil(maxAbs / 10) * 10;
  const be = (BREAK_EVEN - 0.5) * 100;
  return (
    <div>
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -18 }}>
            <XAxis
              dataKey="season" tickLine={false} axisLine={false} tickFormatter={(s: number) => fmtSeason(s)}
              tick={{ fill: "#898781", fontSize: 11 }} interval="preserveStartEnd" minTickGap={14}
            />
            <YAxis
              domain={[-lim, lim]} ticks={[-lim, -lim / 2, 0, lim / 2, lim]}
              tickFormatter={(v: number) => `${50 + v}%`} tickLine={false} axisLine={false}
              tick={{ fill: "#898781", fontSize: 11 }}
            />
            <ReferenceLine y={0} stroke="#383835" />
            <ReferenceLine y={be} stroke="#c3c2b7" strokeDasharray="4 4" strokeWidth={1} />
            <Tooltip content={<TooltipBox fmtSeason={fmtSeason} />} cursor={{ fill: "rgba(255,255,255,0.05)" }} />
            <Bar dataKey="diff" shape={<DivergingBar />} isAnimationActive={false}>
              {data.map((d) => (
                <Cell key={d.season} fill={d.diff >= 0 ? POS : NEG} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: POS }} /> Above 50%
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: NEG }} /> Below 50%
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-4 border-t border-dashed border-ink-2" /> Break-even (52.4%)
        </span>
      </div>
    </div>
  );
}
