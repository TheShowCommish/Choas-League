import Link from "next/link";
import { getLeagueContext } from "@/lib/league";
import { fetchMatchupsCoveringWeek, matchupWinner } from "@/lib/matchup-weeks";
import { createClient } from "@/lib/supabase/server";
import { getTeamRoster } from "@/lib/roster";
import { lineupHealth, startersFromRoster } from "@/lib/roster-health";
import { rankDefenses, type DefenseRank } from "@/lib/defense-vs-position";
import { fetchFacingRowsByPosition } from "@/lib/defense-vs-position-server";
import type { Matchup, StandingsRow, Team } from "@/lib/types";
import { LineupHealthBanner } from "../lineup-health";
import { LineupEditor } from "./editor";
import { type StarterRating } from "./matchup-ratings";
import { TeamSettings } from "./team-settings";
import { matchupStatusLabel } from "../matchups/matchup-card";
import { WeeksBadge } from "../matchups/weeks-badge";
import { TeamCrest, TeamTheme } from "../team-theme";
import { WeekPicker } from "../week-picker";

export default async function MyTeamPage({
  params,
  searchParams,
}: {
  params: Promise<{ leagueId: string }>;
  searchParams: Promise<{ week?: string }>;
}) {
  const { leagueId } = await params;
  const { week: weekParam } = await searchParams;
  const { league, teams, myTeam, rosterSlots } =
    await getLeagueContext(leagueId);

  if (!myTeam) {
    return (
      <div className="card">
        <h1 className="h1 mb-2">No team yet</h1>
        <p className="muted mb-3">
          You are in this league but have not taken a team. Pick one off the
          board -- you can rename it and set its colours afterwards.
        </p>
        <Link href={`/l/${leagueId}/claim`} className="btn btn-primary">
          Choose a team
        </Link>
      </div>
    );
  }

  // My Team always opens on the live week and never goes back: a lineup
  // already played cannot be rewritten, so a stale or hand-typed ?week=
  // in the past is pulled forward to now rather than shown read-only.
  // Only the current week and the weeks ahead (planning) are reachable.
  const requested = Number(weekParam) || league.current_week;
  const week = Math.max(requested, league.current_week);
  // Everything reachable here is now editable; the current week is the
  // only one whose auto-filled seed is persisted -- see persistSeed.
  const editable = true;
  const isFuture = week > league.current_week;
  const persistSeed = week === league.current_week;

  let roster = await getTeamRoster(leagueId, myTeam.id, league.season, week);

  const supabase = await createClient();

  // A future week nobody has set yet defaults to the current lineup rather
  // than showing blank: copy this week's slot assignments onto the same
  // players. The copy is for display only -- it is not saved until the
  // manager actually edits that week (persistSeed is false ahead) -- so an
  // untouched future week keeps mirroring "now".
  if (isFuture && !roster.some((entry) => entry.slotKey !== null)) {
    const { data: seedRows } = await supabase
      .from("lineup_entries")
      .select("player_id, slot_key")
      .eq("team_id", myTeam.id)
      .eq("season", league.season)
      .eq("week", league.current_week);
    const seedSlot = new Map(
      ((seedRows ?? []) as { player_id: string; slot_key: string }[]).map(
        (r) => [r.player_id, r.slot_key],
      ),
    );
    if (seedSlot.size > 0) {
      roster = roster.map((entry) =>
        seedSlot.has(entry.playerId)
          ? { ...entry, slotKey: seedSlot.get(entry.playerId)! }
          : entry,
      );
    }
  }

  // Opponent matchup ratings (T-089): the distinct positions anywhere on
  // the roster, so the one consolidated defense-vs-position read (below)
  // can rate a bench player too -- the ratings now ride on every lineup
  // row, not a separate starters-only card.
  const rosterPositions = [
    ...new Set(
      roster.map((e) => e.player.position).filter((p): p is string => p !== null),
    ),
  ];

  // The defense-vs-position read rides along in the same wave so the
  // ratings overlap the matchup and standings loads rather than trailing
  // them in a second serial round-trip.
  const [matchupRows, { data: standingsRows }, facingByPosition] =
    await Promise.all([
      fetchMatchupsCoveringWeek(supabase, {
        leagueId,
        season: league.season,
        week,
        teamId: myTeam.id,
      }),
      supabase.from("standings").select("*").eq("league_id", leagueId),
      fetchFacingRowsByPosition(leagueId, league.season, rosterPositions),
    ]);

  // Regular season plus the playoff rounds, so lineups can be set ahead.
  const lastWeek = Math.max(league.regular_season_weeks + 4, week);

  const matchup = matchupRows[0] ?? null;
  const standings = (standingsRows ?? []) as StandingsRow[];

  // Roster-health nudge (T-075): only for a week that can still be
  // changed -- the current or a future week, and not one already fully
  // locked at kickoff -- so a finished week doesn't nag.
  const allLocked = roster.length > 0 && roster.every((entry) => entry.locked);
  const health =
    roster.length > 0 && week >= league.current_week && !allLocked
      ? lineupHealth(startersFromRoster(roster, rosterSlots))
      : null;

  // Opponent matchup ratings (T-089): for each player, how the defense he
  // faces this week fares against his position, season to date. Rank every
  // defense once per position (not once per player) and look each player's
  // opponent up from that. Keyed by player id so the editor can read a
  // rating for whoever is in a slot, bench included.
  const ranksByPosition = new Map<string, DefenseRank[]>(
    rosterPositions.map(
      (pos) => [pos, rankDefenses(facingByPosition.get(pos) ?? [])] as const,
    ),
  );
  const ratings: Record<string, StarterRating> = {};
  for (const entry of roster) {
    const position = entry.player.position;
    const teamAbbr = entry.player.team_abbr;
    const opponent =
      entry.game && teamAbbr
        ? entry.game.home_team === teamAbbr
          ? entry.game.away_team
          : entry.game.home_team
        : null;
    const rank =
      position && opponent
        ? ranksByPosition.get(position)?.find((e) => e.team === opponent) ??
          null
        : null;
    ratings[entry.playerId] = {
      playerId: entry.playerId,
      playerName: entry.player.full_name,
      position: position ?? "",
      opponent,
      rank: rank?.rank ?? null,
      teams: rank?.teams ?? null,
    };
  }

  return (
    <TeamTheme
      color={myTeam.color}
      secondary={myTeam.secondary_color}
      className="space-y-5"
    >
      {/* Consolidated so the identity and the week control cost as little
          vertical space as possible on a phone: a small crest, the name and
          its one line of detail, then a thin week strip -- not three stacked
          blocks. */}
      <header className="card-tight overflow-hidden">
        <div
          className="h-1 w-full"
          style={{
            background: `linear-gradient(90deg, var(--team), var(--team-2))`,
          }}
        />

        <div className="flex items-center gap-3 p-3">
          <TeamCrest
            logoUrl={myTeam.logo_url}
            abbreviation={myTeam.abbreviation}
            name={myTeam.name}
            color={myTeam.color}
            secondary={myTeam.secondary_color}
            size={44}
          />

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h1 className="h1 truncate text-xl md:text-2xl">{myTeam.name}</h1>
              <TeamSettings
                leagueId={leagueId}
                teamId={myTeam.id}
                team={{
                  name: myTeam.name,
                  city: myTeam.city,
                  abbreviation: myTeam.abbreviation,
                  color: myTeam.color,
                  secondaryColor: myTeam.secondary_color,
                  logoUrl: myTeam.logo_url,
                }}
              />
            </div>
            <p className="muted truncate text-xs">
              {myTeam.city && <>{myTeam.city} &middot; </>}$
              {myTeam.faab_remaining} FAAB &middot; waiver{" "}
              {myTeam.waiver_priority}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border px-3 py-2">
          <WeekPicker
            week={week}
            lastWeek={lastWeek}
            currentWeek={league.current_week}
            minWeek={league.current_week}
          />
          {isFuture ? (
            <span className="muted text-xs">
              Planning ahead &middot; defaults to your current lineup
            </span>
          ) : null}
        </div>
      </header>

      <MatchupPreview
        leagueId={leagueId}
        week={week}
        myTeam={myTeam}
        matchup={matchup}
        teams={teams}
        standings={standings}
      />

      {health && <LineupHealthBanner health={health} leagueId={leagueId} />}

      {roster.length === 0 ? (
        <div className="card">
          <p className="muted mb-3">
            Your roster is empty. Add players from the free agent pool, or wait
            for the draft.
          </p>
          <Link href={`/l/${leagueId}/players`} className="btn btn-primary">
            Find players
          </Link>
        </div>
      ) : (
        <LineupEditor
          leagueId={leagueId}
          teamId={myTeam.id}
          season={league.season}
          week={week}
          slots={rosterSlots}
          roster={roster}
          ratings={ratings}
          lockMode={league.lineup_lock_mode}
          timeZone={league.timezone}
          editable={editable}
          persistSeed={persistSeed}
        />
      )}
    </TeamTheme>
  );
}

