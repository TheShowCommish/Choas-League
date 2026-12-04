"use client";

import { useState } from "react";

/** One week's number for whichever metric is showing. */
interface WeekPoint {
  week: number;
  value: number;
}

export interface WeeklyStatRow {
  week: number;
  stats: Record<string, number>;
}

export interface StatOption {
  key: string;
  label: string;
}

/** Where the player ranks at his position in a stat, across the NFL. */
export interface StatRankInfo {
  rank: number;
  pool: number;
}

/** 1st, 2nd, 3rd, 4th -- including the 11th-to-13th exceptions. */
function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

/**
 * A player's season as a bar per week, for whichever metric you pick:
 * fantasy points by default, or any stat he actually recorded -- pass
 * attempts, targets, yards, touchdowns. The question "is he trending up,
 * and on what" is the one a start/sit or trade call turns on, and a table
 * of forty numbers does not answer it at a glance; a bar chart does.
 *
 * Pure client SVG so the metric switch is instant and needs no round
 * trip. Each bar carries its exact value as a native tooltip, and the
 * chart scrolls sideways inside its card on a long season rather than
 * crushing the weeks together.
 */
export function PlayerWeeklyChart({
  weeks,
  statRows,
  statOptions,
  ranks = {},
  positionLabel,
}: {
  weeks: WeekPoint[];
  statRows: WeeklyStatRow[];
  statOptions: StatOption[];
  /** stat_key -> where he ranks at his position in it, NFL-wide (0037). */
  ranks?: Record<string, StatRankInfo>;
  /** His position, for the rank chip ("WR rank"). */
  positionLabel?: string;
}) {
  // "points" is the built-in metric; everything else is a recorded stat.
  const [metric, setMetric] = useState<string>("points");

  const statsByWeek = new Map(statRows.map((r) => [r.week, r.stats]));
  const allWeeks = [
    ...new Set([...weeks.map((w) => w.week), ...statRows.map((r) => r.week)]),
  ].sort((a, b) => a - b);

  const pointsByWeek = new Map(weeks.map((w) => [w.week, w.value]));

  const data: WeekPoint[] = allWeeks.map((week) => ({
    week,
    value:
      metric === "points"
        ? (pointsByWeek.get(week) ?? 0)
        : (statsByWeek.get(week)?.[metric] ?? 0),
  }));

  const metricLabel =
    metric === "points"
      ? "Fantasy points"
      : (statOptions.find((o) => o.key === metric)?.label ?? metric);

  // The NFL-wide rank at his position for the stat on screen. Fantasy
  // points has no cross-player rank here, so the chip only shows for a
  // real stat he has a ranking in.
  const rank = metric === "points" ? undefined : ranks[metric];

  if (allWeeks.length === 0) {
    return <p className="card muted text-sm">No weekly data yet.</p>;
  }

  return (
    <div className="card-tight space-y-3 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="metric" className="muted text-xs">
          Show
        </label>
        <select
          id="metric"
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

        {/* The headline number: where this season's total ranks at his
            position across the NFL. Sits in the graph's empty top-right. */}
        {rank && (
          <span
            className={`ml-auto inline-flex items-baseline gap-1 rounded-md border px-2 py-1 text-xs ${
              rank.rank <= 10
                ? "border-accent/40 bg-accent/10 text-accent"
                : "border-border bg-surface-2 text-muted"
            }`}
            title={`${ordinal(rank.rank)} of ${rank.pool} at ${positionLabel ?? "the position"} in ${metricLabel}, NFL-wide this season`}
          >
            <span className="font-semibold tabular-nums">
              {ordinal(rank.rank)}
            </span>
            <span>
              of {rank.pool}
              {positionLabel ? ` ${positionLabel}` : ""} · NFL
            </span>
          </span>
        )}
      </div>

      <div className="overflow-x-auto">
        <BarChart data={data} label={metricLabel} />
      </div>
    </div>
  );
}

/** The bars themselves: week along the bottom, the metric up the side. */
function BarChart({ data, label }: { data: WeekPoint[]; label: string }) {
  const n = data.length;
  const padL = 34;
  const padR = 8;
  const padT = 14;
  const padB = 22;
  const bandW = 30;
  const innerW = Math.max(260, n * bandW);
  const innerH = 170;
  const width = padL + innerW + padR;
  const height = padT + innerH + padB;

  const maxValue = Math.max(1, ...data.map((d) => Math.abs(d.value)));
  // A short ladder of round-ish gridlines.
  const ticks = niceTicks(maxValue, 4);
  const top = ticks[ticks.length - 1];

  const x = (i: number) => padL + (i + 0.5) * (innerW / n);
  const y = (v: number) => padT + innerH - (v / top) * innerH;
  const barW = Math.min(22, (innerW / n) * 0.62);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      style={{ width: "100%", minWidth: width }}
      role="img"
      aria-label={`${label} by week`}
      className="block"
    >
      {/* Gridlines + y labels. */}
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

      {data.map((d, i) => {
        const h = Math.max(0, padT + innerH - y(d.value));
        return (
          <g key={d.week}>
            <rect
              x={x(i) - barW / 2}
              y={y(d.value)}
              width={barW}
              height={h}
              rx={2}
              fill="var(--accent)"
              fillOpacity={d.value === 0 ? 0.18 : 0.9}
            >
              <title>{`Week ${d.week}: ${trim(d.value)} ${label}`}</title>
            </rect>
            <text
              x={x(i)}
              y={height - 7}
              textAnchor="middle"
              fill="var(--muted)"
              fontSize={10}
            >
              {d.week}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** A handful of round gridline values from 0 up to ~max. */
function niceTicks(max: number, count: number): number[] {
  const raw = max / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm >= 5 ? 5 : norm >= 2 ? 2 : 1) * mag;
  const out: number[] = [];
  for (let v = 0; v <= max + step / 2; v += step) out.push(Math.round(v * 100) / 100);
  return out.length > 1 ? out : [0, max];
}

/** Whole numbers bare, decimals to one place. */
function trim(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}
