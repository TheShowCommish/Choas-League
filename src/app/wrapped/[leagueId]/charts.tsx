"use client";

import { useEffect, useRef, useState } from "react";
import { ownerFace } from "@/lib/wrapped/avatars";

/**
 * The animated graphics. No chart library: rows of owner faces moved by CSS,
 * stepped week by week. A face is always the mark, so no graph needs a legend.
 */

/** Advance 0..max once the element scrolls into view. Honors
 * prefers-reduced-motion by jumping straight to the end. */
function useStepOnView(max: number, ms: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        if (reduce) return setStep(max);
        let s = 0;
        const tick = () => {
          s += 1;
          setStep(s);
          if (s < max) timer = setTimeout(tick, ms);
        };
        // Move at once; the short wait only lets the starting frame paint.
        timer = setTimeout(tick, 50);
      },
      { threshold: 0.2 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      clearTimeout(timer);
    };
  }, [max, ms]);
  return { ref, step };
}

/** An owner's circular face, or their initials when we have no photo. */
export function OwnerFace({ teamId, nick, color, size = 44, className = "" }: {
  teamId: number; nick: string; color: string; size?: number; className?: string;
}) {
  const src = ownerFace(teamId);
  const style = { width: size, height: size, ["--tc" as string]: color } as React.CSSProperties;
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={`ownerface ${className}`} src={src} alt={nick} style={style} />;
  }
  return (
    <span className={`ownerface ownerface-txt ${className}`} role="img" aria-label={nick} style={{ ...style, background: color, fontSize: size * 0.38 }}>
      {nick.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}
    </span>
  );
}

export interface FaceRow {
  key: string | number;
  teamId: number;
  nick: string;
  color: string;
  /** Value after each step. One entry = a static chart. */
  values: number[];
  /** Bold text beside the bar, per step (falls back to the last). */
  title: string[];
  /** Small text under the title. */
  detail?: string;
  /** Text past the face, with its unit. */
  tip?: string[];
  /** Steps worth calling out: lit up on the bar and labelled once reached. */
  marks?: { step: number; label: string }[];
}

const at = <T,>(arr: T[], i: number): T => arr[Math.min(i, arr.length - 1)];

/**
 * A bar per row with the owner's face riding the end of it.
 *  - "total": bars grow from the left; the name sits inside the bar.
 *  - "split": bars grow left (bad) or right (good) from a centre line; the
 *    text sits on the empty side.
 * With several steps it plays week by week and rows overtake each other.
 */
interface FaceBarsProps {
  rows: FaceRow[];
  mode: "total" | "split";
  /** Label for each step, e.g. "Week 3". */
  steps?: string[];
  rowH?: number;
  face?: number;
  sort?: boolean;
  /** Pixels kept free past the face for the tip text. */
  tipRoom?: number;
}

/** Bars with faces. When they build up week by week, they can be replayed. */
export function FaceBars(props: FaceBarsProps) {
  const [run, setRun] = useState(0);
  if (!props.steps) return <FaceBarsPlot {...props} />;
  return (
    <>
      <FaceBarsPlot key={run} {...props} />
      <p className="race-foot is-end"><button type="button" onClick={() => setRun((r) => r + 1)}>Replay</button></p>
    </>
  );
}

function FaceBarsPlot({ rows, mode, steps, rowH = 42, face = 38, sort = true, tipRoom = 0 }: FaceBarsProps) {
  const last = Math.max(1, ...rows.map((r) => r.values.length));
  const { ref, step } = useStepOnView(last, last > 1 ? 900 : 150);
  const i = Math.max(0, step - 1);
  const value = (r: FaceRow) => (step === 0 ? 0 : at(r.values, i));
  const max = Math.max(1e-6, ...rows.flatMap((r) => (mode === "total" ? [r.values[r.values.length - 1]] : r.values.map(Math.abs))));
  const order = sort ? [...rows].sort((a, b) => value(b) - value(a)) : rows;
  const rank = new Map(order.map((r, n) => [r.key, n]));

  return (
    <div ref={ref} className={`fb fb-${mode}`} style={{ height: rows.length * rowH, ["--face" as string]: `${face}px`, ["--room" as string]: `${tipRoom}px` }}>
      {steps && <span className="fb-step">{step === 0 ? "" : at(steps, i)}</span>}
      {mode === "split" && <span className="fb-mid" />}
      {rows.map((r) => {
        const v = value(r);
        const tone = mode === "total" ? r.color : v > 0 ? "var(--good)" : v < 0 ? "var(--bad)" : "transparent";
        return (
          <div
            key={r.key}
            className={`fb-row${v < 0 ? " is-neg" : ""}`}
            style={{ height: rowH, transform: `translateY(${(rank.get(r.key) ?? 0) * rowH}px)`, ["--f" as string]: Math.abs(v) / max }}
          >
            <span className="fb-bar" style={{ background: tone }} />
            {r.marks?.filter((m) => m.step < step).map((m) => (
              <span
                key={m.step}
                className="fb-mark"
                style={{ background: r.color, ["--a" as string]: (r.values[m.step - 1] ?? 0) / max, ["--b" as string]: r.values[m.step] / max }}
              />
            ))}
            <span className="fb-text">
              <b>{at(r.title, i)}</b>
              {r.marks && r.marks.some((m) => m.step < step) && (
                <small>{r.marks.filter((m) => m.step < step).map((m) => <span key={m.step}>{m.label}</span>)}</small>
              )}
              {r.detail && <small style={mode === "split" ? { color: at(r.values, r.values.length - 1) < 0 ? "var(--bad)" : at(r.values, r.values.length - 1) > 0 ? "var(--good)" : "var(--scene-dim)" } : undefined}>{r.detail}</small>}
            </span>
            <span className="fb-face"><OwnerFace teamId={r.teamId} nick={r.nick} color={r.color} size={face} /></span>
            {r.tip && <span className="fb-tip" style={mode === "split" ? { color: tone } : undefined}>{step === 0 ? "" : at(r.tip, i)}</span>}
          </div>
        );
      })}
    </div>
  );
}

