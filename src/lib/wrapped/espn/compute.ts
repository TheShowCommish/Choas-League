/**
 * The Wrapped engine for "The Show", run over the frozen ESPN snapshot.
 *
 * Pure and dependency-free (types only), so the unit test derives the very
 * numbers the page renders. Everything here is ESPN's own scoring -- the
 * app never re-grades a point.
 *
 * One idea carries most of the hard questions: a player's *marginal optimal
 * contribution* in a week -- how many points your best legal lineup gains
 * because he is on the roster (best-with-him minus best-without-him). It is
 * position-aware for free: a second quarterback behind a stud QB adds ~0,
 * which is exactly why dropping your QB2 for a startable flex is usually
 * fine. That same quantity grades waiver pickups, the "was it a mistake"
 * test against who you dropped, trade counterfactuals, and the points you
 * left rotting on your bench.
 */
import type {
  SnapEntry,
  ShowSnapshot,
  SnapSlot,
  SnapTeam,
  SnapPlayoffGame,
  SnapWaiverBid,
  Pos,
} from "./types.ts";

// ---------------------------------------------------------------------------
// Output shapes.
// ---------------------------------------------------------------------------

export interface PlayerRef {
  playerId: string;
  name: string;
  pos: Pos;
  proTeam: string | null;
}

export interface Contributor extends PlayerRef {
  points: number;
  slot: string;
}

export interface WeekPerf {
  teamId: number;
  week: number;
  points: number;
  /** Started players that week, best first. */
  starters: Contributor[];
  /** Who they played that week, and the result. */
  opponentId: number | null;
  opponentPoints: number;
  result: "W" | "L" | "T" | "-";
  /** Optimal-lineup points they left on the bench that week. */
  benchLeft: number;
}

/** A started player who smashed a low projection -- a "hero start". */
export interface HeroStart extends Contributor {
  teamId: number;
  week: number;
  proj: number;
  /** points - proj. */
  over: number;
}

/** A manager's coaching line plus their single worst start of the year. */
export interface CoachLine {
  line: ManagerLine;
  worstStart: Blunder | null;
}

/** One pick, graded on the draft-day market (ADP) AND full hindsight. */
export interface DraftReportRow extends PlayerRef {
  teamId: number;
  overall: number;
  round: number;
  roundPick: number;
  /** ESPN average draft position -- the draft-day market read. */
  adp: number | null;
  /** ESPN preseason projected season points -- the draft-day expectation. */
  projPoints: number | null;
  /** Points scored while started for the drafting team (hindsight). */
  startedPoints: number;
  gamesStarted: number;
  /** orderRank - productionRank among all picks. Positive => beat the slot. */
  valueScore: number;
  productionRank: number;
  /** adp - overall. Positive => got him later than the market expected. */
  adpDelta: number | null;
  /** Short hindsight grade: STEAL / SOLID / BUST / REACH ... */
  grade: string;
  verdict: string;
  /** Best player still on the board at this slot the team could have used. */
  bestAvailable: { player: PlayerRef; seasonPoints: number } | null;
  /** How far this pick's season production fell short of that best option. */
  optimalDiff: number;
}

/** The margin story for one week across the whole league. */
export interface MarginWeek {
  week: number;
  avgMargin: number;
  maxMargin: number;
  winnerTeamId: number;
  loserTeamId: number;
  winnerScore: number;
  loserScore: number;
}

/** Where each team stood after a given week. */
export interface StandingRow {
  teamId: number;
  rank: number;
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
}
export interface StandingsWeek {
  week: number;
  rows: StandingRow[];
}

/** A single-week score flagged as a league-wide high or low outlier. */
export interface ScoreOutlier {
  teamId: number;
  week: number;
  points: number;
  kind: "high" | "low";
}

/** The full story behind the league's lowest single week. */
export interface LowWeekDetail {
  teamId: number;
  week: number;
  points: number;
  opponentId: number | null;
  opponentPoints: number;
  result: "W" | "L" | "T" | "-";
  benchLeft: number;
  starters: Contributor[];
  /** The team's best players all season, and what they managed THAT week. */
  coreThatWeek: {
    player: PlayerRef;
    seasonStarted: number;
    /** Season average points/game while started -- what you expected. */
    seasonAvg: number;
    thisWeek: number;
    started: boolean;
  }[];
  /** Starters who laid an egg -- bye, injury, or benched-in-spirit. */
  goose: Contributor[];
}

export interface DraftValue extends PlayerRef {
  teamId: number;
  overall: number;
  round: number;
  /** Points scored while started FOR THE DRAFTING TEAM (user's rule). */
  startedPoints: number;
  /** Weeks he actually started for the drafter. */
  gamesStarted: number;
  productionRank: number;
  valueScore: number;
}

export interface WaiverMove extends PlayerRef {
  teamId: number;
  week: number;
  /** Realized marginal optimal points the pickup gave, pickup week onward. */
  valueAdded: number;
  /** The player dropped in the same move, if any. */
  dropped: PlayerRef | null;
  /** Marginal optimal points the dropped player would have given if kept. */
  droppedValue: number;
  /** droppedValue - valueAdded. Positive => keeping the drop was better. */
  regret: number;
}

export interface TradePlayer extends PlayerRef {
  seasonPoints: number;
  sinceSeasonPoints: number;
}

export interface TradeSide {
  teamId: number;
  received: TradePlayer[];
  positionsGained: Pos[];
  /** Optimal-lineup swing since the trade: best-with minus best-without. */
  swing: number;
  /** This side also took on FAAB budget as part of the deal. */
  faabReceived: boolean;
  /** Dollar amount of FAAB received, when known. */
  faabAmount: number | null;
}

export interface Trade {
  week: number;
  sides: TradeSide[];
  winnerTeamId: number | null;
  loserTeamId: number | null;
  margin: number;
  weeksSince: number;
  /** True when the trade is too fresh (no completed weeks) to grade. */
  tooFresh: boolean;
}

export interface Blunder {
  teamId: number;
  week: number;
  benched: Contributor;
  started: Contributor;
  gap: number;
}

export interface ManagerLine {
  teamId: number;
  startedTotal: number;
  optimalTotal: number;
  leftOnBench: number;
  /** startedTotal / optimalTotal, 0..1. */
  efficiency: number;
  perfectWeeks: number;
  worstWeek: { week: number; left: number } | null;
}

/** One finished game, for the blowout / nailbiter rankings. */
export interface MarginGame {
  /** Set for a playoff game, whose score covers `weeks`. */
  round?: SnapPlayoffGame["round"];
  weeks?: number[];
  week: number;
  winnerTeamId: number;
  loserTeamId: number;
  winnerScore: number;
  loserScore: number;
  margin: number;
  total: number;
}

/** The best started scorer at a single position, league-wide. */
export interface PosMvp {
  pos: Pos;
  player: MvpLine | null;
}

/** One spot in the all-league starting lineup (QB/RB/RB/WR/WR/FLEX/D-ST/K). */
export interface LineupSpot {
  slot: string;
  pos: Pos;
  player: MvpLine | null;
  /** Every team that started this player, biggest contributor first. More
   * than one means the player was traded (or waiver-shuffled) mid-season. */
  ownerTeamIds: number[];
}

/** A team's record in the counterfactual where every team starts its optimal
 * lineup every week -- the "nobody ever benches a stud" league. */
export interface OptimalRecord {
  teamId: number;
  wins: number;
  losses: number;
  ties: number;
  actualWins: number;
  actualLosses: number;
  actualTies: number;
  /** optimal wins - actual wins. Positive => good coaching cost them nothing. */
  deltaWins: number;
  optimalPointsFor: number;
}

/** A team's FAAB waiver ledger: what they won, spent, and got beat on. */
export interface WaiverFaab {
  teamId: number;
  /** Successful waiver claims (won bids). */
  txns: number;
  /** Total FAAB spent on won claims. */
  faabSpent: number;
  /** FAAB tied up in bids they lost to a higher bidder. */
  faabBlocked: number;
  bidsWon: number;
  /** Contested bids: won + outbid (the ones that were a real head-to-head). */
  bidsContested: number;
  /** Every claim they put in, won or not. Two bids on one player in a week count once. */
  bidsTried: number;
  /** bidsWon / bidsContested, 0..1. */
  winPct: number;
  /** The most they paid for a player. */
  topBuy: (PlayerRef & { bid: number }) | null;
  /** The most they bid on a player somebody else got. */
  topMiss: (PlayerRef & { bid: number; wonBy: number; wonFor: number }) | null;
}

/** How much scoring a team left behind its optimal starters -- roster depth. */
export interface DepthLine {
  teamId: number;
  /** Season total the non-optimal players scored (optimal-bench points). */
  benchPoints: number;
  /** Best single week of bench scoring, and when. */
  bestWeek: number;
  bestWeekPoints: number;
}

/**
 * How kind the schedule was to a team. We compare its real record to an
 * "all-play" record -- what it would be if it played EVERY other team every
 * week -- so a team that scored well but kept drawing the week's top teams
 * (unlucky) is separated from one that scored little but kept drawing the
 * week's bottom teams (lucky).
 */
/** A result that hinged on the opponent: who it was, and how the score stacked up. */
export interface LuckGame {
  week: number;
  opponentId: number;
  points: number;
  opponentPoints: number;
  /** Other teams this score would have beaten that week, out of `others`. */
  beats: number;
  others: number;
}

export interface ScheduleLuck {
  teamId: number;
  actualWins: number;
  actualLosses: number;
  actualTies: number;
  /** Record vs the whole league every week (games played = weeks x others). */
  allPlayWins: number;
  allPlayLosses: number;
  allPlayTies: number;
  /** Win rate across those all-play games, 0-1. */
  allPlayPct: number;
  /** Wins the schedule-neutral all-play rate would have earned over the season. */
  expectedWins: number;
  /** actualWins - expectedWins. Positive = the schedule did them favors. */
  luckWins: number;
  /** Wins with a score most of the league beat that week, luckiest first. */
  luckyWins: LuckGame[];
  /** Losses with a score that beat most of the league that week, unluckiest first. */
  unluckyLosses: LuckGame[];
  /** Every week: the result, minus the share of a win the score earned. */
  weekly: (LuckGame & { result: "W" | "L" | "T"; luck: number })[];
}

/**
 * A single roster decision that visibly decided a game -- a pickup or traded-in
 * player whose points alone covered a win's margin, or a benched player who,
 * started in place of an eligible starter, would have flipped a loss.
 */
export interface DecisiveMove {
  teamId: number;
  week: number;
  kind: "pickup" | "trade" | "start" | "bench";
  player: PlayerRef;
  /** Points that mattered: the player's score (pickup/trade/start) or the
   * swing a bench swap would have added (bench). */
  points: number;
  /** The game's winning margin that week. */
  margin: number;
  result: "W" | "L";
  opponentId: number | null;
  /** For a bench move: the starter who should have been benched. */
  over?: PlayerRef;
  overPoints?: number;
  /** How decisive: points over the margin (wins) or swing over margin (bench). */
  impact: number;
}

/** A team's week-to-week scoring spread -- consistency vs chaos. */
export interface VarLine {
  teamId: number;
  mean: number;
  std: number;
  /** Coefficient of variation (std / mean), the scale-free spread. */
  cv: number;
  min: number;
  max: number;
  weekly: number[];
}

/** One week of a manager's lineup decisions. */
export interface WeekCoach {
  week: number;
  wasted: number;
  /** The single best start-a-bench-player swap they could have made. */
  sub: { out: Contributor; in: Contributor; gain: number } | null;
}

/** A single waiver/free-agent transaction, graded. */
export interface WaiverLogRow extends PlayerRef {
  week: number;
  kind: "add" | "drop";
  /** Avg points/game since the move (on roster for adds; anywhere for drops). */
  avgSince: number;
  gamesSince: number;
  grade: string;
  note: string;
}

/** The whole-draft recap for one team. */
export interface DraftTeamRecap {
  teamId: number;
  picks: DraftReportRow[];
  best: DraftReportRow[];
  worst: DraftReportRow[];
  /** End-of-season hindsight score (0-100) and letter. */
  endScore: number;
  endGrade: string;
  /** The committed post-draft grade, for the before/after comparison. */
  postGrade: string | null;
  postScore: number | null;
}

/** Post-draft vs end-of-season grade, per team, for the league comparison. */
export interface DraftGradeRow {
  teamId: number;
  postGrade: string | null;
  postScore: number | null;
  endGrade: string;
  endScore: number;
  /** endScore - postScore. */
  delta: number | null;
}

