/**
 * Defense-vs-position, as pure functions (T-089).
 *
 * "Points allowed" is the fantasy mirror of a real defense's numbers: for
 * one NFL team and one position, how much every player of that position
 * scored against it, in this league's own scoring. A zero week is dropped
 * -- a quarterback who did not play, or a defense that shut a man out, is
 * not a data point about the matchup, and ESPN leaves them off too.
 *
 * No I/O here: the server module joins player_week_scores (league points)
 * to player_game_stats (the opponent a man actually faced that week) and
 * hands the flattened rows in, so these are unit-tested directly
 * (scripts/defense-vs-position.test.ts). Relative import for the same
 * reason the other pure helpers use one -- the tests run straight through
 * node, which resolves neither the "@/" alias nor a missing extension.
 */

/**
 * One scored player-week against a given NFL defense: a player of some
 * position, the team he faced, the week, and what he scored in this
 * league. The raw grain everything below is built from.
 */
export interface FacingRow {
  playerId: string;
  playerName: string;
  headshotUrl: string | null;
  /** The NFL team whose defense he faced that week. */
  opponent: string;
  week: number;
  points: number;
}

/** One line of the points-allowed drill-down: a player, a week, a score. */
export interface PointsAllowedRow {
  playerId: string;
  playerName: string;
  headshotUrl: string | null;
  week: number;
  points: number;
}

/** How one NFL defense fares against a position, and where it ranks. */
export interface DefenseRank {
  /** The NFL team whose defense this is. */
  team: string;
  /** Fantasy points it has allowed the position all season (zeros aside). */
  total: number;
  /** Per-game average over the weeks it allowed a score. */
  avg: number;
  /** How many scoring games make up the total. */
  games: number;
  /** 1 = allows the most per game to this position (the softest matchup). */
  rank: number;
  /** Teams ranked -- the denominator, "Nth of this many". */
  teams: number;
}

/** A week only counts as "allowed" when the man actually scored. */
function scored(row: FacingRow): boolean {
  return row.points > 0;
}

/**
 * Every player of the position who scored against `team`, newest week
 * first (and the bigger score first within a week). Zeros are dropped --
 * the caller has already scoped the rows to one position and season.
 */
export function pointsAllowed(
  rows: FacingRow[],
  team: string,
): PointsAllowedRow[] {
  return rows
    .filter((row) => row.opponent === team && scored(row))
    .map((row) => ({
      playerId: row.playerId,
      playerName: row.playerName,
      headshotUrl: row.headshotUrl,
      week: row.week,
      points: row.points,
    }))
    .sort((a, b) => b.week - a.week || b.points - a.points);
}

/**
 * Ranks every defense in the rows by how much it allows the position *per
 * game*, most first, so rank 1 is the softest matchup. Per-game average
 * rather than season total is deliberate: defenses play an uneven number
 * of scoring games here (a week where the man they faced was benched or
 * hurt adds a second, low line), and a raw total rewards a defense simply
 * for having faced more bodies. Average is also how ESPN and the other
 * platforms state "points allowed to the position". Ties break by total,
 * then games, then team, so the ranking is stable -- no two teams share a
 * rank.
 */
export function rankDefenses(rows: FacingRow[]): DefenseRank[] {
  const byTeam = new Map<string, { total: number; games: number }>();

  for (const row of rows) {
    if (!scored(row)) continue;
    const agg = byTeam.get(row.opponent) ?? { total: 0, games: 0 };
    agg.total += row.points;
    agg.games += 1;
    byTeam.set(row.opponent, agg);
  }

  const teams = byTeam.size;

  return [...byTeam.entries()]
    .map(([team, { total, games }]) => ({
      team,
      total: round2(total),
      avg: games ? round2(total / games) : 0,
      games,
    }))
    .sort(
      (a, b) =>
        b.avg - a.avg ||
        b.total - a.total ||
        b.games - a.games ||
        a.team.localeCompare(b.team),
    )
    .map((entry, index) => ({ ...entry, rank: index + 1, teams }));
}

