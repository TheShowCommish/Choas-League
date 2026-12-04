/**
 * Season "Wrapped" -- the Spotify-Wrapped-style recap engine.
 *
 * Pure and database-free, like weekly-awards.ts: the server loader hands
 * it plain rows (scores, picks, trades, rosters) and it returns the
 * league-wide recap and every team's own recap. Keeping it pure means the
 * unit test derives the exact same superlatives the page renders, and the
 * loader stays a thin read.
 *
 * Relative imports with the explicit `.ts` the test runner wants: this is
 * exercised under `node --test`, which resolves neither the "@/" alias nor
 * a missing extension -- the same rule trade-impact.ts follows. The lineup
 * fill it reuses for the trade counterfactual is the very one the rest of
 * the app starts lineups with, so "what they would have scored" is the
 * lineup the app itself would have fielded.
 */
import { expandSlots } from "../roster-slots.ts";
import { autoFill } from "../lineup.ts";

// ---------------------------------------------------------------------------
// Input shapes -- what the loader reads out of the database.
// ---------------------------------------------------------------------------

export interface WrappedPlayer {
  fullName: string;
  position: string | null;
  teamAbbr: string | null;
}

export interface WrappedTeam {
  id: string;
  name: string;
  abbreviation: string;
  color: string;
  secondaryColor: string;
  logoUrl: string | null;
  managerName: string | null;
}

export interface WrappedSlot {
  slot_key: string;
  label: string;
  count: number;
  is_starter: boolean;
  eligible_positions: string[];
}

export interface WrappedPick {
  pickNumber: number;
  round: number;
  teamId: string;
  playerId: string | null;
}

export interface WrappedMatchup {
  week: number;
  weekCount: number;
  bracket: "winners" | "losers";
  homeTeamId: string;
  homeScore: number;
  awayTeamId: string | null;
  awayScore: number;
  status: "scheduled" | "in_progress" | "final";
}

export interface WrappedTxn {
  type: string;
  teamId: string | null;
  playerId: string | null;
  week: number;
  bidAmount: number | null;
  /** ISO timestamp -- trade legs sharing one are one trade. */
  createdAt: string;
}

export interface WrappedInput {
  league: {
    id: string;
    name: string;
    season: number;
    currentWeek: number;
    regularSeasonWeeks: number;
  };
  teams: WrappedTeam[];
  rosterSlots: WrappedSlot[];
  /** player id -> identity. */
  players: Record<string, WrappedPlayer>;
  draftPicks: WrappedPick[];
  /** player id -> total fantasy points over the season. */
  seasonPoints: Record<string, number>;
  /** player id -> week -> fantasy points that week. */
  weekPoints: Record<string, Record<number, number>>;
  /**
   * team id -> set of player ids that actually started for it at some
   * point, with the points those starts scored. Drives team MVP and
   * "points that counted" rather than raw roster totals.
   */
  startedPoints: Record<string, Record<string, number>>;
  /** team id -> current roster player ids (for the trade counterfactual). */
  rosters: Record<string, string[]>;
  transactions: WrappedTxn[];
  /** Every matchup, for records, scores and margins. */
  matchups: WrappedMatchup[];
}

// ---------------------------------------------------------------------------
// Output shapes.
// ---------------------------------------------------------------------------

export interface PlayerRef {
  playerId: string;
  fullName: string;
  position: string | null;
  teamAbbr: string | null;
}

export interface DraftValue extends PlayerRef {
  teamId: string;
  pickNumber: number;
  round: number;
  seasonPoints: number;
  /** Where his season points rank among all drafted players (1 = most). */
  productionRank: number;
  /** pickNumber - productionRank. Positive = out-produced his draft slot. */
  valueScore: number;
}

export interface WaiverMove extends PlayerRef {
  teamId: string;
  week: number;
  faab: number | null;
  /** Points he scored from his pickup week onward. */
  pointsSince: number;
}

/** A player in a trade, carrying how he has scored. */
export interface TradePlayerRef extends PlayerRef {
  /** Total fantasy points this season. */
  seasonPoints: number;
  /** Points scored since the trade. */
  sincePoints: number;
}

