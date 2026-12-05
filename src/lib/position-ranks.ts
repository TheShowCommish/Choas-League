import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * ESPN- and Sleeper-style position rank: where a player sits among
 * everyone at his position by the fantasy points he has actually scored
 * this season. ESPN calls it "PRK", Sleeper shows it as "WR8"; both rank
 * by season fantasy points under the league's own scoring, and that is
 * exactly what this reproduces.
 *
 * No new database object: the player pool RPC already scores every
 * player's season with the league's rules and returns `total_points` and
 * `pos`, and 0043 made it cheap to read the whole pool at once. We pull
 * the lot once, group by position, and number them -- the same arithmetic
 * ESPN runs, done in the one query the Players tab was already built on.
 */

export interface PositionRank {
  /** 1-based rank within the position, by season fantasy points. */
  rank: number;
  /** How many players at the position have scored at all. */
  total: number;
  /** Season fantasy points, so callers can show the figure the rank came from. */
  points: number;
  /** Short badge code: the position, with DEF written as the familiar DST. */
  code: string;
}

/** What the pool RPC gives us that this computation needs. */
interface PoolRankRow {
  player_id: string;
  pos: string | null;
  total_points: number | string | null;
}

/** DEF is stored as the nflverse code; everyone reads it as a D/ST. */
const SHORT_CODE: Record<string, string> = { DEF: "DST" };

function shortCode(pos: string): string {
  return SHORT_CODE[pos] ?? pos;
}

/**
 * Every scored player's position rank for a league's current season,
 * keyed by player id. Players who have not scored are absent -- there is
 * no rank to show for a man who has not played, and ESPN leaves them "--"
 * too.
 *
 * Best-effort: a failed or empty read yields an empty map, so a rank
 * badge that cannot be computed simply does not appear rather than
 * breaking the page it decorates.
 */
export async function fetchPositionRanks(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any, any, any>,
  leagueId: string,
): Promise<Map<string, PositionRank>> {
  const { data, error } = await supabase.rpc("league_player_pool", {
    p_league: leagueId,
    p_search: null,
    p_position: null,
    p_availability: "all",
    p_sort: "points",
    p_limit: 5000,
    p_offset: 0,
    p_team: null,
    p_dir: "desc",
  });

  if (error || !data) return new Map();

  const byPos = new Map<string, { playerId: string; points: number }[]>();
  for (const row of data as PoolRankRow[]) {
    const pos = row.pos ?? "";
    if (!pos) continue;
    const points = Number(row.total_points) || 0;
    // Unscored players are not ranked, exactly as on ESPN.
    if (points <= 0) continue;
    const list = byPos.get(pos) ?? [];
    list.push({ playerId: row.player_id, points });
    byPos.set(pos, list);
  }

  const ranks = new Map<string, PositionRank>();
  for (const [pos, list] of byPos) {
    // The pool returns a global points sort; re-sort within the position
    // so the numbering never depends on that order holding across a tie.
    list.sort((a, b) => b.points - a.points);
    const total = list.length;
    const code = shortCode(pos);
    list.forEach((entry, i) => {
      ranks.set(entry.playerId, {
        rank: i + 1,
        total,
        points: entry.points,
        code,
      });
    });
  }

  return ranks;
}