export interface TeamWeekLine {
  week: number;
  opponentId: number | null;
  pointsFor: number;
  pointsAgainst: number;
  margin: number;
  result: "W" | "L" | "T" | "-";
}

/** A player's points, week by week across the league season. */
export interface MvpLine extends PlayerRef {
  teamId: number;
  points: number;
  /** Per-league-week started points (null = didn't start that week). */
  weekly: (number | null)[];
}

export interface TeamRecap {
  team: SnapTeam;
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
  pointsAgainst: number;
  pointsRank: number;
  weekly: TeamWeekLine[];
  bestWeek: WeekPerf | null;
  worstWeek: WeekPerf | null;
  /** The next two best and worst weeks after those. */
  bestNext: WeekPerf[];
  worstNext: WeekPerf[];
  mvp: MvpLine | null;
  steal: DraftValue | null;
  bust: DraftValue | null;
  draftPickCount: number;
  bestWaiver: WaiverMove | null;
  worstPickup: WaiverMove | null;
  waiverCount: number;
  trades: Trade[];
  management: ManagerLine;
  blunder: Blunder | null;
  /** Per-week: highest scorer, their points, and the team total. */
  weeklyPeaks: { week: number; player: PlayerRef; points: number; teamPoints: number }[];
  /** Per-week coaching: points wasted and the best substitution available. */
  weeklyCoaching: WeekCoach[];
  /** Every waiver/FA transaction, graded, with avg score since. */
  waiverLog: WaiverLogRow[];
  /** The team's FAAB waiver ledger: spent, blocked, win rate. */
  faab: WaiverFaab;
  /** The team's whole draft, recapped and regraded. */
  draftTeam: DraftTeamRecap;
  /** How lucky/unlucky this team's schedule was (all-play vs real record). */
  scheduleLuck: ScheduleLuck | null;
  /** The roster calls that actually swung this team's games, best first. */
  decisiveMoves: DecisiveMove[];
  headline: string;
  roast: string;
}

export interface ScoreSeries {
  team: SnapTeam;
  pointsFor: (number | null)[];
  pointsAgainst: (number | null)[];
  total: number;
}

export interface LeagueRecap {
  name: string;
  season: number;
  teamCount: number;
  weeks: number[];
  totalPoints: number;
  scoreboard: ScoreSeries[];
  topWeek: WeekPerf | null;
  lowWeek: WeekPerf | null;
  /** The next two highest and lowest weeks after those. */
  topNext: WeekPerf[];
  lowNext: WeekPerf[];
  /** Full story behind the lowest single week. */
  lowWeekDetail: LowWeekDetail | null;
  biggestBlowout: { winnerTeamId: number; loserTeamId: number; winnerScore: number; loserScore: number; margin: number; total: number; week: number } | null;
  closestGame: { winnerTeamId: number; loserTeamId: number; winnerScore: number; loserScore: number; margin: number; total: number; week: number } | null;
  /** Biggest margins of the regular season, and the closest games of the year, playoffs included. */
  blowouts: MarginGame[];
  nailbiters: MarginGame[];
  /** Winning margin, week by week. */
  marginByWeek: MarginWeek[];
  mvp: MvpLine | null;
  steal: DraftValue | null;
  bust: DraftValue | null;
  bestWaiver: WaiverMove | null;
  worstPickup: WaiverMove | null;
  trades: Trade[];
  headlineTrade: Trade | null;
  bestManager: ManagerLine | null;
  worstManager: ManagerLine | null;
  biggestBlunder: Blunder | null;
  /** Coaching leaderboard: every team, efficiency + worst start. */
  coaching: CoachLine[];
  /** Schedule luck, luckiest team first. */
  scheduleLuck: ScheduleLuck[];
  /** Luck from hot and cold scores, luckiest first. */
  scoringLuck: ScoringLuck[];
  /** The games where scoring luck hurt most, worst first. */
  unluckyWeeks: UnluckyWeek[];
  /** The biggest game-deciding roster calls across the whole league. */
  decisiveMoves: DecisiveMove[];
  /** Started players who smashed low projections, best first. */
  heroStarts: HeroStart[];
  /** Full draft report, graded on market + hindsight. */
  draftReport: DraftReportRow[];
  /** Post-draft vs end-of-season grade per team. */
  draftGrades: DraftGradeRow[];
  /** The best started scorer at every position, beside the overall MVP. */
  positionMvps: PosMvp[];
  /** The all-league starting lineup (QB/RB/RB/WR/WR/FLEX/D-ST/K). */
  lineupMvps: LineupSpot[];
  /** The 2nd-team all-league lineup (next-best at every spot). */
  lineupMvps2: LineupSpot[];
  /** Every team's record if everyone always started their optimal lineup. */
  optimalStandings: OptimalRecord[];
  /** Roster depth: scoring that sat behind the optimal starters, per team. */
  depth: DepthLine[];
  /** Week-to-week scoring spread per team -- consistency vs chaos. */
  variability: VarLine[];
  /** playerId -> season average points/game while started, league-wide. */
  playerAvg: Record<string, number>;
  /** Cumulative standings after each week, for the animated race. */
  standingsByWeek: StandingsWeek[];
  /** Single-week high/low outlier scores to flag on the bars. */
  scoreOutliers: ScoreOutlier[];
  scoringRanks: { teamId: number; pointsFor: number }[];
}

export interface ShowRecap {
  league: LeagueRecap;
  teams: TeamRecap[];
  teamsById: Record<number, SnapTeam>;
}

// ---------------------------------------------------------------------------
// Shared index over the snapshot.
// ---------------------------------------------------------------------------

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

class Index {
  snap: ShowSnapshot;
  lastWeek: number;
  weeks: number[];
  teamById = new Map<number, SnapTeam>();
  /** teamId:week -> entries */
  tw = new Map<string, ShowSnapshot["weeks"][number]>();
  /** playerId -> week -> points (known whenever the player was rostered). */
  ptsByWeek = new Map<string, Map<number, number>>();
  /** teamId:week -> opponent + result for that matchup. */
  oppByWeek = new Map<string, { oppId: number | null; myPts: number; oppPts: number; result: "W" | "L" | "T" | "-" }>();

  constructor(snap: ShowSnapshot) {
    this.snap = snap;
    this.lastWeek = snap.league.completedThroughWeek;
    this.weeks = Array.from({ length: this.lastWeek }, (_, i) => i + 1);
    for (const t of snap.teams) this.teamById.set(t.id, t);
    for (const g of snap.schedule) {
      if (g.week > this.lastWeek || g.awayId == null) continue;
      const hr: "W" | "L" | "T" = g.homePts > g.awayPts ? "W" : g.awayPts > g.homePts ? "L" : "T";
      const ar: "W" | "L" | "T" = hr === "W" ? "L" : hr === "L" ? "W" : "T";
      this.oppByWeek.set(`${g.homeId}:${g.week}`, { oppId: g.awayId, myPts: g.homePts, oppPts: g.awayPts, result: hr });
      this.oppByWeek.set(`${g.awayId}:${g.week}`, { oppId: g.homeId, myPts: g.awayPts, oppPts: g.homePts, result: ar });
    }
    for (const w of snap.weeks) {
      this.tw.set(`${w.teamId}:${w.week}`, w);
      for (const e of w.entries) {
        let m = this.ptsByWeek.get(e.playerId);
        if (!m) this.ptsByWeek.set(e.playerId, (m = new Map()));
        // keep the max we have seen (a player sits on one roster per week)
        m.set(w.week, Math.max(m.get(w.week) ?? -Infinity, e.points));
      }
    }
  }

  player(id: string): PlayerRef {
    const p = this.snap.players[id];
    return { playerId: id, name: p?.name ?? id, pos: p?.pos ?? "?", proTeam: p?.proTeam ?? null };
  }
  posOf(id: string): Pos {
    return this.snap.players[id]?.pos ?? "?";
  }
  pointsOf(id: string, week: number): number {
    return this.ptsByWeek.get(id)?.get(week) ?? 0;
  }
  entries(teamId: number, week: number) {
    return this.tw.get(`${teamId}:${week}`)?.entries ?? [];
  }
  /** Player ids on a team's roster that week (starters + bench). */
  roster(teamId: number, week: number): string[] {
    return this.entries(teamId, week).map((e) => e.playerId);
  }
}

// ---------------------------------------------------------------------------
// Optimal lineup -- the one primitive everything leans on.
// ---------------------------------------------------------------------------

/**
 * Best legal starting total from a set of (pos, points) players. Fills the
 * most restrictive slots first and lets flex mop up the best leftovers,
 * which is optimal for a standard single-flex lineup.
 */
export function optimalTotal(
  players: { pos: Pos; points: number }[],
  slots: SnapSlot[],
): number {
  const pool = players.map((p) => ({ ...p, used: false }));
  const expanded: Pos[][] = [];
  for (const s of slots) for (let i = 0; i < s.count; i++) expanded.push(s.eligible);
  // restrictive first
  expanded.sort((a, b) => a.length - b.length);
  let total = 0;
  for (const elig of expanded) {
    let bestI = -1;
    let best = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (p.used || !elig.includes(p.pos)) continue;
      if (p.points > best) {
        best = p.points;
        bestI = i;
      }
    }
    if (bestI >= 0) {
      pool[bestI].used = true;
      total += Math.max(0, pool[bestI].points);
    }
  }
  return r2(total);
}

function optimalFromRoster(ix: Index, ids: string[], week: number): number {
  return optimalTotal(
    ids.map((id) => ({ pos: ix.posOf(id), points: ix.pointsOf(id, week) })),
    ix.snap.starterSlots,
  );
}

/** Marginal optimal points a candidate adds to a roster in one week. */
function marginalGain(ix: Index, baseIds: string[], candidateId: string, week: number): number {
  const base = optimalFromRoster(ix, baseIds, week);
  const withHim = optimalFromRoster(ix, [...baseIds, candidateId], week);
  return r2(withHim - base);
}

// ---------------------------------------------------------------------------
// Standings & weekly lines.
// ---------------------------------------------------------------------------

interface Rec {
  wins: number; losses: number; ties: number; pointsFor: number; pointsAgainst: number;
}

function standings(ix: Index) {
  const recs = new Map<number, Rec>();
  for (const t of ix.snap.teams) recs.set(t.id, { wins: 0, losses: 0, ties: 0, pointsFor: 0, pointsAgainst: 0 });
  const weekly = new Map<number, TeamWeekLine[]>();
  for (const t of ix.snap.teams) weekly.set(t.id, []);

  for (const g of ix.snap.schedule) {
    if (g.week > ix.lastWeek || g.awayId == null) continue;
    const h = recs.get(g.homeId)!;
    const a = recs.get(g.awayId)!;
    h.pointsFor += g.homePts; h.pointsAgainst += g.awayPts;
    a.pointsFor += g.awayPts; a.pointsAgainst += g.homePts;
    let hr: TeamWeekLine["result"] = "T", ar: TeamWeekLine["result"] = "T";
    if (g.homePts > g.awayPts) { h.wins++; a.losses++; hr = "W"; ar = "L"; }
    else if (g.awayPts > g.homePts) { a.wins++; h.losses++; ar = "W"; hr = "L"; }
    else { h.ties++; a.ties++; }
    weekly.get(g.homeId)!.push({ week: g.week, opponentId: g.awayId, pointsFor: r2(g.homePts), pointsAgainst: r2(g.awayPts), margin: r2(g.homePts - g.awayPts), result: hr });
    weekly.get(g.awayId)!.push({ week: g.week, opponentId: g.homeId, pointsFor: r2(g.awayPts), pointsAgainst: r2(g.homePts), margin: r2(g.awayPts - g.homePts), result: ar });
  }
  for (const r of recs.values()) { r.pointsFor = r2(r.pointsFor); r.pointsAgainst = r2(r.pointsAgainst); }
  for (const list of weekly.values()) list.sort((x, y) => x.week - y.week);
  return { recs, weekly };
}

// ---------------------------------------------------------------------------
// Week performances (best / worst), with contributors.
// ---------------------------------------------------------------------------