export interface TradeSide {
  teamId: string;
  received: TradePlayerRef[];
  /** Season points of the players this side received. */
  receivedSeasonPoints: number;
  /** Points those players scored since the trade. */
  receivedSincePoints: number;
  /**
   * The lineup swing the trade gave this team: the sum, over every week
   * since the deal, of (its best lineup with the players it got) minus
   * (its best lineup had the trade never happened). This is the
   * "how would they have done without it" number.
   */
  lineupSwing: number;
  /** Positions this side added, most valuable first. */
  positionsGained: string[];
}

export interface TradeRecap {
  week: number;
  sides: TradeSide[];
  /** The team that came out ahead on lineup swing, or null for a wash. */
  winnerTeamId: string | null;
  loserTeamId: string | null;
  /** How much better off the winner is, in points. Always >= 0. */
  margin: number;
  /** Weeks of scoring the verdict is based on. */
  weeksSince: number;
}

export interface TeamScore {
  teamId: string;
  week: number;
  points: number;
}

export interface MarginGame {
  winnerTeamId: string;
  loserTeamId: string;
  winnerScore: number;
  loserScore: number;
  margin: number;
  week: number;
}

export interface TeamRecap {
  team: WrappedTeam;
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
  pointsAgainst: number;
  /** 1-based rank by points scored across the league. */
  pointsRank: number;
  bestWeek: TeamScore | null;
  worstWeek: TeamScore | null;
  mvp: (PlayerRef & { points: number }) | null;
  bust: DraftValue | null;
  steal: DraftValue | null;
  draftPickCount: number;
  waiverSpend: number;
  waiverMoveCount: number;
  bestWaiver: WaiverMove | null;
  trades: TradeRecap[];
  /** A one-line character read of the team's season. */
  headline: string;
}

export interface LeagueRecap {
  league: WrappedInput["league"];
  teamCount: number;
  weeksPlayed: number;
  totalPointsScored: number;
  /** Highest single-week team score of the season. */
  topWeek: (TeamScore & { team: WrappedTeam }) | null;
  biggestBlowout: (MarginGame & { winner: WrappedTeam; loser: WrappedTeam }) | null;
  closestGame: (MarginGame & { winner: WrappedTeam; loser: WrappedTeam }) | null;
  /** Most fantasy points by any one player, league-wide. */
  mvp: (PlayerRef & { points: number; teamId: string | null }) | null;
  steal: (DraftValue & { team: WrappedTeam }) | null;
  bust: (DraftValue & { team: WrappedTeam }) | null;
  bestWaiver: (WaiverMove & { team: WrappedTeam }) | null;
  /** Every reconstructed trade, with its verdict. */
  trades: TradeRecap[];
  /** The single most lopsided trade, if any. */
  headlineTrade: TradeRecap | null;
  /** Teams ranked by points scored, most first. */
  scoringRanks: { team: WrappedTeam; pointsFor: number }[];
}

// ---------------------------------------------------------------------------
// Small shared helpers.
// ---------------------------------------------------------------------------

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function playerRef(
  input: WrappedInput,
  playerId: string,
): PlayerRef {
  const p = input.players[playerId];
  return {
    playerId,
    fullName: p?.fullName ?? "Unknown player",
    position: p?.position ?? null,
    teamAbbr: p?.teamAbbr ?? null,
  };
}

/** Points a player scored in the weeks in `weeks` (missing = 0). */
function pointsIn(
  input: WrappedInput,
  playerId: string,
  weeks: number[],
): number {
  const byWeek = input.weekPoints[playerId] ?? {};
  let total = 0;
  for (const w of weeks) total += byWeek[w] ?? 0;
  return round1(total);
}

