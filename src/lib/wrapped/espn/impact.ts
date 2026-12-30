/**
 * What each roster decision did to a season.
 *
 * Decisions are judged by replaying the week without them. A replay never uses
 * hindsight: an open slot goes to whoever was PROJECTED highest, the way a
 * manager would have set it, and then takes what that player really scored.
 *
 *   - A player WON a game if, with him out and the best eligible bench player
 *     in his slot, the win is no longer a win.
 *   - A trade's swing is the games that flip when the deal is undone.
 *   - A cut cost the points he scored after leaving, less what the player
 *     added for him scored in his place.
 *   - A pick is judged against the same position drafted in the same spot.
 *   - A loss was winnable if the team's own best lineup beats that opponent.
 */
import { Index, optimalTotal, trades, waiverMoves } from "./compute.ts";
import type { PlayerRef, Trade } from "./compute.ts";
import type { Pos, ShowSnapshot } from "./types.ts";

const IR = 21;
const r1 = (n: number) => Math.round(n * 10) / 10;

export type Arrival = "draft" | "pickup" | "trade";

/** One player's games won for one manager. */
export interface PlayerWins extends PlayerRef {
  teamId: number;
  arrival: Arrival;
  /** Week he joined, for the first win he decided. Null if drafted or no such win. */
  joined: number | null;
  /** Weeks the win depended on him. */
  weeks: number[];
  wins: number;
  startedPoints: number;
  /** Points per league week while started for this manager. */
  weekly: (number | null)[];
}

/** A start that was a real decision, went right, and won the game. */
export interface SmartStart {
  teamId: number;
  week: number;
  opponentId: number;
  margin: number;
  started: PlayerRef;
  startedPoints: number;
  over: PlayerRef;
  overPoints: number;
}

export interface Swap {
  bench: PlayerRef;
  benchPoints: number;
  started: PlayerRef;
  startedPoints: number;
}

/** One loss the manager had the players to win. */
export interface WinnableLoss {
  teamId: number;
  week: number;
  opponentId: number;
  margin: number;
  /** The single swap that flips it, when one is enough. */
  swap: Swap | null;
  /** The worst start/sit calls that week, biggest first, up to three. */
  swaps: Swap[];
}

/** A game whose result the deal changed. */
export interface Flip {
  week: number;
  /** The real margin, negative for a loss. */
  margin: number;
  /** The margin had the deal never happened. */
  without: number;
}

export interface TradeImpact {
  trade: Trade;
  /** teamId -> games gained (or lost) because of the deal. */
  winSwing: Record<number, number>;
  flips: Record<number, Flip[]>;
  winnerTeamId: number | null;
  loserTeamId: number | null;
}

export interface DropCost {
  teamId: number;
  week: number;
  dropped: PlayerRef;
  added: PlayerRef;
  /** Weeks lost that starting the dropped player would have won. */
  weeks: number[];
  /** Points he scored after the cut, minus the ones his replacement gave. */
  points: number;
}

export interface DraftPick extends PlayerRef {
  teamId: number;
  overall: number;
  round: number;
  /** Season points, whoever's roster he was on. */
  points: number;
  /** The next three players drafted at the position, whoever took them. */
  next: (PlayerRef & { overall: number; points: number })[];
  /** The one of the three left out of the average, when he alone would make
   *  this pick look like a steal or a bust. */
  skipped: string | null;
  /** The average season points of the rest. */
  peerPoints: number;
  /** points - peerPoints, or even when leaving one out would flip the sign. */
  versus: number;
}

/** The season replayed with the next player at the position picked instead. */
export interface WhatIf {
  next: PlayerRef;
  overall: number;
  points: number;
  wins: number;
  losses: number;
  ties: number;
}

/** An early back or receiver, and the better one who was still there. */
export interface DraftMiss {
  pick: DraftPick;
  passed: DraftPick;
  /** Season points left on the board. */
  points: number;
  /** The season with the other player drafted. */
  season: WhatIf;
  /** Points by week for each. Null for a bye or a missed week. */
  weekly: { pick: (number | null)[]; passed: (number | null)[] };
}

