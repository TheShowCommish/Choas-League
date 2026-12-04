import "server-only";

import { notFound } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isPublicRecap } from "@/lib/wrapped/public-leagues";
import { summarizeAll } from "@/lib/wrapped/compute";
import type {
  LeagueRecap,
  TeamRecap,
  WrappedInput,
  WrappedMatchup,
  WrappedPick,
  WrappedPlayer,
  WrappedSlot,
  WrappedTeam,
  WrappedTxn,
} from "@/lib/wrapped/compute";

/**
 * Reads everything one league's recap needs and hands it to the pure
 * engine. The read runs as the service role, so it is gated up front:
 * a league whose recap is public (public-leagues.ts) is open to anyone;
 * any other is shown only to a signed-in member. Both paths read the
 * same rows, scoped to the one league id.
 */

/** PostgREST returns at most 1000 rows; page through the big tables. */
async function pageAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null }>,
  pageSize = 1000,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data } = await build(from, from + pageSize - 1);
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < pageSize) break;
  }
  return out;
}

async function assertAccess(leagueId: string): Promise<void> {
  if (isPublicRecap(leagueId)) return;

  // Not public: fall back to the normal membership check. The recap route
  // is a public path, so the proxy does not bounce signed-out visitors --
  // we have to turn them away here.
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (!userId) notFound();

  const { data: membership } = await supabase
    .from("league_members")
    .select("role")
    .eq("league_id", leagueId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!membership) notFound();
}

export interface WrappedData {
  league: LeagueRecap;
  teams: TeamRecap[];
  /** Whether this recap is open to signed-out visitors. */
  isPublic: boolean;
}

