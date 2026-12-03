import Link from "next/link";
import { ordinal } from "@/lib/defense-vs-position";
import { positionLabel } from "@/lib/roster-slots";
import {
  DIFFICULTY_CHIP,
  DIFFICULTY_WORD,
  difficultyTier,
} from "../defense/difficulty";

/**
 * One player's opponent-matchup rating (T-089): how the defense he faces
 * this week fares against his position, season to date in this league's
 * scoring. rank null means a bye, or nobody at the position has scored
 * against that defence yet.
 */
export interface StarterRating {
  playerId: string;
  playerName: string;
  /** Position code (QB, RB, ...). */
  position: string;
  /** The NFL defense he faces, abbr; null on a bye. */
  opponent: string | null;
  rank: number | null;
  teams: number | null;
}

/**
 * The matchup rating as one small chip, read like ESPN's matchup column:
 * a colour-coded difficulty word and the defense's rank against the
 * position, linking into the points-allowed drill-down. Green = a soft
 * matchup (the defence allows a lot to the position), red = a tough one.
 *
 * Lives on each lineup row rather than in a separate card, so the start
 * /sit call and the evidence for it are one list. Returns nothing on a
 * bye -- the row already says BYE -- so callers can drop it in
 * unconditionally.
 */
export function MatchupChip({
  leagueId,
  rating,
}: {
  leagueId: string;
  rating: StarterRating | undefined;
}) {
  if (!rating || rating.opponent === null) return null;

  const { opponent, rank, teams, position } = rating;
  const posLabel = positionLabel(position);

  if (rank === null || teams === null) {
    return (
      <Link
        href={`/l/${leagueId}/defense?team=${opponent}&pos=${position}`}
        className="inline-flex items-center rounded-full border border-dashed border-border px-2 py-0.5 text-[11px] font-medium text-muted hover:text-accent"
      >
        vs {opponent} · no data
      </Link>
    );
  }

  const tier = difficultyTier(rank, teams);
  return (
    <Link
      href={`/l/${leagueId}/defense?team=${opponent}&pos=${position}`}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums hover:brightness-110 ${DIFFICULTY_CHIP[tier]}`}
      aria-label={`${opponent} allows the ${ordinal(
        rank,
      )}-most to ${posLabel} of ${teams} defenses — ${DIFFICULTY_WORD[tier]} matchup`}
      title={`${DIFFICULTY_WORD[tier]} matchup — ${ordinal(
        rank,
      )} of ${teams} vs ${posLabel}`}
    >
      <span aria-hidden>{DIFFICULTY_WORD[tier]}</span>
      <span aria-hidden className="opacity-70">
        {ordinal(rank)}
      </span>
    </Link>
  );
}
