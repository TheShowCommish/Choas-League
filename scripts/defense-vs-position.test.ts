/**
 * Defense-vs-position helpers (T-089).
 *
 *   npm test
 *
 * The pure logic behind the points-allowed drill-down and the opponent
 * matchup rating: drop scoreless weeks, list what a defense gave up by
 * week, and rank all defenses by how much they allow a position.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  buildDefensePivot,
  defenseRank,
  isPivotPosition,
  ordinal,
  pivotDepth,
  pointsAllowed,
  rankDefenses,
  type FacingRow,
  type PivotFacing,
} from "../src/lib/defense-vs-position.ts";

/** Build a facing row with sensible defaults. */
function row(partial: Partial<FacingRow> & Pick<FacingRow, "opponent" | "week" | "points">): FacingRow {
  return {
    playerId: partial.playerId ?? `${partial.opponent}-${partial.week}-${partial.points}`,
    playerName: partial.playerName ?? "Some Guy",
    headshotUrl: partial.headshotUrl ?? null,
    opponent: partial.opponent,
    week: partial.week,
    points: partial.points,
  };
}

describe("pointsAllowed", () => {
  const rows: FacingRow[] = [
    row({ playerId: "a", playerName: "QB A", opponent: "MIA", week: 1, points: 22.5 }),
    row({ playerId: "b", playerName: "QB B", opponent: "MIA", week: 2, points: 14 }),
    row({ playerId: "c", playerName: "QB C", opponent: "MIA", week: 3, points: 0 }),
    row({ playerId: "d", playerName: "QB D", opponent: "BUF", week: 1, points: 30 }),
  ];

  test("lists only the chosen team's players, newest week first", () => {
    const result = pointsAllowed(rows, "MIA");
    assert.deepEqual(
      result.map((r) => [r.week, r.playerName]),
      [
        [2, "QB B"],
        [1, "QB A"],
      ],
    );
  });

  test("drops a scoreless week", () => {
    const result = pointsAllowed(rows, "MIA");
    assert.ok(!result.some((r) => r.playerName === "QB C"));
  });

  test("a team nobody scored against comes back empty", () => {
    assert.deepEqual(pointsAllowed(rows, "NYJ"), []);
  });

  test("within a week, the bigger score sorts first", () => {
    const sameWeek: FacingRow[] = [
      row({ playerName: "small", opponent: "MIA", week: 5, points: 8 }),
      row({ playerName: "big", opponent: "MIA", week: 5, points: 25 }),
    ];
    assert.deepEqual(
      pointsAllowed(sameWeek, "MIA").map((r) => r.playerName),
      ["big", "small"],
    );
  });

  test("a negative score is not points allowed", () => {
    const withNeg: FacingRow[] = [
      row({ opponent: "MIA", week: 1, points: -2 }),
      row({ opponent: "MIA", week: 2, points: 5 }),
    ];
    assert.deepEqual(
      pointsAllowed(withNeg, "MIA").map((r) => r.points),
      [5],
    );
  });
});

describe("rankDefenses", () => {
  const rows: FacingRow[] = [
    // MIA gives up the most.
    row({ opponent: "MIA", week: 1, points: 30 }),
    row({ opponent: "MIA", week: 2, points: 20 }),
    // BUF next.
    row({ opponent: "BUF", week: 1, points: 25 }),
    row({ opponent: "BUF", week: 2, points: 10 }),
    // NYJ least, and a zero that must not count or add a game.
    row({ opponent: "NYJ", week: 1, points: 12 }),
    row({ opponent: "NYJ", week: 2, points: 0 }),
  ];

  test("ranks most-allowed first", () => {
    assert.deepEqual(
      rankDefenses(rows).map((d) => [d.team, d.rank]),
      [
        ["MIA", 1],
        ["BUF", 2],
        ["NYJ", 3],
      ],
    );
  });

  test("totals, games and average exclude the zero week", () => {
    const nyj = rankDefenses(rows).find((d) => d.team === "NYJ")!;
    assert.equal(nyj.total, 12);
    assert.equal(nyj.games, 1);
    assert.equal(nyj.avg, 12);
  });

  test("every team carries the same denominator", () => {
    assert.ok(rankDefenses(rows).every((d) => d.teams === 3));
  });

  test("ranks by per-game average, not season total", () => {
    // DAL in miniature: the defense with the bigger total faced an extra
    // (low) line, so its average is lower -- it must rank softer-but-below.
    const rows: FacingRow[] = [
      row({ opponent: "DAL", week: 1, points: 30 }),
      row({ opponent: "DAL", week: 2, points: 10 }), // extra body: total 40, avg 20
      row({ opponent: "ARI", week: 1, points: 24 }), // total 24, avg 24
    ];
    assert.deepEqual(
      rankDefenses(rows).map((d) => [d.team, d.rank]),
      [
        ["ARI", 1],
        ["DAL", 2],
      ],
    );
  });

  test("ties break deterministically by average then team", () => {
    const tied: FacingRow[] = [
      // Same 20 total; CLE has the higher single-game average.
      row({ opponent: "CLE", week: 1, points: 20 }),
      row({ opponent: "PIT", week: 1, points: 12 }),
      row({ opponent: "PIT", week: 2, points: 8 }),
    ];
    assert.deepEqual(
      rankDefenses(tied).map((d) => [d.team, d.rank]),
      [
        ["CLE", 1],
        ["PIT", 2],
      ],
    );
  });
});