/** The best starting lineup a set of players would post in one week. */
function bestLineupWeek(
  input: WrappedInput,
  playerIds: string[],
  week: number,
): number {
  const starterSlots = input.rosterSlots.filter((s) => s.is_starter);
  const spots = expandSlots(starterSlots);
  const roster = playerIds.map((id) => ({
    playerId: id,
    points: input.weekPoints[id]?.[week] ?? 0,
    player: { position: input.players[id]?.position ?? null },
  }));
  const placed = autoFill({}, spots, roster);
  const starterKeys = new Set(spots.map((s) => s.key));
  let total = 0;
  for (const [spotKey, id] of Object.entries(placed)) {
    if (!id || !starterKeys.has(spotKey)) continue;
    total += input.weekPoints[id]?.[week] ?? 0;
  }
  return total;
}

// ---------------------------------------------------------------------------
// Draft values.
// ---------------------------------------------------------------------------

/**
 * Every drafted player graded by how his season production stacked up
 * against where he was taken. Sorted best value (steal) first.
 */
export function draftValues(input: WrappedInput): DraftValue[] {
  const picks = input.draftPicks.filter(
    (p): p is WrappedPick & { playerId: string } => p.playerId !== null,
  );

  // Two rankings of the drafted field: the order they were taken in, and
  // the order they finished in by production. The value of a pick is how
  // far it beat its slot -- draft-order rank minus production rank -- so a
  // player taken 100th who finished 10th scores +90 whatever the gaps in
  // pick numbers are, and a tiny pool behaves the same way a full draft
  // does. Ties keep the earlier pick ahead so the ordering is stable.
  const byDraftOrder = [...picks].sort((a, b) => a.pickNumber - b.pickNumber);
  const draftOrderRank = new Map<string, number>();
  byDraftOrder.forEach((p, i) => draftOrderRank.set(p.playerId, i + 1));

  const ranked = [...picks].sort((a, b) => {
    const pa = input.seasonPoints[a.playerId] ?? 0;
    const pb = input.seasonPoints[b.playerId] ?? 0;
    return pb - pa || a.pickNumber - b.pickNumber;
  });
  const productionRank = new Map<string, number>();
  ranked.forEach((p, i) => productionRank.set(p.playerId, i + 1));

  const values = picks.map((p): DraftValue => {
    const rank = productionRank.get(p.playerId)!;
    const pts = round1(input.seasonPoints[p.playerId] ?? 0);
    return {
      ...playerRef(input, p.playerId),
      teamId: p.teamId,
      pickNumber: p.pickNumber,
      round: p.round,
      seasonPoints: pts,
      productionRank: rank,
      valueScore: draftOrderRank.get(p.playerId)! - rank,
    };
  });

  return values.sort((a, b) => b.valueScore - a.valueScore);
}

/**
 * The biggest bust: an early pick that produced like a late one. Limited
 * to the first `earlyRounds` rounds so a deep sleeper who scored nothing
 * is not called a bust -- nobody expected anything of him.
 */
function biggestBust(values: DraftValue[], earlyRounds = 8): DraftValue | null {
  const early = values.filter((v) => v.round <= earlyRounds);
  if (early.length === 0) return null;
  // Lowest value score = produced worst relative to slot.
  return early.reduce((worst, v) =>
    v.valueScore < worst.valueScore ? v : worst,
  );
}

// ---------------------------------------------------------------------------
// Waiver moves.
// ---------------------------------------------------------------------------

/** Every waiver/free-agent pickup, scored by what it returned. */
export function waiverMoves(input: WrappedInput): WaiverMove[] {
  const weeksFrom = (from: number) => {
    const out: number[] = [];
    for (let w = from; w <= input.league.currentWeek; w++) out.push(w);
    return out;
  };

  return input.transactions
    .filter(
      (t) =>
        (t.type === "waiver_add" || t.type === "add") &&
        t.teamId !== null &&
        t.playerId !== null,
    )
    .map((t): WaiverMove => ({
      ...playerRef(input, t.playerId!),
      teamId: t.teamId!,
      week: t.week,
      faab: t.bidAmount,
      pointsSince: pointsIn(input, t.playerId!, weeksFrom(t.week)),
    }))
    .sort((a, b) => b.pointsSince - a.pointsSince);
}

