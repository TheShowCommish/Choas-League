/**
 * Win impact: the only currency the recap trades in.
 *
 * Points that never changed a result are noise, so every roster decision here
 * is measured in games. The rule is always the same counterfactual: replay that
 * week without the decision and see whether the result flips.
 *
 *   - A player WON a game if, with him out and the best eligible bench player
 *     in his slot, the win is no longer a win.
 *   - A trade's swing is the team's record since the deal minus its record had
 *     the deal been reversed.
 *   - A dropped player COST a game if starting him would have flipped a loss.
 *   - A loss was winnable if the team's own best lineup beats that opponent.
 */
import { Index, optimalTotal, trades, waiverMoves, draftValues } from "./compute.ts";
import type { PlayerRef, Trade, DraftValue } from "./compute.ts";
import type { Pos, ShowSnapshot } from "./types.ts";

const IR = 21;
const r1 = (n: number) => Math.round(n * 10) / 10;

export type Arrival = "draft" | "pickup" | "trade";

/** One player's games won for one manager. */
export interface PlayerWins extends PlayerRef {
  teamId: number;
  arrival: Arrival;
  /** Weeks the win depended on him. */
  weeks: number[];
  wins: number;
  startedPoints: number;
  /** Points per league week while started for this manager. */
  weekly: (number | null)[];
}

/** One start that decided a win. */
export interface WinningCall {
  teamId: number;
  week: number;
  arrival: Arrival;
  player: PlayerRef;
  points: number;
  proj: number;
  margin: number;
  opponentId: number;
}

/** One loss the manager had the players to win. */
export interface WinnableLoss {
  teamId: number;
  week: number;
  opponentId: number;
  margin: number;
  /** The single swap that flips it, when one is enough. */
  swap: { bench: PlayerRef; benchPoints: number; started: PlayerRef; startedPoints: number } | null;
}

export interface TradeImpact {
  trade: Trade;
  /** teamId -> games gained (or lost) because of the deal. */
  winSwing: Record<number, number>;
  winnerTeamId: number | null;
  loserTeamId: number | null;
}

export interface DropCost {
  teamId: number;
  week: number;
  dropped: PlayerRef;
  added: PlayerRef;
  /** Losses that starting the dropped player would have flipped. */
  losses: number;
}

export interface DraftWin extends DraftValue {
  wins: number;
}

export interface Impact {
  playerWins: PlayerWins[];
  winningCalls: WinningCall[];
  winnable: WinnableLoss[];
  trades: TradeImpact[];
  dropCosts: DropCost[];
  /** Every pick with the games it won, in draft order. */
  draft: DraftWin[];
}