function weekPerf(ix: Index, teamId: number, week: number): WeekPerf {
  const all = ix.entries(teamId, week);
  const starters: Contributor[] = all
    .filter((e) => e.started)
    .map((e) => ({ ...ix.player(e.playerId), points: r2(e.points), slot: slotLabel(ix, e.slotId) }))
    .sort((a, b) => b.points - a.points);
  const points = r2(starters.reduce((s, c) => s + c.points, 0));
  const optimal = optimalTotal(all.map((e) => ({ pos: ix.posOf(e.playerId), points: e.points })), ix.snap.starterSlots);
  const opp = ix.oppByWeek.get(`${teamId}:${week}`);
  return {
    teamId, week, points, starters,
    opponentId: opp?.oppId ?? null,
    opponentPoints: opp ? r2(opp.oppPts) : 0,
    result: opp?.result ?? "-",
    benchLeft: r2(Math.max(0, optimal - points)),
  };
}

function slotLabel(ix: Index, slotId: number): string {
  const s = ix.snap.starterSlots.find((x) => x.slotId === slotId);
  if (s) return s.label;
  return slotId === 20 ? "BN" : slotId === 21 ? "IR" : `S${slotId}`;
}

// ---------------------------------------------------------------------------
// Draft values -- production counted ONLY from weeks the player started for
// the team that drafted him (the user's rule).
// ---------------------------------------------------------------------------

export function draftValues(ix: Index): DraftValue[] {
  const picks = ix.snap.draft;

  const startedFor = (teamId: number, playerId: string) => {
    let pts = 0, games = 0;
    for (const w of ix.weeks) {
      const e = ix.entries(teamId, w).find((x) => x.playerId === playerId && x.started);
      if (e) { pts += e.points; games++; }
    }
    return { pts: r2(pts), games };
  };

  const base = picks.map((p) => {
    const s = startedFor(p.teamId, p.playerId);
    return { ...ix.player(p.playerId), teamId: p.teamId, overall: p.overall, round: p.round, startedPoints: s.pts, gamesStarted: s.games };
  });

  const byOrder = [...base].sort((a, b) => a.overall - b.overall);
  const orderRank = new Map<string, number>();
  byOrder.forEach((p, i) => orderRank.set(key(p), i + 1));

  const byProd = [...base].sort((a, b) => b.startedPoints - a.startedPoints || a.overall - b.overall);
  const prodRank = new Map<string, number>();
  byProd.forEach((p, i) => prodRank.set(key(p), i + 1));

  return base
    .map((p): DraftValue => ({
      ...p,
      productionRank: prodRank.get(key(p))!,
      valueScore: orderRank.get(key(p))! - prodRank.get(key(p))!,
    }))
    .sort((a, b) => b.valueScore - a.valueScore);

  function key(p: { overall: number }) { return String(p.overall); }
}

/** Early pick that produced least relative to slot. */
function biggestBust(values: DraftValue[], earlyRounds = 8): DraftValue | null {
  const early = skillOnly(values).filter((v) => v.round <= earlyRounds);
  if (!early.length) return null;
  return early.reduce((w, v) => (v.valueScore < w.valueScore ? v : w));
}

/** Steal/bust of the draft are a skill-position story; K and D/ST are noise. */
function skillOnly(values: DraftValue[]): DraftValue[] {
  return values.filter((v) => v.pos !== "K" && v.pos !== "DEF");
}

// ---------------------------------------------------------------------------
// Waivers: pickups graded by realized value, paired with who was dropped,
// and whether keeping the drop would have helped more (position-aware).
// ---------------------------------------------------------------------------

export function waiverMoves(ix: Index): WaiverMove[] {
  // Pair adds and drops that happened for the same team in the same week.
  const byTeamWeek = new Map<string, { adds: string[]; drops: string[] }>();
  for (const m of ix.snap.moves) {
    if (m.kind === "trade") continue;
    const k = `${m.teamId}:${m.week}`;
    const slot = byTeamWeek.get(k) ?? byTeamWeek.set(k, { adds: [], drops: [] }).get(k)!;
    if (m.kind === "add") slot.adds.push(m.playerId);
    else slot.drops.push(m.playerId);
  }

  const out: WaiverMove[] = [];
  for (const [k, { adds, drops }] of byTeamWeek) {
    const [teamStr, weekStr] = k.split(":");
    const teamId = Number(teamStr);
    const week = Number(weekStr);
    adds.forEach((addId, i) => {
      const dropId = drops[i] ?? null;
      // Weeks the added player was actually on this team's roster (from `week`).
      let valueAdded = 0;
      let droppedValue = 0;
      for (let w = week; w <= ix.lastWeek; w++) {
        const ros = ix.roster(teamId, w);
        if (!ros.includes(addId)) break; // experiment ends when he leaves
        const without = ros.filter((id) => id !== addId);
        valueAdded += optimalFromRoster(ix, ros, w) - optimalFromRoster(ix, without, w);
        if (dropId) droppedValue += marginalGain(ix, without, dropId, w);
      }
      out.push({
        ...ix.player(addId),
        teamId,
        week,
        valueAdded: r1(valueAdded),
        dropped: dropId ? ix.player(dropId) : null,
        droppedValue: r1(droppedValue),
        regret: r1(droppedValue - valueAdded),
      });
    });
  }
  return out.sort((a, b) => b.valueAdded - a.valueAdded);
}

// ---------------------------------------------------------------------------
// Trades -- every one, graded by optimal-lineup swing vs reversing the deal.
// ---------------------------------------------------------------------------

export function trades(ix: Index): Trade[] {
  // Group trade legs by (week, unordered team pair).
  const groups = new Map<string, { week: number; legs: { playerId: string; from: number; to: number }[] }>();
  for (const m of ix.snap.moves) {
    if (m.kind !== "trade" || m.fromTeamId == null) continue;
    const pair = [m.teamId, m.fromTeamId].sort((a, b) => a - b).join("-");
    const k = `${m.week}:${pair}`;
    const g = groups.get(k) ?? groups.set(k, { week: m.week, legs: [] }).get(k)!;
    g.legs.push({ playerId: m.playerId, from: m.fromTeamId, to: m.teamId });
  }

  const result: Trade[] = [];
  for (const { week, legs } of groups.values()) {
    const teamIds = [...new Set(legs.flatMap((l) => [l.from, l.to]))];
    const scoringWeeks: number[] = [];
    for (let w = week; w <= ix.lastWeek; w++) scoringWeeks.push(w);
    const tooFresh = scoringWeeks.length === 0;

    const sides: TradeSide[] = teamIds.map((teamId) => {
      const received = legs.filter((l) => l.to === teamId).map((l) => l.playerId);
      const sent = legs.filter((l) => l.from === teamId).map((l) => l.playerId);
      // Swing: for each week since, actual best lineup minus the lineup had
      // the deal been reversed (received swapped back for sent).
      let swing = 0;
      for (const w of scoringWeeks) {
        const ros = ix.roster(teamId, w);
        const reversed = [...ros.filter((id) => !received.includes(id)), ...sent];
        swing += optimalFromRoster(ix, ros, w) - optimalFromRoster(ix, reversed, w);
      }
      const receivedRefs: TradePlayer[] = received.map((id) => ({
        ...ix.player(id),
        seasonPoints: seasonPoints(ix, id),
        sinceSeasonPoints: r1(scoringWeeks.reduce((s, w) => s + ix.pointsOf(id, w), 0)),
      }));
      const positionsGained = [...new Set(receivedRefs.map((r) => r.pos))];
      const faab = ix.snap.faabMoves.find(
        (f) => f.toTeamId === teamId && teamIds.includes(f.fromTeamId),
      );
      return {
        teamId, received: receivedRefs, positionsGained, swing: r1(swing),
        faabReceived: !!faab, faabAmount: faab?.amount ?? null,
      };
    });

    const sorted = [...sides].sort((a, b) => b.swing - a.swing);
    const margin = r1(sorted[0].swing - sorted[sorted.length - 1].swing);
    const decided = !tooFresh && margin > 0.5;
    result.push({
      week,
      sides,
      winnerTeamId: decided ? sorted[0].teamId : null,
      loserTeamId: decided ? sorted[sorted.length - 1].teamId : null,
      margin,
      weeksSince: scoringWeeks.length,
      tooFresh,
    });
  }
  return result.sort((a, b) => a.week - b.week);
}

function seasonPoints(ix: Index, id: string): number {
  let pts = 0;
  for (const w of ix.weeks) pts += ix.pointsOf(id, w);
  return r1(pts);
}

// ---------------------------------------------------------------------------
// Management review: bench points, efficiency, perfect weeks, blunders.
// ---------------------------------------------------------------------------

function managerLine(ix: Index, teamId: number): { line: ManagerLine; worstBlunder: Blunder | null } {
  let startedTotal = 0, optimalTotal_ = 0, perfectWeeks = 0;
  let worstWeek: ManagerLine["worstWeek"] = null;
  let worstBlunder: Blunder | null = null;

  for (const w of ix.weeks) {
    const entries = ix.entries(teamId, w);
    if (!entries.length) continue;
    const started = entries.filter((e) => e.started);
    const startedPts = started.reduce((s, e) => s + e.points, 0);
    const optimal = optimalTotal(entries.map((e) => ({ pos: ix.posOf(e.playerId), points: e.points })), ix.snap.starterSlots);
    startedTotal += startedPts;
    optimalTotal_ += optimal;
    const left = r2(optimal - startedPts);
    if (left <= 0.05) perfectWeeks++;
    if (!worstWeek || left > worstWeek.left) worstWeek = { week: w, left };

    // Blunder: a started player a benched, eligible player clearly out-scored.
    const bench = entries.filter((e) => !e.started);
    for (const st of started) {
      const stPos = ix.posOf(st.playerId);
      for (const bn of bench) {
        const bnPos = ix.posOf(bn.playerId);
        if (!canCover(ix, bnPos, stPos)) continue; // bench guy must be able to fill the slot the starter held
        const gap = bn.points - st.points;
        if (gap > 0 && (!worstBlunder || gap > worstBlunder.gap)) {
          worstBlunder = {
            teamId, week: w, gap: r2(gap),
            started: { ...ix.player(st.playerId), points: r2(st.points), slot: slotLabel(ix, st.slotId) },
            benched: { ...ix.player(bn.playerId), points: r2(bn.points), slot: slotLabel(ix, bn.slotId) },
          };
        }
      }
    }
  }

  const line: ManagerLine = {
    teamId,
    startedTotal: r1(startedTotal),
    optimalTotal: r1(optimalTotal_),
    leftOnBench: r1(optimalTotal_ - startedTotal),
    efficiency: optimalTotal_ > 0 ? startedTotal / optimalTotal_ : 1,
    perfectWeeks,
    worstWeek,
  };
  return { line, worstBlunder };
}

/** Could a player of position `bnPos` legally fill a slot a `stPos` holds? */
function canCover(ix: Index, bnPos: Pos, stPos: Pos): boolean {
  if (bnPos === stPos) return true;
  // Same flex family (RB/WR/TE) can swap through the flex slot.
  const flexFam: Pos[] = ["RB", "WR", "TE"];
  return flexFam.includes(bnPos) && flexFam.includes(stPos);
}

// ---------------------------------------------------------------------------
// Flavor -- headlines and roasts. Friendly chop-busting, fact-driven.
// ---------------------------------------------------------------------------

function pick<T>(arr: T[], seed: number): T {
  return arr[Math.abs(seed) % arr.length];
}

function teamHeadline(ix: Index, t: TeamRecap): string {
  const seed = t.team.id;
  if (t.pointsRank === 1) return pick(["Scoreboard scorched earth.", "The league's wallet-opener.", "Points first, questions later."], seed);
  if (t.wins > t.losses) return pick(["Quietly, ruthlessly good.", "Winning ugly still counts.", "Better than the group chat admits."], seed);
  if (t.management.efficiency < 0.9) return pick(["Great roster, questionable pilot.", "The talent was there. The lineup card wasn't.", "A loaded bench and a heavy heart."], seed);
  if (t.bust) return pick(["The draft giveth, the draft taketh.", "One pick haunts this whole season.", "Still paying off a Round 2 mistake."], seed);
  return pick(["A season of vibes.", "Brave participation.", "There's always next year."], seed);
}

/**
 * A verdict that fits THIS team's season. The archetype is chosen by the
 * facts (deterministic), so each owner gets the storyline that actually
 * defined their year -- the champion gets credit, the unlucky get sympathy,
 * the bench-waster gets the receipt. Phrasing varies by team seed for colour.
 */
