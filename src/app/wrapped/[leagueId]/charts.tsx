"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ownerFace } from "@/lib/wrapped/avatars";

/**
 * The animated graphics for the recap. Client islands, no chart library --
 * just SVG and CSS driven by a tiny "reveal when scrolled into view, then
 * step through the weeks" hook, so the story literally builds week by week.
 */

const PHONE = "(max-width: 560px)";
/** True on phones, where the wide SVG charts need their own proportions: a
 * 760-unit plot squeezed into 330px leaves faces and labels unreadable. */
function usePhone() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(PHONE);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
}

/** Advance a step 0..max once the element scrolls into view. Honors
 * prefers-reduced-motion by jumping straight to the end. */
function useStepOnView(max: number, ms = 230) {
  const ref = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let timer: ReturnType<typeof setInterval> | null = null;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        if (reduce) return setStep(max);
        let s = 0;
        timer = setInterval(() => {
          s += 1;
          setStep(s);
          if (s >= max) timer && clearInterval(timer);
        }, ms);
      },
      { threshold: 0.3 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      if (timer) clearInterval(timer);
    };
  }, [max, ms]);
  return { ref, step };
}

export interface BarSeries {
  id: number;
  name: string;
  abbrev: string;
  nickname: string;
  manager: string;
  color: string;
  weekly: (number | null)[];
}

/** A single-week score flagged as a league high/low, to ring on the bars. */
export interface OutlierMark {
  teamId: number;
  week: number;
  kind: "high" | "low";
}

/**
 * Stacked, cumulative bars: one column per owner, a banded segment per week
 * stacking upward. The stack grows week by week as the animation steps, and
 * the columns re-sort live so you watch the leaderboard shake out. The big
 * number on top counts the running total.
 */
