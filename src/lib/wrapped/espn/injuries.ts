/**
 * What injuries cost each manager, in fantasy points, over the regular season.
 *
 * Two ways to lose points:
 *   - games missed: what a starter usually scores, less what a waiver pickup
 *     at his position does, for every game he was out. A manager who covered
 *     well gets no discount, so a star lost in September costs the whole
 *     season. Someone who would not have started costs nothing;
 *   - hurt mid-game: a starter who left early, short of what he usually scores.
 *
 * The cost follows the manager who had him when he got hurt, even after he is
 * cut, until he plays again or is traded away.
 */
import type { PlayerRef } from "./compute.ts";
import type { Pos, ShowSnapshot } from "./types.ts";

/** playerId -> per week: points, "out", or "bye" (scripts/pull-espn-injuries.ts). */
export type Played = Record<string, (number | string)[]>;

export interface InjuredPlayer extends PlayerRef {
  /** Points his injuries cost the manager. */
  cost: number;
  /** Games missed that he would have started, and games he left early. */
  out: number[];
  left: number[];
  /** Every game he missed or left early, whether or not he would have started. */
  games: number;
}

export interface InjuryToll {
  teamId: number;
  /** Points lost: games missed plus games left early. */
  cost: number;
  missed: number;
  midGame: number;
  /** Worst first. */
  players: InjuredPlayer[];
}

/**
 * Starters who left a game hurt, by week. ESPN's stats don't say so; each one
 * was read out of ESPN's weekly player notes.
 */
const LEFT_EARLY: Record<string, number[]> = {
  "Lamar Jackson": [4, 8], "Jayden Daniels": [2, 13], "Jaxson Dart": [2], "Drake Maye": [10], "Caleb Williams": [2],
  "Kyler Murray": [1], "Sam Darnold": [1], "Marcus Mariota": [4],
  "De'Von Achane": [3], "Saquon Barkley": [2, 4, 12], "Josh Jacobs": [9], "David Montgomery": [5], "Bhayshul Tuten": [11],
  "Aaron Jones Sr.": [7], "Jeremiyah Love": [4], "Woody Marks": [10], "Jadarian Price": [2],
  "Malik Nabers": [2], "Ja'Marr Chase": [4], "Justin Jefferson": [3], "Davante Adams": [6], "DJ Moore": [2, 4],
  "Deebo Samuel Sr.": [5, 12], "Ladd McConkey": [2, 4, 6], "Jaylen Waddle": [7, 9], "Rashee Rice": [4], "Jayden Reed": [2],
  "Mike Evans": [6], "Zay Flowers": [1], "Alec Pierce": [2], "Wan'Dale Robinson": [10], "Jaylin Noel": [7], "Omar Cooper Jr.": [10],
  "Rashid Shaheed": [7], "Terry McLaurin": [6], "Antonio Williams": [12],
  "Brock Bowers": [10], "Dallas Goedert": [2, 12], "Colston Loveland": [12],
};

/** Out, but not hurt: suspended, or a backup who went back to the bench. */
const NOT_HURT: Record<string, number[]> = {
  "Josh Jacobs": [1, 2, 3, 4, 5, 6], // Commissioner's Exempt List
  "J.K. Dobbins": [12], // suspended
  "Kyler Murray": [11, 12, 13], // lost the job to Kirk Cousins
  "Marcus Mariota": [8, 9, 10, 11, 12, 13], // Daniels returned
  "Drew Lock": [12, 13], // Darnold returned
};

/** Drafted after this pick and out from Week 1: he was drafted already hurt. */
const DRAFTED_HEALTHY = 96;
/** Games it takes before his own average stands without the projection. */
const ENOUGH = 5;
const SKILL: Pos[] = ["QB", "RB", "WR", "TE"];

const r1 = (n: number) => Math.round(n * 10) / 10;
const sum = (xs: number[]) => xs.reduce((n, x) => n + x, 0);