function teamRoast(ix: Index, t: TeamRecap): string {
  // seed that mixes id + rank so two teams in the same archetype don't land on
  // the same phrasing (pure id collides mod the small variant counts)
  const s = t.team.id + t.pointsRank;
  const mgr = t.team.nickname;
  const n = ix.snap.teams.length;
  const half = Math.ceil(n / 2);
  const rec = `${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ""}`;
  const eff = Math.round(t.management.efficiency * 100);
  const bench = r1(t.management.leftOnBench);
  const grade = t.draftTeam.endGrade ?? "solid";
  const art = /^[aeiou]/i.test(grade) ? "an" : "a";
  const winDiff = t.wins - t.losses;
  const draftGood = /^[AB]/.test(t.draftTeam.endGrade ?? "") || (t.draftTeam.endScore ?? 0) >= 78;

  // 1. Dominant / champion-tier -- big winning record or league-best scoring.
  if (winDiff >= 6 || (t.pointsRank === 1 && t.wins > t.losses)) {
    if (draftGood && t.pointsRank <= 3)
      return pick([
        `${mgr} drafted the roster they were supposed to and never looked back — ${rec}, #${t.pointsRank} in points, ${art} ${grade} team that did exactly what it was built to do.`,
        `This is the plan working to spec: ${mgr} nailed the board, fielded it, and went ${rec}. Nothing lucky about #${t.pointsRank} scoring — that's just talent, started.`,
      ], s);
    return pick([
      `${mgr} went ${rec} and bullied the whole schedule. #${t.pointsRank} in scoring — your problem, every single Sunday.`,
      `${rec}. ${mgr} turned the regular season into a formality and the rest of the league into content.`,
    ], s);
  }
  // 2. Strong two-way season -- winning record AND top-3 scoring.
  if (t.wins > t.losses && t.pointsRank <= 3) {
    return pick([
      `${rec} with #${t.pointsRank} scoring — ${mgr} was a genuine problem all year. A couple of cleaner lineup calls and this is a title.`,
      `${mgr} finished ${rec} and #${t.pointsRank} in points. No gimmicks, no schedule luck — just one of the two or three best teams in the league.`,
      `No asterisks on ${mgr}'s ${rec}: #${t.pointsRank} in scoring means they earned every bit of it. A quietly loaded roster, well run.`,
    ], s);
  }
  // 3. Elite scoring, cursed record -- scored like a contender, lost anyway.
  if (t.losses > t.wins && t.pointsRank <= Math.min(4, half)) {
    return pick([
      `#${t.pointsRank} in the entire league in points and somehow ${rec}. ${mgr} didn't get outplayed — they got out-scheduled. Cosmically, historically unlucky.`,
      `${mgr} scored like a playoff team (#${t.pointsRank} in points) and finished ${rec}. File the schedule under unsolved crimes.`,
    ], s);
  }
  // 4. Won without the points -- the close-game, right-matchup merchant.
  if (t.wins > t.losses && t.pointsRank > half) {
    return pick([
      `${rec} on #${t.pointsRank} scoring. ${mgr} keeps winning the weeks that count and daring you to call it luck. (It is a little bit luck.)`,
      `${mgr} is ${rec} despite #${t.pointsRank} in points — a maestro of the one-point win and the perfectly-timed soft matchup.`,
    ], s);
  }
  // 5. The cellar -- lowest scoring in the league.
  if (t.pointsRank === n) {
    return pick([
      `Dead last in scoring (${r1(t.pointsFor)}) at ${rec}. ${mgr}, the offense never clocked in — and the bench wasn't hiding the fix.`,
      `${rec}, ${r1(t.pointsFor)} points, #${n} of ${n}. ${mgr} rebuilds this offseason. All of it.`,
    ], s);
  }
  // 6. The draft sank it -- one early pick cratered (a real whiff, not a dinger).
  if (t.bust && t.bust.startedPoints < 22 && t.bust.overall <= 60) {
    return pick([
      `${mgr}'s season turned on pick ${t.bust.overall}: ${t.bust.name}, just ${t.bust.startedPoints} startable points. Hard to climb out of a hole you drafted yourself.`,
      `Pick ${t.bust.overall} was supposed to be a cornerstone. ${t.bust.name} gave ${mgr} ${t.bust.startedPoints} points and a season-long headache instead.`,
    ], s);
  }
  // 7. Loaded roster, left it on the bench -- the coaching tape is the story.
  if (t.management.leftOnBench > 70 && eff < 90) {
    if (t.blunder && t.blunder.gap > 12)
      return pick([
        `${mgr}'s whole year was one start/sit away — headliner: Week ${t.blunder.week}, ${t.blunder.started.name} (${t.blunder.started.points}) in, ${t.blunder.benched.name} (${t.blunder.benched.points}) on the pine. ${bench} points wasted in all.`,
        `The roster was fine; the Sunday-morning calls were not. ${mgr} benched ${bench} points of production, capped by Week ${t.blunder.week}'s ${t.blunder.benched.name}-over-${t.blunder.started.name} faceplant.`,
        `${mgr} didn't get outscored so much as out-coached by their own bench — ${bench} points left to rot, the worst a Week ${t.blunder.week} that needed ${t.blunder.benched.name}, not ${t.blunder.started.name}.`,
      ], s);
    return `${mgr} left ${bench} points stapled to the bench at ${eff}% efficiency. The talent was there; the lineup card kept betraying it.`;
  }
  // 8. Bottom third (but not dead last) -- a rough year, named as one.
  if (t.pointsRank >= n - 2) {
    const draftBite = t.bust ? ` Pick ${t.bust.overall} (${t.bust.name}, ${t.bust.startedPoints}) didn't help.` : "";
    return pick([
      `${rec}, #${t.pointsRank} of ${n} in scoring — ${mgr} spent the year in the league's basement.${draftBite}`,
      `A long ${rec} for ${mgr}: #${t.pointsRank} in points, ${bench} stranded on the bench on top of it. File under rebuild.`,
    ], s);
  }
  // 9. Middle of the pack -- still make it specific to the season.
  return pick([
    `${rec}, #${t.pointsRank} of ${n} in scoring, ${bench} left on the bench. ${mgr} lived in the middle — a few better lineup calls from a completely different story.`,
    `${mgr}: ${rec}, ${eff}% efficiency, #${t.pointsRank} in points. Not a cautionary tale, not a highlight reel — the receipts are below.`,
    `Respectably, forgettably ${rec}. ${mgr} ran it at ${eff}% and finished #${t.pointsRank} in points — a fine team that never quite picked a lane.`,
  ], s);
}

// ---------------------------------------------------------------------------
// Hero starts, margins, standings race, outliers, low-week story, draft report.
// ---------------------------------------------------------------------------

/** Points a player scored while started for anyone, week by week. */
function playerWeeklyStarted(ix: Index, playerId: string): (number | null)[] {
  return ix.weeks.map((w) => {
    for (const t of ix.snap.teams) {
      const e = ix.entries(t.id, w).find((x) => x.playerId === playerId && x.started);
      if (e) return r2(e.points);
    }
    return null;
  });
}

/** Started players who blew past a low projection. Friendly "nobody saw it". */
function heroStarts(ix: Index): HeroStart[] {
  const out: HeroStart[] = [];
  for (const t of ix.snap.teams) for (const w of ix.weeks) {
    for (const e of ix.entries(t.id, w)) {
      if (!e.started) continue;
      const pos = ix.posOf(e.playerId);
      if (pos === "DEF" || pos === "K") continue; // skill-position heroes read best
      const proj = e.proj ?? 0;
      const over = e.points - proj;
      if (proj > 0 && proj <= 9 && e.points >= 15 && over >= 8) {
        out.push({
          ...ix.player(e.playerId),
          points: r2(e.points), slot: slotLabel(ix, e.slotId),
          teamId: t.id, week: w, proj: r2(proj), over: r2(over),
        });
      }
    }
  }
  return out.sort((a, b) => b.over - a.over);
}

/** Winning margin, week by week, with that week's biggest beatdown. */
function marginByWeek(ix: Index): MarginWeek[] {
  const out: MarginWeek[] = [];
  for (const w of ix.weeks) {
    const games = ix.snap.schedule.filter(
      (g) => g.week === w && g.awayId != null && g.homePts !== g.awayPts,
    );
    if (!games.length) continue;
    let sum = 0;
    let best: MarginWeek | null = null;
    for (const g of games) {
      const m = Math.abs(g.homePts - g.awayPts);
      sum += m;
      const homeWon = g.homePts > g.awayPts;
      const row: MarginWeek = {
        week: w, avgMargin: 0, maxMargin: r2(m),
        winnerTeamId: homeWon ? g.homeId : g.awayId!,
        loserTeamId: homeWon ? g.awayId! : g.homeId,
        winnerScore: r2(Math.max(g.homePts, g.awayPts)),
        loserScore: r2(Math.min(g.homePts, g.awayPts)),
      };
      if (!best || m > best.maxMargin) best = row;
    }
    best!.avgMargin = r2(sum / games.length);
    out.push(best!);
  }
  return out;
}

/** Cumulative standings after each week, for the animated race. */
function standingsByWeek(ix: Index): StandingsWeek[] {
  const cum = new Map<number, { wins: number; losses: number; ties: number; pf: number }>();
  for (const t of ix.snap.teams) cum.set(t.id, { wins: 0, losses: 0, ties: 0, pf: 0 });
  const out: StandingsWeek[] = [];
  for (const w of ix.weeks) {
    for (const g of ix.snap.schedule) {
      if (g.week !== w || g.awayId == null) continue;
      const h = cum.get(g.homeId)!;
      const a = cum.get(g.awayId)!;
      h.pf += g.homePts; a.pf += g.awayPts;
      if (g.homePts > g.awayPts) { h.wins++; a.losses++; }
      else if (g.awayPts > g.homePts) { a.wins++; h.losses++; }
      else { h.ties++; a.ties++; }
    }
    const rows = [...ix.snap.teams]
      .map((t) => ({ teamId: t.id, ...cum.get(t.id)! }))
      .sort((x, y) => y.wins - x.wins || y.pf - x.pf)
      .map((r, i): StandingRow => ({
        teamId: r.teamId, rank: i + 1,
        wins: r.wins, losses: r.losses, ties: r.ties, pointsFor: r2(r.pf),
      }));
    out.push({ week: w, rows });
  }
  return out;
}

/** Flag single-week scores that sit well above or below the league pack. */
function scoreOutliers(perfs: WeekPerf[]): ScoreOutlier[] {
  const vals = perfs.map((p) => p.points);
  if (vals.length < 6) return [];
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const std = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length);
  if (std <= 0) return [];
  const out: ScoreOutlier[] = [];
  for (const p of perfs) {
    if (p.points >= mean + 1.4 * std) out.push({ teamId: p.teamId, week: p.week, points: p.points, kind: "high" });
    else if (p.points <= mean - 1.4 * std) out.push({ teamId: p.teamId, week: p.week, points: p.points, kind: "low" });
  }
  return out;
}

/** The full autopsy of the league's lowest single week. */
/** Second and third best (or worst) of these weeks. */
function nextTwo(perfs: WeekPerf[], kind: "best" | "worst"): WeekPerf[] {
  return [...perfs].sort((a, b) => (kind === "best" ? b.points - a.points : a.points - b.points)).slice(1, 3);
}

function lowWeekDetail(ix: Index, perf: WeekPerf): LowWeekDetail {
  const { teamId, week } = perf;
  const totals = new Map<string, number>();
  const games = new Map<string, number>();
  for (const w of ix.weeks) for (const e of ix.entries(teamId, w)) {
    if (e.started) {
      totals.set(e.playerId, (totals.get(e.playerId) ?? 0) + e.points);
      games.set(e.playerId, (games.get(e.playerId) ?? 0) + 1);
    }
  }
  const thisWeekEntries = ix.entries(teamId, week);
  const coreThatWeek = [...totals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id, seasonStarted]) => {
      const e = thisWeekEntries.find((x) => x.playerId === id);
      const g = games.get(id) ?? 0;
      return {
        player: ix.player(id),
        seasonStarted: r1(seasonStarted),
        seasonAvg: g > 0 ? r1(seasonStarted / g) : 0,
        thisWeek: r2(ix.pointsOf(id, week)),
        started: !!e?.started,
      };
    });
  const goose = perf.starters.filter((s) => s.points <= 3 && s.pos !== "K" && s.pos !== "DEF");
  return {
    teamId, week, points: perf.points,
    opponentId: perf.opponentId, opponentPoints: perf.opponentPoints, result: perf.result,
    benchLeft: perf.benchLeft, starters: perf.starters, coreThatWeek, goose,
  };
}

