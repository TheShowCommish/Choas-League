/**
 * Season "Wrapped" recap engine.
 *
 *   npm test
 *
 * The contract these fixtures pin:
 *
 *   - draft value = pick number minus production rank, so a late pick who
 *     out-scores the field is the steal and an early pick who flops is the
 *     bust (and a deep sleeper who scored nothing is NOT called a bust);
 *   - a waiver pickup is graded by the points it returned from its add week
 *     onward, best first;
 *   - the flat `trade` transaction rows regroup into trades on
 *     (week, created_at), each side recovering what it sent from what the
 *     other side received, and the winner is the bigger lineup swing versus
 *     never having made the deal;
 *   - the league recap finds the top week, the MVP, the steal, the bust and
 *     the best waiver; per-team recaps carry each team's own slice.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  summarizeAll,
  draftValues,
  waiverMoves,
  reconstructTrades,
  gradeTrade,
  type WrappedInput,
} from "../src/lib/wrapped/compute.ts";

const SLOTS = [
  { slot_key: "QB", label: "QB", count: 1, is_starter: true, eligible_positions: ["QB"] },
  { slot_key: "RB", label: "RB", count: 1, is_starter: true, eligible_positions: ["RB"] },
  { slot_key: "BN", label: "Bench", count: 3, is_starter: false, eligible_positions: [] },
];

function baseInput(): WrappedInput {
  return {
    league: {
      id: "L",
      name: "Test League",
      season: 2026,
      currentWeek: 3,
      regularSeasonWeeks: 13,
    },
    teams: [
      { id: "A", name: "Alpha", abbreviation: "ALP", color: "#f00", secondaryColor: "#900", logoUrl: null, managerName: "Ana" },
      { id: "B", name: "Bravo", abbreviation: "BRV", color: "#00f", secondaryColor: "#009", logoUrl: null, managerName: "Bo" },
    ],
    rosterSlots: SLOTS,
    players: {
      qb1: { fullName: "Star QB", position: "QB", teamAbbr: "KC" },
      qb2: { fullName: "Backup QB", position: "QB", teamAbbr: "GB" },
      rbA: { fullName: "RB Ace", position: "RB", teamAbbr: "DET" },
      rbB: { fullName: "RB Bust", position: "RB", teamAbbr: "NYG" },
      sleeper: { fullName: "Late Sleeper", position: "RB", teamAbbr: "SEA" },
    },
    draftPicks: [
      { pickNumber: 1, round: 1, teamId: "A", playerId: "rbB" }, // early, flops -> bust
      { pickNumber: 2, round: 1, teamId: "B", playerId: "rbA" },
      { pickNumber: 20, round: 3, teamId: "A", playerId: "qb1" }, // late, studs -> steal
      { pickNumber: 40, round: 6, teamId: "B", playerId: "qb2" },
    ],
    seasonPoints: { qb1: 90, qb2: 20, rbA: 70, rbB: 8, sleeper: 0 },
    weekPoints: {
      qb1: { 1: 30, 2: 30, 3: 30 },
      qb2: { 1: 7, 2: 7, 3: 6 },
      rbA: { 1: 24, 2: 23, 3: 23 },
      rbB: { 1: 3, 2: 3, 3: 2 },
    },
    startedPoints: {
      A: { qb1: 90, rbB: 8 },
      B: { rbA: 70, qb2: 20 },
    },
    rosters: { A: ["qb1", "rbB"], B: ["rbA", "qb2"] },
    transactions: [],
    matchups: [
      { week: 1, weekCount: 1, bracket: "winners", homeTeamId: "A", homeScore: 98, awayTeamId: "B", awayScore: 90, status: "final" },
      { week: 2, weekCount: 1, bracket: "winners", homeTeamId: "A", homeScore: 60, awayTeamId: "B", awayScore: 120, status: "final" },
    ],
  };
}

describe("draft values", () => {
  test("late stud is the steal, early flop is the bust", () => {
    const values = draftValues(baseInput());
    // Best value first.
    assert.equal(values[0].playerId, "qb1");
    assert.ok(values[0].valueScore > 0);

    const all = summarizeAll(baseInput()).league;
    assert.equal(all.steal?.playerId, "qb1");
    assert.equal(all.bust?.playerId, "rbB");
  });

  test("a deep sleeper who scored nothing is not the bust", () => {
    const input = baseInput();
    input.draftPicks.push({ pickNumber: 120, round: 15, teamId: "A", playerId: "sleeper" });
    const { league } = summarizeAll(input);
    assert.equal(league.bust?.playerId, "rbB"); // not the round-15 sleeper
  });
});

describe("waiver moves", () => {
  test("graded by points since the add, best first", () => {
    const input = baseInput();
    input.transactions = [
      { type: "waiver_add", teamId: "A", playerId: "qb1", week: 2, bidAmount: 10, createdAt: "t1" },
      { type: "waiver_add", teamId: "B", playerId: "qb2", week: 2, bidAmount: 5, createdAt: "t2" },
    ];
    const moves = waiverMoves(input);
    assert.equal(moves[0].playerId, "qb1");
    assert.equal(moves[0].pointsSince, 60); // weeks 2+3 = 30+30
    assert.equal(moves[1].pointsSince, 13); // 7+6
  });
});

describe("trades", () => {
  test("regroup on (week, created_at) and grade by lineup swing", () => {
    const input = baseInput();
    // A trades away its stud QB for B's backup QB -- A should lose.
    input.transactions = [
      { type: "trade", teamId: "B", playerId: "qb1", week: 1, bidAmount: null, createdAt: "trade-1" },
      { type: "trade", teamId: "A", playerId: "qb2", week: 1, bidAmount: null, createdAt: "trade-1" },
    ];
    // Reflect the post-trade rosters.
    input.rosters = { A: ["qb2", "rbB"], B: ["rbA", "qb1"] };

    const raws = reconstructTrades(input);
    assert.equal(raws.length, 1);

    const recap = gradeTrade(input, raws[0]);
    assert.equal(recap.winnerTeamId, "B");
    assert.equal(recap.loserTeamId, "A");
    assert.ok(recap.margin > 0);

    const bSide = recap.sides.find((s) => s.teamId === "B")!;
    assert.deepEqual(
      bSide.received.map((p) => p.playerId),
      ["qb1"],
    );
    assert.ok(bSide.lineupSwing > 0);
  });
});

describe("league + team recaps", () => {
  test("top week, mvp, and per-team slices", () => {
    const { league, teams } = summarizeAll(baseInput());
    assert.equal(league.topWeek?.points, 120); // B in week 2
    assert.equal(league.topWeek?.team.id, "B");
    assert.equal(league.mvp?.playerId, "qb1"); // 90 pts, most, and rostered
    assert.equal(teams.length, 2);

    const a = teams.find((t) => t.team.id === "A")!;
    assert.equal(a.wins, 1);
    assert.equal(a.losses, 1);
    assert.equal(a.steal?.playerId, "qb1");
    assert.equal(a.bust?.playerId, "rbB");
  });
});