export async function loadWrapped(leagueId: string): Promise<WrappedData> {
  await assertAccess(leagueId);

  const db: SupabaseClient = createAdminClient();

  const { data: leagueRow } = await db
    .from("leagues")
    .select("id, name, season, current_week, regular_season_weeks")
    .eq("id", leagueId)
    .maybeSingle();
  if (!leagueRow) notFound();

  const [
    teamRows,
    slotRows,
    pickRows,
    scoreRows,
    lineupRows,
    rosterRows,
    matchupRows,
    txnRows,
  ] = await Promise.all([
    db
      .from("teams")
      .select(
        "id, name, abbreviation, color, secondary_color, logo_url, owner_id",
      )
      .eq("league_id", leagueId)
      .then((r) => r.data ?? []),
    db
      .from("roster_slots")
      .select("slot_key, label, count, is_starter, eligible_positions")
      .eq("league_id", leagueId)
      .order("order_index")
      .then((r) => r.data ?? []),
    db
      .from("draft_picks")
      .select("pick_number, round, team_id, player_id")
      .eq("league_id", leagueId)
      .order("pick_number")
      .then((r) => r.data ?? []),
    pageAll<{ player_id: string; week: number; points: number }>((from, to) =>
      db
        .from("player_week_scores")
        .select("player_id, week, points")
        .eq("league_id", leagueId)
        .range(from, to),
    ),
    pageAll<{ team_id: string; week: number; player_id: string; slot_key: string }>(
      (from, to) =>
        db
          .from("lineup_entries")
          .select("team_id, week, player_id, slot_key")
          .eq("league_id", leagueId)
          .range(from, to),
    ),
    pageAll<{ team_id: string; player_id: string }>((from, to) =>
      db
        .from("roster_players")
        .select("team_id, player_id")
        .eq("league_id", leagueId)
        .is("dropped_at", null)
        .range(from, to),
    ),
    db
      .from("matchups")
      .select(
        "week, week_count, bracket, home_team_id, home_score, away_team_id, away_score, status",
      )
      .eq("league_id", leagueId)
      .then((r) => r.data ?? []),
    db
      .from("transactions")
      .select("type, team_id, player_id, week, bid_amount, created_at")
      .eq("league_id", leagueId)
      .order("created_at")
      .then((r) => r.data ?? []),
  ]);

  // Manager names, for the team cards.
  const ownerIds = [
    ...new Set(
      (teamRows as { owner_id: string | null }[])
        .map((t) => t.owner_id)
        .filter((id): id is string => !!id),
    ),
  ];
  const profileName = new Map<string, string>();
  if (ownerIds.length > 0) {
    const { data: profiles } = await db
      .from("profiles")
      .select("id, display_name")
      .in("id", ownerIds);
    for (const p of profiles ?? []) {
      profileName.set(p.id as string, p.display_name as string);
    }
  }

  // Player identities: every id the recap might surface.
  const playerIds = new Set<string>();
  for (const p of pickRows as { player_id: string | null }[]) {
    if (p.player_id) playerIds.add(p.player_id);
  }
  for (const t of txnRows as { player_id: string | null }[]) {
    if (t.player_id) playerIds.add(t.player_id);
  }
  for (const r of rosterRows) playerIds.add(r.player_id);
  for (const l of lineupRows) playerIds.add(l.player_id);

  const players: Record<string, WrappedPlayer> = {};
  const idList = [...playerIds];
  for (let i = 0; i < idList.length; i += 200) {
    const chunk = idList.slice(i, i + 200);
    const { data } = await db
      .from("nfl_players")
      .select("id, full_name, position, team_abbr")
      .in("id", chunk);
    for (const p of data ?? []) {
      players[p.id as string] = {
        fullName: p.full_name as string,
        position: (p.position as string | null) ?? null,
        teamAbbr: (p.team_abbr as string | null) ?? null,
      };
    }
  }

  // Season + per-week points.
  const seasonPoints: Record<string, number> = {};
  const weekPoints: Record<string, Record<number, number>> = {};
  for (const s of scoreRows) {
    const pts = Number(s.points) || 0;
    seasonPoints[s.player_id] = (seasonPoints[s.player_id] ?? 0) + pts;
    (weekPoints[s.player_id] ??= {})[s.week] = pts;
  }

  // Points that counted: a lineup entry in a starter slot, valued by that
  // player's score that week.
  const starterKeys = new Set(
    (slotRows as WrappedSlot[]).filter((s) => s.is_starter).map((s) => s.slot_key),
  );
  const startedPoints: Record<string, Record<string, number>> = {};
  for (const l of lineupRows) {
    if (!starterKeys.has(l.slot_key)) continue;
    const pts = weekPoints[l.player_id]?.[l.week] ?? 0;
    const forTeam = (startedPoints[l.team_id] ??= {});
    forTeam[l.player_id] = (forTeam[l.player_id] ?? 0) + pts;
  }

  // Current rosters.
  const rosters: Record<string, string[]> = {};
  for (const r of rosterRows) {
    (rosters[r.team_id] ??= []).push(r.player_id);
  }

  const teams: WrappedTeam[] = (
    teamRows as {
      id: string;
      name: string;
      abbreviation: string;
      color: string;
      secondary_color: string;
      logo_url: string | null;
      owner_id: string | null;
    }[]
  ).map((t) => ({
    id: t.id,
    name: t.name,
    abbreviation: t.abbreviation,
    color: t.color,
    secondaryColor: t.secondary_color,
    logoUrl: t.logo_url,
    managerName: t.owner_id ? profileName.get(t.owner_id) ?? null : null,
  }));

  const matchups: WrappedMatchup[] = (
    matchupRows as {
      week: number;
      week_count: number;
      bracket: "winners" | "losers";
      home_team_id: string;
      home_score: number;
      away_team_id: string | null;
      away_score: number;
      status: "scheduled" | "in_progress" | "final";
    }[]
  ).map((m) => ({
    week: m.week,
    weekCount: m.week_count,
    bracket: m.bracket,
    homeTeamId: m.home_team_id,
    homeScore: Number(m.home_score) || 0,
    awayTeamId: m.away_team_id,
    awayScore: Number(m.away_score) || 0,
    status: m.status,
  }));

  const input: WrappedInput = {
    league: {
      id: leagueRow.id as string,
      name: leagueRow.name as string,
      season: leagueRow.season as number,
      currentWeek: leagueRow.current_week as number,
      regularSeasonWeeks: leagueRow.regular_season_weeks as number,
    },
    teams,
    matchups,
    rosterSlots: slotRows as WrappedSlot[],
    players,
    draftPicks: (
      pickRows as {
        pick_number: number;
        round: number;
        team_id: string;
        player_id: string | null;
      }[]
    ).map(
      (p): WrappedPick => ({
        pickNumber: p.pick_number,
        round: p.round,
        teamId: p.team_id,
        playerId: p.player_id,
      }),
    ),
    seasonPoints,
    weekPoints,
    startedPoints,
    rosters,
    transactions: (
      txnRows as {
        type: string;
        team_id: string | null;
        player_id: string | null;
        week: number;
        bid_amount: number | null;
        created_at: string;
      }[]
    ).map(
      (t): WrappedTxn => ({
        type: t.type,
        teamId: t.team_id,
        playerId: t.player_id,
        week: t.week,
        bidAmount: t.bid_amount,
        createdAt: t.created_at,
      }),
    ),
  };

  const { league, teams: teamRecaps } = summarizeAll(input);

  return { league, teams: teamRecaps, isPublic: isPublicRecap(leagueId) };
}
