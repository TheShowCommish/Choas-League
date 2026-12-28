import type { PlayerRef } from "@/lib/wrapped/espn/compute";
import { Headshot } from "./charts";
import { ownerFace } from "@/lib/wrapped/avatars";

/**
 * An owner's circular cut-out face (or their initials, if we have no photo).
 * The one way faces get drawn across the recap so they read as one system.
 */
export function OwnerFace({
  teamId,
  nick,
  color,
  size = 44,
  className = "",
}: {
  teamId: number;
  nick: string;
  color: string;
  size?: number;
  className?: string;
}) {
  const src = ownerFace(teamId);
  const style = { width: size, height: size, ["--tc" as string]: color } as React.CSSProperties;
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={`ownerface ${className}`} src={src} alt={nick} style={style} />;
  }
  return (
    <span className={`ownerface ownerface-txt ${className}`} style={{ ...style, background: color }}>
      {nick.slice(0, 2).toUpperCase()}
    </span>
  );
}

/**
 * Presentational pieces of the recap, shared by the league and team
 * stories. No client behaviour -- they render on the server; scenes.tsx
 * supplies the scroll/reveal/rail around them.
 */

/** A full-viewport scene with its own gradient wash. */
export function Scene({
  wash1,
  wash2,
  children,
  cue = false,
}: {
  wash1?: string;
  wash2?: string;
  children: React.ReactNode;
  cue?: boolean;
}) {
  const style = {
    ...(wash1 ? { ["--wash-1" as string]: wash1 } : {}),
    ...(wash2 ? { ["--wash-2" as string]: wash2 } : {}),
  } as React.CSSProperties;
  return (
    <section className="scene" style={style}>
      <div className="scene-body">{children}</div>
      {cue && (
        <span className="scroll-cue" aria-hidden="true">
          <svg
            width="26"
            height="26"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 5v14M19 12l-7 7-7-7" />
          </svg>
        </span>
      )}
    </section>
  );
}

/** A child that slides up as the scene arrives; `i` staggers the order. */
export function Reveal({
  i = 0,
  className,
  children,
}: {
  i?: number;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      data-reveal=""
      className={className}
      style={{ ["--i" as string]: i } as React.CSSProperties}
    >
      {children}
    </div>
  );
}

export function PosChip({ position }: { position: string | null }) {
  return <span className={`player-pos pos-${(position ?? "NA").toLowerCase()}`}>{position ?? "—"}</span>;
}

/** One player row: position badge (or headshot), name + NFL team, value. */
export function PlayerLine({
  player,
  trailing,
  sub,
  face = false,
}: {
  player: PlayerRef;
  trailing?: React.ReactNode;
  sub?: React.ReactNode;
  /** Show the player's headshot instead of just the position chip. */
  face?: boolean;
}) {
  return (
    <div className="player-line">
      {face ? (
        <Headshot playerId={player.playerId} pos={player.pos} name={player.name} size={44} />
      ) : (
        <PosChip position={player.pos} />
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold leading-tight">{player.name}</div>
        <div className="text-xs" style={{ color: "var(--scene-dim)" }}>
          {face ? (
            <>
              <span className={`pill-pos pos-${(player.pos ?? "na").toLowerCase()}`}>{player.pos}</span>{" "}
            </>
          ) : null}
          {player.proTeam ?? "FA"}
          {sub ? <> · {sub}</> : null}
        </div>
      </div>
      {trailing != null && <div className="pts text-right">{trailing}</div>}
    </div>
  );
}

/** A compact weekly bar sparkline (MVP weekly performances, etc.). */
export function WeekSpark({
  weekly,
  weeks,
  color,
  showAvg = false,
}: {
  weekly: (number | null)[];
  weeks: number[];
  color: string;
  /** Overlay a dashed line at the player's weekly average. */
  showAvg?: boolean;
}) {
  const max = Math.max(1, ...weekly.map((v) => v ?? 0));
  const played = weekly.filter((v): v is number => v != null);
  const avg = played.length ? played.reduce((a, b) => a + b, 0) / played.length : 0;
  return (
    <div className="spark" aria-hidden="true">
      {showAvg && avg > 0 && (
        <>
          <span className="spark-avg" style={{ bottom: `calc(${(avg / max) * 100}% + 1rem)` }} />
          {/* sits above the chart, so it can never cover a week's value */}
          <span className="spark-avg-tag">avg {avg.toFixed(1)}</span>
        </>
      )}
      {weeks.map((w, i) => {
        const v = weekly[i] ?? null;
        const h = v == null ? 0 : (v / max) * 100;
        return (
          <div className="spark-col" key={w} title={`Week ${w}: ${v == null ? "—" : v.toFixed(1)}`}>
            <span className="spark-val">{v == null ? "" : Math.round(v)}</span>
            <span
              className="spark-bar"
              style={{
                height: `${h}%`,
                background: v == null ? "rgba(255,255,255,0.12)" : color,
                ["--sd" as string]: `${i * 55}ms`,
              }}
            />
            <span className="spark-wk">{w}</span>
          </div>
        );
      })}
    </div>
  );
}

/** A labelled number in the glass panel style. */
export function StatBox({
  label,
  value,
  foot,
}: {
  label: string;
  value: React.ReactNode;
  foot?: React.ReactNode;
}) {
  return (
    <div className="glass p-4">
      <div className="kicker" style={{ color: "var(--scene-dim)" }}>
        {label}
      </div>
      <div className="pts mt-1 text-3xl md:text-4xl">{value}</div>
      {foot && (
        <div className="mt-0.5 text-xs" style={{ color: "var(--scene-dim)" }}>
          {foot}
        </div>
      )}
    </div>
  );
}

/** Format a points number: one decimal, trimmed. */
export function pts(n: number): string {
  return (Math.round(n * 10) / 10).toLocaleString("en-US", {
    maximumFractionDigits: 1,
  });
}