export function buildImpact(snap: ShowSnapshot): Impact {
  const ix = new Index(snap);
  const elig = new Map<number, Pos[]>(snap.starterSlots.map((s) => [s.slotId, s.eligible]));
  const optimal = (ids: string[], w: number) =>
    optimalTotal(ids.map((id) => ({ pos: ix.posOf(id), points: ix.pointsOf(id, w) })), snap.starterSlots);
  const game = (teamId: number, w: number) => {
    const g = ix.oppByWeek.get(`${teamId}:${w}`);
    return g && g.oppId != null ? { ...g, oppId: g.oppId } : null;
  };

  const arrival = (playerId: string, teamId: number, w: number): Arrival => {
    const last = snap.moves
      .filter((m) => m.playerId === playerId && m.teamId === teamId && m.week <= w && m.kind !== "drop")
      .sort((a, b) => b.week - a.week)[0];
    return !last ? "draft" : last.kind === "trade" ? "trade" : "pickup";
  };

  const byPlayer = new Map<string, PlayerWins>();
  const winningCalls: WinningCall[] = [];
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
      const row = byPlayer.get(key) ?? { ...ix.player(e.playerId), teamId: t.id, arrival: how, weeks: [], wins: 0, startedPoints: 0, weekly: ix.weeks.map(() => null) };
      byPlayer.set(key, row);
      row.startedPoints += e.points;
      row.weekly[ix.weeks.indexOf(w)] = r1(e.points);
      if (g.result !== "W") continue;
      const ok = elig.get(e.slotId) ?? [];
      const sub = Math.max(0, ...bench.filter((b) => ok.includes(ix.posOf(b.playerId))).map((b) => b.points));
      if (g.myPts - e.points + sub > g.oppPts) continue;
      row.weeks.push(w);
      row.wins++;
      winningCalls.push({
        teamId: t.id, week: w, arrival: how, player: ix.player(e.playerId),
        points: r1(e.points), proj: r1(e.proj ?? 0), margin: r1(margin), opponentId: g.oppId,
      });
    }

    if (g.result === "L" && optimal(entries.map((e) => e.playerId), w) > g.oppPts) {
      let swap: WinnableLoss["swap"] = null, best = margin;
      for (const b of bench) for (const s of started) {
        if (!(elig.get(s.slotId) ?? []).includes(ix.posOf(b.playerId)) || b.points - s.points <= best) continue;
        best = b.points - s.points;
        swap = { bench: ix.player(b.playerId), benchPoints: r1(b.points), started: ix.player(s.playerId), startedPoints: r1(s.points) };
      }
      winnable.push({ teamId: t.id, week: w, opponentId: g.oppId, margin: r1(margin), swap });
    }
  }

  const playerWins = [...byPlayer.values()]
    .map((p) => ({ ...p, startedPoints: r1(p.startedPoints) }))
    .sort((a, b) => b.wins - a.wins || b.startedPoints - a.startedPoints);

  const tradeImpacts = trades(ix).map((trade): TradeImpact => {
    const got = new Map(trade.sides.map((s) => [s.teamId, s.received.map((p) => p.playerId)]));
    // Points a side's best lineup changes by if the deal is undone.
    const undo = (teamId: number, w: number) => {
      const mine = got.get(teamId);
      if (!mine) return 0;
      const sent = trade.sides.filter((s) => s.teamId !== teamId).flatMap((s) => s.received.map((p) => p.playerId));
      const roster = ix.roster(teamId, w);
      const reversed = [...new Set([...roster.filter((id) => !mine.includes(id)), ...sent])];
      return optimal(reversed, w) - optimal(roster, w);
    };
    const winSwing: Record<number, number> = {};
    for (const s of trade.sides) {
      let swing = 0;
      for (const w of ix.weeks) {
        const g = w >= trade.week ? game(s.teamId, w) : null;
        if (!g) continue;
        const without = g.myPts + undo(s.teamId, w) > g.oppPts + undo(g.oppId, w);
        swing += (g.result === "W" ? 1 : 0) - (without ? 1 : 0);
      }
      winSwing[s.teamId] = swing;
    }
    const order = [...trade.sides].sort((a, b) => winSwing[b.teamId] - winSwing[a.teamId]);
    const hi = order[0].teamId, lo = order[order.length - 1].teamId;
    const decided = winSwing[hi] !== winSwing[lo];
    return { trade, winSwing, winnerTeamId: decided ? hi : null, loserTeamId: decided ? lo : null };
  }).sort((a, b) => {
    const gap = (x: TradeImpact) => Math.max(...Object.values(x.winSwing)) - Math.min(...Object.values(x.winSwing));
    return gap(b) - gap(a) || a.trade.week - b.trade.week;
  });

  const dropCosts: DropCost[] = [];
  for (const m of waiverMoves(ix)) {
    if (!m.dropped || m.dropped.pos === "K" || m.dropped.pos === "DEF") continue;
    const id = m.dropped.playerId;
    let losses = 0;
    for (const w of ix.weeks) {
      const g = w >= m.week ? game(m.teamId, w) : null;
      if (!g || g.result !== "L" || ix.roster(m.teamId, w).includes(id)) continue;
      const pts = ix.pointsOf(id, w);
      const worst = Math.min(...ix.entries(m.teamId, w)
        .filter((e) => e.started && (elig.get(e.slotId) ?? []).includes(m.dropped!.pos)).map((e) => e.points));
      if (pts - worst > g.oppPts - g.myPts) losses++;
    }
    if (losses) dropCosts.push({ teamId: m.teamId, week: m.week, dropped: m.dropped, added: { playerId: m.playerId, name: m.name, pos: m.pos, proTeam: m.proTeam }, losses });
  }
  dropCosts.sort((a, b) => b.losses - a.losses || a.week - b.week);

  const draftWins = new Map(playerWins.filter((p) => p.arrival === "draft").map((p) => [`${p.teamId}:${p.playerId}`, p.wins]));
  const draft = draftValues(ix)
    .map((d): DraftWin => ({ ...d, wins: draftWins.get(`${d.teamId}:${d.playerId}`) ?? 0 }))
    .sort((a, b) => a.overall - b.overall);

  return { playerWins, winningCalls, winnable, trades: tradeImpacts, dropCosts, draft };
}

const skill = (d: DraftWin) => d.pos !== "K" && d.pos !== "DEF";

/** Mid-to-late picks that beat their slot and won games. Often fewer than three. */
export function draftSteals(draft: DraftWin[]): DraftWin[] {
  return draft
    .filter((d) => skill(d) && d.round >= 5 && d.valueScore >= 18 && d.wins > 0)
    .sort((a, b) => b.wins - a.wins || b.valueScore - a.valueScore);
}

/** Early picks that never won a game and came nowhere near their slot. */
export function draftBusts(draft: DraftWin[]): DraftWin[] {
  return draft
    .filter((d) => skill(d) && d.round <= 6 && d.valueScore <= -40 && d.wins === 0)
    .sort((a, b) => a.valueScore - b.valueScore);
}

/** Distinct games a manager won because of players who arrived one way. */
export function gamesWonBy(impact: Impact, teamId: number, how: Arrival): number {
  return new Set(impact.winningCalls.filter((c) => c.teamId === teamId && c.arrival === how).map((c) => c.week)).size;
}
