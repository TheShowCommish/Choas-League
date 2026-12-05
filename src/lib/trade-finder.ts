/**
 * Finding trades of roughly equal value.
 *
 * Pure functions, no database: this is the one piece of trade logic
 * worth testing directly, and it needs nothing but numbers.
 *
 * The search is deliberately shallow -- one or two players coming back
 * for whatever you offered. Three-for-two packages are combinatorially
 * expensive and, in practice, nobody accepts them.
 */

export interface ValuedPlayer {
  playerId: string;
  fullName: string;
  position: string | null;
  teamAbbr: string | null;
  ownerTeamId: string;
  onBlock: boolean;
  games: number;
  avgPoints: number;
  value: number;
}

export interface TradeSuggestion {
  /** The other side of the deal. */
  teamId: string;
  receive: ValuedPlayer[];
  give: ValuedPlayer[];
  giveValue: number;
  receiveValue: number;
  /** receive - give. Positive means the deal favours you. */
  difference: number;
  /**
   * How lopsided, as a share of the larger side. 0 is a dead heat, 1
   * would be getting something for nothing.
   */
  imbalance: number;
}

/** Sum of a side's value, rounded so the UI never shows 12.300000000001. */
function sum(players: ValuedPlayer[]): number {
  return Math.round(players.reduce((n, p) => n + p.value, 0) * 10) / 10;
}

/**
 * Roughly how many of each position a team starts in a standard lineup,
 * flex share folded in. Times the number of teams, this is how many of
 * a position the league starts in a week -- the line past which a
 * player's production is mostly sitting on a bench.
 */
const STARTERS_PER_TEAM: Record<string, number> = {
  QB: 1,
  RB: 2.5,
  WR: 3,
  TE: 1.2,
  K: 1,
  DEF: 1,
};

/** Fold a raw position string into one of the buckets above. */
function depthBucket(position: string | null): string {
  const p = (position ?? "").toUpperCase();
  if (p.startsWith("QB")) return "QB";
  if (p.startsWith("RB") || p.startsWith("FB")) return "RB";
  if (p.startsWith("WR")) return "WR";
  if (p.startsWith("TE")) return "TE";
  if (p.startsWith("K") || p.startsWith("PK")) return "K";
  if (p.startsWith("DEF") || p.startsWith("DST") || p.startsWith("D/ST"))
    return "DEF";
  return p;
}

/**
 * How much of a player's value is "starter value" rather than bench
 * depth, 0.35..1 per player.
 *
 * The raw value model -- points so far times the weeks left -- treats a
 * man's hundredth point the same whether it started or sat, so a deep
 * bench looks as tradeable as a thin one. This is the correction: rank
 * every player at his position by value, and anyone past the league's
 * weekly starter count for that position is depth. Depth still counts --
 * a bye or an injury presses it into the lineup -- just less, decaying
 * 15% a place down to a third of face value.
 */
export function depthWeights(
  values: ValuedPlayer[],
  teamCount: number,
): Map<string, number> {
  const byPos = new Map<string, ValuedPlayer[]>();
  for (const v of values) {
    const key = depthBucket(v.position);
    const list = byPos.get(key) ?? [];
    list.push(v);
    byPos.set(key, list);
  }

  const teams = Math.max(1, teamCount);
  const weights = new Map<string, number>();
  for (const [pos, list] of byPos) {
    const perTeam = STARTERS_PER_TEAM[pos];
    const sorted = [...list].sort((a, b) => b.value - a.value);
    // A position we don't model (no entry) is left at full value.
    const capacity = perTeam ? Math.round(perTeam * teams) : sorted.length;
    sorted.forEach((v, i) => {
      const rank = i + 1;
      const weight =
        rank <= capacity ? 1 : Math.max(0.35, Math.pow(0.85, rank - capacity));
      weights.set(v.playerId, weight);
    });
  }
  return weights;
}

/**
 * The same players with their value discounted for bench depth, so the
 * finder's sums and suggestions weigh a starter above a backup. Every
 * other field is untouched.
 */
export function adjustValuesForDepth(
  values: ValuedPlayer[],
  teamCount: number,
): ValuedPlayer[] {
  const weights = depthWeights(values, teamCount);
  return values.map((v) => ({
    ...v,
    value: Math.round(v.value * (weights.get(v.playerId) ?? 1) * 10) / 10,
  }));
}

export function imbalanceOf(giveValue: number, receiveValue: number): number {
  const larger = Math.max(giveValue, receiveValue);
  if (larger === 0) return 0;
  return Math.abs(receiveValue - giveValue) / larger;
}

/**
 * Every package worth at least as much as `tolerance` allows.
 *
 * `tolerance` is 0..1: the largest imbalance to accept, as a share of
 * the bigger side. 0.1 means "within 10% either way".
 */
export function findTrades(
  give: ValuedPlayer[],
  candidates: ValuedPlayer[],
  {
    tolerance = 0.15,
    maxIncoming = 2,
    limit = 40,
    blockOnly = false,
  }: {
    tolerance?: number;
    maxIncoming?: number;
    limit?: number;
    blockOnly?: boolean;
  } = {},
): TradeSuggestion[] {
  if (give.length === 0) return [];

  const giveValue = sum(give);
  const giving = new Set(give.map((p) => p.playerId));

  const pool = candidates.filter(
    (p) => !giving.has(p.playerId) && (!blockOnly || p.onBlock),
  );

  // Grouped by team: a trade is with one manager, so a package can never
  // mix two teams' players.
  const byTeam = new Map<string, ValuedPlayer[]>();
  for (const player of pool) {
    const list = byTeam.get(player.ownerTeamId) ?? [];
    list.push(player);
    byTeam.set(player.ownerTeamId, list);
  }

  const out: TradeSuggestion[] = [];

  for (const [teamId, players] of byTeam) {
    const sorted = [...players].sort((a, b) => b.value - a.value);

    const consider = (receive: ValuedPlayer[]) => {
      const receiveValue = sum(receive);
      const imbalance = imbalanceOf(giveValue, receiveValue);
      if (imbalance > tolerance) return;

      out.push({
        teamId,
        receive,
        give,
        giveValue,
        receiveValue,
        difference: Math.round((receiveValue - giveValue) * 10) / 10,
        imbalance,
      });
    };

    for (let i = 0; i < sorted.length; i++) {
      consider([sorted[i]]);

      if (maxIncoming < 2) continue;
      for (let j = i + 1; j < sorted.length; j++) {
        // Sorted descending, so once a pair is too rich every later
        // pair with the same i is too, and we can stop early.
        if (sum([sorted[i], sorted[j]]) > giveValue * (1 + tolerance)) continue;
        consider([sorted[i], sorted[j]]);
      }
    }
  }

  // Fairest first, then the ones that favour you.
  out.sort(
    (a, b) => a.imbalance - b.imbalance || b.difference - a.difference,
  );

  return out.slice(0, limit);
}
