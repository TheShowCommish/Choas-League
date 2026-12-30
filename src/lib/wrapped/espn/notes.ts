/**
 * The last word on each season, one observation nobody else could get.
 *
 * Written by hand from the finished 2026 regular season, keyed by ESPN team
 * id. scripts/wrapped-espn.test.ts checks the facts against the snapshot, so a
 * refreshed snapshot that breaks one fails the tests.
 */
export const SEASON_NOTES: Record<number, string> = {
  1: "The three closest games of the regular season. You played in all of them and lost two.",
  2: "You made 32 pickups, the most in the league. You lost nine games, also the most in the league.",
  3: "You won five in a row, then lost four in a row.",
  4: "You scored 156 in Week 5 and lost. That was your whole season.",
  5: "Nobody had fewer points scored on them. You still lost eight, with seven different quarterbacks.",
  7: "Eight of your nine wins were by single digits.",
  8: "You traded away James Cook. The deal won Martavious two games.",
  9: "You named your team Unlucky. The schedule gave you extra wins.",
  10: "You lost to Daddy6k by 49, then beat Daddy6k by 64.",
  11: "Last in points. First in betting. You might be in the wrong league.",
  12: "You picked up C.J. Stroud for $0. He won you three games.",
  13: "The only draft in the league without a bust, and one of two teams to beat Karl.",
};