/** A manager's best pick, against the next three drafted at his position. */
export interface DraftHit {
  pick: DraftPick;
  /** The season with the next player at the position drafted instead. */
  season: WhatIf;
  /** Points by week: his, and the three others' average with a missed week as 0. */
  weekly: { pick: (number | null)[]; next: number[] };
}

/** A player's season for the MVP and all-league teams. */
export interface PlayerSeason extends PlayerRef {
  /** The team that got the most out of him. */
  teamId: number;
  points: number;
  average: number;
  /** Null for a bye or a missed week. */
  weekly: (number | null)[];
  /** Season points above a freely available player at his position. */
  value: number;
}

export interface Performance extends PlayerRef {
  points: number;
  proj: number;
}

export interface Impact {
  playerWins: PlayerWins[];
  smartStarts: SmartStart[];
  winnable: WinnableLoss[];
  trades: TradeImpact[];
  dropCosts: DropCost[];
  /** Every pick in draft order. */
  draft: DraftPick[];
  /** Best season first. */
  seasons: PlayerSeason[];
  /** Kickers and defenses, most points first. They sit out the MVP race. */
  specialists: PlayerSeason[];
  whatIf: (pick: DraftPick) => WhatIf | null;
  /** Each manager's costliest early miss, biggest first. */
  misses: DraftMiss[];
  /** Each manager's best pick against the next three at his position, best first. */
  hits: DraftHit[];
  /** What the team paid for a player off waivers. 0 for a free agent. */
  paid: (teamId: number, playerId: string) => number;
  /** The three biggest scores, or the three furthest under projection. */
  performances: (teamId: number, week: number, kind: "best" | "worst") => Performance[];
}

/** The last startable player at each position in a 12-team league. */
const REPLACEMENT: Partial<Record<Pos, number>> = { QB: 13, RB: 31, WR: 31, TE: 13 };

/** One of three is an outlier when he is this many points from the nearer of
 *  the other two, and more than twice as far as those two are apart. */
const OUTLIER_POINTS = 60;

/**
 * Who to leave out of a pick's comparison: one bust can't make him a steal,
 * and one breakout can't make him a bust. An outlier the other way stays in,
 * because leaving him out would only exaggerate the pick.
 */
function outlier<T extends { points: number }>(points: number, next: T[]): T | null {
  if (next.length < 3) return null;
  const [low, mid, high] = [...next].sort((a, b) => a.points - b.points);
  const alone = (gap: number, rest: number) => gap >= OUTLIER_POINTS && gap > 2 * rest;
  const versus = points - next.reduce((n, x) => n + x.points, 0) / next.length;
  if (versus > 0 && alone(mid.points - low.points, high.points - mid.points)) return low;
  if (versus < 0 && alone(high.points - mid.points, mid.points - low.points)) return high;
  return null;
}

/** Passing somebody up only matters on the big picks, and by a lot. */
const MISS_ROUNDS = 3;
const MISS_POINTS = 75;