describe("defenseRank", () => {
  const rows: FacingRow[] = [
    row({ opponent: "MIA", week: 1, points: 30 }),
    row({ opponent: "BUF", week: 1, points: 10 }),
  ];

  test("returns the one team's place and denominator", () => {
    const r = defenseRank(rows, "BUF")!;
    assert.equal(r.rank, 2);
    assert.equal(r.teams, 2);
  });

  test("null when the team has faced nobody at the position", () => {
    assert.equal(defenseRank(rows, "DAL"), null);
  });
});

describe("buildDefensePivot", () => {
  function facing(
    partial: Partial<PivotFacing> &
      Pick<PivotFacing, "opponent" | "week" | "points">,
  ): PivotFacing {
    return {
      playerId: partial.playerId ?? `${partial.week}-${partial.points}`,
      playerName: partial.playerName ?? "Some Guy",
      headshotUrl: null,
      opponent: partial.opponent,
      team: partial.team ?? "BUF",
      week: partial.week,
      points: partial.points,
      opportunities: partial.opportunities ?? 0,
      yards: partial.yards ?? 0,
      tds: partial.tds ?? 0,
    };
  }

  const rows: PivotFacing[] = [
    facing({ playerId: "w1", opponent: "MIA", team: "BUF", week: 3, points: 22.1, yards: 110 }),
    facing({ playerId: "w2", opponent: "MIA", team: "BUF", week: 3, points: 8.4, yards: 40 }),
    facing({ playerId: "w3", opponent: "MIA", team: "BUF", week: 3, points: 3.0, yards: 12 }),
    facing({ playerId: "w4", opponent: "MIA", team: "BUF", week: 3, points: 1.0, yards: 3 }),
    facing({ playerId: "w5", opponent: "MIA", team: "BUF", week: 3, points: 0, yards: 0 }),
    facing({ playerId: "w6", opponent: "MIA", team: "NYJ", week: 5, points: 15, yards: 80 }),
    // A different defense: must be filtered out when we ask for MIA.
    facing({ playerId: "x1", opponent: "BUF", team: "MIA", week: 1, points: 30 }),
  ];

  test("one row per week the defense played, newest first", () => {
    const weeks = buildDefensePivot(rows, "MIA", "WR");
    assert.deepEqual(
      weeks.map((w) => w.week),
      [5, 3],
    );
  });

  test("players ranked by points, depth split into starters and overflow", () => {
    const [, wk3] = buildDefensePivot(rows, "MIA", "WR");
    assert.equal(wk3.depth, 4);
    assert.deepEqual(
      wk3.starters.map((p) => p.playerId),
      ["w1", "w2", "w3", "w4"],
    );
    assert.deepEqual(
      wk3.overflow.map((p) => p.playerId),
      ["w5"],
    );
    assert.equal(wk3.team, "BUF");
  });

  test("tight end stops at two before overflow", () => {
    const [, wk3] = buildDefensePivot(rows, "MIA", "TE");
    assert.equal(wk3.depth, 2);
    assert.equal(wk3.starters.length, 2);
    assert.equal(wk3.overflow.length, 3);
  });

  test("ignores other defenses", () => {
    const weeks = buildDefensePivot(rows, "MIA", "WR");
    const ids = weeks.flatMap((w) => [...w.starters, ...w.overflow]).map((p) => p.playerId);
    assert.ok(!ids.includes("x1"));
  });
});

describe("pivotDepth / isPivotPosition", () => {
  test("depth is two at tight end, four elsewhere", () => {
    assert.equal(pivotDepth("TE"), 2);
    assert.equal(pivotDepth("WR"), 4);
    assert.equal(pivotDepth("RB"), 4);
  });

  test("only WR, RB and TE pivot", () => {
    assert.ok(isPivotPosition("WR"));
    assert.ok(isPivotPosition("RB"));
    assert.ok(isPivotPosition("TE"));
    assert.ok(!isPivotPosition("QB"));
    assert.ok(!isPivotPosition("K"));
    assert.ok(!isPivotPosition("DEF"));
  });
});

describe("ordinal", () => {
  test("common cases", () => {
    assert.equal(ordinal(1), "1st");
    assert.equal(ordinal(2), "2nd");
    assert.equal(ordinal(3), "3rd");
    assert.equal(ordinal(4), "4th");
  });

  test("the 11-13 exceptions", () => {
    assert.equal(ordinal(11), "11th");
    assert.equal(ordinal(12), "12th");
    assert.equal(ordinal(13), "13th");
    assert.equal(ordinal(21), "21st");
  });
});
