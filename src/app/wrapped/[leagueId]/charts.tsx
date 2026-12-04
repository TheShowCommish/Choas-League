"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The animated graphics for the recap. Client islands, no chart library --
 * just SVG and CSS driven by a tiny "reveal when scrolled into view, then
 * step through the weeks" hook, so the story literally builds week by week.
 */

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
  manager: string;
  color: string;
  weekly: (number | null)[];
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
}: {
  series: BarSeries[];
  weeks: number[];
  accent: string;
}) {
  const { ref, step } = useStepOnView(weeks.length);
  const shown = Math.max(step, 0);

  const cume = (s: BarSeries) =>
    s.weekly.slice(0, shown).reduce<number>((a, b) => a + (b ?? 0), 0);

  const maxTotal =
    Math.max(1, ...series.map((s) => s.weekly.reduce<number>((a, b) => a + (b ?? 0), 0))) * 1.02;

  const ordered = [...series].sort((a, b) => cume(b) - cume(a));

  return (
    <div className="racebars" ref={ref}>
      <div className="racebars-head">
        <span>{shown === 0 ? "Kickoff" : shown >= weeks.length ? "Full season" : `Through Week ${weeks[shown - 1]}`}</span>
      </div>
      <div className="racebars-track">
        {ordered.map((s) => {
          const total = cume(s);
          return (
            <div className="racecol" key={s.id} title={`${s.name} — ${s.manager}`}>
              <div className="racecol-total" style={{ color: accent }}>
                {total > 0 ? Math.round(total) : ""}
              </div>
              <div className="racecol-bar">
                {weeks.map((w, i) => {
                  const v = s.weekly[i] ?? 0;
                  const revealed = i < shown;
                  const h = revealed ? (v / maxTotal) * 100 : 0;
                  return (
                    <div
                      key={w}
                      className="raceseg"
                      style={{
                        height: `${h}%`,
                        background: s.color,
                        opacity: revealed ? 0.45 + 0.55 * (i / Math.max(1, weeks.length - 1)) : 0,
                      }}
                      title={`Week ${w}: ${v.toFixed(1)}`}
                    />
                  );
                })}
              </div>
              <div className="racecol-label">{s.abbrev}</div>
            </div>
          );
        })}
      </div>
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
  const W = 720;
  const H = 300;
  const padX = 34;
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
