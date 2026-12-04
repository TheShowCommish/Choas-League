/**
 * Where a roster is thin and where it is stacked.
 *
 * A trade is easiest to start when you can name what each side is short
 * of, so this reduces a league's rosters to one honest sentence per
 * team: light on the positions it holds fewer of than the league
 * typically does, deep at the ones it hoards. No value model, just
 * counts against the league average -- the same arithmetic a manager
 * does in their head, made explicit.
 *
 * Pure and database-free, so it is unit-tested directly and can run on
 * the client off the trade-value rows already in hand.
 */

import type { ValuedPlayer } from "./trade-finder";

/** The skill positions worth talking about; others (K, DEF) rarely move. */
export const NEED_POSITIONS = ["QB", "RB", "WR", "TE"] as const;
export type NeedPosition = (typeof NEED_POSITIONS)[number];

export interface PositionNeed {
  position: NeedPosition;
  count: number;
  leagueAvg: number;
  state: "light" | "deep" | "ok";
}

/** Normalise a raw position string to one of the tracked buckets. */
function bucket(position: string | null): NeedPosition | null {
  if (!position) return null;
  const p = position.toUpperCase();
  if (p.startsWith("QB")) return "QB";
  if (p.startsWith("RB")) return "RB";
  if (p.startsWith("WR")) return "WR";
  if (p.startsWith("TE")) return "TE";
  return null;
}

/**
 * Each team's count at every tracked position, with the league average
 * for context. `teamCount` is the number of teams sharing the pool, so
 * the average is per team rather than a raw total.
 */
export function teamPositionNeeds(
  teamId: string,
  values: ValuedPlayer[],
  teamCount: number,
): PositionNeed[] {
  const leagueByPos: Record<NeedPosition, number> = {
    QB: 0,
    RB: 0,
    WR: 0,
    TE: 0,
  };
  const teamByPos: Record<NeedPosition, number> = {
    QB: 0,
    RB: 0,
    WR: 0,
    TE: 0,
  };

  for (const v of values) {
    const pos = bucket(v.position);
    if (!pos) continue;
    leagueByPos[pos] += 1;
    if (v.ownerTeamId === teamId) teamByPos[pos] += 1;
  }

  const teams = Math.max(1, teamCount);
  return NEED_POSITIONS.map((position) => {
    const count = teamByPos[position];
    const leagueAvg = leagueByPos[position] / teams;
    const diff = count - leagueAvg;
    const state: PositionNeed["state"] =
      diff <= -1 ? "light" : diff >= 1 ? "deep" : "ok";
    return { position, count, leagueAvg, state };
  });
}

/** A short human line, e.g. "Light on RB · deep at WR" (or null if balanced). */
export function needsSummary(needs: PositionNeed[]): string | null {
  const light = needs.filter((n) => n.state === "light").map((n) => n.position);
  const deep = needs.filter((n) => n.state === "deep").map((n) => n.position);
  const parts: string[] = [];
  if (light.length) parts.push(`Light on ${light.join(", ")}`);
  if (deep.length) parts.push(`deep at ${deep.join(", ")}`);
  if (parts.length === 0) return null;
  // Capitalise only the first word; the rest reads as one clause.
  return parts.join(" · ");
}
