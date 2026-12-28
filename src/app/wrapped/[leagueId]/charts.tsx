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
    let timer: ReturnType<typeof setInterval> | undefined;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        if (reduce) return setStep(max);
        let s = 0;
        timer = setInterval(() => {
          s += 1;
          setStep(s);
          if (s >= max) clearInterval(timer);
        }, ms);
      },
      { threshold: 0.2 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      clearInterval(timer);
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
}

const at = <T,>(arr: T[], i: number): T => arr[Math.min(i, arr.length - 1)];

/**
 * A bar per row with the owner's face riding the end of it.
 *  - "total": bars grow from the left; the name sits inside the bar.
 *  - "split": bars grow left (bad) or right (good) from a centre line; the
 *    text sits on the empty side.
 * With several steps it plays week by week and rows overtake each other.
 */
export function FaceBars({ rows, mode, steps, rowH = 42, face = 38, sort = true, tipRoom = 0 }: {
  rows: FaceRow[];
  mode: "total" | "split";
  /** Label for each step, e.g. "Week 3". */
  steps?: string[];
  rowH?: number;
  face?: number;
  sort?: boolean;
  /** Pixels kept free past the face for the tip text. */
  tipRoom?: number;
}) {
  const last = Math.max(1, ...rows.map((r) => r.values.length));
  const { ref, step } = useStepOnView(last, last > 1 ? 620 : 150);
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
            <span className="fb-text">
              <b>{at(r.title, i)}</b>
              {r.detail && <small style={mode === "split" ? { color: at(r.values, r.values.length - 1) < 0 ? "var(--bad)" : "var(--good)" } : undefined}>{r.detail}</small>}
            </span>
            <span className="fb-face"><OwnerFace teamId={r.teamId} nick={r.nick} color={r.color} size={face} /></span>
            {r.tip && <span className="fb-tip" style={mode === "split" ? { color: tone } : undefined}>{step === 0 ? "" : at(r.tip, i)}</span>}
          </div>
        );
      })}
    </div>
  );
}

/** ESPN headshot (or a tinted fallback for D/ST and misses). */
export function Headshot({ playerId, pos, name, size = 40 }: {
  playerId: string; pos: string | null; name: string; size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const isDst = playerId.startsWith("DST_") || pos === "DEF";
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
