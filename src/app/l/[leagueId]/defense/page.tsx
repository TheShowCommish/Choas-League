import Link from "next/link";
import { getLeagueContext } from "@/lib/league";
import { positionLabel } from "@/lib/roster-slots";
import {
  buildDefensePivot,
  defenseRank,
  isPivotPosition,
  ordinal,
  pointsAllowed,
  type PivotStatLine,
  type PivotWeek,
} from "@/lib/defense-vs-position";
import {
  fetchDefensePivotRows,
  fetchFacingRows,
  fetchTeamName,
} from "@/lib/defense-vs-position-server";
import { Headshot } from "../players/player-bits";
import {
  DIFFICULTY_CHIP,
  DIFFICULTY_TEXT,
  DIFFICULTY_WORD,
  difficultyTier,
} from "./difficulty";

/**
 * Points allowed: for one NFL defense and one position, every player of
 * that position who scored against it this season, by week, in this
 * league's scoring (T-089). Reached by clicking a starter's opponent on
 * My Team -- "my QB plays the Dolphins; what have QBs done to them?".
 *
 * Members-only through getLeagueContext, same privacy as compare/awards.
 */
export default async function DefensePage({
  params,
  searchParams,
}: {
  params: Promise<{ leagueId: string }>;
  searchParams: Promise<{ team?: string; pos?: string }>;
}) {
  const { leagueId } = await params;
  const sp = await searchParams;
  const { league } = await getLeagueContext(leagueId);

  const team = sp.team?.trim().toUpperCase() ?? "";
  const pos = sp.pos?.trim().toUpperCase() ?? "";

  // Nothing chosen: a plain prompt rather than an empty table. The page is
  // a drill-down into a specific matchup, so there is nothing to show until
  // one is named.
  if (!team || !pos) {
    return (
      <div className="space-y-5">
        <Header leagueId={leagueId} />
        <div className="card-tight border-dashed p-6 text-center">
          <p className="muted mx-auto max-w-sm">
            Pick a defense from a starter&rsquo;s opponent on My Team to see
            what their position has scored against it.
          </p>
        </div>
      </div>
    );
  }

  // Receivers, backs and tight ends get the weekly performance pivot; the
  // one-body positions (QB, K, D/ST) keep the flat week-by-week list, for
  // which the extra box-score read would show nothing a single column
  // cannot. The ranking card is fed by the season-wide fetch either way.
  const pivoted = isPivotPosition(pos);

  const [rows, teamName, pivotRows] = await Promise.all([
    fetchFacingRows(leagueId, league.season, pos),
    fetchTeamName(team),
    pivoted
      ? fetchDefensePivotRows(leagueId, league.season, pos, team)
      : Promise.resolve([]),
  ]);

  const allowed = pointsAllowed(rows, team);
  const rank = defenseRank(rows, team);
  const posLabel = positionLabel(pos);
  const pivot = pivoted ? buildDefensePivot(pivotRows, team, pos) : [];

  return (
    <div className="space-y-5">
      <Header leagueId={leagueId} />

      <header>
        <h1 className="h1">
          {teamName} vs {posLabel}
        </h1>
        <p className="muted">
          Every {posLabel} who scored against {team} in {league.season}, by
          week, in this league&rsquo;s scoring. Scoreless weeks are left off.
        </p>
      </header>

      {rank &&
        (() => {
          const tier = difficultyTier(rank.rank, rank.teams);
          return (
            <div className="card flex flex-wrap items-center gap-x-5 gap-y-3">
              <div className="flex items-baseline gap-2">
                <span className={`score text-4xl ${DIFFICULTY_TEXT[tier]}`}>
                  {ordinal(rank.rank)}
                </span>
                <span className="muted text-sm">of {rank.teams} defenses</span>
              </div>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${DIFFICULTY_CHIP[tier]}`}
              >
                {DIFFICULTY_WORD[tier]} matchup
              </span>
              <p className="muted basis-full text-sm md:basis-auto">
                {team} allows the {ordinal(rank.rank)}-most fantasy points to{" "}
                {posLabel} this season.
              </p>
              <span className="muted text-sm tabular-nums md:ml-auto">
                {rank.total.toFixed(1)} pts over {rank.games}{" "}
                {rank.games === 1 ? "game" : "games"} &middot;{" "}
                {rank.avg.toFixed(1)} avg
              </span>
            </div>
          );
        })()}

      {pivoted ? (
        pivot.length === 0 ? (
          <div className="card-tight border-dashed p-6 text-center">
            <p className="muted mx-auto max-w-sm">
              No {posLabel} has faced {team} yet this season.
            </p>
          </div>
        ) : (
          <DefensePivot
            leagueId={leagueId}
            weeks={pivot}
            pos={pos}
            team={team}
          />
        )
      ) : allowed.length === 0 ? (
        <div className="card-tight border-dashed p-6 text-center">
          <p className="muted mx-auto max-w-sm">
            No {posLabel} has scored against {team} yet this season.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop: a table, newest week first. */}
          <div className="card-tight hidden overflow-hidden md:block">
            <table className="table">
              <thead>
                <tr>
                  <th className="pl-3">Week</th>
                  <th>Player</th>
                  <th className="pr-3 text-right">Pts</th>
                </tr>
              </thead>
              <tbody>
                {allowed.map((row) => (
                  <tr key={`${row.playerId}-${row.week}`}>
                    <td className="pl-3 whitespace-nowrap tabular-nums">
                      Wk {row.week}
                    </td>
                    <td>
                      <Link
                        href={`/l/${leagueId}/players/${row.playerId}`}
                        className="group flex items-center gap-2"
                      >
                        <Headshot
                          url={row.headshotUrl}
                          name={row.playerName}
                          size={28}
                        />
                        <span className="truncate font-medium group-hover:text-accent">
                          {row.playerName}
                        </span>
                      </Link>
                    </td>
                    <td className="pr-3 text-right">
                      <span className="score">{row.points.toFixed(1)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile: a stacked card per week, so nothing scrolls sideways. */}
          <ul className="card-tight divide-y divide-border/60 overflow-hidden md:hidden">
            {allowed.map((row) => (
              <li
                key={`${row.playerId}-${row.week}`}
                className="flex items-center gap-3 px-3 py-2.5"
              >
                <Headshot
                  url={row.headshotUrl}
                  name={row.playerName}
                  size={36}
                />
                <Link
                  href={`/l/${leagueId}/players/${row.playerId}`}
                  className="min-w-0 flex-1"
                >
                  <span className="block truncate font-medium">
                    {row.playerName}
                  </span>
                  <span className="muted text-xs tabular-nums">
                    Week {row.week}
                  </span>
                </Link>
                <span className="score shrink-0 text-xl tabular-nums">
                  {row.points.toFixed(1)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/**
 * The weekly performance pivot: a row per week the defense played, the
 * offense's players at the position laid out in columns ranked by what
 * they scored that week. It answers "which receiver hurt them, and was it
 * the number one or a surprise?" in a way the flat list cannot.
 *
 * The columns are a performance ranking, not a depth chart -- WR1 is
 * whoever scored most that week -- and the caption says so, because the
 * labels look exactly like depth-chart slots and would otherwise mislead.
 */
function DefensePivot({
  leagueId,
  weeks,
  pos,
  team,
}: {
  leagueId: string;
  weeks: PivotWeek[];
  pos: string;
  team: string;
}) {
  const depth = weeks[0]?.depth ?? 4;
  const posLabel = positionLabel(pos);
  const columns = Array.from({ length: depth }, (_, i) => `${pos}${i + 1}`);
  const overflowLabel = `${pos}${depth + 1}+`;
  const hasOverflow = weeks.some((w) => w.overflow.length > 0);

  return (
    <section className="space-y-2">
      <p className="muted text-sm">
        Each week, every {posLabel} the offense played against {team}, ranked
        by the fantasy points they scored &mdash; {pos}1 is whoever scored most
        that week, a performance ranking, not a depth chart.
      </p>

      {/* Desktop: the full grid, newest week first. */}
      <div className="card-tight table-scroll hidden md:block">
        <table className="table">
          <thead>
            <tr>
              <th className="pl-3">Week</th>
              {columns.map((label) => (
                <th key={label}>{label}</th>
              ))}
              {hasOverflow && <th className="pr-3">{overflowLabel}</th>}
            </tr>
          </thead>
          <tbody>
            {weeks.map((w) => (
              <tr key={w.week} className="align-top">
                <td className="pl-3 whitespace-nowrap">
                  <span className="font-medium tabular-nums">Wk {w.week}</span>
                  <span className="muted block text-xs">{w.team}</span>
                </td>
                {Array.from({ length: depth }, (_, i) => (
                  <td key={i}>
                    <PivotCell
                      leagueId={leagueId}
                      line={w.starters[i]}
                      pos={pos}
                    />
                  </td>
                ))}
                {hasOverflow && (
                  <td className="pr-3">
                    <OverflowCell
                      leagueId={leagueId}
                      lines={w.overflow}
                      pos={pos}
                    />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile: a card per week, players stacked and ranked. */}
      <ul className="space-y-2 md:hidden">
        {weeks.map((w) => (
          <li key={w.week} className="card-tight p-3">
            <div className="flex items-baseline justify-between">
              <span className="font-semibold tabular-nums">Week {w.week}</span>
              <span className="muted text-sm">vs {w.team}</span>
            </div>
            <ul className="mt-2 divide-y divide-border/60">
              {[...w.starters, ...w.overflow].map((line, i) => (
                <li
                  key={line.playerId}
                  className="flex items-center gap-2.5 py-2"
                >
                  <span className="inline-flex w-9 shrink-0 items-center justify-center rounded-md bg-accent/10 py-0.5 text-xs font-bold text-accent tabular-nums">
                    {pos}
                    {i + 1}
                  </span>
                  <Headshot
                    url={line.headshotUrl}
                    name={line.playerName}
                    size={32}
                  />
                  <Link
                    href={`/l/${leagueId}/players/${line.playerId}`}
                    className="min-w-0 flex-1"
                  >
                    <span className="block truncate font-medium">
                      {line.playerName}
                    </span>
                    <span className="muted text-xs">
                      {pivotStatLine(pos, line)}
                    </span>
                  </Link>
                  <span className="score shrink-0 text-lg tabular-nums">
                    {line.points.toFixed(1)}
                  </span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One starter cell in the desktop pivot: name, points, and the box line. */
function PivotCell({
  leagueId,
  line,
  pos,
}: {
  leagueId: string;
  line: PivotStatLine | undefined;
  pos: string;
}) {
  if (!line) return <span className="muted text-xs">&mdash;</span>;

  return (
    <Link
      href={`/l/${leagueId}/players/${line.playerId}`}
      className="group block min-w-0"
    >
      <span className="flex items-baseline justify-between gap-2">
        <span className="truncate text-sm font-medium group-hover:text-accent">
          {line.playerName}
        </span>
        <span className="score shrink-0 tabular-nums">
          {line.points.toFixed(1)}
        </span>
      </span>
      <span className="muted block text-xs">{pivotStatLine(pos, line)}</span>
    </Link>
  );
}

/** The "5+" cell: everyone past the named columns, name and score only. */
function OverflowCell({
  leagueId,
  lines,
  pos,
}: {
  leagueId: string;
  lines: PivotStatLine[];
  pos: string;
}) {
  if (lines.length === 0) return <span className="muted text-xs">&mdash;</span>;

  return (
    <ul className="space-y-1">
      {lines.map((line) => (
        <li key={line.playerId}>
          <Link
            href={`/l/${leagueId}/players/${line.playerId}`}
            className="group flex items-baseline justify-between gap-2"
            title={pivotStatLine(pos, line)}
          >
            <span className="truncate text-xs group-hover:text-accent">
              {line.playerName}
            </span>
            <span className="score shrink-0 text-xs tabular-nums">
              {line.points.toFixed(1)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * The box-score line under a name: carries or targets, yards, and any
 * scores. Backs are read on the ground, receivers through the air, so the
 * opportunity word follows the position.
 */
function pivotStatLine(pos: string, line: PivotStatLine): string {
  const opp = pos === "RB" ? "car" : "tgt";
  const parts = [
    `${line.opportunities} ${opp}`,
    `${Math.round(line.yards)} yds`,
  ];
  if (line.tds) parts.push(`${line.tds} TD`);
  return parts.join(" · ");
}

function Header({ leagueId }: { leagueId: string }) {
  return (
    <Link
      href={`/l/${leagueId}/my-team`}
      className="muted inline-flex items-center gap-1 text-sm hover:text-accent"
    >
      &larr; My Team
    </Link>
  );
}
