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
  SnapMove,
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

async function get(url: string): Promise<any> {
  const r = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "Mozilla/5.0 (chaos-league recap builder)" },
  });
  if (!r.ok) throw new Error(`ESPN ${r.status} ${url}\n${(await r.text()).slice(0, 300)}`);
  return r.json();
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

// Applied actual points for a player in one scoring period.
function applied(pl: any, week: number): number {
  const s = (pl?.stats ?? []).find(
    (x: any) => x.scoringPeriodId === week && x.statSourceId === 0 && x.statSplitTypeId === 1,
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
    };
  })
  .filter(Boolean) as SnapPick[];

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
          points: applied(e.playerPoolEntry?.player, w),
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

// The last week that actually scored (the in-progress week sits at 0).
completedThroughWeek = schedule.reduce(
  (max, g) => (g.homePts > 0 || g.awayPts > 0 ? Math.max(max, g.week) : max),
  1,
);
const rosterThroughWeek = weeks.reduce((m, w) => Math.max(m, w.week), 1);

// ---- reconstruct adds / drops / trades from week-to-week roster diffs ----
// The public endpoint won't give season-long transaction history, but every
// week's full roster is public, so diffing consecutive weeks recovers who
// each team added, dropped and traded -- all from ESPN's own numbers.
const rosterOf = (teamId: number, week: number): Set<string> => {
  const tw = weeks.find((w) => w.teamId === teamId && w.week === week);
  return new Set(tw ? tw.entries.map((e) => e.playerId) : []);
};
const weekNums = [...new Set(weeks.map((w) => w.week))].sort((a, b) => a - b);
const moves: SnapMove[] = [];
for (let i = 1; i < weekNums.length; i++) {
  const prev = weekNums[i - 1];
  const cur = weekNums[i];
  const ownerPrev = new Map<string, number>();
  const ownerCur = new Map<string, number>();
  for (const t of teams) {
    for (const p of rosterOf(t.id, prev)) ownerPrev.set(p, t.id);
    for (const p of rosterOf(t.id, cur)) ownerCur.set(p, t.id);
  }
  const crossMoves: { playerId: string; from: number; to: number }[] = [];
  for (const [p, to] of ownerCur) {
    const from = ownerPrev.get(p);
    if (from == null) moves.push({ week: cur, kind: "add", playerId: p, teamId: to });
    else if (from !== to) crossMoves.push({ playerId: p, from, to });
  }
  for (const [p, from] of ownerPrev) {
    if (!ownerCur.has(p)) moves.push({ week: cur, kind: "drop", playerId: p, teamId: from });
  }
  // A team->team move is a trade only when the same pair swapped in both
  // directions this week; a one-way move is a waiver claim of a dropped guy.
  const byPair = new Map<string, typeof crossMoves>();
  for (const m of crossMoves) {
    const k = [m.from, m.to].sort((a, b) => a - b).join("-");
    (byPair.get(k) ?? byPair.set(k, []).get(k)!).push(m);
  }
  for (const group of byPair.values()) {
    const bidirectional = new Set(group.map((m) => `${m.from}>${m.to}`)).size >= 2;
    for (const m of group) {
      if (bidirectional) moves.push({ week: cur, kind: "trade", playerId: m.playerId, teamId: m.to, fromTeamId: m.from });
      else {
        moves.push({ week: cur, kind: "drop", playerId: m.playerId, teamId: m.from });
        moves.push({ week: cur, kind: "add", playerId: m.playerId, teamId: m.to });
      }
    }
  }
}

// Resolve any draft/move player we never saw in a boxscore (unlikely).
for (const p of draft) if (!players[p.playerId]) players[p.playerId] = { name: p.playerId, pos: "?", proTeam: null };
for (const m of moves) if (!players[m.playerId]) players[m.playerId] = { name: m.playerId, pos: "?", proTeam: null };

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
};

const out = join(here, "..", "src", "lib", "wrapped", "espn", "the-show-2026.json");
writeFileSync(out, JSON.stringify(snapshot));
console.log(`\nWrote ${out}`);
const tradeLegs = moves.filter((m) => m.kind === "trade").length;
console.log(
  `  teams ${teams.length} | players ${Object.keys(players).length} | scored wk1-${completedThroughWeek} ` +
    `(rosters to wk${rosterThroughWeek}) | games ${schedule.length} | picks ${draft.length} | ` +
    `moves ${moves.length} (adds ${moves.filter((m) => m.kind === "add").length}, drops ${moves.filter((m) => m.kind === "drop").length}, trade legs ${tradeLegs})`,
);
console.log(`  starter slots: ${starterSlots.map((s) => `${s.label}x${s.count}`).join(" ")}`);
