"use client";

import { useMemo, useState } from "react";

export interface HistRow {
  season: number;
  team_name: string;
  manager: string;
  wins: number;
  losses: number;
  ties: number;
  points_for: number;
  points_against: number;
  playoff_seed: number | null;
  final_rank: number | null;
}

function winPct(w: number, l: number, t: number): number {
  const g = w + l + t;
  return g > 0 ? (w + 0.5 * t) / g : 0;
}
function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]);
}
const num = (n: number) => Number(n).toLocaleString("en-US", { maximumFractionDigits: 0 });

/**
 * Interactive franchise + head-to-head explorer over league_history.
 * Data is season-level (one row per team per season); charts therefore
 * plot points-for / points-against by season. Game-by-game lines would
 * need each season's weekly scores (not in this table yet).
 */
export default function HistoryExplorer({ rows }: { rows: HistRow[] }) {
  const managers = useMemo(
    () =>
      [...new Set(rows.map((r) => r.manager || "—"))].sort((a, b) =>
        a.localeCompare(b),
      ),
    [rows],
  );
  const seasons = useMemo(
    () => [...new Set(rows.map((r) => r.season))].sort((a, b) => a - b),
    [rows],
  );
  const minY = seasons[0];
  const maxY = seasons[seasons.length - 1];

  return (
    <div className="space-y-10">
      <Franchise rows={rows} managers={managers} minY={minY} maxY={maxY} />
      <HeadToHead rows={rows} managers={managers} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Franchise explorer                                                  */
/* ------------------------------------------------------------------ */
function Franchise({
  rows,
  managers,
  minY,
  maxY,
}: {
  rows: HistRow[];
  managers: string[];
  minY: number;
  maxY: number;
}) {
  const [manager, setManager] = useState(managers[0] ?? "");
  const [from, setFrom] = useState(minY);
  const [to, setTo] = useState(maxY);
  const [active, setActive] = useState<number | null>(null);

  const seasonsRange = useMemo(() => {
    const out: number[] = [];
    for (let y = Math.min(from, to); y <= Math.max(from, to); y++) out.push(y);
    return out;
  }, [from, to]);

  const mine = useMemo(
    () =>
      rows
        .filter(
          (r) =>
            (r.manager || "—") === manager &&
            r.season >= Math.min(from, to) &&
            r.season <= Math.max(from, to),
        )
        .sort((a, b) => a.season - b.season),
    [rows, manager, from, to],
  );

  const totals = useMemo(() => {
    let w = 0, l = 0, t = 0, pf = 0, pa = 0, titles = 0, best = 99;
    for (const r of mine) {
      w += r.wins; l += r.losses; t += r.ties;
      pf += Number(r.points_for); pa += Number(r.points_against);
      if (r.final_rank === 1) titles += 1;
      if (r.final_rank && r.final_rank < best) best = r.final_rank;
    }
    return { w, l, t, pf, pa, titles, best, seasons: mine.length };
  }, [mine]);

  const activeRow = mine.find((r) => r.season === active) ?? null;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="eyebrow">Franchise explorer</h2>
          <p className="muted mt-1 text-sm">
            Points for &amp; against by season. Tap a point for that year.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select label="Manager" value={manager} onChange={setManager} options={managers} />
          <Select
            label="From"
            value={String(from)}
            onChange={(v) => setFrom(Number(v))}
            options={seasonAll(minY, maxY)}
          />
          <Select
            label="To"
            value={String(to)}
            onChange={(v) => setTo(Number(v))}
            options={seasonAll(minY, maxY)}
          />
        </div>
      </div>

      <div className="card p-4 md:p-5">
        {/* Profile strip */}
        <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2">
          <div className="min-w-0">
            <div className="font-display text-xl font-bold md:text-2xl">{manager}</div>
            <div className="muted text-xs">
              {totals.seasons} season{totals.seasons === 1 ? "" : "s"} ·{" "}
              {Math.min(from, to)}–{Math.max(from, to)}
            </div>
          </div>
          <Stat k="Record" v={`${totals.w}-${totals.l}${totals.t ? `-${totals.t}` : ""}`} />
          <Stat k="Win%" v={winPct(totals.w, totals.l, totals.t).toFixed(3)} />
          <Stat k="Titles" v={totals.titles > 0 ? `${totals.titles} 🏆` : "—"} accent={totals.titles > 0} />
          <Stat k="Best finish" v={totals.best < 99 ? ordinal(totals.best) : "—"} />
          <Stat k="Total PF" v={num(totals.pf)} />
          <Stat k="Total PA" v={num(totals.pa)} />
        </div>

        <PfPaChart rows={mine} seasons={seasonsRange} active={active} onPick={setActive} />

        {activeRow ? (
          <div className="mt-4 rounded-lg border border-border bg-surface-2/50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <span className="score text-accent text-lg">{activeRow.season}</span>
                <span className="font-semibold">{activeRow.team_name}</span>
                {activeRow.final_rank ? (
                  <span className="pill">{ordinal(activeRow.final_rank)} place</span>
                ) : null}
              </div>
              <div className="flex gap-4 text-sm">
                <span>
                  <span className="muted">Rec </span>
                  <span className="score">
                    {activeRow.wins}-{activeRow.losses}
                    {activeRow.ties ? `-${activeRow.ties}` : ""}
                  </span>
                </span>
                <span>
                  <span className="muted">PF </span>
                  <span className="score text-accent">{num(Number(activeRow.points_for))}</span>
                </span>
                <span>
                  <span className="muted">PA </span>
                  <span className="score">{num(Number(activeRow.points_against))}</span>
                </span>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* SVG PF/PA chart                                                     */
/* ------------------------------------------------------------------ */
function PfPaChart({
  rows,
  seasons,
  active,
  onPick,
}: {
  rows: HistRow[];
  seasons: number[];
  active: number | null;
  onPick: (s: number) => void;
}) {
  const W = 720, H = 240, padL = 44, padR = 16, padT = 16, padB = 28;
  const byYear = new Map(rows.map((r) => [r.season, r]));
  const vals = rows.flatMap((r) => [Number(r.points_for), Number(r.points_against)]);
  if (vals.length === 0) {
    return <p className="muted py-10 text-center text-sm">No seasons in this range.</p>;
  }
  const lo = Math.min(...vals) * 0.92;
  const hi = Math.max(...vals) * 1.04;
  const xs = seasons.length;
  const x = (i: number) =>
    padL + (xs <= 1 ? (W - padL - padR) / 2 : (i * (W - padL - padR)) / (xs - 1));
  const y = (v: number) => padT + ((hi - v) * (H - padT - padB)) / (hi - lo);

  const line = (key: "points_for" | "points_against") =>
    seasons
      .map((s, i) => {
        const r = byYear.get(s);
        if (!r) return null;
        return `${x(i)},${y(Number(r[key]))}`;
      })
      .filter(Boolean)
      .join(" ");

  const gridY = 4;

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full min-w-[520px]" role="img">
        {/* horizontal grid */}
        {Array.from({ length: gridY + 1 }).map((_, i) => {
          const v = lo + ((hi - lo) * i) / gridY;
          const yy = y(v);
          return (
            <g key={i}>
              <line x1={padL} x2={W - padR} y1={yy} y2={yy} stroke="var(--border)" strokeWidth={1} opacity={0.5} />
              <text x={padL - 6} y={yy + 3} textAnchor="end" fontSize={10} fill="var(--muted)">
                {Math.round(v)}
              </text>
            </g>
          );
        })}
        {/* PA area/line (muted) */}
        <polyline points={line("points_against")} fill="none" stroke="var(--muted)" strokeWidth={2} strokeLinejoin="round" opacity={0.7} strokeDasharray="4 3" />
        {/* PF line (accent) */}
        <polyline points={line("points_for")} fill="none" stroke="var(--accent)" strokeWidth={2.5} strokeLinejoin="round" />
        {/* points + x labels + hit targets */}
        {seasons.map((s, i) => {
          const r = byYear.get(s);
          const isActive = active === s;
          return (
            <g key={s}>
              <text x={x(i)} y={H - 8} textAnchor="middle" fontSize={10} fill={isActive ? "var(--accent)" : "var(--muted)"}>
                {String(s).slice(2)}
              </text>
              {r ? (
                <>
                  <circle cx={x(i)} cy={y(Number(r.points_against))} r={isActive ? 4 : 3} fill="var(--surface)" stroke="var(--muted)" strokeWidth={1.5} />
                  <circle cx={x(i)} cy={y(Number(r.points_for))} r={isActive ? 5 : 3.5} fill="var(--accent)" stroke="var(--background)" strokeWidth={1.5} />
                  {/* invisible wide hit target */}
                  <rect
                    x={x(i) - 16}
                    y={padT}
                    width={32}
                    height={H - padT - padB}
                    fill="transparent"
                    className="cursor-pointer"
                    onClick={() => onPick(s)}
                  >
                    <title>{`${s}: ${num(Number(r.points_for))} PF · ${num(Number(r.points_against))} PA`}</title>
                  </rect>
                </>
              ) : null}
            </g>
          );
        })}
      </svg>
      <div className="mt-1 flex items-center gap-4 pl-11 text-xs">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded bg-accent" /> Points for
        </span>
        <span className="muted inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded bg-muted" /> Points against
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Head-to-head                                                        */
/* ------------------------------------------------------------------ */
function HeadToHead({ rows, managers }: { rows: HistRow[]; managers: string[] }) {
  const [a, setA] = useState(managers[0] ?? "");
  const [b, setB] = useState(managers[1] ?? managers[0] ?? "");

  const data = useMemo(() => {
    const byMgrSeason = new Map<string, HistRow>();
    for (const r of rows) byMgrSeason.set(`${r.manager || "—"}|${r.season}`, r);
    const seasons = [...new Set(rows.map((r) => r.season))].sort((x, y) => y - x);
    const sharedRows = seasons
      .map((s) => ({
        season: s,
        ra: byMgrSeason.get(`${a}|${s}`) ?? null,
        rb: byMgrSeason.get(`${b}|${s}`) ?? null,
      }))
      .filter((x) => x.ra && x.rb) as {
      season: number;
      ra: HistRow;
      rb: HistRow;
    }[];
    let aHigher = 0, bHigher = 0, aPf = 0, bPf = 0;
    for (const s of sharedRows) {
      const fa = s.ra.final_rank ?? 99;
      const fb = s.rb.final_rank ?? 99;
      if (fa < fb) aHigher += 1;
      else if (fb < fa) bHigher += 1;
      aPf += Number(s.ra.points_for);
      bPf += Number(s.rb.points_for);
    }
    return { sharedRows, aHigher, bHigher, aPf, bPf };
  }, [rows, a, b]);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="eyebrow">Head to head</h2>
          <p className="muted mt-1 text-sm">
            Every season two managers both played. (Game-by-game record needs
            weekly scores — coming with the next history pull.)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select label="Manager A" value={a} onChange={setA} options={managers} />
          <Select label="Manager B" value={b} onChange={setB} options={managers} />
        </div>
      </div>

      {a === b ? (
        <div className="card-tight p-4">
          <p className="muted text-sm">Pick two different managers to compare.</p>
        </div>
      ) : (
        <div className="card p-4 md:p-5">
          <div className="mb-4 grid grid-cols-3 items-center gap-2 text-center">
            <div>
              <div className="font-display truncate text-lg font-bold">{a}</div>
              <div className="score text-accent text-2xl">{data.aHigher}</div>
              <div className="muted text-[10px] tracking-wider uppercase">Seasons finished higher</div>
            </div>
            <div className="muted font-display text-sm">
              {data.sharedRows.length} shared
              <div className="mt-1 text-[10px] tracking-wider uppercase">seasons</div>
            </div>
            <div>
              <div className="font-display truncate text-lg font-bold">{b}</div>
              <div className="score text-accent text-2xl">{data.bHigher}</div>
              <div className="muted text-[10px] tracking-wider uppercase">Seasons finished higher</div>
            </div>
          </div>

          {data.sharedRows.length === 0 ? (
            <p className="muted py-6 text-center text-sm">
              These two never shared a season.
            </p>
          ) : (
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>Season</th>
                    <th className="text-right">{shortName(a)} finish</th>
                    <th className="text-right">PF</th>
                    <th className="text-right">{shortName(b)} finish</th>
                    <th className="text-right">PF</th>
                    <th className="text-center">Edge</th>
                  </tr>
                </thead>
                <tbody>
                  {data.sharedRows.map(({ season, ra, rb }) => {
                    const fa = ra.final_rank ?? 99;
                    const fb = rb.final_rank ?? 99;
                    const edge = fa < fb ? "A" : fb < fa ? "B" : "=";
                    return (
                      <tr key={season}>
                        <td className="score text-accent">{season}</td>
                        <td className="score text-right">{ra.final_rank ? ordinal(ra.final_rank) : "—"}</td>
                        <td className="score text-right text-muted">{num(Number(ra.points_for))}</td>
                        <td className="score text-right">{rb.final_rank ? ordinal(rb.final_rank) : "—"}</td>
                        <td className="score text-right text-muted">{num(Number(rb.points_for))}</td>
                        <td className="text-center">
                          {edge === "=" ? (
                            <span className="text-muted">—</span>
                          ) : (
                            <span className="score text-accent">{edge === "A" ? "◀" : "▶"}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Small UI helpers                                                    */
/* ------------------------------------------------------------------ */
function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: (string | number)[];
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] font-semibold tracking-wider text-muted uppercase">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-w-[7rem] max-w-[13rem] truncate rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-sm text-foreground outline-none focus:border-accent"
      >
        {options.map((o) => (
          <option key={String(o)} value={String(o)}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}

function Stat({ k, v, accent }: { k: string; v: string; accent?: boolean }) {
  return (
    <div>
      <div className={`score text-lg leading-none ${accent ? "text-accent" : ""}`}>{v}</div>
      <div className="muted mt-0.5 text-[10px] tracking-wider uppercase">{k}</div>
    </div>
  );
}

function seasonAll(minY: number, maxY: number): number[] {
  const out: number[] = [];
  for (let y = minY; y <= maxY; y++) out.push(y);
  return out;
}
function shortName(n: string): string {
  const first = n.split(/\s+/)[0] ?? n;
  return first.length > 10 ? `${first.slice(0, 10)}…` : first;
}