export interface RaceTeam {
  teamId: number;
  nick: string;
  color: string;
  team: string;
  /** Games over .500 after each week. */
  values: number[];
  records: string[];
}

const STEP_MS = 1700;

/**
 * Games over .500, week by week: a line per team with the owner's face at the
 * front of it. Tied teams line up side by side. Tapping a face dims the rest,
 * so one team can be followed through the whole season.
 */
export function RaceLines({ teams, weeks }: { teams: RaceTeam[]; weeks: number[] }) {
  const n = weeks.length;
  const [run, setRun] = useState(0);
  const [follow, setFollow] = useState<number | null>(null);
  return (
    <div className="race">
      <RacePlot key={run} teams={teams} weeks={weeks} n={n} follow={follow} setFollow={setFollow} />
      <p className="race-foot">
        <span>{follow == null ? "Tap a face to follow one team" : teams.find((t) => t.teamId === follow)!.team}</span>
        <button type="button" onClick={() => setRun((r) => r + 1)}>Replay</button>
      </p>
    </div>
  );
}

function RacePlot({ teams, weeks, n, follow, setFollow }: {
  teams: RaceTeam[]; weeks: number[]; n: number; follow: number | null; setFollow: (id: number | null) => void;
}) {
  const { ref, step } = useStepOnView(n, STEP_MS);
  const lim = Math.max(...teams.flatMap((t) => t.values.map(Math.abs))) + 1;
  // Everything is a percentage of the plot, so faces and lines stay together.
  const L = 13, R = 6;
  const x = (i: number) => L + (i / n) * (100 - L - R);
  const y = (v: number) => 4 + ((lim - v) / (2 * lim)) * 92;
  const now = (t: RaceTeam) => (step === 0 ? 0 : t.values[step - 1]);

  // Tied faces sit side by side, away from the nearer edge.
  const GAP = 10.6;
  const groups = new Map<number, RaceTeam[]>();
  for (const t of teams) groups.set(now(t), [...(groups.get(now(t)) ?? []), t]);
  const left = (t: RaceTeam) => {
    const g = groups.get(now(t))!;
    const dir = x(step) > 50 ? -1 : 1;
    const room = dir < 0 ? x(step) - L + 6 : 100 - R - x(step);
    return x(step) + dir * g.indexOf(t) * Math.min(GAP, room / Math.max(1, g.length - 1));
  };

  return (
    <div className="race-plot" ref={ref} style={{ ["--ms" as string]: `${STEP_MS}ms` }}>
      <b className="race-week">{step === 0 ? "Start" : `Week ${weeks[step - 1]}`}</b>
      {Array.from({ length: Math.floor(lim / 3) * 2 + 1 }, (_, i) => (i - Math.floor(lim / 3)) * 3).map((v) => (
        <span key={v} className={`race-grid${v === 0 ? " is-even" : ""}`} style={{ top: `${y(v)}%` }}>
          <small>{v > 0 ? `+${v}` : v === 0 ? ".500" : `−${-v}`}</small>
        </span>
      ))}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" style={{ clipPath: `inset(0 ${100 - x(step)}% 0 0)` }}>
        {teams.map((t, k) => (
          <polyline
            key={t.teamId}
            points={[0, ...t.values].map((v, i) => `${x(i)},${y(v) + (k - teams.length / 2) * 0.12}`).join(" ")}
            fill="none"
            stroke={t.color}
            strokeWidth={follow === t.teamId ? 5 : 3}
            strokeOpacity={follow == null ? 0.75 : follow === t.teamId ? 1 : 0.12}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      {teams.map((t) => (
        <button
          key={t.teamId}
          type="button"
          className={`race-face${follow != null && follow !== t.teamId ? " is-dim" : ""}${follow === t.teamId ? " is-on" : ""}`}
          style={{ left: `${left(t)}%`, top: `${y(now(t))}%` }}
          aria-label={`Follow ${t.team}`}
          aria-pressed={follow === t.teamId}
          onClick={() => setFollow(follow === t.teamId ? null : t.teamId)}
        >
          <OwnerFace teamId={t.teamId} nick={t.nick} color={t.color} size={38} />
          {follow === t.teamId && step > 0 && <b>{t.records[step - 1]}</b>}
        </button>
      ))}
    </div>
  );
}

export interface ProfitTeam {
  teamId: number;
  nick: string;
  color: string;
  /** Dollars up or down after each week, Week 1 first. */
  values: number[];
}

const money = (v: number) => `${v < 0 ? "−" : v > 0 ? "+" : ""}$${Math.abs(Math.round(v))}`;

/**
 * Betting profit after each week, drawn finished. Faces wait in a column on the
 * right, best at the top, each tied to the end of its line. Tapping one dims
 * the rest.
 */
export function ProfitLines({ teams }: { teams: ProfitTeam[] }) {
  const [follow, setFollow] = useState<number | null>(null);
  const n = teams[0].values.length;
  const all = teams.flatMap((t) => t.values);
  const hi = Math.max(0, ...all) + 4, lo = Math.min(0, ...all) - 4;
  const L = 12, END = 70, FACE = 80;
  const x = (i: number) => L + (i / (n - 1)) * (END - L);
  const y = (v: number) => 3 + ((hi - v) / (hi - lo)) * 94;
  const last = (t: ProfitTeam) => t.values[n - 1];

  // Spread the faces just enough that none overlap, staying inside the plot.
  const GAP = 8.3;
  const rows = [...teams].sort((a, b) => last(b) - last(a));
  const spots = rows.map((t) => y(last(t)));
  for (let i = 0; i < spots.length; i++) spots[i] = Math.max(spots[i], i ? spots[i - 1] + GAP : 4);
  for (let i = spots.length - 1; i >= 0; i--) spots[i] = Math.min(spots[i], i === spots.length - 1 ? 96 : spots[i + 1] - GAP);

  const grid = Array.from({ length: Math.floor(hi / 20) - Math.ceil(lo / 20) + 1 }, (_, i) => (Math.ceil(lo / 20) + i) * 20);
  const dim = (t: ProfitTeam) => follow != null && follow !== t.teamId;
  return (
    <div className="race">
      <div className="race-plot pl-plot">
        {grid.map((v) => (
          <span key={v} className={`race-grid${v === 0 ? " is-even" : ""}`} style={{ top: `${y(v)}%` }}><small>{money(v)}</small></span>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {rows.map((t, i) => (
            <g key={t.teamId} fill="none" stroke={t.color} strokeOpacity={dim(t) ? 0.12 : follow === t.teamId ? 1 : 0.8} strokeLinejoin="round">
              <polyline points={t.values.map((v, w) => `${x(w)},${y(v)}`).join(" ")} strokeWidth={follow === t.teamId ? 5 : 3} vectorEffect="non-scaling-stroke" />
              <line x1={END} y1={y(last(t))} x2={FACE} y2={spots[i]} strokeWidth={1.5} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
            </g>
          ))}
        </svg>
        {rows.map((t, i) => (
          <button
            key={t.teamId}
            type="button"
            className={`pl-face${dim(t) ? " is-dim" : ""}`}
            style={{ left: `${FACE}%`, top: `${spots[i]}%` }}
            aria-label={`Follow ${t.nick}, ${money(last(t))}`}
            aria-pressed={follow === t.teamId}
            onClick={() => setFollow(follow === t.teamId ? null : t.teamId)}
          >
            <OwnerFace teamId={t.teamId} nick={t.nick} color={t.color} size={36} />
            <b className={last(t) < 0 ? "bad" : "good"}>{money(last(t))}</b>
          </button>
        ))}
      </div>
      <p className="pl-weeks" style={{ marginLeft: `${L}%`, width: `${END - L}%` }}><span>Week 1</span><span>Week {n}</span></p>
      <p className="race-foot"><span>{follow == null ? "Tap a face to follow one manager" : teams.find((t) => t.teamId === follow)!.nick}</span></p>
    </div>
  );
}

/** One manager's betting profit by week: green above $0, red below. */
export function ProfitShape({ values }: { values: number[] }) {
  const hi = Math.max(0, ...values), lo = Math.min(0, ...values);
  const y = (v: number) => 5 + ((hi - v) / Math.max(1, hi - lo)) * 90;
  const zero = y(0);
  const line = values.map((v, i) => `${(i / (values.length - 1)) * 100},${y(v)}`).join(" ");
  return (
    <div className="shape" role="img" aria-label={`Betting profit by week, ending at ${money(values[values.length - 1])}`}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="shape-tone" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100">
            <stop offset={`${zero}%`} style={{ stopColor: "var(--good)" }} />
            <stop offset={`${zero}%`} style={{ stopColor: "var(--bad)" }} />
          </linearGradient>
        </defs>
        <polygon points={`0,${zero} ${line} 100,${zero}`} fill="url(#shape-tone)" fillOpacity={0.22} />
        <line x1="0" x2="100" y1={zero} y2={zero} stroke="rgba(255,255,255,0.4)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <polyline points={line} fill="none" stroke="url(#shape-tone)" strokeWidth={3} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <small style={{ top: `${zero}%` }}>$0</small>
    </div>
  );
}

/** Win rate up the side, average odds along the bottom, faces as the dots. */
export function RiskPlot({ owners }: {
  owners: { teamId: number; nick: string; color: string; pct: number; decimal: number }[];
}) {
  const ds = owners.map((o) => o.decimal);
  const lo = Math.min(...ds) - 0.06, hi = Math.max(...ds) + 0.06;
  const top = Math.ceil(Math.max(...owners.map((o) => o.pct)) * 10) / 10 + 0.05;
  const low = Math.floor(Math.min(...owners.map((o) => o.pct)) * 10) / 10 - 0.05;
  const x = (d: number) => 15 + ((d - lo) / (hi - lo)) * 78;
  const y = (p: number) => 4 + ((top - p) / (top - low)) * 88;
  // Push overlapping faces apart until every one can be seen.
  const spots = owners.map((o) => ({ o, x: x(o.decimal), y: y(o.pct) }));
  for (let pass = 0; pass < 200; pass++) for (const a of spots) for (const b of spots) {
    if (a === b) continue;
    const dx = b.x - a.x || 0.01, dy = (b.y - a.y) * 1.2;
    const d = Math.hypot(dx, dy);
    if (d >= 13.5) continue;
    const push = (13.5 - d) / 4;
    a.x -= (dx / d) * push; b.x += (dx / d) * push;
    a.y -= (dy / d) * push; b.y += (dy / d) * push;
  }
  const ticks: [number, string][] = [[1.6667, "−150"], [1.8333, "−120"], [2, "+100"], [2.2, "+120"], [2.4, "+140"], [2.6, "+160"]];
  return (
    <div className="risk">
      {[0.2, 0.4, 0.5, 0.6, 0.8].filter((p) => p > low && p < top).map((p) => (
        <span key={p} className={`risk-h${p === 0.5 ? " is-even" : ""}`} style={{ top: `${y(p)}%` }}><small>{Math.round(p * 100)}%</small></span>
      ))}
      {ticks.filter(([d]) => d > lo && d < hi).map(([d, label]) => (
        <span key={label} className="risk-v" style={{ left: `${x(d)}%` }}><small>{label}</small></span>
      ))}
      {spots.map(({ o, x: left, y: up }) => (
        <span key={o.teamId} className="risk-face" style={{ left: `${Math.min(94, Math.max(16, left))}%`, top: `${Math.min(92, Math.max(5, up))}%` }}>
          <OwnerFace teamId={o.teamId} nick={o.nick} color={o.color} size={46} />
        </span>
      ))}
    </div>
  );
}

/** ESPN headshot (or a tinted fallback for D/ST and misses). */
export function Headshot({ playerId, pos, name, size = 40 }: {
  playerId: string; pos: string | null; name: string; size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const isDst = playerId.startsWith("DST_") || pos === "DEF";
  if (isDst && !failed && playerId.startsWith("DST_")) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        className="headshot is-logo"
        src={`https://a.espncdn.com/i/teamlogos/nfl/500/${encodeURIComponent(playerId.slice(4).toLowerCase())}.png`}
        referrerPolicy="no-referrer"
        alt={name}
        style={{ width: size, height: size, padding: size * 0.12 }}
        onError={() => setFailed(true)}
      />
    );
  }
  if (isDst || failed) {
    return (
      <span className="headshot headshot-fallback" role="img" aria-label={name} style={{ width: size, height: size, fontSize: size * 0.3 }}>
        {isDst ? "DEF" : pos ?? "?"}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="headshot"
      src={`https://a.espncdn.com/i/headshots/nfl/players/full/${encodeURIComponent(playerId)}.png`}
      referrerPolicy="no-referrer"
      alt={name}
      style={{ width: size, height: size }}
      onError={() => setFailed(true)}
    />
  );
}
