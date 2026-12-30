/**
 * Pulls "The Show" straight off ESPN's fantasy read API and freezes it as
 * the snapshot the public Wrapped recap renders from.
 *
 *   node scripts/pull-espn-wrapped.ts                 # default league/season
 *   node scripts/pull-espn-wrapped.ts --league 1621586 --season 2026
 *
 * The endpoint is public (the league is viewable without a login), so no
 * SWID / espn_s2 cookies are needed. Everything written is ESPN's own:
 * its applied fantasy points, its weekly lineups including the bench, its
 * draft and its transactions. The app never rescoring any of it is the
 * whole point -- the recap is the season the league actually played.
 *
 * Output: src/lib/wrapped/espn/the-show-2026.json
 */
import { writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  ShowSnapshot,
  SnapPlayer,
  SnapTeam,
  SnapEntry,
  SnapTeamWeek,
  SnapGame,
  SnapPick,
  SnapPlayoffGame,
  SnapMove,
  SnapFaabMove,
  SnapWaiverBid,
  SnapSlot,
  Pos,
} from "../src/lib/wrapped/espn/types.ts";

const here = dirname(fileURLToPath(import.meta.url));

const args = process.argv.slice(2);
const flag = (n: string, d: string) => {
  const i = args.indexOf(n);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : d;
};
const LEAGUE = Number(flag("--league", "1621586"));
const SEASON = Number(flag("--season", "2026"));

