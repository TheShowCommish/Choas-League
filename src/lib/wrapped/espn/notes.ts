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
  icon: string;
  why: string;
}

export const SEASON_TITLES: Record<number, SeasonTitle> = {
  1: { title: "The Crockpot", icon: "🍲", why: "Best draft in the league. One quarterback all year. Zero trades. You set it and forgot it." },
  2: { title: "The Field Medic", icon: "🚑", why: "Nobody lost more to injuries. You made 32 pickups trying to stop the bleeding." },
  3: { title: "The Rollercoaster", icon: "🎢", why: "Won five straight, then lost four straight. Please keep your arms inside the ride." },
  4: { title: "The Punching Bag", icon: "🥊", why: "Fourth in points, first in getting scored on. Everybody brought their best to your house." },
  5: { title: "The Overthinker", icon: "🤯", why: "Seven quarterbacks. Six losses your bench could have won. Next year, trust your gut." },
  7: { title: "The Escape Artist", icon: "🪄", why: "Eight wins by single digits. Nobody else had more than three. Check your pulse." },
  8: { title: "The Sniper", icon: "🔭", why: "Hit on six of seven waiver bids, the best aim in the league. You just needed more bullets." },
  9: { title: "The Auction Addict", icon: "🔨", why: "Lost 32 waiver bids, the most in the league. Went 9-4 anyway. Imagine if you'd won some." },
  10: { title: "Feast or Famine", icon: "🍗", why: "Ten of your 13 games were decided by 20 points or more. You don't do close." },
  11: { title: "The Paper Champion", icon: "📜", why: "Drafted an A. Finished with an F and the fewest points in the league. August was all yours." },
  12: { title: "The Final Boss", icon: "👾", why: "11-2 with the most points in the league. Eleven teams tried you. Two got through." },
  13: { title: "The Sure Thing", icon: "📐", why: "No steals. No busts. No drama. Third in points and a trip to the playoffs." },
};
