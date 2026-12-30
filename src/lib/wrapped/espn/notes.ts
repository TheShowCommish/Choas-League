/**
 * The last word on each season: a title, and what earned it.
 *
 * Written by hand from the finished 2026 regular season, keyed by ESPN team
 * id. Each is about how that manager played, never about one opponent.
 * scripts/wrapped-espn.test.ts checks the facts against the snapshot, so a
 * refreshed snapshot that breaks one fails the tests.
 */
export interface SeasonTitle {
  title: string;
  why: string;
}

export const SEASON_TITLES: Record<number, SeasonTitle> = {
  1: { title: "The Crockpot", why: "Best draft in the league, then you set it and forgot it. No trades, one quarterback, and by December dinner was burnt." },
  2: { title: "The Field Medic", why: "Nobody lost more to injuries. You made 32 pickups and still lost the patient." },
  3: { title: "The Emotional Roller Coaster", why: "Won five straight, then lost four straight. Turns out you weren't tall enough for this ride." },
  4: { title: "The Punching Bag", why: "Fourth in points, first in getting scored on. You brought a great team and a very punchable face." },
  5: { title: "The Overthinker", why: "Seven quarterbacks. Six losses your bench could have won. A coin flip would like your job." },
  7: { title: "The Escape Artist", why: "Eight wins by single digits. Nobody else had more than three. That's not skill." },
  8: { title: "The Sniper", why: "Hit on six of seven waiver bids, the best aim in the league. Shame you were aiming at the wrong players." },
  9: { title: "The Auction Addict", why: "Lost 32 waiver bids, the most in the league. Went 9-4 anyway. Sir, please put the paddle down." },
  10: { title: "Feast or Famine", why: "Ten of your 13 games were decided by 20 or more. You either ate or got eaten. Mostly got eaten." },
  11: { title: "The Paper Champion", why: "Drafted an A, finished with an F and the fewest points in the league. Congrats on winning August." },
  12: { title: "The Final Boss", why: "11-2 with the most points in the league. Eleven teams tried you. Two got through." },
  13: { title: "Jake from State Farm", why: "No steals. No busts. Third in points. The human equivalent of khakis." },
};