/** One pick's hindsight grade, balancing the draft-day market vs production. */
function gradePick(
  p: PlayerRef,
  startedPoints: number,
  gamesStarted: number,
  valueScore: number,
  round: number,
  adpDelta: number | null,
): { grade: string; verdict: string } {
  const market =
    adpDelta == null ? "" :
    adpDelta >= 18 ? ` ESPN's board had him ~${Math.round(adpDelta)} picks earlier — a steal on draft day too.` :
    adpDelta <= -18 ? ` Reached ~${Math.round(-adpDelta)} picks ahead of the room.` : "";
  const prod = gamesStarted > 0 ? `${startedPoints} pts over ${gamesStarted} start${gamesStarted === 1 ? "" : "s"}` : "never cracked the lineup";

  let grade: string;
  if (valueScore >= 55) grade = "STEAL";
  else if (valueScore >= 18) grade = "GOOD";
  else if (round <= 9 && (valueScore <= -55 || gamesStarted <= 1)) grade = "BUST";
  else if (valueScore <= -18) grade = "MEH";
  else grade = "FINE";

  const verdict =
    grade === "STEAL" ? `Outkicked the slot hard — ${prod}.${market}` :
    grade === "GOOD" ? `Paid off his pick — ${prod}.${market}` :
    grade === "BUST" ? `A premium pick that ${gamesStarted <= 1 ? "barely saw the field" : `only gave ${prod}`}.${market}` :
    grade === "MEH" ? `Underwhelmed the slot — ${prod}.${market}` :
    `About what the pick should return — ${prod}.${market}`;
  return { grade, verdict };
}

/** Full draft board, each pick graded on market (ADP) and hindsight. */
function draftReport(ix: Index, values: DraftValue[]): DraftReportRow[] {
  const byOverall = new Map(values.map((v) => [v.overall, v]));
  return ix.snap.draft
    .map((p): DraftReportRow => {
      const v = byOverall.get(p.overall);
      const pr = ix.player(p.playerId);
      const startedPoints = v?.startedPoints ?? 0;
      const gamesStarted = v?.gamesStarted ?? 0;
      const valueScore = v?.valueScore ?? 0;
      const productionRank = v?.productionRank ?? 0;
      const adpDelta = p.adp != null ? r1(p.adp - p.overall) : null;
      const { grade, verdict } = gradePick(pr, startedPoints, gamesStarted, valueScore, p.round, adpDelta);
      return {
        ...pr, teamId: p.teamId, overall: p.overall, round: p.round, roundPick: p.roundPick,
        adp: p.adp ?? null, projPoints: p.projPoints ?? null, startedPoints, gamesStarted, valueScore, productionRank,
        adpDelta, grade, verdict, bestAvailable: null, optimalDiff: 0,
      };
    })
    .sort((a, b) => a.overall - b.overall);
}

// ---------------------------------------------------------------------------
// Averages, position MVPs, depth, variability, margins, peaks, coaching,
// waiver log, and the per-team draft recap.
// ---------------------------------------------------------------------------

/** Season average points/game while started, league-wide, per player. */
function playerAverages(ix: Index): Record<string, number> {
  const total = new Map<string, number>();
  const games = new Map<string, number>();
  for (const t of ix.snap.teams) for (const w of ix.weeks) for (const e of ix.entries(t.id, w)) {
    if (!e.started) continue;
    total.set(e.playerId, (total.get(e.playerId) ?? 0) + e.points);
    games.set(e.playerId, (games.get(e.playerId) ?? 0) + 1);
  }
  const out: Record<string, number> = {};
  for (const [id, pts] of total) out[id] = r1(pts / Math.max(1, games.get(id) ?? 1));
  return out;
}

/** The best started scorer at each position, beside the overall MVP. */
function positionMvps(ix: Index): PosMvp[] {
  const order: Pos[] = ["QB", "RB", "WR", "TE", "K", "DEF"];
  return order.map((pos): PosMvp => {
    const totals = new Map<string, { pts: number; teamId: number }>();
    for (const t of ix.snap.teams) for (const w of ix.weeks) for (const e of ix.entries(t.id, w)) {
      if (!e.started || ix.posOf(e.playerId) !== pos) continue;
      const cur = totals.get(e.playerId) ?? { pts: 0, teamId: t.id };
      cur.pts += e.points; cur.teamId = t.id;
      totals.set(e.playerId, cur);
    }
    let bestId: string | null = null, best = -Infinity, bestTeam = 0;
    for (const [id, v] of totals) if (v.pts > best) { best = v.pts; bestId = id; bestTeam = v.teamId; }
    const player: MvpLine | null = bestId
      ? { ...ix.player(bestId), teamId: bestTeam, points: r1(best), weekly: playerWeeklyStarted(ix, bestId) }
      : null;
    return { pos, player };
  });
}

/** The all-league starting lineups: season started-points leaders, filled into
 * fantasy slots (1 QB, 2 RB, 2 WR, 1 FLEX, 1 D/ST, 1 K). Returns `teamsCount`
 * full lineups -- 1st team all-league, then 2nd team from the next-best left. */
