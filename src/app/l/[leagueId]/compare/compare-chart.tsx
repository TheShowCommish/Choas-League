"use client";

import { useState } from "react";

export interface CompareSeries {
  id: string;
  name: string;
  /** Fantasy points by week for this player. */
  weeks: { week: number; points: number }[];
  /** Raw stat line by week. */
  statRows: { week: number; stats: Record<string, number> }[];
}

export interface StatOption {
  key: string;
  label: string;
}

/** Up to three players, so three distinct lines is all this needs. */
const SERIES_COLORS = ["var(--accent)", "#4aa8ff", "#3fb950"];

/**
 * The compared players week by week, one line each, for whichever metric
 * you pick -- fantasy points by default, or any stat either player
 * recorded (attempts, targets, yards, touchdowns). The side-by-side
 * totals above answer "who scored more"; this answers "who is trending
 * up, and on what", which is the question a trade or a start/sit actually
 * turns on.
 *
 * Pure client SVG: the metric switch is instant, each point carries its
 * value as a tooltip, and the plot scrolls sideways on a long season.
 */
export function CompareChart({
  players,
  statOptions,
}: {
  players: CompareSeries[];
  statOptions: StatOption[];
}) {
  const [metric, setMetric] = useState<string>("points");

  const metricLabel =
    metric === "points"
      ? "Fantasy points"
      : (statOptions.find((o) => o.key === metric)?.label ?? metric);

  // value[playerIndex] keyed by week.
  const valueOf = (p: CompareSeries, week: number): number | null => {
    if (metric === "points") {
      const w = p.weeks.find((x) => x.week === week);
      return w ? w.points : null;
    }
    const row = p.statRows.find((x) => x.week === week);
    if (!row) return null;
    return row.stats[metric] ?? 0;
  };

  const allWeeks = [
    ...new Set(
      players.flatMap((p) => [
        ...p.weeks.map((w) => w.week),
        ...p.statRows.map((r) => r.week),
      ]),
    ),
  ].sort((a, b) => a - b);

  const series = players.map((p, i) => ({
    id: p.id,
    name: p.name,
    color: SERIES_COLORS[i % SERIES_COLORS.length],
    points: allWeeks.map((week) => ({ week, value: valueOf(p, week) })),
  }));

  const maxValue = Math.max(
    1,
    ...series.flatMap((s) =>
      s.points.map((pt) => (pt.value == null ? 0 : Math.abs(pt.value))),
    ),
  );
  const ticks = niceTicks(maxValue, 4);
  const top = ticks[ticks.length - 1];

  const padL = 34;
  const padR = 10;
  const padT = 14;
  const padB = 22;
  const cols = allWeeks.length;
  const innerW = Math.max(260, (cols - 1) * 46 || 240);
  const innerH = 180;
  const width = padL + innerW + padR;
  const height = padT + innerH + padB;

  const x = (i: number) =>
    cols === 1 ? padL + innerW / 2 : padL + (i / (cols - 1)) * innerW;
  const y = (v: number) => padT + innerH - (v / top) * innerH;

  if (allWeeks.length === 0) {
    return null;
  }

  const path = (pts: { value: number | null }[]) => {
    // Break the line across weeks a player did not play (null), so a bye
    // is a gap rather than a dive to zero.
    let d = "";
    let penDown = false;
    pts.forEach((pt, i) => {
      if (pt.value == null) {
        penDown = false;
        return;
      }
      d += `${penDown ? "L" : "M"} ${x(i).toFixed(1)} ${y(pt.value).toFixed(1)} `;
      penDown = true;
    });
    return d.trim();
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="h2">Week by week</h2>
        <div className="flex items-center gap-2">
          <label htmlFor="cmp-metric" className="muted text-xs">
            Show
          </label>
          <select
            id="cmp-metric"
            className="input h-9 w-auto py-1 text-sm"
            value={metric}
            onChange={(e) => setMetric(e.target.value)}
          >
            <option value="points">Fantasy points</option>
            {statOptions.length > 0 && (
              <optgroup label="Stats">
                {statOptions.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>
      </div>

      {/* Legend. */}
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {series.map((s) => (
          <span key={s.id} className="flex items-center gap-1.5 text-xs">
            <span
              aria-hidden
              className="inline-block h-0.5 w-4 rounded-full"
              style={{ background: s.color }}
            />
            <span className="truncate">{s.name}</span>
          </span>
        ))}
      </div>

      <div className="card-tight overflow-x-auto p-3">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{ width: "100%", minWidth: width }}
          role="img"
          aria-label={`${metricLabel} by week for each player`}
          className="block"
        >
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={padL}
                x2={padL + innerW}
                y1={y(t)}
                y2={y(t)}
                stroke="var(--border)"
                strokeOpacity={0.4}
                strokeWidth={1}
              />
              <text
                x={padL - 6}
                y={y(t)}
                textAnchor="end"
                dominantBaseline="middle"
                fill="var(--muted)"
                fontSize={10}
              >
                {trim(t)}
              </text>
            </g>
          ))}

          {allWeeks.map((w, i) => (
            <text
              key={w}
              x={x(i)}
              y={height - 7}
              textAnchor="middle"
              fill="var(--muted)"
              fontSize={10}
            >
              {w}
            </text>
          ))}

          {series.map((s) => (
            <g key={s.id}>
              <path
                d={path(s.points)}
                fill="none"
                stroke={s.color}
                strokeWidth={2.25}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {s.points.map((pt, i) =>
                pt.value == null ? null : (
                  <circle
                    key={i}
                    cx={x(i)}
                    cy={y(pt.value)}
                    r={2.75}
                    fill={s.color}
                  >
                    <title>{`${s.name} · week ${pt.week}: ${trim(pt.value)} ${metricLabel}`}</title>
                  </circle>
                ),
              )}
            </g>
          ))}
        </svg>
      </div>
    </section>
  );
}

/** A handful of round gridline values from 0 up to ~max. */
function niceTicks(max: number, count: number): number[] {
  const raw = max / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm >= 5 ? 5 : norm >= 2 ? 2 : 1) * mag;
  const out: number[] = [];
  for (let v = 0; v <= max + step / 2; v += step)
    out.push(Math.round(v * 100) / 100);
  return out.length > 1 ? out : [0, max];
}

/** Whole numbers bare, decimals to one place. */
function trim(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}