export function buildImpact(snap: ShowSnapshot): Impact {
  const ix = new Index(snap);
  const elig = new Map<number, Pos[]>(snap.starterSlots.map((s) => [s.slotId, s.eligible]));
  const optimal = (ids: string[], w: number) =>
    optimalTotal(ids.map((id) => ({ pos: ix.posOf(id), points: ix.pointsOf(id, w) })), snap.starterSlots);
  const game = (teamId: number, w: number) => {
    const g = ix.oppByWeek.get(`${teamId}:${w}`);
    return g && g.oppId != null ? { ...g, oppId: g.oppId } : null;
  };

  const joinedBy = (playerId: string, teamId: number, w: number) => snap.moves
    .filter((m) => m.playerId === playerId && m.teamId === teamId && m.week <= w && m.kind !== "drop")
    .sort((a, b) => b.week - a.week)[0];
  const arrival = (playerId: string, teamId: number, w: number): Arrival => {
    const last = joinedBy(playerId, teamId, w);
    return !last ? "draft" : last.kind === "trade" ? "trade" : "pickup";
  };

  const projections = new Map<string, number>();
  for (const w of snap.weeks) for (const e of w.entries) projections.set(`${e.playerId}:${w.week}`, e.proj ?? 0);
  const projOf = (id: string, w: number) => projections.get(`${id}:${w}`) ?? 0;

  /** Points the team's lineup changes by with `out` gone and `into` added. */
  const replay = (teamId: number, w: number, out: string[], into: string[]): number => {
    const entries = ix.entries(teamId, w).filter((e) => e.slotId !== IR);
    const here = new Set(entries.map((e) => e.playerId));
    const lineup = entries.filter((e) => e.started).map((e) => ({ id: e.playerId, slot: e.slotId }));
    const actual = lineup.reduce((n, e) => n + ix.pointsOf(e.id, w), 0);
    const added = into.filter((id) => !here.has(id));
    let pool = [...entries.filter((e) => !e.started).map((e) => e.playerId), ...added]
      .filter((id) => !out.includes(id) && projOf(id, w) > 0)
      .sort((a, b) => projOf(b, w) - projOf(a, w));
    const fits = (id: string, slot: number) => (elig.get(slot) ?? []).includes(ix.posOf(id));
    const next = lineup.map((e) => {
      if (!out.includes(e.id)) return e;
      // The player he was swapped for steps straight into his spot.
      const id = pool.find((x) => added.includes(x) && fits(x, e.slot)) ?? pool.find((x) => fits(x, e.slot));
      pool = pool.filter((x) => x !== id);
      return { id: id ?? "", slot: e.slot };
    });
    for (const id of added.filter((x) => pool.includes(x))) {
      const weakest = next.filter((e) => fits(id, e.slot)).sort((a, b) => projOf(a.id, w) - projOf(b.id, w))[0];
      if (weakest && projOf(weakest.id, w) < projOf(id, w)) weakest.id = id;
    }
    return next.reduce((n, e) => n + ix.pointsOf(e.id, w), 0) - actual;
  };

  const drafted = new Map(snap.draft.map((d) => [d.playerId, d.round]));
  const smartStarts: SmartStart[] = [];
  const byPlayer = new Map<string, PlayerWins>();
  const winnable: WinnableLoss[] = [];

  for (const t of snap.teams) for (const w of ix.weeks) {
    const g = game(t.id, w);
    if (!g) continue;
    const entries = ix.entries(t.id, w).filter((e) => e.slotId !== IR);
    const started = entries.filter((e) => e.started);
    const bench = entries.filter((e) => !e.started);
    const margin = Math.abs(g.myPts - g.oppPts);

    for (const e of started) {
      const how = arrival(e.playerId, t.id, w);
      const key = `${t.id}:${e.playerId}:${how}`;
      const row = byPlayer.get(key) ?? { ...ix.player(e.playerId), teamId: t.id, arrival: how, joined: null, weeks: [], wins: 0, startedPoints: 0, weekly: ix.weeks.map(() => null) };
      byPlayer.set(key, row);
      row.startedPoints += e.points;
      row.weekly[ix.weeks.indexOf(w)] = r1(e.points);
      if (g.result !== "W") continue;
      const ok = elig.get(e.slotId) ?? [];
      const sub = Math.max(0, ...bench.filter((b) => ok.includes(ix.posOf(b.playerId))).map((b) => b.points));
      if (g.myPts - e.points + sub > g.oppPts) continue;
      row.joined ??= joinedBy(e.playerId, t.id, w)?.week ?? null;
      row.weeks.push(w);
      row.wins++;
    }

    // Worth a mention only if it was a real decision: not an early-round
    // player anyone would start, and projected no better than the man he sat.
    if (g.result === "W") for (const e of started) {
      const pos = ix.posOf(e.playerId);
      if (pos === "K" || pos === "DEF" || (drafted.get(e.playerId) ?? 99) <= 3) continue;
      const over = bench
        .filter((b) => (elig.get(e.slotId) ?? []).includes(ix.posOf(b.playerId)) && (b.proj ?? 0) > 0)
        .sort((a, b) => (b.proj ?? 0) - (a.proj ?? 0))[0];
      if (!over || (e.proj ?? 0) > (over.proj ?? 0) + 3 || g.myPts - e.points + over.points > g.oppPts || e.points - over.points < 8) continue;
      smartStarts.push({
        teamId: t.id, week: w, opponentId: g.oppId, margin: r1(margin),
        started: ix.player(e.playerId), startedPoints: r1(e.points),
        over: ix.player(over.playerId), overPoints: r1(over.points),
      });
    }

    if (g.result === "L" && optimal(entries.map((e) => e.playerId), w) > g.oppPts) {
      const fits = (b: string, slot: number) => (elig.get(slot) ?? []).includes(ix.posOf(b));
      const calls = bench
        .flatMap((b) => started.filter((s) => fits(b.playerId, s.slotId)).map((s) => ({ b, s, gain: b.points - s.points })))
        .sort((x, y) => y.gain - x.gain);
      const used = new Set<string>();
      const swaps: Swap[] = [];
      for (const { b, s, gain } of calls) {
        if (gain < 1 || swaps.length === 3 || used.has(b.playerId) || used.has(s.playerId)) continue;
        used.add(b.playerId).add(s.playerId);
        swaps.push({ bench: ix.player(b.playerId), benchPoints: r1(b.points), started: ix.player(s.playerId), startedPoints: r1(s.points) });
      }
      winnable.push({
        teamId: t.id, week: w, opponentId: g.oppId, margin: r1(margin),
        swap: calls[0].gain > margin ? swaps[0] : null, swaps,
      });
    }
  }
  smartStarts.sort((a, b) => b.startedPoints - b.overPoints - (a.startedPoints - a.overPoints));

  const playerWins = [...byPlayer.values()]
    .map((p) => ({ ...p, startedPoints: r1(p.startedPoints) }))
    .sort((a, b) => b.wins - a.wins || b.startedPoints - a.startedPoints);

  const tradeImpacts = trades(ix).map((trade): TradeImpact => {
    const got = new Map(trade.sides.map((s) => [s.teamId, s.received.map((p) => p.playerId)]));
    // Points a side's lineup changes by if the deal is undone.
    const undo = (teamId: number, w: number) => {
      const mine = got.get(teamId);
      if (!mine) return 0;
      return replay(teamId, w, mine, trade.sides.filter((s) => s.teamId !== teamId).flatMap((s) => s.received.map((p) => p.playerId)));
    };
    const winSwing: Record<number, number> = {};
    const flips: Record<number, Flip[]> = {};
    for (const s of trade.sides) {
      flips[s.teamId] = [];
      for (const w of ix.weeks) {
        const g = w >= trade.week ? game(s.teamId, w) : null;
        if (!g) continue;
        const real = g.myPts - g.oppPts;
        const without = real + undo(s.teamId, w) - undo(g.oppId, w);
        if (real > 0 !== without > 0) flips[s.teamId].push({ week: w, margin: r1(real), without: r1(without) });
      }
      winSwing[s.teamId] = flips[s.teamId].reduce((n, f) => n + (f.margin > 0 ? 1 : -1), 0);
    }
    const order = [...trade.sides].sort((a, b) => winSwing[b.teamId] - winSwing[a.teamId]);
    const hi = order[0].teamId, lo = order[order.length - 1].teamId;
    const decided = winSwing[hi] !== winSwing[lo];
    return { trade, winSwing, flips, winnerTeamId: decided ? hi : null, loserTeamId: decided ? lo : null };
  }).sort((a, b) => {
    const gap = (x: TradeImpact) => Math.max(...Object.values(x.winSwing)) - Math.min(...Object.values(x.winSwing));
    return gap(b) - gap(a) || a.trade.week - b.trade.week;
  });

  const dropCosts: DropCost[] = [];
  for (const m of waiverMoves(ix)) {
    if (!m.dropped || m.dropped.pos === "K" || m.dropped.pos === "DEF") continue;
    const id = m.dropped.playerId;
    const weeks: number[] = [];
    let points = 0;
    for (const w of ix.weeks) {
      const g = w >= m.week ? game(m.teamId, w) : null;
      if (!g || ix.roster(m.teamId, w).includes(id)) continue;
      const pts = ix.pointsOf(id, w);
      points += pts - (ix.roster(m.teamId, w).includes(m.playerId) ? ix.pointsOf(m.playerId, w) : 0);
      const worst = Math.min(...ix.entries(m.teamId, w)
        .filter((e) => e.started && (elig.get(e.slotId) ?? []).includes(m.dropped!.pos)).map((e) => e.points));
      if (g.result === "L" && pts - worst > g.oppPts - g.myPts) weeks.push(w);
    }
    if (weeks.length && points > 0) dropCosts.push({
      teamId: m.teamId, week: m.week, dropped: m.dropped, weeks, points: r1(points),
      added: { playerId: m.playerId, name: m.name, pos: m.pos, proTeam: m.proTeam },
    });
  }
  dropCosts.sort((a, b) => b.points - a.points);

  const season = (id: string) => ix.weeks.reduce((n, w) => n + ix.pointsOf(id, w), 0);
  const picks = [...snap.draft].sort((a, b) => a.overall - b.overall);
  const draft = picks.map((p): DraftPick => {
    const next = picks
      .filter((x) => x.overall > p.overall && ix.posOf(x.playerId) === ix.posOf(p.playerId))
      .slice(0, 3)
      .map((x) => ({ ...ix.player(x.playerId), overall: x.overall, points: r1(season(x.playerId)) }));
    const points = season(p.playerId);
    // The last pick at a position has nobody after him, so he counts as even.
    const skipped = outlier(points, next);
    const peers = next.filter((x) => x !== skipped);
    const peerPoints = peers.length ? peers.reduce((n, x) => n + x.points, 0) / peers.length : points;
    // Leaving one out can cancel a steal or a bust, not turn it into the other.
    const versus = points - peerPoints;
    const flipped = skipped != null && versus * (points - next.reduce((n, x) => n + x.points, 0) / next.length) < 0;
    return {
      ...ix.player(p.playerId), teamId: p.teamId, overall: p.overall, round: p.round,
      points: r1(points), peerPoints: r1(peerPoints), versus: flipped ? 0 : r1(versus), next, skipped: skipped?.playerId ?? null,
    };
  });

  const weeklyOf = (id: string) =>
    ix.weeks.map((w) => (projOf(id, w) > 0 || ix.pointsOf(id, w) !== 0 ? r1(ix.pointsOf(id, w)) : null));

  const withInstead = (pick: DraftPick, next: DraftPick): WhatIf => {
    const out = { wins: 0, losses: 0, ties: 0 };
    for (const w of ix.weeks) {
      const g = game(pick.teamId, w);
      if (!g) continue;
      const gap = g.myPts + replay(pick.teamId, w, [pick.playerId], [next.playerId])
        - g.oppPts - replay(g.oppId, w, [next.playerId], []);
      if (gap > 0) out.wins++;
      else if (gap < 0) out.losses++;
      else out.ties++;
    }
    return { next: { playerId: next.playerId, name: next.name, pos: next.pos, proTeam: next.proTeam }, overall: next.overall, points: next.points, ...out };
  };
  const whatIf = (pick: DraftPick): WhatIf | null => {
    const next = draft.find((d) => d.overall > pick.overall && d.pos === pick.pos && d.teamId !== pick.teamId);
    return next ? withInstead(pick, next) : null;
  };

  const hits = snap.teams.flatMap((t): DraftHit[] => {
    const pick = draft
      .filter((d) => d.teamId === t.id && skill(d) && d.next.length === 3 && d.versus > 0)
      .sort((a, b) => b.versus - a.versus)[0];
    const season = pick && whatIf(pick);
    const peers = pick?.next.filter((x) => x.playerId !== pick.skipped) ?? [];
    return season ? [{
      pick, season,
      weekly: {
        pick: weeklyOf(pick.playerId),
        next: ix.weeks.map((w) => r1(peers.reduce((n, x) => n + ix.pointsOf(x.playerId, w), 0) / peers.length)),
      },
    }] : [];
  }).sort((a, b) => b.pick.versus - a.pick.versus);

  // Backs and receivers are one pool here, because early on you choose between
  // them. Only a player who went within a round counts: any later and nobody
  // expected him to be this good, so nobody passed him up.
  const flex = (d: DraftPick) => d.pos === "RB" || d.pos === "WR";
  const misses = snap.teams.flatMap((t): DraftMiss[] => {
    const all = draft.filter((d) => d.teamId === t.id && d.round <= MISS_ROUNDS && flex(d)).flatMap((pick) => {
      const passed = draft
        .filter((d) => flex(d) && d.teamId !== t.id && d.overall > pick.overall && d.overall <= pick.overall + snap.teams.length)
        .sort((a, b) => b.points - a.points)[0];
      return passed ? [{ pick, passed, points: r1(passed.points - pick.points) }] : [];
    });
    const worst = all.sort((a, b) => b.points - a.points)[0];
    return worst && worst.points >= MISS_POINTS ? [{ ...worst, 
      season: withInstead(worst.pick, worst.passed),
      weekly: { pick: weeklyOf(worst.pick.playerId), passed: weeklyOf(worst.passed.playerId) },
    }] : [];
  }).sort((a, b) => b.points - a.points);

  const startedFor = new Map<string, Map<number, number>>();
  for (const w of snap.weeks) if (w.week <= ix.lastWeek) for (const e of w.entries) {
    const m = startedFor.get(e.playerId) ?? new Map<number, number>();
    startedFor.set(e.playerId, m);
    m.set(w.teamId, (m.get(w.teamId) ?? 0) + (e.started ? e.points : 0));
  }
  const totals = [...startedFor].map(([id, byTeam]) => {
    const weekly = weeklyOf(id);
    const played = weekly.filter((x) => x != null);
    const points = season(id);
    return {
      ...ix.player(id), teamId: [...byTeam].sort((a, b) => b[1] - a[1])[0][0],
      points: r1(points), average: r1(points / Math.max(1, played.length)), weekly,
    };
  });
  const seasons = totals
    .flatMap((p): PlayerSeason[] => {
      const n = REPLACEMENT[p.pos];
      if (!n) return [];
      const ranked = totals.filter((x) => x.pos === p.pos).map((x) => x.points).sort((a, b) => b - a);
      return [{ ...p, value: r1(p.points - (ranked[n - 1] ?? 0)) }];
    })
    .sort((a, b) => b.value - a.value);

  const specialists = totals
    .filter((p) => p.pos === "K" || p.pos === "DEF")
    .map((p): PlayerSeason => ({ ...p, value: 0 }))
    .sort((a, b) => b.points - a.points);

  const paid = (teamId: number, playerId: string) =>
    Math.max(0, ...(snap.waiverBids ?? []).filter((b) => b.won && b.teamId === teamId && b.playerId === playerId).map((b) => b.bid));

  const performances = (teamId: number, week: number, kind: "best" | "worst") =>
    ix.entries(teamId, week)
      .filter((e) => e.started)
      .map((e): Performance => ({ ...ix.player(e.playerId), points: r1(e.points), proj: r1(e.proj ?? 0) }))
      .sort((a, b) => (kind === "best" ? b.points - a.points : a.points - a.proj - (b.points - b.proj)))
      .slice(0, 3);

  return { playerWins, smartStarts, winnable, trades: tradeImpacts, dropCosts, draft, seasons, specialists, whatIf, misses, hits, paid, performances };
}