function positionLineup(ix: Index, teamsCount = 2): LineupSpot[][] {
  // started points per player, broken out by the team that started them,
  // so a traded player credits every owner who played him.
  const totals = new Map<string, { pts: number; teamId: number; pos: Pos; byTeam: Map<number, number> }>();
  for (const t of ix.snap.teams) for (const w of ix.weeks) for (const e of ix.entries(t.id, w)) {
    if (!e.started) continue;
    const pos = ix.posOf(e.playerId);
    const cur = totals.get(e.playerId) ?? { pts: 0, teamId: t.id, pos, byTeam: new Map<number, number>() };
    cur.pts += e.points;
    cur.byTeam.set(t.id, (cur.byTeam.get(t.id) ?? 0) + e.points);
    totals.set(e.playerId, cur);
  }
  // primary owner = the team that got the most started points out of him
  for (const v of totals.values()) {
    v.teamId = [...v.byTeam.entries()].sort((a, b) => b[1] - a[1])[0][0];
  }
  const ownersOf = (v: { byTeam: Map<number, number> }): number[] =>
    [...v.byTeam.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  const used = new Set<string>();
  const take = (pool: [string, { pts: number; teamId: number; pos: Pos; byTeam: Map<number, number> }][], slot: string, pos: Pos): LineupSpot => {
    const hit = pool.find(([id]) => !used.has(id));
    if (!hit) return { slot, pos, player: null, ownerTeamIds: [] };
    used.add(hit[0]);
    const v = hit[1];
    return { slot, pos, player: { ...ix.player(hit[0]), teamId: v.teamId, points: r1(v.pts), weekly: playerWeeklyStarted(ix, hit[0]) }, ownerTeamIds: ownersOf(v) };
  };
  const pos = (p: Pos) => [...totals.entries()].filter(([, v]) => v.pos === p).sort((a, b) => b[1].pts - a[1].pts);
  const buildTeam = (): LineupSpot[] => {
    const spots: LineupSpot[] = [];
    spots.push(take(pos("QB"), "QB", "QB"));
    spots.push(take(pos("RB"), "RB", "RB"));
    spots.push(take(pos("RB"), "RB", "RB"));
    spots.push(take(pos("WR"), "WR", "WR"));
    spots.push(take(pos("WR"), "WR", "WR"));
    const flexPool = [...pos("RB"), ...pos("WR"), ...pos("TE")].sort((a, b) => b[1].pts - a[1].pts);
    const flexHit = flexPool.find(([id]) => !used.has(id));
    spots.push(take(flexPool, "FLEX", flexHit ? flexHit[1].pos : "RB"));
    spots.push(take(pos("DEF"), "D/ST", "DEF"));
    spots.push(take(pos("K"), "K", "K"));
    return spots;
  };
  return Array.from({ length: teamsCount }, () => buildTeam());
}

/** Every team's record in the counterfactual where everyone starts their
 * optimal lineup every week -- the schedule replayed on best-ball scores. */
function optimalStandings(ix: Index): OptimalRecord[] {
  const optWk = new Map<string, number>(); // teamId:week -> optimal score
  for (const t of ix.snap.teams) for (const w of ix.weeks) {
    const entries = ix.entries(t.id, w);
    if (!entries.length) continue;
    optWk.set(`${t.id}:${w}`, optimalTotal(entries.map((e) => ({ pos: ix.posOf(e.playerId), points: e.points })), ix.snap.starterSlots));
  }
  const rec = new Map<number, { w: number; l: number; t: number; pf: number }>();
  for (const tm of ix.snap.teams) rec.set(tm.id, { w: 0, l: 0, t: 0, pf: 0 });
  for (const g of ix.snap.schedule) {
    if (g.week > ix.lastWeek || g.awayId == null) continue;
    const hp = optWk.get(`${g.homeId}:${g.week}`);
    const ap = optWk.get(`${g.awayId}:${g.week}`);
    if (hp == null || ap == null) continue;
    const h = rec.get(g.homeId)!, a = rec.get(g.awayId)!;
    h.pf += hp; a.pf += ap;
    if (hp > ap) { h.w++; a.l++; } else if (ap > hp) { a.w++; h.l++; } else { h.t++; a.t++; }
  }
  const { recs } = standings(ix);
  return ix.snap.teams
    .map((tm): OptimalRecord => {
      const o = rec.get(tm.id)!;
      const ac = recs.get(tm.id)!;
      return {
        teamId: tm.id, wins: o.w, losses: o.l, ties: o.t,
        actualWins: ac.wins, actualLosses: ac.losses, actualTies: ac.ties,
        deltaWins: o.w - ac.wins, optimalPointsFor: r1(o.pf),
      };
    })
    .sort((a, b) => b.wins - a.wins || b.optimalPointsFor - a.optimalPointsFor);
}

/** A team's FAAB waiver ledger from the captured bid list. */
function waiverFaab(ix: Index, teamId: number): WaiverFaab {
  const all = (ix.snap.waiverBids ?? []).filter((b) => b.week <= ix.lastWeek);
  // One try per player per week: keep the winning bid, else the highest.
  const tries = new Map<string, SnapWaiverBid>();
  for (const b of all) {
    if (b.teamId !== teamId) continue;
    const key = `${b.week}:${b.playerId}`;
    const had = tries.get(key);
    if (!had || (b.won && !had.won) || (b.won === had.won && b.bid > had.bid)) tries.set(key, b);
  }
  const bids = [...tries.values()];
  const won = bids.filter((b) => b.won);
  const outbid = bids.filter((b) => b.outbid);
  const spent = won.reduce((s, b) => s + b.bid, 0);
  const blocked = outbid.reduce((s, b) => s + b.bid, 0);
  const contested = won.length + outbid.length;
  const buy = [...won].sort((a, b) => b.bid - a.bid)[0];
  const miss = [...outbid].sort((a, b) => b.bid - a.bid)[0];
  const winner = miss && all.find((b) => b.won && b.week === miss.week && b.playerId === miss.playerId);
  return {
    teamId,
    txns: won.length,
    faabSpent: spent,
    faabBlocked: blocked,
    bidsWon: won.length,
    bidsContested: contested,
    bidsTried: bids.length,
    winPct: contested > 0 ? won.length / contested : 0,
    topBuy: buy ? { ...ix.player(buy.playerId), bid: buy.bid } : null,
    topMiss: miss && winner ? { ...ix.player(miss.playerId), bid: miss.bid, wonBy: winner.teamId, wonFor: winner.bid } : null,
  };
}

/** Roster depth: scoring that sat behind each team's optimal starters. */
function depthLines(ix: Index): DepthLine[] {
  return ix.snap.teams.map((t): DepthLine => {
    let benchPoints = 0, bestWeek = 0, bestWeekPoints = 0;
    for (const w of ix.weeks) {
      const entries = ix.entries(t.id, w);
      if (!entries.length) continue;
      const rosterTotal = entries.reduce((s, e) => s + Math.max(0, e.points), 0);
      const optimal = optimalTotal(entries.map((e) => ({ pos: ix.posOf(e.playerId), points: e.points })), ix.snap.starterSlots);
      const behind = Math.max(0, rosterTotal - optimal);
      benchPoints += behind;
      if (behind > bestWeekPoints) { bestWeekPoints = behind; bestWeek = w; }
    }
    return { teamId: t.id, benchPoints: r1(benchPoints), bestWeek, bestWeekPoints: r1(bestWeekPoints) };
  }).sort((a, b) => b.benchPoints - a.benchPoints);
}

/** Week-to-week scoring spread per team -- consistency vs chaos. */
function variabilityLines(ix: Index): VarLine[] {
  const { weekly } = standings(ix);
  return ix.snap.teams.map((t): VarLine => {
    const vals = (weekly.get(t.id) ?? []).map((w) => w.pointsFor);
    const n = Math.max(1, vals.length);
    const mean = vals.reduce((a, b) => a + b, 0) / n;
    const std = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
    return {
      teamId: t.id, mean: r1(mean), std: r1(std),
      cv: mean > 0 ? r2(std / mean) : 0,
      min: r1(Math.min(...vals, mean)), max: r1(Math.max(...vals, mean)),
      weekly: vals.map(r1),
    };
  }).sort((a, b) => b.std - a.std);
}

/** Every finished game, ranked -- for the blowout and nailbiter graphs. */
function marginGames(ix: Index): MarginGame[] {
  const out: MarginGame[] = [];
  for (const g of ix.snap.schedule) {
    if (g.week > ix.lastWeek || g.awayId == null || g.homePts === g.awayPts) continue;
    const homeWon = g.homePts > g.awayPts;
    out.push({
      week: g.week,
      winnerTeamId: homeWon ? g.homeId : g.awayId,
      loserTeamId: homeWon ? g.awayId : g.homeId,
      winnerScore: r2(Math.max(g.homePts, g.awayPts)),
      loserScore: r2(Math.min(g.homePts, g.awayPts)),
      margin: r2(Math.abs(g.homePts - g.awayPts)),
      total: r2(g.homePts + g.awayPts),
    });
  }
  return out;
}

/** Finished playoff games, in the same shape as the regular season's. */
function playoffGames(ix: Index): MarginGame[] {
  return (ix.snap.playoffs ?? []).flatMap((g): MarginGame[] => {
    if (g.awayId == null) return [];
    const homeWon = g.winner === "home";
    return [{
      round: g.round, weeks: g.weeks, week: g.weeks[0],
      winnerTeamId: homeWon ? g.homeId : g.awayId,
      loserTeamId: homeWon ? g.awayId : g.homeId,
      winnerScore: homeWon ? g.homePts : g.awayPts,
      loserScore: homeWon ? g.awayPts : g.homePts,
      margin: r2(Math.abs(g.homePts - g.awayPts)),
      total: r2(g.homePts + g.awayPts),
    }];
  });
}

/** Per week: the team's highest starter, their points, and the team total. */
function weeklyPeaks(ix: Index, teamId: number): TeamRecap["weeklyPeaks"] {
  const out: TeamRecap["weeklyPeaks"] = [];
  for (const w of ix.weeks) {
    const started = ix.entries(teamId, w).filter((e) => e.started);
    if (!started.length) continue;
    const top = started.reduce((b, e) => (e.points > b.points ? e : b));
    const teamPoints = r2(started.reduce((s, e) => s + e.points, 0));
    out.push({ week: w, player: ix.player(top.playerId), points: r2(top.points), teamPoints });
  }
  return out;
}

/** Per week: points wasted and the single best substitution available. */
function weeklyCoaching(ix: Index, teamId: number): WeekCoach[] {
  const out: WeekCoach[] = [];
  for (const w of ix.weeks) {
    const entries = ix.entries(teamId, w);
    if (!entries.length) continue;
    const started = entries.filter((e) => e.started);
    const bench = entries.filter((e) => !e.started);
    const startedPts = started.reduce((s, e) => s + e.points, 0);
    const optimal = optimalTotal(entries.map((e) => ({ pos: ix.posOf(e.playerId), points: e.points })), ix.snap.starterSlots);
    let sub: WeekCoach["sub"] = null;
    for (const st of started) {
      const stPos = ix.posOf(st.playerId);
      for (const bn of bench) {
        if (!canCover(ix, ix.posOf(bn.playerId), stPos)) continue;
        const gain = bn.points - st.points;
        if (gain > 0 && (!sub || gain > sub.gain)) {
          sub = {
            out: { ...ix.player(st.playerId), points: r2(st.points), slot: slotLabel(ix, st.slotId) },
            in: { ...ix.player(bn.playerId), points: r2(bn.points), slot: slotLabel(ix, bn.slotId) },
            gain: r2(gain),
          };
        }
      }
    }
    out.push({ week: w, wasted: r2(Math.max(0, optimal - startedPts)), sub });
  }
  return out;
}

/** Every waiver / free-agent transaction for a team, graded. */
function waiverLog(ix: Index, teamId: number): WaiverLogRow[] {
  const rows: WaiverLogRow[] = [];
  for (const m of ix.snap.moves) {
    if (m.teamId !== teamId || m.kind === "trade") continue;
    if (m.kind === "add") {
      // Average while actually on this roster, pickup week onward.
      let pts = 0, g = 0;
      for (let w = m.week; w <= ix.lastWeek; w++) {
        if (!ix.roster(teamId, w).includes(m.playerId)) break;
        pts += ix.pointsOf(m.playerId, w); g++;
      }
      const avg = g > 0 ? r1(pts / g) : 0;
      const grade = avg >= 13 ? "A" : avg >= 9 ? "B" : avg >= 6 ? "C" : avg >= 3 ? "D" : "F";
      rows.push({ ...ix.player(m.playerId), week: m.week, kind: "add", avgSince: avg, gamesSince: g, grade, note: `${avg}/gm after pickup` });
    } else {
      // Average anywhere since the drop -- did it come back to bite?
      let pts = 0, g = 0;
      for (let w = m.week; w <= ix.lastWeek; w++) { pts += ix.pointsOf(m.playerId, w); g++; }
      const avg = g > 0 ? r1(pts / g) : 0;
      // A drop is graded well when the player did little after leaving.
      const grade = avg >= 13 ? "F" : avg >= 9 ? "D" : avg >= 6 ? "C" : avg >= 3 ? "B" : "A";
      rows.push({ ...ix.player(m.playerId), week: m.week, kind: "drop", avgSince: avg, gamesSince: g, grade, note: `${avg}/gm after drop` });
    }
  }
  return rows.sort((a, b) => a.week - b.week || (a.kind === b.kind ? 0 : a.kind === "add" ? -1 : 1));
}

// ---- draft: best-available counterfactual + per-team recap ----------------

const DRAFT_QUOTA: Record<Pos, number> = { QB: 2, RB: 5, WR: 5, TE: 2, K: 1, DEF: 1, "?": 0 };

/** Letter grade from a 0-100 draft score, on the post-draft recap's scale. */
function gradeFromScore(s: number): string {
  if (s >= 85) return "A+";
  if (s >= 78) return "A";
  if (s >= 76) return "A-";
  if (s >= 74) return "B+";
  if (s >= 72) return "B";
  if (s >= 69.5) return "B-";
  if (s >= 67) return "C+";
  if (s >= 64) return "C";
  if (s >= 61) return "C-";
  if (s >= 57) return "D";
  return "F";
}

// A realistic "miss" window and a meaningful-gap floor so the best-available
// call reads like a plausible, non-repeating alternative instead of "you
// should have reached for the one round-10 steal four rounds early."
const BEST_AVAIL_WINDOW = 24; // ~2 rounds in a 12-team league
const BEST_AVAIL_MIN = 20; // only flag misses worth real points

/** For each pick, the best player a team could realistically have taken
 * instead: a position they still needed, drafted within ~2 rounds, who
 * outscored the pick by a meaningful margin. Each alternative is claimed by
 * the single pick that most whiffed on him, so no player repeats down the
 * board. */
function withBestAvailable(ix: Index, rows: DraftReportRow[]): DraftReportRow[] {
  const byOverall = [...ix.snap.draft].sort((a, b) => a.overall - b.overall);
  const seasonPts = new Map<string, number>();
  for (const p of byOverall) seasonPts.set(p.playerId, seasonPoints(ix, p.playerId));
  const rowByOverall = new Map(rows.map((r) => [r.overall, r]));
  const filled = new Map<number, Record<Pos, number>>();
  for (const t of ix.snap.teams) filled.set(t.id, { QB: 0, RB: 0, WR: 0, TE: 0, K: 0, DEF: 0, "?": 0 });
  const claimed = new Set<string>();

  for (let i = 0; i < byOverall.length; i++) {
    const pick = byOverall[i];
    const row = rowByOverall.get(pick.overall)!;
    const teamFilled = filled.get(pick.teamId)!;
    const needs = (pos: Pos) => (teamFilled[pos] ?? 0) < (DRAFT_QUOTA[pos] ?? 0);
    const ownPts = seasonPts.get(pick.playerId) ?? 0;
    let best: { id: string; player: PlayerRef; seasonPoints: number } | null = null;
    for (let j = i + 1; j < byOverall.length && byOverall[j].overall <= pick.overall + BEST_AVAIL_WINDOW; j++) {
      const cand = byOverall[j];
      if (claimed.has(cand.playerId)) continue;
      const cpos = ix.posOf(cand.playerId);
      if (cpos === "?" || !needs(cpos)) continue;
      const cp = seasonPts.get(cand.playerId) ?? 0;
      if (cp - ownPts >= BEST_AVAIL_MIN && (!best || cp > best.seasonPoints)) {
        best = { id: cand.playerId, player: ix.player(cand.playerId), seasonPoints: r1(cp) };
      }
    }
    if (best) {
      claimed.add(best.id);
      row.bestAvailable = { player: best.player, seasonPoints: best.seasonPoints };
      row.optimalDiff = r1(best.seasonPoints - ownPts);
    } else {
      row.bestAvailable = null;
      row.optimalDiff = 0;
    }
    teamFilled[ix.posOf(pick.playerId)] = (teamFilled[ix.posOf(pick.playerId)] ?? 0) + 1;
  }
  return rows;
}

/** A team's raw draft quality: round-weighted average pick value (zero-sum
 * across the league, so it is centered on the field below, not used raw). */
function teamDraftRaw(rows: DraftReportRow[]): number {
  let wSum = 0, acc = 0;
  for (const r of rows) {
    const w = Math.max(1, 17 - r.round);
    wSum += w; acc += w * r.valueScore;
  }
  return wSum > 0 ? acc / wSum : 0;
}
function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.round(n * 10) / 10));
}

/** Map every team's raw draft value onto a 0-100 scale centered on B (73), so
 * the before/after comparison spreads both ways instead of sliding down. */
function endScoresByTeam(ix: Index, report: DraftReportRow[]): Map<number, number> {
  const raws = ix.snap.teams.map((t) => ({ id: t.id, raw: teamDraftRaw(report.filter((r) => r.teamId === t.id)) }));
  const mean = raws.reduce((s, x) => s + x.raw, 0) / Math.max(1, raws.length);
  const std = Math.sqrt(raws.reduce((s, x) => s + (x.raw - mean) ** 2, 0) / Math.max(1, raws.length)) || 1;
  return new Map(raws.map((x) => [x.id, clamp(73 + ((x.raw - mean) / std) * 7, 50, 94)]));
}

/** The whole-draft recap for one team: best/worst picks + before/after grade. */
function draftTeamRecap(team: SnapTeam, report: DraftReportRow[], endScore: number): DraftTeamRecap {
  const picks = report.filter((r) => r.teamId === team.id).sort((a, b) => a.overall - b.overall);
  const byValue = [...picks].sort((a, b) => b.valueScore - a.valueScore);
  return {
    teamId: team.id,
    picks,
    best: byValue.slice(0, 3),
    worst: byValue.slice(-3).reverse(),
    endScore,
    endGrade: gradeFromScore(endScore),
    postGrade: team.postDraftGrade ?? null,
    postScore: team.postDraftScore ?? null,
  };
}

// ---------------------------------------------------------------------------
// Assemble.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Scoring luck -- who ran into hot opponents, got hurt, or went cold.
// ---------------------------------------------------------------------------

/**
 * Hot is a score at least one standard deviation above that team's own season
 * average; cold is at least one below. Each one is a break, good or bad.
 */
export interface ScoringLuck {
  teamId: number;
  /** Good breaks, by week: the opponent was cold, or this team was hot. */
  foeCold: number[];
  hot: number[];
  /** Bad breaks, by week: the opponent was hot, injuries bit, or this team
   *  went cold. A cold week with injuries counts once, as hurt. */
  foeHot: number[];
  hurt: number[];
  cold: number[];
  /** The players whose absence cost most over the season, worst first. */
  missed: PlayerRef[];
  /** Good breaks minus bad ones. */
  net: number;
}