export function RaceBars({
  series,
  weeks,
  accent,
  outliers = [],
}: {
  series: BarSeries[];
  weeks: number[];
  accent: string;
  outliers?: OutlierMark[];
}) {
  // A lot slower, so you can actually watch the order change: hold each week
  // ~0.75s, and let the columns physically slide between rank positions.
  const { ref, step } = useStepOnView(weeks.length, 760);
  const shown = Math.max(step, 0);
  const n = series.length;

  const outKind = new Map<string, "high" | "low">();
  for (const o of outliers) outKind.set(`${o.teamId}:${o.week}`, o.kind);

  const cume = (s: BarSeries) =>
    s.weekly.slice(0, shown).reduce<number>((a, b) => a + (b ?? 0), 0);

  const maxTotal =
    Math.max(1, ...series.map((s) => s.weekly.reduce<number>((a, b) => a + (b ?? 0), 0))) * 1.02;

  // Rank each team by running total; columns keep a FIXED dom order (by id) and
  // slide to their rank slot, so a team passing another visibly swaps spots.
  const rank = new Map<number, number>();
  [...series].sort((a, b) => cume(b) - cume(a) || a.id - b.id).forEach((s, i) => rank.set(s.id, i));

  return (
    <div className="racebars" ref={ref}>
      <div className="racebars-head">
        <span>{shown === 0 ? "Kickoff" : shown >= weeks.length ? "Full season" : `Through Week ${weeks[shown - 1]}`}</span>
      </div>
      <div className="racebars-track slide" style={{ ["--n" as string]: n }}>
        {series.map((s) => {
          const total = cume(s);
          return (
            <div
              className="racecol"
              key={s.id}
              title={`${s.name} — ${s.nickname}`}
              style={{ transform: `translateX(${(rank.get(s.id) ?? 0) * 100}%)` }}
            >
              <div className="racecol-total" style={{ color: accent }}>
                {total > 0 ? Math.round(total) : ""}
              </div>
              <div className="racecol-bar">
                {weeks.map((w, i) => {
                  const v = s.weekly[i] ?? 0;
                  const revealed = i < shown;
                  const h = revealed ? (v / maxTotal) * 100 : 0;
                  const kind = outKind.get(`${s.id}:${w}`);
                  return (
                    <div
                      key={w}
                      className={`raceseg${kind && revealed ? ` is-out-${kind}` : ""}`}
                      style={{
                        height: `${h}%`,
                        background: s.color,
                        opacity: revealed ? 0.5 + 0.5 * (i / Math.max(1, weeks.length - 1)) : 0,
                      }}
                      title={`Week ${w}: ${v.toFixed(1)}${kind ? (kind === "high" ? " — league-high outlier" : " — league-low outlier") : ""}`}
                    >
                      {kind && revealed && h > 3 && <span className="raceseg-tag">{Math.round(v)}</span>}
                    </div>
                  );
                })}
              </div>
              <div className="racecol-label">{s.nickname}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** ESPN headshot (or a position-tinted fallback for D/ST and misses). */
export function Headshot({
  playerId,
  pos,
  name,
  size = 64,
}: {
  playerId: string;
  pos: string | null;
  name: string;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const isDst = playerId.startsWith("DST_") || pos === "DEF";
  const url = isDst
    ? null
    : `https://a.espncdn.com/i/headshots/nfl/players/full/${encodeURIComponent(playerId)}.png`;
  const initials = name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  return (
    <span
      className={`headshot pos-${(pos ?? "na").toLowerCase()}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {url && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      ) : (
        <span className="headshot-fallback">{isDst ? pos : initials}</span>
      )}
    </span>
  );
}

export interface RaceTeam {
  id: number;
  nickname: string;
  color: string;
  iconUrl: string | null;
}
export interface StandingWk {
  week: number;
  rows: { teamId: number; rank: number; wins: number; losses: number; ties: number; pointsFor: number }[];
}

/**
 * The standings, animated through the season. Each team is a persistent row
 * keyed by id; as the week steps forward the rows slide to their new rank, so
 * you watch the table shuffle out in real time. Little round icons stand in
 * for the team crests the commissioner will drop in later.
 */
export function StandingsRace({ standings, teams }: { standings: StandingWk[]; teams: RaceTeam[] }) {
  const { ref, step } = useStepOnView(standings.length, 460);
  const idx = Math.min(step, standings.length - 1);
  const shown = standings[idx];
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const ROW = 44;
  const maxPf = Math.max(1, ...shown.rows.map((r) => r.pointsFor));

  return (
    <div className="standrace" ref={ref}>
      <div className="racebars-head"><span>Through Week {shown.week}</span></div>
      <div className="standrace-track" style={{ height: teams.length * ROW }}>
        {shown.rows.map((r) => {
          const t = teamById.get(r.teamId)!;
          return (
            <div
              key={r.teamId}
              className="standrow"
              style={{ transform: `translateY(${(r.rank - 1) * ROW}px)`, ["--tc" as string]: t.color }}
            >
              <span className="standrank">{r.rank}</span>
              <span className="standicon" style={{ ["--tc" as string]: t.color }}>
                {t.iconUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={t.iconUrl} alt="" />
                ) : (
                  <span>{t.nickname.slice(0, 2).toUpperCase()}</span>
                )}
              </span>
              <span className="standname">{t.nickname}</span>
              <span className="standbar"><span style={{ width: `${(r.pointsFor / maxPf) * 100}%`, background: t.color }} /></span>
              <span className="standrec">{r.wins}&ndash;{r.losses}{r.ties ? `-${r.ties}` : ""}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * The standings as a season-long line chart, in the spirit of the classic
 * "games above .500" graph the commissioner shared: one coloured line per
 * team, Y = wins minus losses, drawn in week by week. Legend top-left.
 */
export function StandingsLine({ standings, teams }: { standings: StandingWk[]; teams: RaceTeam[] }) {
  // Start the race at week 0, where everyone sits level at .500 (0 games above).
  const zero: StandingWk = {
    week: 0,
    rows: teams.map((t) => ({ teamId: t.id, rank: 0, wins: 0, losses: 0, ties: 0, pointsFor: 0 })),
  };
  const data = [zero, ...standings];
  const n = data.length;
  // ~1 second per week: the race literally builds in front of you.
  const { ref, step } = useStepOnView(n, 1000);
  const cur = Math.min(Math.max(step, 0), n - 1); // highest week index shown so far
  const phone = usePhone();
  const W = phone ? 340 : 760;
  const H = phone ? 380 : 440;
  const padL = phone ? 26 : 40, padR = phone ? 8 : 14, padT = 16, padB = 34;
  const weeks = data.map((s) => s.week);

  // Each team's games-from-.500 (wins - losses) after each week.
  const lineOf = (teamId: number) =>
    data.map((s) => {
      const row = s.rows.find((r) => r.teamId === teamId);
      return row ? row.wins - row.losses : 0;
    });
  const all = teams.flatMap((t) => lineOf(t.id));
  const lim = Math.max(2, Math.ceil(Math.max(Math.abs(Math.min(...all)), Math.max(...all)) / 2) * 2);
  const x = (i: number) => padL + (i / Math.max(1, n - 1)) * (W - padL - padR);
  const y = (v: number) => padT + ((lim - v) / (2 * lim)) * (H - padT - padB);
  const path = (teamId: number) =>
    lineOf(teamId).slice(0, cur + 1).map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");

  const grid: number[] = [];
  for (let v = -lim; v <= lim; v += Math.max(2, Math.round(lim / 3))) grid.push(v);

  return (
    <div className="standline" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Standings over the season">
        {grid.map((v) => (
          <g key={v}>
            <line x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} stroke={v === 0 ? "rgba(255,255,255,0.28)" : "rgba(255,255,255,0.08)"} />
            <text x={padL - 6} y={y(v) + 4} textAnchor="end" fill="rgba(255,255,255,0.45)" fontSize="11">{v > 0 ? `+${v}` : v}</text>
          </g>
        ))}
        {weeks.map((w, i) => ((i % 2 === 0 && i !== n - 2) || i === n - 1) && (
          <text key={w} x={x(i)} y={H - 10} textAnchor="middle" fill={i <= cur ? "rgba(255,255,255,0.65)" : "rgba(255,255,255,0.25)"} fontSize="11">{w}</text>
        ))}
        {teams.map((t) => (
          <path key={t.id} d={path(t.id)} fill="none" stroke={t.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {(() => {
          const R = phone ? 11 : 12;
          // group heads by their current value so tied teams fan out sideways
          // instead of stacking on top of each other
          const byVal = new Map<number, number[]>();
          for (const t of teams) {
            const val = lineOf(t.id)[cur];
            (byVal.get(val) ?? byVal.set(val, []).get(val)!).push(t.id);
          }
          const idxOf = new Map<number, { i: number; k: number }>();
          for (const ids of byVal.values()) {
            ids.sort((a, b) => a - b);
            ids.forEach((id, i) => idxOf.set(id, { i, k: ids.length }));
          }
          const minX = padL + R, maxX = W - padR - R;
          // keep a clear gap between fanned faces, tightening only if a big tie
          // would otherwise run off the plot
          const gapFor = (k: number) => Math.min(2 * R + (phone ? 6 : 10), (maxX - minX) / Math.max(1, k - 1));
          return teams.map((t) => {
            const v = lineOf(t.id);
            const cy = y(v[cur]);
            const { i, k } = idxOf.get(t.id)!;
            // a tied cluster tiles away from the line end into open space: left
            // when the heads sit on the right of the plot, right when on the left.
            // Fan from the *clamped* base so every face keeps the full gap --
            // clamping the line end first would squeeze the first pair together.
            const lineEnd = x(cur);
            const dir = lineEnd > (padL + (W - padR)) / 2 ? -1 : 1;
            const base = Math.min(maxX, Math.max(minX, lineEnd));
            const cx = Math.min(maxX, Math.max(minX, base + dir * i * gapFor(k)));
            const face = ownerFace(t.id);
            if (!face) return <circle key={t.id} cx={cx} cy={cy} r="4" fill={t.color} className="standline-head" />;
            return (
              <g key={t.id} className="standline-head">
                {k > 1 && <line x1={base} y1={cy} x2={cx} y2={cy} stroke={t.color} strokeWidth="1.5" strokeOpacity="0.5" />}
                <clipPath id={`sl-clip-${t.id}`}><circle cx={cx} cy={cy} r={R} /></clipPath>
                <circle cx={cx} cy={cy} r={R + 1.5} fill="#0b0b0f" />
                <image href={face} x={cx - R} y={cy - R} width={2 * R} height={2 * R} clipPath={`url(#sl-clip-${t.id})`} preserveAspectRatio="xMidYMid slice" />
                <circle cx={cx} cy={cy} r={R} fill="none" stroke={t.color} strokeWidth="2.5" />
              </g>
            );
          });
        })()}
        <text x={padL + 4} y={padT + 2} textAnchor="start" fill="rgba(255,255,255,0.5)" fontSize="12" fontFamily="var(--font-display)" fontWeight="700">
          Week {weeks[cur]}
        </text>
      </svg>
      <div className="standline-legend">
        {[...teams]
          .sort((a, b) => lineOf(b.id)[cur] - lineOf(a.id)[cur])
          .map((t) => (
            <span key={t.id}><i style={{ background: t.color }} />{t.nickname}</span>
          ))}
      </div>
    </div>
  );
}

/**
 * Team variability: each team's weekly scores as dots on a shared scale, from
 * the wildest team at the top to the steadiest at the bottom. On reveal every
 * dot springs out from the team's own average, so a volatile team scatters all
 * over while the metronome barely twitches.
 */
export function VarianceChart({
  teams,
}: {
  teams: { teamId: number; nickname: string; color: string; weekly: number[]; mean: number; std: number }[];
}) {
  const { ref, step } = useStepOnView(1, 400);
  const open = step > 0;
  const allVals = teams.flatMap((t) => t.weekly);
  const lo = Math.min(...allVals), hi = Math.max(...allVals);
  const span = Math.max(1, hi - lo);
  const pos = (v: number) => 6 + ((v - lo) / span) * 88; // % across the row

  return (
    <div className="variance" ref={ref}>
      {teams.map((t, idx) => (
        <div className="var-row" key={t.teamId} style={{ ["--c" as string]: t.color }}>
          <span className="var-name">{t.nickname}</span>
          <div className="var-track">
            <span className="var-mean" style={{ left: `${pos(t.mean)}%` }} />
            {t.weekly.map((v, i) => (
              <span
                key={i}
                className="var-dot"
                style={{
                  left: open ? `${pos(v)}%` : `${pos(t.mean)}%`,
                  transitionDelay: `${idx * 60 + i * 30}ms`,
                }}
              />
            ))}
          </div>
          <span className="var-std">σ {t.std.toFixed(1)}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * A team's week-by-week bar chart: each bar is the team total, the coloured
 * portion at the base is the week's top scorer (name + points), the rest an
 * outline, and the whole bar is labelled with the total. Bars grow on view.
 */
export function PeakBars({
  data,
  color,
}: {
  data: { week: number; total: number; topName: string; topPoints: number }[];
  color: string;
}) {
  const { ref } = useStepOnView(1);
  const phone = usePhone();
  const W = phone ? 340 : 760, H = phone ? 280 : 330;
  const padL = phone ? 0 : 8, padR = padL, padT = 22, padB = 22;
  const n = Math.max(1, data.length);
  const maxTotal = Math.max(1, ...data.map((d) => d.total));
  const slot = (W - padL - padR) / n;
  const bw = Math.min(48, slot * 0.72);
  const chartH = H - padT - padB;
  const hOf = (v: number) => (v / maxTotal) * chartH;
  const lastName = (s: string) => {
    const parts = s.split(/\s+/);
    return parts.length > 1 ? parts.slice(1).join(" ") : s;
  };

  return (
    <div className="peakbars" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Weekly team total and top scorer">
        {data.map((d, i) => {
          const cx = padL + slot * i + slot / 2;
          const x0 = cx - bw / 2;
          const totalH = hOf(d.total);
          const topH = hOf(Math.min(d.topPoints, d.total));
          const yTotalTop = padT + (chartH - totalH);
          const yFillTop = padT + chartH - topH;
          return (
            <g key={d.week} style={{ ["--d" as string]: `${i * 45}ms` }}>
              <rect className="pb-bar pb-outline" x={x0} y={yTotalTop} width={bw} height={Math.max(0.1, totalH)} rx={4} fill="none" stroke={color} strokeOpacity={0.55} strokeWidth={1.5} />
              <rect className="pb-bar pb-fill" x={x0} y={yFillTop} width={bw} height={Math.max(0.1, topH)} rx={4} fill={color} />
              <text className="pb-total" x={cx} y={yTotalTop - 5} textAnchor="middle" fontSize="12.5" fontFamily="var(--font-display)" fontWeight="700" fill="var(--scene-ink)">{Math.round(d.total)}</text>
              {/* top scorer's points: inside the fill when it's tall enough, else just above it */}
              <text className="pb-top" x={cx} y={topH > 14 ? yFillTop + topH - 6 : yFillTop - 5} textAnchor="middle" fontSize="10.5" fontWeight="800" fill={topH > 14 ? "#0b0b0f" : color}>{Math.round(d.topPoints)}</text>
              {/* top scorer's name: always shown, rotated up through the open space above the fill */}
              <text className="pb-name" transform={`translate(${cx},${yFillTop - (topH > 14 ? 10 : 20)}) rotate(-90)`} textAnchor="start" dominantBaseline="central" fontSize="10.5" fontWeight="700" fill={color}>{lastName(d.topName)}</text>
              <text className="pb-wk" x={cx} y={H - 6} textAnchor="middle" fontSize="11" fill="rgba(255,255,255,0.5)">{d.week}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/**
 * Risk vs. reward for the weekly wager: average payout (decimal odds) across
 * the floor, win% up the wall. Favourites hug the left, longshot-chasers sit
 * out right; the sharps ride high. Each owner is a dot in their colour that
 * springs in on view.
 */
export function BetScatter({
  owners,
  xMax,
}: {
  owners: { teamId: number; nick: string; color: string; pct: number; avgDecimal: number }[];
  xMax: number;
}) {
  const { ref } = useStepOnView(1);
  const phone = usePhone();
  const W = phone ? 340 : 680, H = phone ? 380 : 430;
  const padL = phone ? 36 : 48, padR = phone ? 14 : 24, padT = 24, padB = 44;
  const x0 = 1.4, x1 = Math.max(2.6, xMax + 0.15);
  const px = (d: number) => padL + ((d - x0) / (x1 - x0)) * (W - padL - padR);
  const py = (p: number) => padT + (1 - p) * (H - padT - padB);
  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const xTicks: number[] = [];
  for (let d = 1.5; d <= x1; d += 0.5) xTicks.push(d);

  // Label placement so clustered dots (same win% / odds) don't collide:
  // for each label pick, among candidate offsets, the slot with the least
  // overlap against already-placed labels and every dot.
  type Rect = { x0: number; y0: number; x1: number; y1: number };
  const rectOf = (cx: number, cy: number, dx: number, dy: number, w: number): Rect => {
    const top = cy + dy - 11;
    return { x0: cx + dx - w / 2, x1: cx + dx + w / 2, y0: top, y1: top + 14 };
  };
  const overlapArea = (a: Rect, b: Rect) => {
    const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
    const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    return ox > 0 && oy > 0 ? ox * oy : 0;
  };
  const dots = owners.map((o) => ({ x: px(o.avgDecimal), y: py(o.pct) }));
  const dotRects = dots.map((d) => ({ x0: d.x - 8, x1: d.x + 8, y0: d.y - 8, y1: d.y + 8 }));
  const placed: Rect[] = [];
  const labelAt = owners
    .map((o, i) => ({ o, i, cx: px(o.avgDecimal), cy: py(o.pct) }))
    .sort((a, b) => a.cx - b.cx || a.cy - b.cy)
    .reduce<Record<number, { x: number; y: number }>>((acc, { o, i, cx, cy }) => {
      const w = o.nick.length * 6.6 + 6;
      const cands = [
        { dx: 0, dy: -11 }, { dx: 0, dy: 19 },
        { dx: -w * 0.5, dy: -11 }, { dx: w * 0.5, dy: -11 },
        { dx: -w * 0.5, dy: 19 }, { dx: w * 0.5, dy: 19 },
        { dx: 0, dy: -24 }, { dx: 0, dy: 32 },
        { dx: -w * 0.5, dy: -24 }, { dx: w * 0.5, dy: 32 },
      ];
      let best = cands[0];
      let bestScore = Infinity;
      for (const c of cands) {
        const rect = rectOf(cx, cy, c.dx, c.dy, w);
        let score = Math.abs(c.dy) * 0.02 + Math.abs(c.dx) * 0.01; // prefer close, above
        if (rect.x0 < 0 || rect.x1 > W) score += 1000; // never run off the plot
        for (const p of placed) score += overlapArea(p, rect);
        for (const d of dotRects) score += overlapArea(d, rect) * 0.6;
        if (score < bestScore) { bestScore = score; best = c; }
      }
      placed.push(rectOf(cx, cy, best.dx, best.dy, w));
      acc[i] = { x: cx + best.dx, y: cy + best.dy };
      return acc;
    }, {});

  return (
    <div className="betscatter" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Win rate versus average payout by owner">
        {yTicks.map((p) => (
          <g key={`y${p}`}>
            <line x1={padL} y1={py(p)} x2={W - padR} y2={py(p)} className={`bs-grid${p === 0.5 ? " bs-mid" : ""}`} />
            <text x={padL - 8} y={py(p) + 4} className="bs-axis" textAnchor="end">{Math.round(p * 100)}%</text>
          </g>
        ))}
        {xTicks.map((d) => (
          <g key={`x${d}`}>
            <line x1={px(d)} y1={padT} x2={px(d)} y2={H - padB} className="bs-grid bs-faint" />
            <text x={px(d)} y={H - padB + 20} className="bs-axis" textAnchor="middle">{d.toFixed(1)}x</text>
          </g>
        ))}
        <text x={(padL + W - padR) / 2} y={H - 6} className="bs-axislabel" textAnchor="middle">
          average payout · chalk ◄ ─ ► longshots
        </text>
        {owners.map((o, i) => (
          <g
            key={o.teamId}
            className="bs-pt"
            style={{ ["--d" as string]: `${i * 45}ms`, transformOrigin: `${px(o.avgDecimal)}px ${py(o.pct)}px` }}
          >
            <circle cx={px(o.avgDecimal)} cy={py(o.pct)} r={7} fill={o.color} />
            <text x={labelAt[i].x} y={labelAt[i].y} className="bs-label" fill={o.color} textAnchor="middle">
              {o.nick}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

/**
 * A team's season as a line graph: points for vs points against each week,
 * with the gap shaded green when they won and red when they lost. The lines
 * draw themselves in on view.
 */
export function SeasonLine({
  pointsFor,
  pointsAgainst,
  weeks,
  color,
}: {
  pointsFor: (number | null)[];
  pointsAgainst: (number | null)[];
  weeks: number[];
  color: string;
}) {
  const { ref } = useStepOnView(1);
  const phone = usePhone();
  const W = phone ? 340 : 720;
  const H = phone ? 240 : 300;
  const padX = phone ? 30 : 34;
  const padY = 26;
  const pts = pointsFor.filter((v): v is number => v != null);
  const against = pointsAgainst.filter((v): v is number => v != null);
  const all = [...pts, ...against];
  const min = Math.floor(Math.min(...all, 0) / 20) * 20;
  const max = Math.ceil(Math.max(...all, 1) / 20) * 20;
  const n = weeks.length;
  const x = (i: number) => padX + (i / Math.max(1, n - 1)) * (W - padX * 2);
  const y = (v: number) => H - padY - ((v - min) / Math.max(1, max - min)) * (H - padY * 2);

  const line = (arr: (number | null)[]) =>
    arr
      .map((v, i) => (v == null ? null : `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`))
      .filter(Boolean)
      .join(" ");

  // Win/loss area bands between the two lines, per week segment.
  const bands = weeks.map((w, i) => {
    if (i === n - 1) return null;
    const f0 = pointsFor[i], a0 = pointsAgainst[i], f1 = pointsFor[i + 1], a1 = pointsAgainst[i + 1];
    if (f0 == null || a0 == null || f1 == null || a1 == null) return null;
    const won = f0 >= a0;
    const d = `M${x(i)},${y(f0)} L${x(i + 1)},${y(f1)} L${x(i + 1)},${y(a1)} L${x(i)},${y(a0)} Z`;
    return <path key={w} d={d} fill={won ? "rgba(47,196,120,0.16)" : "rgba(240,70,70,0.16)"} />;
  });

  const gridVals: number[] = [];
  for (let v = min; v <= max; v += Math.max(20, Math.round((max - min) / 4 / 20) * 20)) gridVals.push(v);

  return (
    <div className="seasonline" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Weekly points for and against">
        {gridVals.map((v) => (
          <g key={v}>
            <line x1={padX} x2={W - padX} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,0.08)" />
            <text x={6} y={y(v) + 4} fill="rgba(255,255,255,0.45)" fontSize="12">{v}</text>
          </g>
        ))}
        {bands}
        <path className="draw" d={line(pointsAgainst)} fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="2.5" strokeDasharray="5 5" />
        <path className="draw" d={line(pointsFor)} fill="none" stroke={color} strokeWidth="3.5" />
        {pointsFor.map((v, i) => (v == null ? null : <circle key={i} cx={x(i)} cy={y(v)} r="3.5" fill={color} />))}
        {weeks.map((w, i) => (
          <text key={w} x={x(i)} y={H - 6} textAnchor="middle" fill="rgba(255,255,255,0.4)" fontSize="11">{w}</text>
        ))}
      </svg>
      <div className="seasonline-legend">
        <span><i style={{ background: color }} /> Points for</span>
        <span><i className="dash" /> Points against</span>
        <span><i style={{ background: "rgba(47,196,120,0.5)" }} /> Won</span>
        <span><i style={{ background: "rgba(240,70,70,0.5)" }} /> Lost</span>
      </div>
    </div>
  );
}

/** A number that counts up from 0 when it scrolls into view. */
export function CountUp({ value, decimals = 0 }: { value: number; decimals?: number }) {
  const spanRef = useRef<HTMLSpanElement>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    const el = spanRef.current;
    if (!el) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      if (reduce) return setN(value);
      const dur = 900;
      const start = performance.now();
      const tick = (t: number) => {
        const p = Math.min(1, (t - start) / dur);
        setN(value * (1 - Math.pow(1 - p, 3)));
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, { threshold: 0.5 });
    io.observe(el);
    return () => io.disconnect();
  }, [value]);
  return <span ref={spanRef}>{n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}</span>;
}