// ---------------------------------------------------------------------------
// Trades.
// ---------------------------------------------------------------------------

interface RawTrade {
  week: number;
  /** team id -> player ids that team received. */
  received: Map<string, string[]>;
}

/**
 * Rebuild trades from the flat `trade` transaction rows.
 *
 * The ESPN import writes one row per player moved -- team = who received
 * him -- and stamps every leg of a single deal with the same created_at.
 * Grouping on (week, created_at) puts a trade back together. In a two-team
 * deal each side "sent" exactly what the other side "received", which is
 * how the sides below recover who gave up whom without a sent-row to read.
 */
export function reconstructTrades(input: WrappedInput): RawTrade[] {
  const groups = new Map<string, WrappedTxn[]>();
  for (const t of input.transactions) {
    if (t.type !== "trade" || !t.teamId || !t.playerId) continue;
    const key = `${t.week}|${t.createdAt}`;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(t);
  }

  const trades: RawTrade[] = [];
  for (const legs of groups.values()) {
    const received = new Map<string, string[]>();
    for (const leg of legs) {
      const list = received.get(leg.teamId!) ?? [];
      list.push(leg.playerId!);
      received.set(leg.teamId!, list);
    }
    if (received.size >= 2) {
      trades.push({ week: legs[0].week, received });
    }
  }
  return trades.sort((a, b) => a.week - b.week);
}

/**
 * Grade one trade. For each team: the players it received, and the lineup
 * swing the deal produced -- its best lineup each week since the trade,
 * with what it got versus what it would have fielded had the trade never
 * happened. Winner is the bigger swing.
 */
export function gradeTrade(input: WrappedInput, raw: RawTrade): TradeRecap {
  const teamIds = [...raw.received.keys()];
  // In a two-team trade, what A received is exactly what B sent.
  const sentBy = new Map<string, string[]>();
  for (const teamId of teamIds) {
    const others = teamIds.filter((t) => t !== teamId);
    sentBy.set(
      teamId,
      others.flatMap((o) => raw.received.get(o) ?? []),
    );
  }

  // Every week from the trade's week to now: the stretch the deal has had
  // to pay off over.
  const scoringWeeks: number[] = [];
  for (let w = raw.week; w <= input.league.currentWeek; w++) {
    scoringWeeks.push(w);
  }

  const posRank = (pos: string | null) =>
    ["QB", "RB", "WR", "TE", "K", "DEF"].indexOf(pos ?? "");

  const sides: TradeSide[] = teamIds.map((teamId) => {
    const got = raw.received.get(teamId) ?? [];
    const gave = sentBy.get(teamId) ?? [];
    const rosterNow = input.rosters[teamId] ?? [];
    // Reverse the trade: hand back what was received, take back what was given.
    const gotSet = new Set(got);
    const rosterCounterfactual = [
      ...rosterNow.filter((p) => !gotSet.has(p)),
      ...gave,
    ];

    let swing = 0;
    for (const w of scoringWeeks) {
      swing +=
        bestLineupWeek(input, rosterNow, w) -
        bestLineupWeek(input, rosterCounterfactual, w);
    }

    const receivedRefs: TradePlayerRef[] = got.map((p) => ({
      ...playerRef(input, p),
      seasonPoints: round1(input.seasonPoints[p] ?? 0),
      sincePoints: pointsIn(input, p, scoringWeeks),
    }));
    const positionsGained = [...new Set(receivedRefs.map((r) => r.position ?? "?"))]
      .sort((a, b) => posRank(a) - posRank(b));

    return {
      teamId,
      received: receivedRefs,
      receivedSeasonPoints: round1(
        got.reduce((s, p) => s + (input.seasonPoints[p] ?? 0), 0),
      ),
      receivedSincePoints: got.reduce(
        (s, p) => s + pointsIn(input, p, scoringWeeks),
        0,
      ),
      lineupSwing: round1(swing),
      positionsGained,
    };
  });

  const sorted = [...sides].sort((a, b) => b.lineupSwing - a.lineupSwing);
  const top = sorted[0];
  const bottom = sorted[sorted.length - 1];
  const margin = round1(top.lineupSwing - bottom.lineupSwing);
  const decided = margin > 0.05;

  return {
    week: raw.week,
    sides,
    winnerTeamId: decided ? top.teamId : null,
    loserTeamId: decided ? bottom.teamId : null,
    margin,
    weeksSince: scoringWeeks.length,
  };
}

