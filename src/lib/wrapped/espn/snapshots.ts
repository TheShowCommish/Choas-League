import type { ShowSnapshot } from "./types";
import { buildRecap, type ShowRecap } from "./compute";
import { buildImpact, type Impact } from "./impact";
import { buildInjuries, type InjuryToll, type Played } from "./injuries";
import theShow2026 from "./the-show-2026.json";
import theShow2026Played from "./the-show-2026-played.json";

/**
 * Which app leagues have a frozen ESPN snapshot, and therefore a full
 * ESPN-sourced recap. Keyed by the app's league id (the same ids
 * public-leagues.ts opens to the public). Everything else falls back to the
 * "not yet" placeholder -- the rich recap is ESPN's numbers, so it only
 * exists for a league we actually pulled from ESPN.
 */
const SNAPSHOTS: Record<string, ShowSnapshot> = {
  "10f6b4dd-cc0a-4833-bcb0-2427dc48c06a": tidy(theShow2026 as ShowSnapshot),
};

/** Who took the field each week, for the same leagues. */
const PLAYED: Record<string, Played> = {
  "10f6b4dd-cc0a-4833-bcb0-2427dc48c06a": theShow2026Played,
};

/** ESPN keeps stray spaces on the end of team names. */
function tidy(snap: ShowSnapshot): ShowSnapshot {
  return { ...snap, teams: snap.teams.map((t) => ({ ...t, name: t.name.trim() })) };
}

export function hasSnapshot(appLeagueId: string): boolean {
  return appLeagueId in SNAPSHOTS;
}

// The snapshot is immutable, so the recap is too -- build each once.
const cache = new Map<string, ShowRecap>();

const impacts = new Map<string, Impact>();

export function getShowImpact(appLeagueId: string): Impact | null {
  const snap = SNAPSHOTS[appLeagueId];
  if (!snap) return null;
  let r = impacts.get(appLeagueId);
  if (!r) impacts.set(appLeagueId, (r = buildImpact(snap)));
  return r;
}

const tolls = new Map<string, InjuryToll[]>();

/** What injuries cost each manager, hardest hit first. */
export function getShowInjuries(appLeagueId: string): InjuryToll[] {
  const snap = SNAPSHOTS[appLeagueId], played = PLAYED[appLeagueId];
  if (!snap || !played) return [];
  let r = tolls.get(appLeagueId);
  if (!r) tolls.set(appLeagueId, (r = buildInjuries(snap, played)));
  return r;
}

export function getShowRecap(appLeagueId: string): ShowRecap | null {
  const snap = SNAPSHOTS[appLeagueId];
  if (!snap) return null;
  let r = cache.get(appLeagueId);
  if (!r) cache.set(appLeagueId, (r = buildRecap(snap)));
  return r;
}