/** The one team's rank, or null when it has faced nobody at the position. */
export function defenseRank(
  rows: FacingRow[],
  team: string,
): DefenseRank | null {
  return rankDefenses(rows).find((entry) => entry.team === team) ?? null;
}

/**
 * The box score of one player-week, for the performance pivot. Which raw
 * stats `opportunities` and `yards` carry depends on the position: for a
 * receiver they are targets and receiving yards, for a back they are
 * carries and rushing yards. The server picks the right pair so these
 * two fields mean one thing per table.
 */
export interface PivotStatLine {
  playerId: string;
  playerName: string;
  headshotUrl: string | null;
  points: number;
  /** Targets (WR/TE) or carries (RB). */
  opportunities: number;
  /** Receiving yards (WR/TE) or rushing yards (RB). */
  yards: number;
  /** Every touchdown he scored that week, any method. */
  tds: number;
}

/** A {@link PivotStatLine} that still knows the week and defense it came from. */
export interface PivotFacing extends PivotStatLine {
  /** The NFL team whose defense he faced that week. */
  opponent: string;
  /** His own NFL team that week (trade-correct: from the game's stat row). */
  team: string;
  week: number;
}

/**
 * One week of the performance pivot: the defense faced exactly one offense
 * that week, so every player here is from the same team, ranked by what
 * they scored. `starters` are the named columns (WR1, WR2, ...), `overflow`
 * is everyone past the depth the position shows (the "WR5+" bucket).
 */
export interface PivotWeek {
  week: number;
  /** The offense that faced this defense in this week. */
  team: string;
  starters: PivotStatLine[];
  overflow: PivotStatLine[];
  /** How many named columns precede the overflow bucket. */
  depth: number;
}

/**
 * How many players a position is shown deep before the rest collapse into
 * one overflow column. A team rarely starts more than four backs or
 * receivers worth naming; tight end is a one- or two-man room, so it stops
 * at two. Quarterback, kicker and defense are one body a week and never
 * reach this -- the page does not pivot them at all.
 */
export function pivotDepth(pos: string): number {
  return pos === "TE" ? 2 : 4;
}

/** Positions shown as a weekly performance pivot rather than a flat list. */
export function isPivotPosition(pos: string): boolean {
  return pos === "WR" || pos === "RB" || pos === "TE";
}

/**
 * The weekly performance pivot for one defense: a row per week it played,
 * newest first, each the offense's players at the position ranked by the
 * fantasy points they put up -- WR1 is simply whoever scored most that
 * week, not a depth-chart rank. Everyone who recorded a snap's worth of
 * the stat is kept, scoreless included, so the full room is visible; the
 * ordering is what carries "who hurt them".
 */
export function buildDefensePivot(
  rows: PivotFacing[],
  team: string,
  pos: string,
): PivotWeek[] {
  const depth = pivotDepth(pos);
  const byWeek = new Map<number, PivotFacing[]>();
  for (const row of rows) {
    if (row.opponent !== team) continue;
    const list = byWeek.get(row.week) ?? [];
    list.push(row);
    byWeek.set(row.week, list);
  }

  const line = (row: PivotFacing): PivotStatLine => ({
    playerId: row.playerId,
    playerName: row.playerName,
    headshotUrl: row.headshotUrl,
    points: row.points,
    opportunities: row.opportunities,
    yards: row.yards,
    tds: row.tds,
  });

  const weeks: PivotWeek[] = [];
  for (const [week, list] of byWeek) {
    const sorted = [...list].sort(
      (a, b) => b.points - a.points || b.yards - a.yards || b.opportunities - a.opportunities,
    );
    weeks.push({
      week,
      // All these players faced the same defense in the same week, so they
      // share a team; the first is as good as any.
      team: sorted[0]?.team ?? "",
      starters: sorted.slice(0, depth).map(line),
      overflow: sorted.slice(depth).map(line),
      depth,
    });
  }

  return weeks.sort((a, b) => b.week - a.week);
}

/** 1st, 2nd, 3rd, 4th -- including the 11th-to-13th exceptions. */
export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

/** Points carry two decimals everywhere the app shows a fantasy score. */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