const skill = (d: DraftPick) => d.pos !== "K" && d.pos !== "DEF";

/** Picks from round 5 on that far outscored the next three at their position. */
export function draftSteals(draft: DraftPick[]): DraftPick[] {
  return draft.filter((d) => skill(d) && d.round >= 5 && d.versus >= 40).sort((a, b) => b.versus - a.versus);
}

/** Early picks that fell far short of the next three at their position. */
export function draftBusts(draft: DraftPick[]): DraftPick[] {
  return draft.filter((d) => skill(d) && d.round <= 6 && d.versus <= -40).sort((a, b) => a.versus - b.versus);
}

/** A whole draft against the next three taken at each position. */
export function draftVersus(draft: DraftPick[], teamId: number): number {
  return Math.round(draft.filter((d) => d.teamId === teamId && skill(d)).reduce((n, d) => n + d.versus, 0));
}

/** The end-of-season grade, from the same total "who drafted best" ranks by. */
export function draftGrade(versus: number): string {
  const scale: [number, string][] = [
    [400, "A+"], [300, "A"], [225, "A-"], [150, "B+"], [100, "B"], [50, "B-"],
    [0, "C+"], [-75, "C"], [-150, "C-"], [-300, "D"],
  ];
  return scale.find(([min]) => versus >= min)?.[1] ?? "F";
}
