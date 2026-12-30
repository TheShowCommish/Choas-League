/**
 * The ESPN "Wrapped" engine, pinned on hand-built snapshots.
 *
 *   npm test
 *
 * The contract these fixtures hold:
 *   - optimal lineup fills restrictive slots first, flex takes the best left;
 *   - draft value counts ONLY points a player scored while STARTED for the
 *     team that drafted him -- a drafted player who rode the bench is worth
 *     nothing, and a late pick who started and produced is the steal;
 *   - a waiver pickup is graded by the marginal points it actually added to
 *     the best lineup, and "was it a mistake" compares that to what the guy
 *     you dropped would have added -- so dropping a buried QB2 is fine even
 *     when the QB2 out-scores your flex, but dropping a startable back hurts;
 *   - a trade's winner is the side whose best lineup gained more than it
 *     would have had the deal been reversed;
 *   - management review surfaces points left on the bench and the single
 *     worst start/sit of the year.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  buildRecap,
  draftValues,
  waiverMoves,
  trades,
  optimalTotal,
  Index,
} from "../src/lib/wrapped/espn/compute.ts";
import type { ShowSnapshot, SnapSlot } from "../src/lib/wrapped/espn/types.ts";
import { buildImpact, draftBusts, draftGrade, draftSteals, draftVersus } from "../src/lib/wrapped/espn/impact.ts";
import { SEASON_TITLES } from "../src/lib/wrapped/espn/notes.ts";
import { betStat, buildBetsRecap } from "../src/lib/wrapped/bets/compute.ts";
import { buildInjuries } from "../src/lib/wrapped/espn/injuries.ts";
import theShow from "../src/lib/wrapped/espn/the-show-2026.json" with { type: "json" };
import thePlayed from "../src/lib/wrapped/espn/the-show-2026-played.json" with { type: "json" };

const SLOTS: SnapSlot[] = [
  { slotId: 0, label: "QB", count: 1, eligible: ["QB"] },
  { slotId: 2, label: "RB", count: 1, eligible: ["RB"] },
  { slotId: 23, label: "FLEX", count: 1, eligible: ["RB", "WR", "TE"] },
];

function blank(): ShowSnapshot {
  return {
    pulledAt: "t",
    league: { espnId: 1, name: "Test", season: 2026, regularSeasonWeeks: 2, completedThroughWeek: 2, rosterThroughWeek: 2 },
    starterSlots: SLOTS,
    teams: [
      { id: 1, name: "Alpha", abbrev: "ALP", logo: null, manager: "Ana", nickname: "Ana", iconUrl: null, color: "#f00", secondary: "#900" },
      { id: 2, name: "Bravo", abbrev: "BRV", logo: null, manager: "Bo", nickname: "Bo", iconUrl: null, color: "#00f", secondary: "#009" },
    ],
    players: {},
    schedule: [
      { week: 1, homeId: 1, homePts: 55, awayId: 2, awayPts: 44, winner: "home" },
      { week: 2, homeId: 1, homePts: 57, awayId: 2, awayPts: 47, winner: "home" },
    ],
    weeks: [],
    draft: [],
    moves: [],
    faabMoves: [],
  };
}

describe("optimal lineup", () => {
  test("flex takes the best leftover", () => {
    const total = optimalTotal(
      [
        { pos: "QB", points: 20 },
        { pos: "QB", points: 30 },
        { pos: "RB", points: 10 },
        { pos: "WR", points: 25 },
      ],
      SLOTS,
    );
    // QB 30, RB 10, FLEX best of {WR 25, leftover QB not flex-eligible} = 25.
    assert.equal(total, 65);
  });
});

describe("draft values (started-only)", () => {
  const snap = blank();
  Object.assign(snap.players, {
    RBa: { name: "RB A", pos: "RB", proTeam: null },
    QBa: { name: "QB A", pos: "QB", proTeam: null },
    WRa: { name: "WR A (benched)", pos: "WR", proTeam: null },
    lateWR: { name: "Late WR", pos: "WR", proTeam: null },
    QBb: { name: "QB B", pos: "QB", proTeam: null },
    RBb: { name: "RB B", pos: "RB", proTeam: null },
    WRb: { name: "WR B", pos: "WR", proTeam: null },
  });
  snap.draft = [
    { overall: 1, round: 1, roundPick: 1, teamId: 1, playerId: "RBa" },
    { overall: 2, round: 1, roundPick: 2, teamId: 1, playerId: "QBa" },
    { overall: 3, round: 1, roundPick: 3, teamId: 2, playerId: "RBb" },
    { overall: 4, round: 1, roundPick: 4, teamId: 2, playerId: "QBb" },
    { overall: 5, round: 1, roundPick: 5, teamId: 2, playerId: "WRb" },
    { overall: 6, round: 1, roundPick: 6, teamId: 1, playerId: "WRa" },
    { overall: 40, round: 5, roundPick: 4, teamId: 1, playerId: "lateWR" },
  ];
  snap.weeks = [
    { week: 1, teamId: 1, entries: [
      { playerId: "QBa", slotId: 0, started: true, points: 20 },
      { playerId: "RBa", slotId: 2, started: true, points: 10 },
      { playerId: "lateWR", slotId: 23, started: true, points: 25 },
      { playerId: "WRa", slotId: 20, started: false, points: 99 }, // benched: must not count
    ] },
    { week: 2, teamId: 1, entries: [
      { playerId: "QBa", slotId: 0, started: true, points: 22 },
      { playerId: "RBa", slotId: 2, started: true, points: 11 },
      { playerId: "lateWR", slotId: 23, started: true, points: 24 },
      { playerId: "WRa", slotId: 20, started: false, points: 99 },
    ] },
    { week: 1, teamId: 2, entries: [
      { playerId: "QBb", slotId: 0, started: true, points: 18 },
      { playerId: "RBb", slotId: 2, started: true, points: 12 },
      { playerId: "WRb", slotId: 23, started: true, points: 14 },
    ] },
    { week: 2, teamId: 2, entries: [
      { playerId: "QBb", slotId: 0, started: true, points: 19 },
      { playerId: "RBb", slotId: 2, started: true, points: 13 },
      { playerId: "WRb", slotId: 23, started: true, points: 15 },
    ] },
  ];

  test("late productive pick is the steal; benched pick counts nothing", () => {
    const ix = new Index(snap);
    const values = draftValues(ix);
    const lateWR = values.find((v) => v.playerId === "lateWR")!;
    const wrA = values.find((v) => v.playerId === "WRa")!;
    assert.equal(values[0].playerId, "lateWR"); // best value overall
    assert.equal(lateWR.startedPoints, 49); // 25 + 24, NOT the bench 99s
    assert.equal(wrA.startedPoints, 0); // drafted, never started -> worthless
    assert.ok(lateWR.valueScore > 0);

    const recap = buildRecap(snap);
    assert.equal(recap.league.steal?.playerId, "lateWR");
    assert.equal(recap.league.bust?.playerId, "RBa"); // early pick, worst value
  });
});

describe("waivers: value, and position-aware mistakes", () => {
  function waiverSnap(): ShowSnapshot {
    const snap = blank();
    Object.assign(snap.players, {
      QB1: { name: "Stud QB", pos: "QB", proTeam: null },
      WR1: { name: "Stud WR", pos: "WR", proTeam: null },
      RB1: { name: "Stud RB", pos: "RB", proTeam: null },
      flexWR: { name: "Flex WR pickup", pos: "WR", proTeam: null },
      QB2: { name: "Buried QB2", pos: "QB", proTeam: null },
      startRB: { name: "Startable RB (dropped)", pos: "RB", proTeam: null },
    });
    // Team 1 starts QB1/RB1/WR1 every week. It picked up flexWR in week 1 and
    // dropped startRB to do it. In the SAME move elsewhere we also test a
    // buried QB2 drop. startRB lands on team 2, so his points are known.
    const t1 = (wk: number, flex: number) => ({
      week: wk, teamId: 1, entries: [
        { playerId: "QB1", slotId: 0, started: true, points: 25 },
        { playerId: "RB1", slotId: 2, started: true, points: 20 },
        { playerId: "WR1", slotId: 23, started: true, points: 18 },
        { playerId: "flexWR", slotId: 20, started: false, points: flex },
        { playerId: "QB2", slotId: 20, started: false, points: 40 }, // huge but buried
      ],
    });
    const t2 = (wk: number, rb: number) => ({
      week: wk, teamId: 2, entries: [
        { playerId: "startRB", slotId: 2, started: true, points: rb },
      ],
    });
    snap.weeks = [t1(1, 2), t1(2, 3), t2(1, 30), t2(2, 28)];
    return snap;
  }

  test("buried QB2 drop is not a mistake; startable RB drop is", () => {
    // Move A: drop the startable RB for the flex WR (a real mistake).
    const a = waiverSnap();
    a.moves = [
      { week: 1, kind: "add", playerId: "flexWR", teamId: 1 },
      { week: 1, kind: "drop", playerId: "startRB", teamId: 1 },
    ];
    const ixA = new Index(a);
    const mvA = waiverMoves(ixA).find((m) => m.playerId === "flexWR")!;
    assert.equal(mvA.dropped?.playerId, "startRB");
    // flexWR never cracks the lineup (WR1 is better) -> ~0 value added.
    assert.ok(mvA.valueAdded <= 0.1);
    // startRB would have started in the flex -> keeping him was better.
    assert.ok(mvA.droppedValue > 10);
    assert.ok(mvA.regret > 10);

    // Move B: drop a buried QB2 for the same flex WR -> NOT a mistake.
    const b = waiverSnap();
    b.moves = [
      { week: 1, kind: "add", playerId: "flexWR", teamId: 1 },
      { week: 1, kind: "drop", playerId: "QB2", teamId: 1 },
    ];
    const ixB = new Index(b);
    const mvB = waiverMoves(ixB).find((m) => m.playerId === "flexWR")!;
    assert.equal(mvB.dropped?.playerId, "QB2");
    // QB2 sits behind QB1 forever -> dropping him costs nothing.
    assert.ok(mvB.droppedValue <= 0.1);
    assert.ok(mvB.regret <= 0.1);
  });
});

describe("trades", () => {
  test("winner is the side whose best lineup gained more", () => {
    const snap = blank();
    Object.assign(snap.players, {
      star: { name: "Star", pos: "RB", proTeam: null },
      scrub: { name: "Scrub", pos: "RB", proTeam: null },
      aQB: { name: "A QB", pos: "QB", proTeam: null },
      aWR: { name: "A WR", pos: "WR", proTeam: null },
      bQB: { name: "B QB", pos: "QB", proTeam: null },
      bWR: { name: "B WR", pos: "WR", proTeam: null },
    });
    // Week 1 trade: team 1 sends star, gets scrub; team 2 gets star.
    snap.moves = [
      { week: 1, kind: "trade", playerId: "scrub", teamId: 1, fromTeamId: 2 },
      { week: 1, kind: "trade", playerId: "star", teamId: 2, fromTeamId: 1 },
    ];
    const tw = (wk: number, team: number, ids: [string, number][]) => ({
      week: wk, teamId: team,
      entries: ids.map(([playerId, points], i) => ({ playerId, slotId: i === 0 ? 0 : i === 1 ? 2 : 23, started: true, points })),
    });
    snap.weeks = [
      tw(1, 1, [["aQB", 20], ["scrub", 3], ["aWR", 12]]),
      tw(2, 1, [["aQB", 21], ["scrub", 4], ["aWR", 13]]),
      tw(1, 2, [["bQB", 18], ["star", 30], ["bWR", 10]]),
      tw(2, 2, [["bQB", 19], ["star", 32], ["bWR", 11]]),
    ];
    const ix = new Index(snap);
    const all = trades(ix);
    assert.equal(all.length, 1);
    const t = all[0];
    assert.equal(t.winnerTeamId, 2);
    assert.equal(t.loserTeamId, 1);
    assert.ok(t.margin > 0);
    const bSide = t.sides.find((s) => s.teamId === 2)!;
    assert.deepEqual(bSide.received.map((p) => p.playerId), ["star"]);
    assert.ok(bSide.swing > 0);
  });
});

describe("management review", () => {
  test("left-on-bench and the worst start/sit", () => {
    const snap = blank();
    Object.assign(snap.players, {
      QB: { name: "QB", pos: "QB", proTeam: null },
      RBs: { name: "Started RB", pos: "RB", proTeam: null },
      WRs: { name: "Started WR", pos: "WR", proTeam: null },
      RBbench: { name: "Bench RB", pos: "RB", proTeam: null },
    });
    snap.weeks = [
      { week: 1, teamId: 1, entries: [
        { playerId: "QB", slotId: 0, started: true, points: 20 },
        { playerId: "RBs", slotId: 2, started: true, points: 5 },
        { playerId: "WRs", slotId: 23, started: true, points: 10 },
        { playerId: "RBbench", slotId: 20, started: false, points: 25 }, // should've started
      ] },
      { week: 2, teamId: 1, entries: [
        { playerId: "QB", slotId: 0, started: true, points: 22 },
        { playerId: "RBs", slotId: 2, started: true, points: 15 },
        { playerId: "WRs", slotId: 23, started: true, points: 12 },
        { playerId: "RBbench", slotId: 20, started: false, points: 1 },
      ] },
    ];
    const recap = buildRecap(snap);
    const t1 = recap.teams.find((t) => t.team.id === 1)!;
    // Week 1: started 35, optimal swaps RBbench(25) in for RBs(5) -> 55; left 20.
    assert.equal(t1.management.leftOnBench, 20);
    assert.equal(t1.blunder?.benched.playerId, "RBbench");
    assert.ok(t1.blunder!.gap >= 19);
  });
});

describe("the real season", () => {
  const snap = theShow as unknown as ShowSnapshot;
  const recap = buildRecap(snap);
  const impact = buildImpact(snap);
  const team = (id: number) => recap.teams.find((t) => t.team.id === id)!;
  const game = (id: number, week: number) => team(id).weekly.find((g) => g.week === week)!;
  const run = (id: number) => team(id).weekly.map((g) => g.result).join("");

  test("every season title is still earned", () => {
    assert.equal(Object.keys(SEASON_TITLES).length, recap.teams.length);
    assert.equal(new Set(Object.values(SEASON_TITLES).map((x) => x.title)).size, recap.teams.length);
    const ids = snap.teams.map((t) => t.id);
    const count = (id: number, ok: (margin: number) => boolean) => team(id).weekly.filter((g) => ok(g.margin)).length;
    /** Nobody else is level with or ahead of him. */
    const most = (id: number, get: (id: number) => number) => ids.every((x) => x === id || get(x) < get(id));

    // Daddy6k
    const qbs = (id: number) => new Set(snap.weeks.filter((w) => w.teamId === id).flatMap((w) => w.entries.filter((e) => e.started && e.slotId === 0).map((e) => e.playerId))).size;
    assert.ok(most(1, (id) => draftVersus(impact.draft, id)));
    assert.equal(qbs(1), 1);
    assert.ok(!impact.trades.some((x) => x.trade.sides.some((side) => side.teamId === 1)));
    // Prince Andrew
    assert.equal(buildInjuries(snap, thePlayed)[0].teamId, 2);
    assert.equal(snap.moves.filter((m) => m.kind === "add" && m.teamId === 2).length, 32);
    // Papa John
    assert.match(run(3), /LW{5}L{4}W/);
    // Pointous
    assert.equal(team(4).pointsRank, 4);
    assert.ok(most(4, (id) => team(id).pointsAgainst));
    // Don
    assert.equal(qbs(5), 7);
    assert.equal(impact.winnable.filter((g) => g.teamId === 5).length, 6);
    // Martavious
    const close = (id: number) => count(id, (m) => m > 0 && m < 10);
    assert.equal(close(7), 8);
    assert.equal(Math.max(...ids.filter((id) => id !== 7).map(close)), 3);
    // Tringus
    assert.deepEqual([team(8).faab.bidsWon, team(8).faab.bidsTried], [6, 7]);
    assert.ok(most(8, (id) => team(id).faab.winPct));
    // Bingus
    const lostBids = (id: number) => team(id).faab.bidsTried - team(id).faab.bidsWon;
    assert.equal(lostBids(9), 32);
    assert.ok(most(9, lostBids));
    assert.deepEqual([team(9).wins, team(9).losses], [9, 4]);
    // Dirty Mig
    assert.equal(count(10, (m) => Math.abs(m) >= 20), 10);
    // Caswoli
    assert.equal(team(11).draftTeam.postGrade, "A");
    assert.equal(draftGrade(draftVersus(impact.draft, 11)), "F");
    assert.equal(team(11).pointsRank, 12);
    // Karl
    assert.deepEqual([team(12).wins, team(12).losses, team(12).pointsRank], [11, 2, 1]);
    assert.equal(new Set(team(12).weekly.filter((g) => g.result === "L").map((g) => g.opponentId)).size, 2);
    assert.equal(new Set(team(12).weekly.map((g) => g.opponentId)).size, 11);
    // Jetpack Joyride
    const mine = impact.draft.filter((d) => d.teamId === 13);
    assert.equal(draftSteals(mine).length + draftBusts(mine).length, 0);
    assert.equal(team(13).pointsRank, 3);
    assert.ok(snap.playoffs!.some((g) => g.round === "Semifinal" && [g.homeId, g.awayId].includes(13)));

    const bets = buildBetsRecap(snap.teams.map((t) => ({ id: t.id, nick: t.nickname, color: t.color })));
    for (const o of bets.owners) {
      assert.equal(o.running.length, bets.throughWeek);
      assert.ok(Math.abs(o.running.at(-1)! - o.profit) < 1e-9);
    }

    const stroud = impact.playerWins.find((p) => p.name === "C.J. Stroud" && p.teamId === 12)!;
    assert.equal(stroud.wins, 3);
    assert.equal(impact.paid(12, stroud.playerId), 0);

    assert.ok(snap.playoffs!.some((g) => g.round === "Semifinal" && g.homeId === 12 && g.awayId === 13 && g.winner === "home"));
    assert.deepEqual(team(12).weekly.filter((g) => g.result === "L").map((g) => g.opponentId).sort(), [13, 7]);
  });

  test("the waiver ledger counts every claim once", () => {
    for (const { team: t, faab } of recap.teams) {
      const bids = snap.waiverBids!.filter((b) => b.teamId === t.id);
      assert.equal(faab.faabSpent, bids.filter((b) => b.won).reduce((s, b) => s + b.bid, 0));
      assert.equal(faab.bidsTried, new Set(bids.map((b) => `${b.week}:${b.playerId}`)).size);
      assert.ok(faab.bidsWon <= faab.bidsTried);
      assert.notEqual(faab.topMiss?.wonBy, t.id);
      if (faab.topMiss) assert.ok(faab.topMiss.wonFor >= faab.topMiss.bid);
    }
  });

  test("closest calls include the playoffs, beatdowns do not", () => {
    const [closest] = recap.league.nailbiters;
    assert.deepEqual([closest.round, closest.winnerTeamId, closest.loserTeamId, closest.margin], ["Semifinal", 7, 9, 0.42]);
    assert.ok(recap.league.blowouts.every((g) => !g.round));
  });

  test("a pick is judged against the next three at his position", () => {
    for (const d of impact.draft) {
      const after = impact.draft.filter((x) => x.pos === d.pos && x.overall > d.overall).slice(0, 3);
      assert.deepEqual(d.next.map((n) => n.overall), after.map((x) => x.overall));
      const mean = (xs: { points: number }[]) => (xs.length ? xs.reduce((n, x) => n + x.points, 0) / xs.length : d.points);
      const all = d.points - mean(after);
      const kept = d.points - mean(after.filter((x) => x.playerId !== d.skipped));
      // Leaving one out only ever pulls a pick toward even, never past it.
      if (d.skipped) assert.ok(Math.abs(d.versus) < Math.abs(all) && d.versus * all >= 0, d.name);
      assert.ok(Math.abs((kept * all < 0 ? 0 : kept) - d.versus) < 0.11, d.name);
    }
    // The next two backs matched Stevenson. Only Lloyd made him look like a steal.
    const pick = (name: string) => impact.draft.find((d) => d.name === name)!;
    assert.equal(pick(pick("Rhamondre Stevenson").next[2].name).playerId, pick("Rhamondre Stevenson").skipped);
    assert.ok(!draftSteals(impact.draft).includes(pick("Rhamondre Stevenson")));
    assert.ok(!draftBusts(impact.draft).includes(pick("Jonathan Taylor")));
    assert.equal(draftVersus(impact.draft, 1), 418);
  });

  test("the next best and worst weeks follow the first", () => {
    const L = recap.league;
    for (const [first, next, sign] of [
      [L.topWeek, L.topNext, 1], [L.lowWeek, L.lowNext, -1],
      ...recap.teams.flatMap((t) => [[t.bestWeek, t.bestNext, 1], [t.worstWeek, t.worstNext, -1]] as const),
    ] as const) {
      assert.equal(next.length, 2);
      assert.ok((first!.points - next[0].points) * sign >= 0 && (next[0].points - next[1].points) * sign >= 0);
      assert.ok(next.every((n) => n.week !== first!.week || n.teamId !== first!.teamId));
    }
  });

  test("injury cost follows the manager who had him when he got hurt", () => {
    const tolls = buildInjuries(theShow as ShowSnapshot, thePlayed);
    const player = (teamId: number, name: string) => tolls.find((t) => t.teamId === teamId)!.players.find((p) => p.name === name);
    assert.equal(tolls.length, recap.teams.length);
    assert.equal(tolls[0].teamId, 2);
    assert.equal(tolls[0].players[0].name, "Puka Nacua");
    // Cut after his ACL tear in Week 3, and still counted for the whole season.
    assert.deepEqual(player(5, "De'Von Achane")!.left, [3]);
    assert.equal(player(5, "De'Von Achane")!.out.at(-1), 13);
    // Lost for the year in Week 2: every game counts, even behind a better QB.
    assert.equal(player(9, "Jaxson Dart")!.games, 11);
    // A first-round pick lost in September is the costliest injury of them all.
    assert.equal(tolls.flatMap((t) => t.players).sort((a, b) => b.cost - a.cost)[0].name, "De'Von Achane");
    // Six weeks on the exempt list is not an injury; the finger in Week 9 is.
    assert.deepEqual(player(3, "Josh Jacobs")!.out, [10, 12]);
    for (const t of tolls) {
      assert.ok(t.missed >= 0 && t.midGame >= 0);
      assert.ok(Math.abs(t.players.reduce((n, p) => n + p.cost, 0) - t.cost) < 1);
    }
  });

  test("a pickup joined before the wins he decided, a cut came before the losses", () => {
    for (const p of impact.playerWins.filter((x) => x.arrival === "pickup" && x.wins > 0)) {
      assert.ok(p.joined != null && p.joined <= p.weeks[0], p.name);
      assert.equal(p.weeks.length, p.wins);
    }
    for (const d of impact.dropCosts) assert.ok(d.weeks.length > 0 && d.week <= d.weeks[0], d.dropped.name);
  });

  test("a best pick beats the average of the next three", () => {
    assert.equal(impact.hits.length, recap.teams.length);
    for (const h of impact.hits) {
      const mine = impact.draft.filter((d) => d.teamId === h.pick.teamId && d.next.length === 3 && d.pos !== "K" && d.pos !== "DEF");
      assert.equal(h.pick.versus, Math.max(...mine.map((d) => d.versus)));
      assert.ok(Math.abs(h.weekly.next.reduce((n, x) => n + x, 0) - h.pick.peerPoints) < 0.8);
    }
  });

  test("nobody is told they passed up a player who went a round later", () => {
    assert.ok(impact.misses.length > 0);
    for (const m of impact.misses) {
      assert.ok(m.pick.round <= 3 && m.passed.teamId !== m.pick.teamId);
      assert.ok(m.passed.overall > m.pick.overall && m.passed.overall - m.pick.overall <= 12);
      assert.ok([m.pick, m.passed].every((p) => p.pos === "RB" || p.pos === "WR"));
      assert.notEqual(m.passed.name, "Chuba Hubbard");
      for (const side of ["pick", "passed"] as const) {
        const total = m.weekly[side].reduce((n: number, x) => n + (x ?? 0), 0);
        assert.ok(m.weekly[side].length === 13 && Math.abs(total - m[side].points) < 0.7);
      }
    }
  });

  test("schedule luck names the games behind it", () => {
    for (const s of recap.league.scheduleLuck) {
      assert.ok(Math.abs(s.actualWins - s.expectedWins - s.luckWins) < 0.11);
      for (const g of [...s.luckyWins, ...s.unluckyLosses]) {
        const scores = recap.teams.filter((t) => t.team.id !== s.teamId).map((t) => game(t.team.id, g.week).pointsFor);
        assert.equal(g.beats, scores.filter((p) => p < g.points).length);
      }
      const sum = s.weekly.reduce((n, g) => n + g.luck, 0);
      assert.ok(s.weekly.length === 13 && Math.abs(sum - s.luckWins) < 0.12);
      assert.ok(s.luckyWins.every((g) => g.points > g.opponentPoints && g.beats < g.others / 2));
      assert.ok(s.unluckyLosses.every((g) => g.points < g.opponentPoints && g.beats > g.others / 2));
    }
  });

  test("a start is only worth a mention if it was a real decision", () => {
    const round = new Map(snap.draft.map((d) => [d.playerId, d.round]));
    assert.ok(impact.smartStarts.length > 0);
    assert.ok(impact.smartStarts.every((s) => (round.get(s.started.playerId) ?? 99) > 3));
  });

  test("a yardage bet shows yards, not catches", () => {
    const bet = { week: 1, teamId: 1, status: "win" as const, american: null, decimal: null, confidence: null };
    assert.equal(betStat({ ...bet, wager: "Swift 15+ receiving yards", details: "4 rec, 26 yds (plus 2 rush TD) | CHI 31, ATL 23" }), "26 rec yds");
    assert.equal(betStat({ ...bet, wager: "Malik 5+ rec", details: "6 rec, 112 yds, 1 TD | NYG 36, ARI 24" }), "6 catches");
    assert.equal(betStat({ ...bet, wager: "Bears ML", details: "CHI 31, ATL 23" }), "CHI 31, ATL 23");
  });
});