export interface UnluckyWeek {
  teamId: number;
  opponentId: number;
  week: number;
  points: number;
  opponentPoints: number;
  result: "W" | "L" | "T";
  /** Points against each team's own average. */
  vsAverage: number;
  foeVsAverage: number;
  /** Points of bad luck: the shortfall plus the opponent's extra. */
  swing: number;
  /** Who was out, when injuries cost a real number of points. */
  out: PlayerRef[];
}

/** Injuries are a break once they take this many points off the best lineup. */
const HURT_POINTS = 10;

/**
 * What injuries took off a team's best lineup in a week, valuing everyone at
 * his own average when healthy, so a hurt backup costs nothing. ESPN projects
 * a player at 0 when he is out; a bye looks the same, except that his whole
 * NFL team is idle.
 */
function injuryCosts(ix: Index) {
  const up = (e: SnapEntry) => (e.proj ?? 0) > 0 || e.points !== 0;
  const playing = new Set<string>();
  const healthy = new Map<string, number[]>();
  for (const w of ix.snap.weeks) for (const e of w.entries) {
    if (!up(e)) continue;
    playing.add(`${ix.player(e.playerId).proTeam}:${w.week}`);
    healthy.set(e.playerId, [...(healthy.get(e.playerId) ?? []), e.points]);
  }
  const usual = (id: string) => {
    const xs = healthy.get(id) ?? [];
    return xs.length >= 3 ? xs.reduce((n, x) => n + x, 0) / xs.length : 0;
  };
  // Tightest slots first, so the flex takes the best of whoever is left.
  const slots = ix.snap.starterSlots
    .flatMap((s) => Array<Pos[]>(s.count).fill(s.eligible))
    .filter((e) => !e.includes("K") && !e.includes("DEF"))
    .sort((a, b) => a.length - b.length);
  const best = (ids: string[]) => {
    const pool = [...ids].sort((a, b) => usual(b) - usual(a));
    return slots.flatMap((elig) => {
      const i = pool.findIndex((id) => elig.includes(ix.posOf(id)));
      return i < 0 ? [] : pool.splice(i, 1);
    });
  };
  const total = (ids: string[]) => ids.reduce((n, id) => n + usual(id), 0);
  return (teamId: number, week: number) => {
    const entries = ix.entries(teamId, week);
    const live = entries.filter(up).map((e) => e.playerId);
    const out = entries.filter((e) => !up(e) && playing.has(`${ix.player(e.playerId).proTeam}:${week}`)).map((e) => e.playerId);
    const full = best([...live, ...out]);
    return {
      points: total(full) - total(best(live)),
      out: full.filter((id) => out.includes(id) && usual(id) > 0).map((id) => ({ id, usual: usual(id) })),
    };
  };
}

function scoringLuck(ix: Index): { scoringLuck: ScoringLuck[]; unluckyWeeks: UnluckyWeek[] } {
  const { weekly } = standings(ix);
  const usual = new Map(ix.snap.teams.map((t) => {
    const xs = (weekly.get(t.id) ?? []).map((g) => g.pointsFor);
    const mean = xs.reduce((n, x) => n + x, 0) / Math.max(1, xs.length);
    const sd = Math.sqrt(xs.reduce((n, x) => n + (x - mean) ** 2, 0) / Math.max(1, xs.length - 1));
    return [t.id, { mean, sd }];
  }));
  const injuries = injuryCosts(ix);
  const unluckyWeeks: UnluckyWeek[] = [];
  const teams = ix.snap.teams.map((t) => {
    const mine = usual.get(t.id)!;
    const out = { teamId: t.id, foeCold: [] as number[], hot: [] as number[], foeHot: [] as number[], hurt: [] as number[], cold: [] as number[] };
    const lost = new Map<string, number>();
    let foeExtra = 0;
    for (const g of weekly.get(t.id) ?? []) {
      if (g.opponentId == null || g.result === "-") continue;
      const theirs = usual.get(g.opponentId)!;
      const me = g.pointsFor - mine.mean, foe = g.pointsAgainst - theirs.mean;
      foeExtra += foe;
      if (me >= mine.sd) out.hot.push(g.week);
      const injury = injuries(t.id, g.week);
      const hurt = injury.points >= HURT_POINTS;
      if (hurt) for (const p of injury.out) lost.set(p.id, (lost.get(p.id) ?? 0) + p.usual);
      if (hurt) out.hurt.push(g.week);
      else if (me <= -mine.sd) out.cold.push(g.week);
      if (foe >= theirs.sd) out.foeHot.push(g.week);
      if (foe <= -theirs.sd) out.foeCold.push(g.week);
      if (me <= -mine.sd || foe >= theirs.sd) unluckyWeeks.push({
        teamId: t.id, opponentId: g.opponentId, week: g.week, points: g.pointsFor, opponentPoints: g.pointsAgainst,
        result: g.result, vsAverage: r1(me), foeVsAverage: r1(foe), swing: r1(foe - me),
        out: hurt ? injury.out.map((p) => ix.player(p.id)) : [],
      });
    }
    const missed = [...lost].sort((a, b) => b[1] - a[1]).map(([id]) => ix.player(id));
    return { ...out, missed, net: out.foeCold.length + out.hot.length - out.foeHot.length - out.hurt.length - out.cold.length, foeExtra };
  });
  // Level on breaks: the one whose opponents scored less was luckier.
  teams.sort((a, b) => b.net - a.net || a.foeExtra - b.foeExtra);
  return {
    scoringLuck: teams.map(({ teamId, foeCold, hot, foeHot, hurt, cold, missed, net }) => ({ teamId, foeCold, hot, foeHot, hurt, cold, missed, net })),
    unluckyWeeks: unluckyWeeks.sort((a, b) => b.swing - a.swing),
  };
}

// ---------------------------------------------------------------------------
// Schedule luck -- real record vs an all-play (vs-the-whole-league) record.
// ---------------------------------------------------------------------------

function scheduleLuck(ix: Index): ScheduleLuck[] {
  type Acc = { apW: number; apL: number; apT: number; exp: number; lucky: LuckGame[]; unlucky: LuckGame[]; weekly: ScheduleLuck["weekly"]; actW: number; actL: number; actT: number };
  const acc = new Map<number, Acc>();
  for (const t of ix.snap.teams) acc.set(t.id, { apW: 0, apL: 0, apT: 0, exp: 0, lucky: [], unlucky: [], weekly: [], actW: 0, actL: 0, actT: 0 });

  for (const w of ix.weeks) {
    const rows: { teamId: number; pts: number; oppId: number; oppPts: number; result: "W" | "L" | "T" | "-" }[] = [];
    for (const t of ix.snap.teams) {
      const o = ix.oppByWeek.get(`${t.id}:${w}`);
      if (!o || o.oppId == null) continue;
      rows.push({ teamId: t.id, pts: o.myPts, oppId: o.oppId, oppPts: o.oppPts, result: o.result });
    }
    const n = rows.length;
    if (n < 2) continue;
    for (const me of rows) {
      let beaten = 0, tied = 0;
      for (const other of rows) {
        if (other.teamId === me.teamId) continue;
        if (me.pts > other.pts) beaten++;
        else if (me.pts === other.pts) tied++;
      }
      const a = acc.get(me.teamId)!;
      a.apW += beaten; a.apT += tied; a.apL += n - 1 - beaten - tied;
      a.exp += (beaten + 0.5 * tied) / (n - 1);
      if (me.result === "W") a.actW++;
      else if (me.result === "L") a.actL++;
      else if (me.result === "T") a.actT++;
      const half = (n - 1) / 2;
      const game: LuckGame = { week: w, opponentId: me.oppId, points: me.pts, opponentPoints: me.oppPts, beats: beaten, others: n - 1 };
      if (me.result !== "-") {
        const won = me.result === "W" ? 1 : me.result === "T" ? 0.5 : 0;
        a.weekly.push({ ...game, result: me.result, luck: r2(won - (beaten + 0.5 * tied) / (n - 1)) });
      }
      if (me.result === "W" && beaten < half) a.lucky.push(game);
      if (me.result === "L" && beaten > half) a.unlucky.push(game);
    }
  }

  return ix.snap.teams
    .map((t): ScheduleLuck => {
      const a = acc.get(t.id)!;
      const apGames = a.apW + a.apL + a.apT;
      return {
        teamId: t.id,
        actualWins: a.actW, actualLosses: a.actL, actualTies: a.actT,
        allPlayWins: a.apW, allPlayLosses: a.apL, allPlayTies: a.apT,
        allPlayPct: apGames ? r2((a.apW + 0.5 * a.apT) / apGames) : 0,
        expectedWins: r1(a.exp),
        luckWins: r1(a.actW - a.exp),
        luckyWins: a.lucky.sort((x, y) => x.beats - y.beats || x.week - y.week),
        weekly: a.weekly,
        unluckyLosses: a.unlucky.sort((x, y) => y.beats - x.beats || x.week - y.week),
      };
    })
    .sort((x, y) => y.luckWins - x.luckWins);
}

// ---------------------------------------------------------------------------
// Decisive moves -- the roster calls that actually swung a game.
// ---------------------------------------------------------------------------

function decisiveMoves(ix: Index): DecisiveMove[] {
  const BENCH = 20, IR = 21;
  const eligBySlot = new Map<number, Pos[]>();
  for (const s of ix.snap.starterSlots) eligBySlot.set(s.slotId, s.eligible);

  // How each player arrived on a team, so a decisive start can be tagged a
  // pickup / trade. Keep the latest arrival at or before the week in question.
  const arrivals = new Map<string, { week: number; kind: "add" | "trade" }[]>();
  for (const m of ix.snap.moves) {
    if (m.kind !== "add" && m.kind !== "trade") continue;
    const k = `${m.playerId}:${m.teamId}`;
    const a = arrivals.get(k);
    if (a) a.push({ week: m.week, kind: m.kind }); else arrivals.set(k, [{ week: m.week, kind: m.kind }]);
  }
  const arrivalKind = (playerId: string, teamId: number, week: number): "add" | "trade" | "draft" => {
    const a = (arrivals.get(`${playerId}:${teamId}`) ?? []).filter((x) => x.week <= week).sort((x, y) => y.week - x.week);
    return a.length ? a[0].kind : "draft";
  };

  const out: DecisiveMove[] = [];
  for (const t of ix.snap.teams) {
    for (const w of ix.weeks) {
      const o = ix.oppByWeek.get(`${t.id}:${w}`);
      if (!o || o.oppId == null || o.result === "T" || o.result === "-") continue;
      const margin = r2(Math.abs(o.myPts - o.oppPts));
      if (margin <= 0) continue;
      const entries = ix.entries(t.id, w);
      const started = entries.filter((e) => e.started && e.slotId !== BENCH && e.slotId !== IR);

      if (o.result === "W") {
        // a starter whose points alone covered the margin -- without him it is a loss
        for (const e of started) {
          if (e.points < margin) continue;
          const k = arrivalKind(e.playerId, t.id, w);
          out.push({
            teamId: t.id, week: w,
            kind: k === "add" ? "pickup" : k === "trade" ? "trade" : "start",
            player: ix.player(e.playerId), points: r1(e.points), margin: r1(margin),
            result: "W", opponentId: o.oppId, impact: r1(e.points),
          });
        }
      } else {
        // the single best bench-over-starter swap that would have flipped the loss
        const bench = entries.filter((e) => !e.started && e.slotId !== IR);
        let best: DecisiveMove | null = null;
        for (const b of bench) {
          const bpos = ix.posOf(b.playerId);
          for (const s of started) {
            const elig = eligBySlot.get(s.slotId);
            if (!elig || !elig.includes(bpos)) continue;
            const gain = b.points - s.points;
            if (gain <= margin) continue; // must actually flip the result
            if (!best || gain > best.points) {
              best = {
                teamId: t.id, week: w, kind: "bench",
                player: ix.player(b.playerId), points: r1(gain), margin: r1(margin),
                result: "L", opponentId: o.oppId,
                over: ix.player(s.playerId), overPoints: r1(s.points), impact: r1(gain),
              };
            }
          }
        }
        if (best) out.push(best);
      }
    }
  }
  return out.sort((a, b) => b.impact - a.impact);
}

const MOVE_KINDS: DecisiveMove["kind"][] = ["start", "pickup", "trade", "bench"];

/**
 * League highlight reel grouped so every category the managers asked about --
 * starts, pickups, trades, benches -- is represented, biggest first within each,
 * instead of one impact-sorted list the drafted studs would monopolise.
 */
