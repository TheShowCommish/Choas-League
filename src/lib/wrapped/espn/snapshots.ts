import type { ShowSnapshot } from "./types";
import { buildRecap, type ShowRecap } from "./compute";
import { buildImpact, type Impact } from "./impact";
import theShow2026 from "./the-show-2026.json";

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

export function getShowRecap(appLeagueId: string): ShowRecap | null {
  const snap = SNAPSHOTS[appLeagueId];
  if (!snap) return null;
  let r = cache.get(appLeagueId);
  if (!r) cache.set(appLeagueId, (r = buildRecap(snap)));
  return r;
}
