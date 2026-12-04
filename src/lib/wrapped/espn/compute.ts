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
  ShowSnapshot,
  SnapSlot,
  SnapTeam,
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

export interface TeamWeekLine {
  week: number;
  pointsFor: number;
  pointsAgainst: number;
  margin: number;
  result: "W" | "L" | "T" | "-";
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
  mvp: (PlayerRef & { points: number }) | null;
  steal: DraftValue | null;
  bust: DraftValue | null;
  draftPickCount: number;
  bestWaiver: WaiverMove | null;
  worstPickup: WaiverMove | null;
  waiverCount: number;
  trades: Trade[];
  management: ManagerLine;
  blunder: Blunder | null;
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
  biggestBlowout: { winnerTeamId: number; loserTeamId: number; winnerScore: number; loserScore: number; margin: number; week: number } | null;
  closestGame: { winnerTeamId: number; loserTeamId: number; winnerScore: number; loserScore: number; margin: number; week: number } | null;
  mvp: (PlayerRef & { teamId: number; points: number }) | null;
  steal: DraftValue | null;
  bust: DraftValue | null;
  bestWaiver: WaiverMove | null;
  worstPickup: WaiverMove | null;
  trades: Trade[];
  headlineTrade: Trade | null;
  bestManager: ManagerLine | null;
  worstManager: ManagerLine | null;
  biggestBlunder: Blunder | null;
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

  constructor(snap: ShowSnapshot) {
    this.snap = snap;
    this.lastWeek = snap.league.completedThroughWeek;
    this.weeks = Array.from({ length: this.lastWeek }, (_, i) => i + 1);
    for (const t of snap.teams) this.teamById.set(t.id, t);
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
    weekly.get(g.homeId)!.push({ week: g.week, pointsFor: r2(g.homePts), pointsAgainst: r2(g.awayPts), margin: r2(g.homePts - g.awayPts), result: hr });
    weekly.get(g.awayId)!.push({ week: g.week, pointsFor: r2(g.awayPts), pointsAgainst: r2(g.homePts), margin: r2(g.awayPts - g.homePts), result: ar });
  }
  for (const r of recs.values()) { r.pointsFor = r2(r.pointsFor); r.pointsAgainst = r2(r.pointsAgainst); }
  for (const list of weekly.values()) list.sort((x, y) => x.week - y.week);
  return { recs, weekly };
}

// ---------------------------------------------------------------------------
// Week performances (best / worst), with contributors.
// ---------------------------------------------------------------------------

function weekPerf(ix: Index, teamId: number, week: number): WeekPerf {
  const entries = ix.entries(teamId, week).filter((e) => e.started);
  const starters: Contributor[] = entries
    .map((e) => ({ ...ix.player(e.playerId), points: r2(e.points), slot: slotLabel(ix, e.slotId) }))
    .sort((a, b) => b.points - a.points);
  const points = r2(starters.reduce((s, c) => s + c.points, 0));
  return { teamId, week, points, starters };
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
      return { teamId, received: receivedRefs, positionsGained, swing: r1(swing) };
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

function teamRoast(ix: Index, t: TeamRecap): string {
  const s = t.team.id;
  const mgr = t.team.manager;
  const lines: string[] = [];
  if (t.management.leftOnBench > 60) lines.push(`${mgr} left ${r1(t.management.leftOnBench)} points stapled to the bench — a whole extra player's season, wasted.`);
  if (t.blunder && t.blunder.gap > 12) lines.push(`Week ${t.blunder.week}: started ${t.blunder.started.name} (${t.blunder.started.points}) over ${t.blunder.benched.name} (${t.blunder.benched.points}). Bold. Wrong, but bold.`);
  if (t.bust) lines.push(`Spent pick ${t.bust.overall} on ${t.bust.name} and got ${t.bust.startedPoints} startable points for the trouble.`);
  if (t.worstPickup && t.worstPickup.regret > 10 && t.worstPickup.dropped) lines.push(`Dropped ${t.worstPickup.dropped.name} to grab ${t.worstPickup.name}. ${t.worstPickup.dropped.name} would've helped more. Oops.`);
  if (t.losses > t.wins && t.pointsRank <= 4) lines.push(`Top-${t.pointsRank} in scoring and still losing — a special kind of unlucky, or a special kind of scheduling karma.`);
  if (!lines.length) lines.push(`${mgr} ran a tidy ship this year. Suspiciously tidy. We're watching.`);
  return pick(lines, s);
}

// ---------------------------------------------------------------------------
// Assemble.
// ---------------------------------------------------------------------------

export function buildRecap(snap: ShowSnapshot): ShowRecap {
  const ix = new Index(snap);
  const { recs, weekly } = standings(ix);
  const values = draftValues(ix);
  const allWaivers = waiverMoves(ix);
  const allTrades = trades(ix);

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
      if (bestId) mvp = { ...ix.player(bestId), points: r1(best) };
    }

    const partial: TeamRecap = {
      team,
      wins: rec.wins, losses: rec.losses, ties: rec.ties,
      pointsFor: rec.pointsFor, pointsAgainst: rec.pointsAgainst,
      pointsRank: pointsRank.get(team.id)!,
      weekly: weekly.get(team.id)!,
      bestWeek, worstWeek, mvp, steal, bust,
      draftPickCount: snap.draft.filter((p) => p.teamId === team.id).length,
      bestWaiver, worstPickup, waiverCount: myWaivers.length,
      trades: myTrades,
      management: mgr.line,
      blunder: mgr.worstBlunder,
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
    if (bestId) mvp = { ...ix.player(bestId), teamId: bestTeam, points: r1(best) };
  }

  const bestWaiver = allWaivers.length ? allWaivers[0] : null;
  const worstPickup = [...allWaivers].filter((w) => w.dropped).sort((a, b) => b.regret - a.regret)[0] ?? null;
  const headlineTrade = allTrades.filter((t) => !t.tooFresh).sort((a, b) => b.margin - a.margin)[0] ?? null;

  const managerLines = [...managers.values()].map((m) => m.line);
  const bestManager = managerLines.length ? managerLines.reduce((b, m) => (m.efficiency > b.efficiency ? m : b)) : null;
  const worstManager = managerLines.length ? managerLines.reduce((b, m) => (m.efficiency < b.efficiency ? m : b)) : null;
  const blunders = [...managers.values()].map((m) => m.worstBlunder).filter((b): b is Blunder => !!b);
  const biggestBlunder = blunders.length ? blunders.reduce((b, x) => (x.gap > b.gap ? x : b)) : null;

  const league: LeagueRecap = {
    name: snap.league.name,
    season: snap.league.season,
    teamCount: snap.teams.length,
    weeks: ix.weeks,
    totalPoints: r1([...recs.values()].reduce((s, r) => s + r.pointsFor, 0)),
    scoreboard,
    topWeek, lowWeek,
    biggestBlowout, closestGame,
    mvp,
    steal: skillOnly(values)[0] ?? null,
    bust: biggestBust(values),
    bestWaiver,
    worstPickup: worstPickup && worstPickup.regret > 1 ? worstPickup : null,
    trades: allTrades,
    headlineTrade,
    bestManager, worstManager, biggestBlunder,
    scoringRanks: [...snap.teams].map((t) => ({ teamId: t.id, pointsFor: recs.get(t.id)!.pointsFor })).sort((a, b) => b.pointsFor - a.pointsFor),
  };

  return {
    league,
    teams,
    teamsById: Object.fromEntries(snap.teams.map((t) => [t.id, t])),
  };
}

export { Index };