/**
 * Who you are playing this week, before you set the lineup rather than
 * after.
 *
 * The lineup page is where the decisions are made, and every one of
 * them is a decision against somebody: a safe floor is right against a
 * strong opponent and wrong against a weak one. Sending people to the
 * matchups tab to find out who that is made the two halves of the same
 * question live on different pages.
 */
function MatchupPreview({
  leagueId,
  week,
  myTeam,
  matchup,
  teams,
  standings,
}: {
  leagueId: string;
  week: number;
  myTeam: Team;
  matchup: Matchup | null;
  teams: Team[];
  standings: StandingsRow[];
}) {
  if (!matchup) {
    return (
      <p className="card muted text-sm">
        No opponent scheduled for week {week} yet.
      </p>
    );
  }

  const isHome = matchup.home_team_id === myTeam.id;
  const opponentId = isHome ? matchup.away_team_id : matchup.home_team_id;
  const opponent = opponentId ? teams.find((t) => t.id === opponentId) : null;

  if (!opponent) {
    return (
      <div className="card">
        <p className="text-sm font-medium">Week {week}: bye</p>
        <p className="muted text-sm">
          Nobody to play. Your starters still score, and the points count.
        </p>
      </div>
    );
  }

  const myScore = Number(isHome ? matchup.home_score : matchup.away_score);
  const theirScore = Number(isHome ? matchup.away_score : matchup.home_score);
  const played = matchup.status !== "scheduled";

  // On a final, the losing side's score dims to muted, matching the
  // matchup-detail convention; a tie (no winner) dims neither.
  const winnerSide = matchupWinner(matchup);
  const mySide = isHome ? "home" : "away";
  const iWon = winnerSide === mySide;
  const theyWon = winnerSide !== null && winnerSide !== mySide;

  const record = (teamId: string) => {
    const row = standings.find((s) => s.team_id === teamId);
    if (!row) return null;
    return row.ties > 0
      ? `${row.wins}-${row.losses}-${row.ties}`
      : `${row.wins}-${row.losses}`;
  };

  const myRecord = record(myTeam.id);
  const theirRecord = record(opponent.id);

  return (
    <Link
      href={`/l/${leagueId}/matchups/${matchup.id}`}
      className="card block hover:border-accent"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="muted text-xs uppercase tracking-wide">
          Week {week} &middot; {isHome ? "home" : "away"}
        </span>
        <WeeksBadge matchup={matchup} week={week} compact />
        <span className="muted ml-auto text-xs">
          {matchupStatusLabel(matchup)}
        </span>
      </div>

      <div className="mt-2 flex items-center gap-3">
        <TeamCrest
          logoUrl={myTeam.logo_url}
          abbreviation={myTeam.abbreviation}
          name={myTeam.name}
          color={myTeam.color}
          secondary={myTeam.secondary_color}
          size={36}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">
            {myTeam.name}
          </span>
          {myRecord && <span className="muted text-xs">{myRecord}</span>}
        </span>

        {played && (
          <span className={`score text-lg ${theyWon ? "text-muted" : ""}`}>
            {myScore.toFixed(1)}
          </span>
        )}

        <span className="muted px-1 text-xs">vs</span>

        {played && (
          <span className={`score text-lg ${iWon ? "text-muted" : ""}`}>
            {theirScore.toFixed(1)}
          </span>
        )}

        <span className="min-w-0 flex-1 text-right">
          <span className="block truncate text-sm font-medium">
            {opponent.name}
          </span>
          {theirRecord && <span className="muted text-xs">{theirRecord}</span>}
        </span>
        <TeamCrest
          logoUrl={opponent.logo_url}
          abbreviation={opponent.abbreviation}
          name={opponent.name}
          color={opponent.color}
          secondary={opponent.secondary_color}
          size={36}
        />
      </div>
    </Link>
  );
}