// ---------------------------------------------------------------------------
// Standings / scores, read off finalized single-week matchups.
// ---------------------------------------------------------------------------

interface Record_ {
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
  pointsAgainst: number;
}

function emptyRecord(): Record_ {
  return { wins: 0, losses: 0, ties: 0, pointsFor: 0, pointsAgainst: 0 };
}

function records(input: WrappedInput): Map<string, Record_> {
  const recs = new Map<string, Record_>();
  for (const t of input.teams) recs.set(t.id, emptyRecord());

  for (const m of input.matchups) {
    if (m.status !== "final" || m.weekCount !== 1 || m.bracket !== "winners") {
      continue;
    }
    const home = recs.get(m.homeTeamId);
    if (home) {
      home.pointsFor += m.homeScore;
      home.pointsAgainst += m.awayTeamId ? m.awayScore : 0;
    }
    if (!m.awayTeamId) continue; // bye
    const away = recs.get(m.awayTeamId);
    if (away) {
      away.pointsFor += m.awayScore;
      away.pointsAgainst += m.homeScore;
    }
    if (!home || !away) continue;
    if (m.homeScore > m.awayScore) {
      home.wins++;
      away.losses++;
    } else if (m.homeScore < m.awayScore) {
      away.wins++;
      home.losses++;
    } else {
      home.ties++;
      away.ties++;
    }
  }
  for (const r of recs.values()) {
    r.pointsFor = round1(r.pointsFor);
    r.pointsAgainst = round1(r.pointsAgainst);
  }
  return recs;
}

/** Every team's single-week score, from finalized regular games. */
function teamWeekScores(input: WrappedInput): TeamScore[] {
  const out: TeamScore[] = [];
  for (const m of input.matchups) {
    if (m.status !== "final" || m.weekCount !== 1 || m.bracket !== "winners") {
      continue;
    }
    out.push({ teamId: m.homeTeamId, week: m.week, points: round1(m.homeScore) });
    if (m.awayTeamId) {
      out.push({ teamId: m.awayTeamId, week: m.week, points: round1(m.awayScore) });
    }
  }
  return out;
}