export function buildInjuries(snap: ShowSnapshot, played: Played): InjuryToll[] {
  const weeks = Array.from({ length: snap.league.regularSeasonWeeks }, (_, i) => i + 1);
  const at = (id: string, week: number) => played[id]?.[week - 1];
  const nameOf = (id: string) => snap.players[id]?.name ?? "";
  const pick = new Map(snap.draft.map((d) => [d.playerId, d]));
  const rosters = new Map(snap.weeks.map((w) => [`${w.teamId}:${w.week}`, w.entries]));
  const holder = new Map(snap.weeks.flatMap((w) => w.entries.map((e) => [`${e.playerId}:${w.week}`, w.teamId] as const)));

  // What he usually scores: his healthy games. When an injury left too few to
  // go on, what he was drafted to do, unless he was already beating it.
  const usual = new Map(Object.keys(played).map((id) => {
    const xs = weeks.flatMap((w) => {
      const p = at(id, w);
      return typeof p === "number" && !LEFT_EARLY[nameOf(id)]?.includes(w) ? [p] : [];
    });
    const season = pick.get(id)?.projPoints;
    if (xs.length >= ENOUGH || (season == null && xs.length >= 3)) return [id, sum(xs) / xs.length];
    if (season == null) return [id, 0];
    const projected = season / 17;
    return [id, Math.max(projected, (sum(xs) + projected * (ENOUGH - xs.length)) / ENOUGH)];
  }));
  const worth = (id: string) => usual.get(id) ?? 0;

  // Tightest slots first, so the flex takes the best of whoever is left.
  const slots = snap.starterSlots
    .flatMap((s) => Array<Pos[]>(s.count).fill(s.eligible))
    .filter((e) => e.every((p) => SKILL.includes(p)))
    .sort((a, b) => a.length - b.length);
  const lineup = (ids: string[]) => {
    const pool = [...ids].sort((a, b) => worth(b) - worth(a));
    return slots.flatMap((elig) => {
      const k = pool.findIndex((id) => elig.includes(snap.players[id]?.pos));
      return k < 0 ? [] : pool.splice(k, 1);
    });
  };

  // What a waiver pickup scores when he is started, by position.
  const added = new Set(snap.moves.filter((m) => m.kind === "add").map((m) => `${m.teamId}:${m.playerId}`));
  const waiver = new Map(SKILL.map((pos) => {
    const xs = snap.weeks.flatMap((w) => w.entries
      .filter((e) => e.started && snap.players[e.playerId]?.pos === pos && added.has(`${w.teamId}:${e.playerId}`) && typeof at(e.playerId, w.week) === "number")
      .map((e) => e.points));
    return [pos, xs.length ? sum(xs) / xs.length : 0];
  }));

  // Who carries each absence: `${teamId}:${week}` -> players out.
  const hurt = new Map<string, string[]>();
  for (const id of Object.keys(played)) {
    if (!SKILL.includes(snap.players[id]?.pos)) continue;
    const drafted = pick.get(id);
    let owner = drafted && drafted.overall <= DRAFTED_HEALTHY ? drafted.teamId : undefined;
    for (const w of weeks) {
      const p = at(id, w);
      if (snap.moves.some((m) => m.kind === "trade" && m.playerId === id && m.week === w)) owner = undefined;
      if (typeof p === "number") owner = holder.get(`${id}:${w}`);
      else if (p === "out" && owner != null && !NOT_HURT[nameOf(id)]?.includes(w)) {
        hurt.set(`${owner}:${w}`, [...(hurt.get(`${owner}:${w}`) ?? []), id]);
      }
    }
  }

  return snap.teams.map((t): InjuryToll => {
    const byPlayer = new Map<string, { cost: number; out: number[]; left: number[] }>();
    const charge = (id: string, kind: "out" | "left", week: number, points: number) => {
      const row = byPlayer.get(id) ?? { cost: 0, out: [], left: [] };
      row.cost += points; row[kind].push(week);
      byPlayer.set(id, row);
    };
    let missed = 0, midGame = 0;
    for (const w of weeks) {
      const entries = rosters.get(`${t.id}:${w}`) ?? [];
      const live = entries.map((e) => e.playerId).filter((id) => typeof at(id, w) === "number");
      const out = hurt.get(`${t.id}:${w}`) ?? [];
      let gone = 0;
      for (const id of lineup([...live, ...out]).filter((x) => out.includes(x))) {
        const lost = worth(id) - (waiver.get(snap.players[id].pos) ?? 0);
        if (lost <= 0) continue;
        gone += lost;
        charge(id, "out", w, lost);
      }

      let short = 0;
      for (const e of entries) {
        const p = at(e.playerId, w);
        if (!e.started || typeof p !== "number" || !LEFT_EARLY[nameOf(e.playerId)]?.includes(w)) continue;
        const lost = worth(e.playerId) - p;
        if (lost <= 0) continue;
        short += lost;
        charge(e.playerId, "left", w, lost);
      }
      missed += gone; midGame += short;
    }
    const players = [...byPlayer]
      .map(([id, r]) => ({ playerId: id, name: nameOf(id), pos: snap.players[id].pos, proTeam: snap.players[id].proTeam, ...r, cost: r1(r.cost), games: r.left.length + weeks.filter((w) => hurt.get(`${t.id}:${w}`)?.includes(id)).length }))
      .sort((a, b) => b.cost - a.cost);
    return { teamId: t.id, cost: r1(missed + midGame), missed: r1(missed), midGame: r1(midGame), players };
  }).sort((a, b) => b.cost - a.cost);
}
