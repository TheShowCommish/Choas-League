/**
 * The frozen ESPN snapshot the public "Wrapped" recap is built from.
 *
 * Everything here comes straight off ESPN's own fantasy read API -- its
 * applied fantasy points, its weekly lineups (starters AND bench), its
 * draft, its transactions. Nothing in it is recomputed by this app. The
 * recap for "The Show" is deliberately ESPN's numbers, not ours, so what
 * the league sees matches what they lived on ESPN all year.
 *
 * `scripts/pull-espn-wrapped.ts` writes the JSON; the shapes below are the
 * contract between that script and the pure engine in `compute.ts`.
 */

/** A player's fantasy position, normalized from ESPN's defaultPositionId. */
export type Pos = "QB" | "RB" | "WR" | "TE" | "K" | "DEF" | "?";

export interface SnapPlayer {
  name: string;
  pos: Pos;
  /** NFL team abbr, for flavor. */
  proTeam: string | null;
}

export interface SnapTeam {
  id: number;
  name: string;
  abbrev: string;
  logo: string | null;
  manager: string;
  /** League nickname for the owner -- the primary label everywhere. */
  nickname: string;
  /** Optional team icon the commissioner supplies later; null for now. */
  iconUrl: string | null;
  color: string;
  secondary: string;
  /** Letter grade from the committed post-draft recap (draft day). */
  postDraftGrade?: string | null;
  /** 0-100 draft score from that same post-draft recap. */
  postDraftScore?: number | null;
}

/** One lineup spot in a week: who, in what slot, and what they scored. */
export interface SnapEntry {
  playerId: string;
  /** ESPN lineupSlotId. 20 = bench, 21 = IR; anything else started. */
  slotId: number;
  started: boolean;
  points: number;
  /**
   * ESPN's projected points for the player that week (powers hero starts).
   * Optional only so hand-built test fixtures can omit it; the pull script
   * always sets it and the engine treats a missing value as 0.
   */
  proj?: number;
}

export interface SnapTeamWeek {
  week: number;
  teamId: number;
  entries: SnapEntry[];
}

export interface SnapGame {
  week: number;
  homeId: number;
  homePts: number;
  awayId: number | null;
  awayPts: number;
  winner: "home" | "away" | "tie" | "none";
}

/** A decided playoff or consolation matchup. ESPN adds up every week it spans. */
export interface SnapPlayoffGame extends SnapGame {
  /** Weeks the matchup covered, e.g. [14, 15]. */
  weeks: number[];
  round: "Semifinal" | "Championship" | "Third place" | "Consolation";
}

export interface SnapPick {
  overall: number;
  round: number;
  roundPick: number;
  teamId: number;
  playerId: string;
  /**
   * ESPN average draft position -- the draft-day market read. Optional only
   * for hand-built fixtures; the pull script always sets it (null when ESPN
   * has no ADP, e.g. most D/ST), and the engine treats missing as null.
   */
  adp?: number | null;
  /** ESPN preseason projected season points -- the draft-day expectation. */
  projPoints?: number | null;
}

/** A starting slot in the lineup: its ESPN id, label, count and who fits. */
export interface SnapSlot {
  slotId: number;
  label: string;
  count: number;
  eligible: Pos[];
}

/**
 * A reconstructed roster move, derived by diffing consecutive weeks'
 * rosters -- the only fully-public, cookie-free way to recover ESPN's
 * add / drop / trade history. `week` is the week the player first shows
 * up on (or last shows up before leaving) his new team.
 */
export interface SnapMove {
  week: number;
  /** add = joined from free agency, drop = left to free agency, trade leg. */
  kind: "add" | "drop" | "trade";
  playerId: string;
  teamId: number;
  /** For a trade leg: the team the player came from. */
  fromTeamId?: number;
}

/** A FAAB-budget leg of a trade: budget moved from -> to. */
export interface SnapFaabMove {
  week: number;
  fromTeamId: number;
  toTeamId: number;
  /** Dollar amount, when known (from a commissioner-supplied FAAB trade). */
  amount?: number;
}

/**
 * One FAAB waiver claim ESPN processed. A claim either won (status EXECUTED)
 * or lost; a lost claim is `outbid` when another team won that same player that
 * week, which is the "tried to spend but got beat" the recap counts.
 */
export interface SnapWaiverBid {
  week: number;
  teamId: number;
  /** The player the team bid to add. */
  playerId: string;
  bid: number;
  won: boolean;
  outbid: boolean;
}

export interface ShowSnapshot {
  pulledAt: string;
  league: {
    espnId: number;
    name: string;
    season: number;
    regularSeasonWeeks: number;
    /** Last week with finalized scoring we trust for the recap. */
    completedThroughWeek: number;
    /** Last week we have any roster data for (may be the in-progress week). */
    rosterThroughWeek: number;
  };
  starterSlots: SnapSlot[];
  teams: SnapTeam[];
  players: Record<string, SnapPlayer>;
  schedule: SnapGame[];
  /** Full rosters (starters + bench) with applied points, every pulled week. */
  weeks: SnapTeamWeek[];
  draft: SnapPick[];
  /** Adds / drops / trades, reconstructed from week-to-week roster diffs. */
  moves: SnapMove[];
  /** FAAB-for-player trade legs, recovered from ESPN trade proposals. */
  faabMoves: SnapFaabMove[];
  /** Every processed FAAB waiver claim (won and lost), for the FAAB report.
   * Optional so hand-built test fixtures can omit it; engine treats missing
   * as none. */
  waiverBids?: SnapWaiverBid[];
  /** Finished games after the regular season. Only the closest calls use these. */
  playoffs?: SnapPlayoffGame[];
}