const BASE = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${SEASON}/segments/0/leagues/${LEAGUE}`;

async function get(url: string, filter?: unknown): Promise<any> {
  const headers: Record<string, string> = {
    accept: "application/json",
    "user-agent": "Mozilla/5.0 (chaos-league recap builder)",
  };
  if (filter) headers["x-fantasy-filter"] = JSON.stringify(filter);
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(`ESPN ${r.status} ${url}\n${(await r.text()).slice(0, 300)}`);
  return r.json();
}

// Owner-first-name -> the league's nickname for them, the label we show
// everywhere in place of team abbreviations.
const NICKNAME: Record<string, string> = {
  James: "Don", Andrew: "Prince Andrew", Travis: "Tringus", Brad: "Bingus",
  Kyle: "Karl", Jack: "Daddy6k", Carson: "Papa John", Brandon: "Jetpack Joyride",
  Baroner: "Jetpack Joyride", Mike: "Dirty Mig", Anthony: "Pointous",
};
function nicknameFor(manager: string): string {
  const parts = manager.trim().split(/\s+/);
  const first = (parts[0] ?? "").replace(/^\w/, (c) => c.toUpperCase());
  if (/^Matt$/i.test(first)) {
    const last = parts[1] ?? "";
    if (/^Cas/i.test(last)) return "Caswoli"; // Matt Cascioli
    if (/^Vet/i.test(last)) return "Martavious"; // Matt Vetter
  }
  return NICKNAME[first] ?? (first || manager);
}

// ---- ESPN enum maps -----------------------------------------------------
const POS: Record<number, Pos> = { 1: "QB", 2: "RB", 3: "WR", 4: "TE", 5: "K", 16: "DEF" };
const PRO: Record<number, string> = {
  1: "ATL", 2: "BUF", 3: "CHI", 4: "CIN", 5: "CLE", 6: "DAL", 7: "DEN", 8: "DET",
  9: "GB", 10: "TEN", 11: "IND", 12: "KC", 13: "LV", 14: "LAR", 15: "MIA", 16: "MIN",
  17: "NE", 18: "NO", 19: "NYG", 20: "NYJ", 21: "PHI", 22: "ARI", 23: "PIT", 24: "LAC",
  25: "SF", 26: "SEA", 27: "TB", 28: "WSH", 29: "CAR", 30: "JAX", 33: "BAL", 34: "HOU",
};
// Starting-slot labels and which fantasy positions each accepts.
const SLOT_LABEL: Record<number, string> = {
  0: "QB", 2: "RB", 3: "RB/WR", 4: "WR", 5: "WR/TE", 6: "TE", 7: "SUPERFLEX",
  16: "D/ST", 17: "K", 23: "FLEX",
};
const SLOT_ELIG: Record<number, Pos[]> = {
  0: ["QB"], 2: ["RB"], 4: ["WR"], 6: ["TE"], 16: ["DEF"], 17: ["K"],
  3: ["RB", "WR"], 5: ["WR", "TE"], 7: ["QB", "RB", "WR", "TE"], 23: ["RB", "WR", "TE"],
};
const BENCH_SLOTS = new Set([20, 21, 24]); // BE, IR, (rookie reserve)

const PALETTE: [string, string][] = [
  ["#e8590c", "#7a2e05"], ["#1971c2", "#0b3d69"], ["#2f9e44", "#14532d"],
  ["#f08c00", "#7a4600"], ["#7048e8", "#33228a"], ["#e64980", "#7b1f45"],
  ["#0ca678", "#0a5c45"], ["#fab005", "#7a5500"], ["#4263eb", "#243b8a"],
  ["#ae3ec9", "#5f2470"], ["#15aabf", "#0b525b"], ["#fa5252", "#8a1f1f"],
];

const players: Record<string, SnapPlayer> = {};
// ESPN encodes a D/ST as a negative player id: -(16000 + proTeamId).
function dstFromId(rawId: number): string | null {
  if (rawId > -16000) return null;
  const proId = -rawId - 16000;
  const abbr = PRO[proId];
  if (!abbr) return null;
  const id = `DST_${abbr}`;
  if (!players[id]) players[id] = { name: `${abbr} D/ST`, pos: "DEF", proTeam: abbr };
  return id;
}
function remember(pl: any): string | null {
  if (!pl) return null;
  if (pl.defaultPositionId === 16 || /\bD\/ST$/.test(pl.fullName ?? "")) {
    const abbr = PRO[pl.proTeamId] ?? null;
    const id = abbr ? `DST_${abbr}` : `DST_${pl.id}`;
    players[id] = { name: pl.fullName ?? `${abbr ?? ""} D/ST`, pos: "DEF", proTeam: abbr };
    return id;
  }
  const id = String(pl.id);
  if (!players[id]) {
    players[id] = {
      name: pl.fullName ?? id,
      pos: POS[pl.defaultPositionId] ?? "?",
      proTeam: PRO[pl.proTeamId] ?? null,
    };
  }
  return id;
}

// Applied points for a player in one scoring period, by source: 0 = actual,
// 1 = ESPN's projection for that week.
function appliedBy(pl: any, week: number, src: 0 | 1): number {
  const s = (pl?.stats ?? []).find(
    (x: any) => x.scoringPeriodId === week && x.statSourceId === src && x.statSplitTypeId === 1,
  );
  return typeof s?.appliedTotal === "number" ? Math.round(s.appliedTotal * 100) / 100 : 0;
}

console.log(`Pulling ${LEAGUE} ${SEASON} from ESPN...`);
const core = await get(`${BASE}?view=mTeam&view=mRoster&view=mSettings&view=mMatchup&view=mDraftDetail&view=mTransactions2`);

const regWeeks: number = core.settings?.scheduleSettings?.matchupPeriodCount ?? 13;
const latest: number = Math.min(core.status?.latestScoringPeriod ?? regWeeks, regWeeks);
// Filled in once the schedule is pulled: the last week that actually scored.
let completedThroughWeek = latest;

// ---- teams + managers ---------------------------------------------------
const memberName = new Map<string, string>();
for (const m of core.members ?? []) {
  const nm = `${m.firstName ?? ""} ${m.lastName ?? ""}`.trim() || m.displayName || "Manager";
  memberName.set(m.id, nm);
}
const espnTeams = [...(core.teams ?? [])].sort((a, b) => a.id - b.id);
const teams: SnapTeam[] = espnTeams.map((t, i) => {
  const owner = t.primaryOwner ?? (t.owners ?? [])[0];
  const [color, secondary] = PALETTE[i % PALETTE.length];
  return {
    id: t.id,
    name: t.name || `${t.location ?? ""} ${t.nickname ?? ""}`.trim() || `Team ${t.id}`,
    abbrev: (t.abbrev ?? `T${t.id}`).toUpperCase(),
    logo: t.logo ?? null,
    manager: memberName.get(owner) ?? "Manager",
    nickname: nicknameFor(memberName.get(owner) ?? "Manager"),
    iconUrl: null,
    color,
    secondary,
  };
});

// ---- starter slots ------------------------------------------------------
const slotCounts: Record<string, number> = core.settings?.rosterSettings?.lineupSlotCounts ?? {};
const starterSlots: SnapSlot[] = Object.entries(slotCounts)
  .map(([id, count]) => ({ slotId: Number(id), count: Number(count) }))
  .filter((s) => s.count > 0 && !BENCH_SLOTS.has(s.slotId) && SLOT_ELIG[s.slotId])
  .sort((a, b) => a.slotId - b.slotId)
  .map((s) => ({
    slotId: s.slotId,
    label: SLOT_LABEL[s.slotId] ?? `S${s.slotId}`,
    count: s.count,
    eligible: SLOT_ELIG[s.slotId],
  }));

// ---- draft --------------------------------------------------------------
const draft: SnapPick[] = (core.draftDetail?.picks ?? [])
  .map((p: any): SnapPick | null => {
    const pid = p.playerId < 0 ? dstFromId(p.playerId) ?? String(p.playerId) : String(p.playerId);
    return {
      overall: p.overallPickNumber,
      round: p.roundId,
      roundPick: p.roundPickNumber,
      teamId: p.teamId,
      playerId: pid,
      adp: null,
      projPoints: null,
    };
  })
  .filter(Boolean) as SnapPick[];

// Draft-day expectation: ESPN's average draft position and preseason season
// projection for every drafted player. This is the "post-draft recap" read,
// the baseline the hindsight grade is compared against.
{
  const ids = [...new Set(draft.map((p) => Number(p.playerId)).filter((n) => Number.isFinite(n) && n > 0))];
  const adp = new Map<string, number | null>();
  const proj = new Map<string, number | null>();
  for (let i = 0; i < ids.length; i += 60) {
    const chunk = ids.slice(i, i + 60);
    const info = await get(`${BASE}?view=kona_player_info`, { players: { filterIds: { value: chunk } } });
    for (const p of info.players ?? []) {
      const pp = p.player;
      const a = pp?.ownership?.averageDraftPosition;
      const pr = (pp?.stats ?? []).find((s: any) => s.statSourceId === 1 && s.statSplitTypeId === 0)?.appliedTotal;
      adp.set(String(pp.id), typeof a === "number" && a > 0 ? Math.round(a * 10) / 10 : null);
      proj.set(String(pp.id), typeof pr === "number" ? Math.round(pr * 10) / 10 : null);
    }
  }
  for (const p of draft) {
    p.adp = adp.get(p.playerId) ?? null;
    p.projPoints = proj.get(p.playerId) ?? null;
  }
}

// ---- post-draft recap grades (the committed draft-day read) --------------
// Letter grade + 0-100 score per team from the post-draft recap PDF the
// commissioner pulled together, keyed by draft slot (round-1 pick number).
// This is the "grade right after the draft" the end-of-season hindsight grade
// is measured against.
const POST_DRAFT_BY_SLOT: Record<number, { grade: string; score: number }> = {
  1: { grade: "B", score: 73.2 }, 2: { grade: "A", score: 78.5 }, 3: { grade: "A-", score: 77.7 },
  4: { grade: "B+", score: 75.7 }, 5: { grade: "C", score: 66.7 }, 6: { grade: "B", score: 73.3 },
  7: { grade: "C", score: 66.9 }, 8: { grade: "B+", score: 74.6 }, 9: { grade: "B+", score: 75.4 },
  10: { grade: "A", score: 78.5 }, 11: { grade: "B+", score: 75.1 }, 12: { grade: "B-", score: 71.2 },
};
{
  const slotOf = new Map<number, number>();
  for (const p of draft) if (p.round === 1) slotOf.set(p.teamId, p.roundPick);
  for (const t of teams) {
    const pg = POST_DRAFT_BY_SLOT[slotOf.get(t.id) ?? -1];
    t.postDraftGrade = pg?.grade ?? null;
    t.postDraftScore = pg?.score ?? null;
  }
}

// ---- weekly boxscores: lineups + applied points -------------------------
// Pull every week ESPN has a roster for (including the in-progress one), so
// a just-made trade still shows up; scoring is trusted only through the
// last completed week.
const weeks: SnapTeamWeek[] = [];
const schedule: SnapGame[] = [];
const seenGame = new Set<string>();

for (let w = 1; w <= latest; w++) {
  const box = await get(`${BASE}?view=mBoxscore&view=mMatchupScore&scoringPeriodId=${w}`);
  for (const g of box.schedule ?? []) {
    if (g.matchupPeriodId !== w) continue; // one matchup period == one week here
    for (const side of ["home", "away"] as const) {
      const s = g[side];
      if (!s || s.teamId == null) continue;
      const entries: SnapEntry[] = [];
      for (const e of s.rosterForCurrentScoringPeriod?.entries ?? []) {
        const pid = remember(e.playerPoolEntry?.player);
        if (!pid) continue;
        const slotId = e.lineupSlotId;
        entries.push({
          playerId: pid,
          slotId,
          started: !BENCH_SLOTS.has(slotId),
          points: appliedBy(e.playerPoolEntry?.player, w, 0),
          proj: appliedBy(e.playerPoolEntry?.player, w, 1),
        });
      }
      weeks.push({ week: w, teamId: s.teamId, entries });
    }
    // schedule (regular season only)
    if (w <= regWeeks && g.home?.teamId != null) {
      const key = `${w}:${g.home.teamId}`;
      if (!seenGame.has(key)) {
        seenGame.add(key);
        const hp = g.home.totalPoints ?? 0;
        const ap = g.away?.totalPoints ?? 0;
        schedule.push({
          week: w,
          homeId: g.home.teamId,
          homePts: Math.round(hp * 100) / 100,
          awayId: g.away?.teamId ?? null,
          awayPts: Math.round(ap * 100) / 100,
          winner: g.away?.teamId == null ? "none" : hp > ap ? "home" : ap > hp ? "away" : "tie",
        });
      }
    }
  }
  process.stdout.write(`  week ${w} ✓\n`);
}

// ---- playoffs: finished matchups only -----------------------------------
const periods: Record<string, number[]> = core.settings?.scheduleSettings?.matchupPeriods ?? {};
const lastPeriod = Math.max(regWeeks, ...Object.keys(periods).map(Number));
const roundOf = (tier: string, period: number): SnapPlayoffGame["round"] =>
  tier === "WINNERS_BRACKET" ? (period === lastPeriod ? "Championship" : "Semifinal")
    : tier === "WINNERS_CONSOLATION_LADDER" ? "Third place" : "Consolation";
const playoffs: SnapPlayoffGame[] = [];
for (const g of core.schedule ?? []) {
  if (g.matchupPeriodId <= regWeeks || g.home?.teamId == null || g.away?.teamId == null) continue;
  if (g.winner !== "HOME" && g.winner !== "AWAY") continue; // still being played
  if (!g.home.totalPoints || !g.away.totalPoints) continue; // nobody set a lineup
  playoffs.push({
    week: g.matchupPeriodId,
    weeks: periods[g.matchupPeriodId] ?? [g.matchupPeriodId],
    round: roundOf(g.playoffTierType, g.matchupPeriodId),
    homeId: g.home.teamId,
    homePts: Math.round(g.home.totalPoints * 100) / 100,
    awayId: g.away.teamId,
    awayPts: Math.round(g.away.totalPoints * 100) / 100,
    winner: g.winner === "HOME" ? "home" : "away",
  });
}

// The last week that actually scored (the in-progress week sits at 0).
completedThroughWeek = schedule.reduce(
  (max, g) => (g.homePts > 0 || g.awayPts > 0 ? Math.max(max, g.week) : max),
  1,
);
const rosterThroughWeek = weeks.reduce((m, w) => Math.max(m, w.week), 1);

// ---- trade proposals (for FAAB-for-player trades the roster diff can't tell
// from a waiver claim) ----------------------------------------------------
// The per-scoring-period transactions endpoint DOES give history. We read
// every proposal's player and budget legs; a proposal counts as executed
// only when the roster diff below confirms all its players actually moved,
// which also throws out the declined / vetoed / canceled ones.
const resolvePid = (n: number): string => (n < 0 ? dstFromId(n) ?? String(n) : String(n));
interface Proposal { playerLegs: { pid: string; from: number; to: number }[]; faabLegs: { from: number; to: number }[]; }
// Each per-period query returns transactions cumulatively, so collect every
// proposal we see and dedupe by id; execution is confirmed by roster movement
// below, which discards the canceled / declined / vetoed ones anyway.
const proposalById = new Map<string, Proposal>();
// Every FAAB waiver claim ESPN processed, deduped by transaction id. A claim
// wins (status EXECUTED) or fails; a failed claim is "outbid" when another team
// won that same player that week. CANCELED claims are manual withdrawals, not
// real attempts, so we drop them.
interface RawBid { week: number; teamId: number; pid: string; bid: number; won: boolean; }
const bidById = new Map<string, RawBid>();
for (let w = 1; w <= latest; w++) {
  const tx = await get(`${BASE}?view=mTransactions2&scoringPeriodId=${w}`);
  for (const t of tx.transactions ?? []) {
    if (t.type === "WAIVER" && !bidById.has(t.id) && t.status !== "CANCELED") {
      const add = (t.items ?? []).find((it: any) => it.type === "ADD");
      if (add && add.playerId != null && t.teamId != null) {
        bidById.set(t.id, {
          week: t.scoringPeriodId ?? w,
          teamId: t.teamId,
          pid: resolvePid(add.playerId),
          bid: typeof t.bidAmount === "number" ? t.bidAmount : 0,
          won: t.status === "EXECUTED",
        });
      }
    }
    if (!String(t.type).startsWith("TRADE_PROPOSAL") || proposalById.has(t.id)) continue;
    const playerLegs: Proposal["playerLegs"] = [];
    const faabLegs: Proposal["faabLegs"] = [];
    for (const it of t.items ?? []) {
      if (it.type === "TRADE" && it.fromTeamId && it.toTeamId) {
        playerLegs.push({ pid: resolvePid(it.playerId), from: it.fromTeamId, to: it.toTeamId });
      } else if (it.type === "ACQUISITION_BUDGET_TRADE" && it.fromTeamId && it.toTeamId) {
        faabLegs.push({ from: it.fromTeamId, to: it.toTeamId });
      }
    }
    if (playerLegs.length) proposalById.set(t.id, { playerLegs, faabLegs });
  }
}
const proposals = [...proposalById.values()];

// A lost bid is "outbid" when some other team won that player that same week.
const wonPlayerWeek = new Set<string>();
for (const b of bidById.values()) if (b.won) wonPlayerWeek.add(`${b.pid}:${b.week}`);
const waiverBids: SnapWaiverBid[] = [...bidById.values()].map((b) => ({
  week: b.week,
  teamId: b.teamId,
  playerId: b.pid,
  bid: b.bid,
  won: b.won,
  outbid: !b.won && wonPlayerWeek.has(`${b.pid}:${b.week}`),
}));

// ---- reconstruct adds / drops / trades from week-to-week roster diffs ----
// Every week's full roster is public, so diffing consecutive weeks recovers
// who each team added, dropped and traded -- all from ESPN's own numbers.
const rosterOf = (teamId: number, week: number): Set<string> => {
  const tw = weeks.find((w) => w.teamId === teamId && w.week === week);
  return new Set(tw ? tw.entries.map((e) => e.playerId) : []);
};
const weekNums = [...new Set(weeks.map((w) => w.week))].sort((a, b) => a - b);

// First pass: where did each player actually move (team -> team), and when.
const movedAt = new Map<string, number>(); // `${pid}:${from}:${to}` -> week
const crossByWeek = new Map<number, { playerId: string; from: number; to: number }[]>();
const soloMoves: SnapMove[] = [];
for (let i = 1; i < weekNums.length; i++) {
  const prev = weekNums[i - 1];
  const cur = weekNums[i];
  const ownerPrev = new Map<string, number>();
  const ownerCur = new Map<string, number>();
  for (const t of teams) {
    for (const p of rosterOf(t.id, prev)) ownerPrev.set(p, t.id);
    for (const p of rosterOf(t.id, cur)) ownerCur.set(p, t.id);
  }
  const cross: { playerId: string; from: number; to: number }[] = [];
  for (const [p, to] of ownerCur) {
    const from = ownerPrev.get(p);
    if (from == null) soloMoves.push({ week: cur, kind: "add", playerId: p, teamId: to });
    else if (from !== to) { cross.push({ playerId: p, from, to }); movedAt.set(`${p}:${from}:${to}`, cur); }
  }
  for (const [p, from] of ownerPrev) {
    if (!ownerCur.has(p)) soloMoves.push({ week: cur, kind: "drop", playerId: p, teamId: from });
  }
  crossByWeek.set(cur, cross);
}

// A proposal executed iff every one of its player legs actually moved as
// specified. Those legs are trades (even one-sided FAAB-for-player deals),
// and the budget legs ride along.
const executedLeg = new Set<string>(); // `${pid}:${from}:${to}`
const faabMoves: SnapFaabMove[] = [];
for (const prop of proposals) {
  if (!prop.playerLegs.every((l) => movedAt.has(`${l.pid}:${l.from}:${l.to}`))) continue;
  const week = Math.max(...prop.playerLegs.map((l) => movedAt.get(`${l.pid}:${l.from}:${l.to}`)!));
  for (const l of prop.playerLegs) executedLeg.add(`${l.pid}:${l.from}:${l.to}`);
  for (const f of prop.faabLegs) faabMoves.push({ week, fromTeamId: f.from, toTeamId: f.to });
}

const moves: SnapMove[] = [...soloMoves];
for (const [cur, cross] of crossByWeek) {
  // Reciprocal swaps between a pair are trades; so is any leg a trade
  // proposal confirms (that catches player-for-FAAB, which is one-way).
  const byPair = new Map<string, typeof cross>();
  for (const m of cross) {
    const k = [m.from, m.to].sort((a, b) => a - b).join("-");
    (byPair.get(k) ?? byPair.set(k, []).get(k)!).push(m);
  }
  for (const group of byPair.values()) {
    const bidirectional = new Set(group.map((m) => `${m.from}>${m.to}`)).size >= 2;
    for (const m of group) {
      const isTrade = bidirectional || executedLeg.has(`${m.playerId}:${m.from}:${m.to}`);
      if (isTrade) moves.push({ week: cur, kind: "trade", playerId: m.playerId, teamId: m.to, fromTeamId: m.from });
      else {
        moves.push({ week: cur, kind: "drop", playerId: m.playerId, teamId: m.from });
        moves.push({ week: cur, kind: "add", playerId: m.playerId, teamId: m.to });
      }
    }
  }
}

// ---- known FAAB-for-player trades ESPN never files as trades -------------
// Some deals are a player straight up for FAAB budget. ESPN files no trade
// record and the roster diff can't tell them from a waiver add + drop, so the
// commissioner names them here. Each reclassifies the matching add + drop into
// a trade leg and records the budget that changed hands.
const KNOWN_FAAB_TRADES: { playerId: string; fromTeamId: number; toTeamId: number; faab: number }[] = [
  { playerId: "4702555", fromTeamId: 5, toTeamId: 9, faab: 10 }, // Jonah Coleman: Don -> Dirty Mig for $10
];
for (const kt of KNOWN_FAAB_TRADES) {
  const add = moves.find((m) => m.kind === "add" && m.playerId === kt.playerId && m.teamId === kt.toTeamId);
  const drop = moves.find((m) => m.kind === "drop" && m.playerId === kt.playerId && m.teamId === kt.fromTeamId);
  if (!add || !drop) { console.warn(`  known FAAB trade not reconstructable: player ${kt.playerId}`); continue; }
  const week = add.week;
  const keep = (m: SnapMove) => m !== add && m !== drop;
  moves.splice(0, moves.length, ...moves.filter(keep));
  moves.push({ week, kind: "trade", playerId: kt.playerId, teamId: kt.toTeamId, fromTeamId: kt.fromTeamId });
  // The team that received the player paid the budget.
  faabMoves.push({ week, fromTeamId: kt.toTeamId, toTeamId: kt.fromTeamId, amount: kt.faab });
}

// Resolve any draft/move/bid player we never saw in a boxscore (unlikely).
for (const p of draft) if (!players[p.playerId]) players[p.playerId] = { name: p.playerId, pos: "?", proTeam: null };
for (const m of moves) if (!players[m.playerId]) players[m.playerId] = { name: m.playerId, pos: "?", proTeam: null };
for (const b of waiverBids) if (!players[b.playerId]) players[b.playerId] = { name: b.playerId, pos: "?", proTeam: null };

const snapshot: ShowSnapshot = {
  pulledAt: new Date().toISOString(),
  league: {
    espnId: LEAGUE,
    name: core.settings?.name ?? "The Show",
    season: SEASON,
    regularSeasonWeeks: regWeeks,
    completedThroughWeek,
    rosterThroughWeek,
  },
  starterSlots,
  teams,
  players,
  schedule,
  weeks,
  draft,
  moves,
  faabMoves,
  waiverBids,
  playoffs,
};

const out = join(here, "..", "src", "lib", "wrapped", "espn", "the-show-2026.json");
writeFileSync(out, JSON.stringify(snapshot));
console.log(`\nWrote ${out}`);
const tradeLegs = moves.filter((m) => m.kind === "trade").length;
const bidsWon = waiverBids.filter((b) => b.won).length;
const faabSpent = waiverBids.filter((b) => b.won).reduce((s, b) => s + b.bid, 0);
console.log(`  waiver bids ${waiverBids.length} (won ${bidsWon}, outbid ${waiverBids.filter((b) => b.outbid).length}, $${faabSpent} spent)`);
const withAdp = draft.filter((p) => p.adp != null).length;
console.log(
  `  teams ${teams.length} | players ${Object.keys(players).length} | scored wk1-${completedThroughWeek} ` +
    `(rosters to wk${rosterThroughWeek}) | games ${schedule.length} | picks ${draft.length} (adp ${withAdp}) | ` +
    `moves ${moves.length} (adds ${moves.filter((m) => m.kind === "add").length}, drops ${moves.filter((m) => m.kind === "drop").length}, trade legs ${tradeLegs}, faab ${faabMoves.length})`,
);
console.log(`  starter slots: ${starterSlots.map((s) => `${s.label}x${s.count}`).join(" ")}`);
