/**
 * Pulls who actually played each week, for every player the league drafted or
 * rostered, straight off ESPN's public read API.
 *
 *   node scripts/pull-espn-injuries.ts
 *
 * The weekly rosters in the main snapshot lose a player once he is cut, which
 * is exactly what happens to a star who is lost for the year. This keeps
 * following him. Run it after scripts/pull-espn-wrapped.ts.
 *
 * Output: src/lib/wrapped/espn/the-show-2026-played.json
 *   playerId -> one value per regular-season week: his points, "out" when his
 *   NFL team played without him, or "bye".
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ShowSnapshot } from "../src/lib/wrapped/espn/types.ts";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "lib", "wrapped", "espn");
const snap = JSON.parse(readFileSync(join(dir, "the-show-2026.json"), "utf8")) as ShowSnapshot;
const { espnId, season, regularSeasonWeeks: weeks } = snap.league;
const url = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${espnId}?view=kona_player_info`;

/** ESPN's stat id for "games played": present only when he took the field. */
const PLAYED = "210";

interface Stat { seasonId: number; scoringPeriodId: number; statSourceId: number; statSplitTypeId: number; appliedTotal?: number; stats?: Record<string, number> }

const ids = [...new Set([...Object.keys(snap.players), ...snap.draft.map((d) => d.playerId)])]
  .map(Number).filter((n) => n > 0).sort((a, b) => a - b);
const played: Record<string, (number | "out" | "bye")[]> = {};
for (let i = 0; i < ids.length; i += 50) {
  const filter = {
    players: {
      filterIds: { value: ids.slice(i, i + 50) },
      filterStatsForTopScoringPeriodIds: { value: 17, additionalValue: Array.from({ length: weeks }, (_, w) => `11${season}${w + 1}`) },
    },
  };
  const r = await fetch(url, { headers: { accept: "application/json", "x-fantasy-filter": JSON.stringify(filter) } });
  if (!r.ok) throw new Error(`ESPN ${r.status}: ${(await r.text()).slice(0, 300)}`);
  for (const { player } of (await r.json()).players as { player: { id: number; stats: Stat[] } }[]) {
    played[player.id] = Array.from({ length: weeks }, (_, w) => {
      const s = player.stats.find((x) => x.seasonId === season && x.scoringPeriodId === w + 1 && x.statSourceId === 0 && x.statSplitTypeId === 1);
      if (!s) return "bye";
      return s.stats?.[PLAYED] ? Math.round((s.appliedTotal ?? 0) * 100) / 100 : "out";
    });
  }
}
writeFileSync(join(dir, "the-show-2026-played.json"), `{\n${Object.entries(played).map(([id, w]) => `"${id}":${JSON.stringify(w)}`).join(",\n")}\n}\n`);
console.log(`${Object.keys(played).length} players, ${weeks} weeks`);