function curateDecisive(moves: DecisiveMove[]): DecisiveMove[] {
  const caps: Record<DecisiveMove["kind"], number> = { start: 4, pickup: 3, trade: 3, bench: 3 };
  const out: DecisiveMove[] = [];
  for (const kind of MOVE_KINDS) out.push(...moves.filter((m) => m.kind === kind).slice(0, caps[kind]));
  return out;
}

/** One team's four most telling calls, with any pickup/trade/bench kept. */
function teamDecisive(moves: DecisiveMove[], teamId: number): DecisiveMove[] {
  const mine = moves.filter((m) => m.teamId === teamId);
  const picked: DecisiveMove[] = [];
  const used = new Set<DecisiveMove>();
  for (const kind of ["pickup", "trade", "bench"] as const) {
    const m = mine.find((x) => x.kind === kind);
    if (m) { picked.push(m); used.add(m); }
  }
  for (const m of mine) {
    if (picked.length >= 4) break;
    if (!used.has(m)) { picked.push(m); used.add(m); }
  }
  return picked.sort((a, b) => b.impact - a.impact).slice(0, 4);
}

export function buildRecap(snap: ShowSnapshot): ShowRecap {
  const ix = new Index(snap);
  const { recs, weekly } = standings(ix);
  const values = draftValues(ix);
  const allWaivers = waiverMoves(ix);
  const allTrades = trades(ix);
  const report = withBestAvailable(ix, draftReport(ix, values));
  const endScore = endScoresByTeam(ix, report);

  const pointsRank = new Map<number, number>();
  [...snap.teams]
    .sort((a, b) => (recs.get(b.id)!.pointsFor) - (recs.get(a.id)!.pointsFor))
    .forEach((t, i) => pointsRank.set(t.id, i + 1));

  // Per-team week scores for best/worst and graphs.
  const allWeekPerf: WeekPerf[] = [];
  for (const t of snap.teams) for (const w of ix.weeks) {
    const entries = ix.entries(t.id, w);
    if (entries.some((e) => e.started)) allWeekPerf.push(weekPerf(ix, t.id, w));
  }

  const managers = new Map<number, { line: ManagerLine; worstBlunder: Blunder | null }>();
  for (const t of snap.teams) managers.set(t.id, managerLine(ix, t.id));

  const schedLuck = scheduleLuck(ix);
  const allDecisive = decisiveMoves(ix);

  const teams: TeamRecap[] = snap.teams.map((team): TeamRecap => {
    const rec = recs.get(team.id)!;
    const myWeeks = allWeekPerf.filter((p) => p.teamId === team.id);
    const bestWeek = myWeeks.length ? myWeeks.reduce((b, p) => (p.points > b.points ? p : b)) : null;
    const worstWeek = myWeeks.length ? myWeeks.reduce((b, p) => (p.points < b.points ? p : b)) : null;
    const myValues = values.filter((v) => v.teamId === team.id);
    const mySkill = skillOnly(myValues);
    const steal = mySkill.length ? mySkill[0] : null;
    const bust = biggestBust(myValues);
    const myWaivers = allWaivers.filter((w) => w.teamId === team.id);
    const bestWaiver = myWaivers.length ? myWaivers[0] : null;
    const withRegret = [...myWaivers].sort((a, b) => b.regret - a.regret);
    const worstPickup = withRegret.length && withRegret[0].regret > 1 ? withRegret[0] : null;
    const myTrades = allTrades.filter((t) => t.sides.some((s) => s.teamId === team.id));
    const mgr = managers.get(team.id)!;

    // Team MVP: most points scored while started for this team.
    let mvp: TeamRecap["mvp"] = null;
    {
      const totals = new Map<string, number>();
      for (const w of ix.weeks) for (const e of ix.entries(team.id, w)) if (e.started) totals.set(e.playerId, (totals.get(e.playerId) ?? 0) + e.points);
      let bestId: string | null = null, best = -Infinity;
      for (const [id, pts] of totals) if (pts > best) { best = pts; bestId = id; }
      if (bestId) mvp = { ...ix.player(bestId), teamId: team.id, points: r1(best), weekly: playerWeeklyStarted(ix, bestId) };
    }

    const partial: TeamRecap = {
      team,
      wins: rec.wins, losses: rec.losses, ties: rec.ties,
      pointsFor: rec.pointsFor, pointsAgainst: rec.pointsAgainst,
      pointsRank: pointsRank.get(team.id)!,
      weekly: weekly.get(team.id)!,
      bestWeek, worstWeek, bestNext: nextTwo(myWeeks, "best"), worstNext: nextTwo(myWeeks, "worst"), mvp, steal, bust,
      draftPickCount: snap.draft.filter((p) => p.teamId === team.id).length,
      bestWaiver, worstPickup, waiverCount: myWaivers.length,
      trades: myTrades,
      management: mgr.line,
      blunder: mgr.worstBlunder,
      weeklyPeaks: weeklyPeaks(ix, team.id),
      weeklyCoaching: weeklyCoaching(ix, team.id),
      waiverLog: waiverLog(ix, team.id),
      faab: waiverFaab(ix, team.id),
      draftTeam: draftTeamRecap(team, report, endScore.get(team.id) ?? 73),
      scheduleLuck: schedLuck.find((s) => s.teamId === team.id) ?? null,
      decisiveMoves: teamDecisive(allDecisive, team.id),
      headline: "",
      roast: "",
    };
    partial.headline = teamHeadline(ix, partial);
    partial.roast = teamRoast(ix, partial);
    return partial;
  });

  // Scoreboard series for the graphs.
  const scoreboard: ScoreSeries[] = snap.teams.map((team) => {
    const byWeek = new Map(weekly.get(team.id)!.map((w) => [w.week, w]));
    return {
      team,
      pointsFor: ix.weeks.map((w) => (byWeek.has(w) ? byWeek.get(w)!.pointsFor : null)),
      pointsAgainst: ix.weeks.map((w) => (byWeek.has(w) ? byWeek.get(w)!.pointsAgainst : null)),
      total: recs.get(team.id)!.pointsFor,
    };
  });

  const topWeek = allWeekPerf.length ? allWeekPerf.reduce((b, p) => (p.points > b.points ? p : b)) : null;
  const lowWeek = allWeekPerf.length ? allWeekPerf.reduce((b, p) => (p.points < b.points ? p : b)) : null;

  // Blowout / nailbiter.
  let biggestBlowout: LeagueRecap["biggestBlowout"] = null;
  let closestGame: LeagueRecap["closestGame"] = null;
  for (const g of snap.schedule) {
    if (g.week > ix.lastWeek || g.awayId == null || g.homePts === g.awayPts) continue;
    const homeWon = g.homePts > g.awayPts;
    const line = {
      winnerTeamId: homeWon ? g.homeId : g.awayId,
      loserTeamId: homeWon ? g.awayId : g.homeId,
      winnerScore: r2(Math.max(g.homePts, g.awayPts)),
      loserScore: r2(Math.min(g.homePts, g.awayPts)),
      margin: r2(Math.abs(g.homePts - g.awayPts)),
      total: r2(g.homePts + g.awayPts),
      week: g.week,
    };
    if (!biggestBlowout || line.margin > biggestBlowout.margin) biggestBlowout = line;
    if (!closestGame || line.margin < closestGame.margin) closestGame = line;
  }

  // League MVP: most points scored while starting for anyone.
  let mvp: LeagueRecap["mvp"] = null;
  {
    const totals = new Map<string, { pts: number; teamId: number }>();
    for (const t of snap.teams) for (const w of ix.weeks) for (const e of ix.entries(t.id, w)) {
      if (!e.started) continue;
      const cur = totals.get(e.playerId) ?? { pts: 0, teamId: t.id };
      cur.pts += e.points; cur.teamId = t.id;
      totals.set(e.playerId, cur);
    }
    let bestId: string | null = null, best = -Infinity, bestTeam = 0;
    for (const [id, v] of totals) if (v.pts > best) { best = v.pts; bestId = id; bestTeam = v.teamId; }
    if (bestId) mvp = { ...ix.player(bestId), teamId: bestTeam, points: r1(best), weekly: playerWeeklyStarted(ix, bestId) };
  }

  const bestWaiver = allWaivers.length ? allWaivers[0] : null;
  const worstPickup = [...allWaivers].filter((w) => w.dropped).sort((a, b) => b.regret - a.regret)[0] ?? null;
  const headlineTrade = allTrades.filter((t) => !t.tooFresh).sort((a, b) => b.margin - a.margin)[0] ?? null;

  const managerLines = [...managers.values()].map((m) => m.line);
  const bestManager = managerLines.length ? managerLines.reduce((b, m) => (m.efficiency > b.efficiency ? m : b)) : null;
  const worstManager = managerLines.length ? managerLines.reduce((b, m) => (m.efficiency < b.efficiency ? m : b)) : null;
  const blunders = [...managers.values()].map((m) => m.worstBlunder).filter((b): b is Blunder => !!b);
  const biggestBlunder = blunders.length ? blunders.reduce((b, x) => (x.gap > b.gap ? x : b)) : null;

  // Coaching leaderboard: efficiency + each team's single worst start.
  const coaching: CoachLine[] = [...managers.values()]
    .map((m) => ({ line: m.line, worstStart: m.worstBlunder }))
    .sort((a, b) => b.line.efficiency - a.line.efficiency);

  const heroes = heroStarts(ix).slice(0, 6);
  const margins = marginByWeek(ix);
  const race = standingsByWeek(ix);
  const outliers = scoreOutliers(allWeekPerf);
  const lowDetail = lowWeek ? lowWeekDetail(ix, lowWeek) : null;
  const allMargins = marginGames(ix);
  const blowouts = [...allMargins].sort((a, b) => b.margin - a.margin).slice(0, 5);
  const nailbiters = [...allMargins, ...playoffGames(ix)].sort((a, b) => a.margin - b.margin).slice(0, 5);
  const posMvps = positionMvps(ix);
  const lineupTeams = positionLineup(ix, 2);
  const optStandings = optimalStandings(ix);
  const depth = depthLines(ix);
  const variability = variabilityLines(ix);
  const playerAvg = playerAverages(ix);
  const draftGrades: DraftGradeRow[] = snap.teams
    .map((t): DraftGradeRow => {
      const es = endScore.get(t.id) ?? 73;
      return {
        teamId: t.id,
        postGrade: t.postDraftGrade ?? null,
        postScore: t.postDraftScore ?? null,
        endGrade: gradeFromScore(es),
        endScore: es,
        delta: t.postDraftScore != null ? r1(es - t.postDraftScore) : null,
      };
    })
    .sort((a, b) => b.endScore - a.endScore);

  const league: LeagueRecap = {
    name: snap.league.name,
    season: snap.league.season,
    teamCount: snap.teams.length,
    weeks: ix.weeks,
    totalPoints: r1([...recs.values()].reduce((s, r) => s + r.pointsFor, 0)),
    scoreboard,
    topWeek, lowWeek, topNext: nextTwo(allWeekPerf, "best"), lowNext: nextTwo(allWeekPerf, "worst"),
    lowWeekDetail: lowDetail,
    biggestBlowout, closestGame,
    blowouts, nailbiters,
    marginByWeek: margins,
    mvp,
    steal: skillOnly(values)[0] ?? null,
    bust: biggestBust(values),
    bestWaiver,
    worstPickup: worstPickup && worstPickup.regret > 1 ? worstPickup : null,
    trades: allTrades,
    headlineTrade,
    bestManager, worstManager, biggestBlunder,
    coaching,
    scheduleLuck: schedLuck,
    ...scoringLuck(ix),
    decisiveMoves: curateDecisive(allDecisive),
    heroStarts: heroes,
    draftReport: report,
    draftGrades,
    positionMvps: posMvps,
    lineupMvps: lineupTeams[0] ?? [],
    lineupMvps2: lineupTeams[1] ?? [],
    optimalStandings: optStandings,
    depth,
    variability,
    playerAvg,
    standingsByWeek: race,
    scoreOutliers: outliers,
    scoringRanks: [...snap.teams].map((t) => ({ teamId: t.id, pointsFor: recs.get(t.id)!.pointsFor })).sort((a, b) => b.pointsFor - a.pointsFor),
  };

  return {
    league,
    teams,
    teamsById: Object.fromEntries(snap.teams.map((t) => [t.id, t])),
  };
}

export { Index };