function marginGames(input: WrappedInput): MarginGame[] {
  const out: MarginGame[] = [];
  for (const m of input.matchups) {
    if (
      m.status !== "final" ||
      m.weekCount !== 1 ||
      m.bracket !== "winners" ||
      !m.awayTeamId
    ) {
      continue;
    }
    const margin = Math.abs(m.homeScore - m.awayScore);
    if (margin <= 0) continue;
    const homeWon = m.homeScore > m.awayScore;
    out.push({
      winnerTeamId: homeWon ? m.homeTeamId : m.awayTeamId,
      loserTeamId: homeWon ? m.awayTeamId : m.homeTeamId,
      winnerScore: round1(Math.max(m.homeScore, m.awayScore)),
      loserScore: round1(Math.min(m.homeScore, m.awayScore)),
      margin: round1(margin),
      week: m.week,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Team recap.
// ---------------------------------------------------------------------------

function teamMvp(
  input: WrappedInput,
  teamId: string,
): (PlayerRef & { points: number }) | null {
  const started = input.startedPoints[teamId] ?? {};
  let bestId: string | null = null;
  let best = -Infinity;
  for (const [pid, pts] of Object.entries(started)) {
    if (pts > best) {
      best = pts;
      bestId = pid;
    }
  }
  if (!bestId) return null;
  return { ...playerRef(input, bestId), points: round1(best) };
}

function teamHeadline(recap: Omit<TeamRecap, "headline">): string {
  const { wins, losses, bestWeek, mvp, steal, pointsRank, team } = recap;
  if (pointsRank === 1) return `The league's heavyweight scorer.`;
  if (wins > losses && mvp) return `Rode ${mvp.fullName} to a winning record.`;
  if (steal && steal.valueScore > 60) {
    return `Won the draft late — ${steal.fullName} was a heist.`;
  }
  if (bestWeek) return `Peaked at ${bestWeek.points} in Week ${bestWeek.week}.`;
  return `${wins}–${losses}, and plenty of story left to write.`;
}

export function summarizeTeam(
  input: WrappedInput,
  teamId: string,
  shared?: {
    values?: DraftValue[];
    waivers?: WaiverMove[];
    trades?: TradeRecap[];
    recs?: Map<string, Record_>;
    weekScores?: TeamScore[];
    pointsRanks?: Map<string, number>;
  },
): TeamRecap | null {
  const team = input.teams.find((t) => t.id === teamId);
  if (!team) return null;

  const values = shared?.values ?? draftValues(input);
  const waivers = shared?.waivers ?? waiverMoves(input);
  const trades =
    shared?.trades ?? reconstructTrades(input).map((t) => gradeTrade(input, t));
  const recs = shared?.recs ?? records(input);
  const weekScores = shared?.weekScores ?? teamWeekScores(input);
  const pointsRanks = shared?.pointsRanks ?? pointsForRanks(input, recs);

  const rec = recs.get(teamId) ?? emptyRecord();
  const myWeeks = weekScores.filter((s) => s.teamId === teamId);
  const bestWeek =
    myWeeks.length > 0
      ? myWeeks.reduce((b, s) => (s.points > b.points ? s : b))
      : null;
  const worstWeek =
    myWeeks.length > 0
      ? myWeeks.reduce((w, s) => (s.points < w.points ? s : w))
      : null;

  const myValues = values.filter((v) => v.teamId === teamId);
  const steal = myValues.length > 0 ? myValues[0] : null;
  const bust = biggestBust(myValues);
  const myWaivers = waivers.filter((w) => w.teamId === teamId);
  const waiverSpend = myWaivers.reduce((s, w) => s + (w.faab ?? 0), 0);
  const bestWaiver = myWaivers.length > 0 ? myWaivers[0] : null;
  const myTrades = trades.filter((t) =>
    t.sides.some((s) => s.teamId === teamId),
  );

  const base: Omit<TeamRecap, "headline"> = {
    team,
    wins: rec.wins,
    losses: rec.losses,
    ties: rec.ties,
    pointsFor: rec.pointsFor,
    pointsAgainst: rec.pointsAgainst,
    pointsRank: pointsRanks.get(teamId) ?? input.teams.length,
    bestWeek,
    worstWeek,
    mvp: teamMvp(input, teamId),
    bust,
    steal,
    draftPickCount: input.draftPicks.filter((p) => p.teamId === teamId).length,
    waiverSpend,
    waiverMoveCount: myWaivers.length,
    bestWaiver,
    trades: myTrades,
  };

  return { ...base, headline: teamHeadline(base) };
}

function pointsForRanks(
  input: WrappedInput,
  recs: Map<string, Record_>,
): Map<string, number> {
  const ranked = [...input.teams].sort(
    (a, b) =>
      (recs.get(b.id)?.pointsFor ?? 0) - (recs.get(a.id)?.pointsFor ?? 0),
  );
  const out = new Map<string, number>();
  ranked.forEach((t, i) => out.set(t.id, i + 1));
  return out;
}

// ---------------------------------------------------------------------------
// League recap.
// ---------------------------------------------------------------------------

export function summarizeLeague(input: WrappedInput): LeagueRecap {
  const teamById = new Map(input.teams.map((t) => [t.id, t]));
  const recs = records(input);
  const weekScores = teamWeekScores(input);
  const values = draftValues(input);
  const waivers = waiverMoves(input);
  const trades = reconstructTrades(input).map((t) => gradeTrade(input, t));

  const weeksPlayed = new Set(
    input.matchups
      .filter((m) => m.status === "final" && m.weekCount === 1)
      .map((m) => m.week),
  ).size;

  const totalPointsScored = round1(
    [...recs.values()].reduce((s, r) => s + r.pointsFor, 0),
  );

  const topWeek =
    weekScores.length > 0
      ? weekScores.reduce((b, s) => (s.points > b.points ? s : b))
      : null;

  const margins = marginGames(input);
  const biggestBlowout =
    margins.length > 0
      ? margins.reduce((b, g) => (g.margin > b.margin ? g : b))
      : null;
  const closestGame =
    margins.length > 0
      ? margins.reduce((b, g) => (g.margin < b.margin ? g : b))
      : null;

  // League MVP: most fantasy points by any player who was on a roster.
  let mvp: LeagueRecap["mvp"] = null;
  {
    const ownerOf = new Map<string, string>();
    for (const [tid, ids] of Object.entries(input.rosters)) {
      for (const id of ids) ownerOf.set(id, tid);
    }
    let bestId: string | null = null;
    let best = -Infinity;
    for (const [pid, pts] of Object.entries(input.seasonPoints)) {
      if (!ownerOf.has(pid)) continue;
      if (pts > best) {
        best = pts;
        bestId = pid;
      }
    }
    if (bestId) {
      mvp = {
        ...playerRef(input, bestId),
        points: round1(best),
        teamId: ownerOf.get(bestId) ?? null,
      };
    }
  }

  const steal = values.length > 0 ? values[0] : null;
  const bust = biggestBust(values);
  const bestWaiver = waivers.length > 0 ? waivers[0] : null;

  const headlineTrade =
    trades.length > 0
      ? trades.reduce((b, t) => (t.margin > b.margin ? t : b))
      : null;

  const withTeam = <T extends { teamId: string }>(x: T | null) =>
    x && teamById.has(x.teamId)
      ? { ...x, team: teamById.get(x.teamId)! }
      : null;

  const scoringRanks = [...input.teams]
    .map((t) => ({ team: t, pointsFor: recs.get(t.id)?.pointsFor ?? 0 }))
    .sort((a, b) => b.pointsFor - a.pointsFor);

  return {
    league: input.league,
    teamCount: input.teams.length,
    weeksPlayed,
    totalPointsScored,
    topWeek:
      topWeek && teamById.has(topWeek.teamId)
        ? { ...topWeek, team: teamById.get(topWeek.teamId)! }
        : null,
    biggestBlowout:
      biggestBlowout &&
      teamById.has(biggestBlowout.winnerTeamId) &&
      teamById.has(biggestBlowout.loserTeamId)
        ? {
            ...biggestBlowout,
            winner: teamById.get(biggestBlowout.winnerTeamId)!,
            loser: teamById.get(biggestBlowout.loserTeamId)!,
          }
        : null,
    closestGame:
      closestGame &&
      teamById.has(closestGame.winnerTeamId) &&
      teamById.has(closestGame.loserTeamId)
        ? {
            ...closestGame,
            winner: teamById.get(closestGame.winnerTeamId)!,
            loser: teamById.get(closestGame.loserTeamId)!,
          }
        : null,
    mvp,
    steal: withTeam(steal),
    bust: withTeam(bust),
    bestWaiver: withTeam(bestWaiver),
    trades,
    headlineTrade,
    scoringRanks,
  };
}

/** Both recaps in one pass, reusing the shared derivations. */
export function summarizeAll(input: WrappedInput): {
  league: LeagueRecap;
  teams: TeamRecap[];
} {
  const recs = records(input);
  const weekScores = teamWeekScores(input);
  const values = draftValues(input);
  const waivers = waiverMoves(input);
  const trades = reconstructTrades(input).map((t) => gradeTrade(input, t));
  const pointsRanks = pointsForRanks(input, recs);
  const shared = { values, waivers, trades, recs, weekScores, pointsRanks };

  return {
    league: summarizeLeague(input),
    teams: input.teams
      .map((t) => summarizeTeam(input, t.id, shared))
      .filter((r): r is TeamRecap => r !== null),
  };
}
