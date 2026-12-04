import { positionLabel } from "@/lib/roster-slots";
import type { PlayerRef } from "@/lib/wrapped/compute";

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
  return <span className="player-pos">{positionLabel(position)}</span>;
}

/** One player row: position badge, name + NFL team, trailing value. */
export function PlayerLine({
  player,
  trailing,
  sub,
}: {
  player: PlayerRef;
  trailing?: React.ReactNode;
  sub?: React.ReactNode;
}) {
  return (
    <div className="player-line">
      <PosChip position={player.position} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold leading-tight">
          {player.fullName}
        </div>
        <div className="text-xs" style={{ color: "var(--scene-dim)" }}>
          {player.teamAbbr ?? "FA"}
          {sub ? <> · {sub}</> : null}
        </div>
      </div>
      {trailing != null && <div className="pts text-right">{trailing}</div>}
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
