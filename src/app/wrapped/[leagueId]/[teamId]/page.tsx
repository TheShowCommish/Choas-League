import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { loadWrapped } from "../data";
import { Scenes } from "../scenes";
import { Scene, Reveal, PlayerLine, StatBox, PosChip, pts } from "../ui";
import type { TeamRecap, TradeRecap, WrappedTeam } from "@/lib/wrapped/compute";

function wash(color: string, pct: number): string {
  return `color-mix(in srgb, ${color} ${pct}%, transparent)`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ leagueId: string; teamId: string }>;
}): Promise<Metadata> {
  const { leagueId, teamId } = await params;
  try {
    const { league, teams } = await loadWrapped(leagueId);
    const recap = teams.find((t) => t.team.id === teamId);
    if (!recap) return { title: "Season Wrapped" };
    return {
      title: `${recap.team.name} · ${league.league.season} Wrapped`,
      description: `${recap.team.name}'s ${league.league.season} season, unwrapped.`,
    };
  } catch {
    return { title: "Season Wrapped" };
  }
}

export default async function TeamWrappedPage({
  params,
}: {
  params: Promise<{ leagueId: string; teamId: string }>;
}) {
  const { leagueId, teamId } = await params;
  const { league, teams } = await loadWrapped(leagueId);
  const recap = teams.find((t) => t.team.id === teamId);
  if (!recap) notFound();

  const teamById = new Map(teams.map((t) => [t.team.id, t.team]));
  const t = recap.team;
  const season = league.league.season;
  const w1 = wash(t.color, 48);
  const w2 = wash(t.secondaryColor, 60);

  return (
    <>
      <div className="wrap-top">
        <Link href={`/wrapped/${leagueId}`} className="kicker">
          ← {league.league.name} · {season}
        </Link>
        <span className="chip">
          {recap.wins}–{recap.losses}
          {recap.ties ? `–${recap.ties}` : ""}
        </span>
      </div>

      <Scenes>
        {/* 1 — open */}
        <Scene wash1={w1} wash2={w2} cue>
          <Reveal i={0}>
            <p className="kicker">{season} Wrapped</p>
          </Reveal>
          <Reveal i={1}>
            <h1 className="scene-title mt-3">{t.name}</h1>
          </Reveal>
          {t.managerName && (
            <Reveal i={2}>
              <p className="lede mt-2">Managed by {t.managerName}</p>
            </Reveal>
          )}
          <Reveal i={3}>
            <p className="lede mt-4 max-w-md" style={{ color: "var(--scene-ink)" }}>
              {recap.headline}
            </p>
          </Reveal>
        </Scene>

        {/* 2 — the record */}
        <Scene wash1={w1} wash2="rgba(12,14,22,0.75)">
          <Reveal i={0}>
            <p className="kicker">The season so far</p>
          </Reveal>
          <Reveal i={1}>
            <p className="mega mt-2">
              {recap.wins}
              <span style={{ color: "var(--scene-dim)" }}>–{recap.losses}</span>
            </p>
          </Reveal>
          <Reveal i={2}>
            <div className="mt-4 grid grid-cols-2 gap-3 max-w-md">
              <StatBox
                label="Points for"
                value={pts(recap.pointsFor)}
                foot={`#${recap.pointsRank} of ${league.teamCount} in scoring`}
              />
              <StatBox label="Points against" value={pts(recap.pointsAgainst)} />
            </div>
          </Reveal>
        </Scene>

        {/* 3 — best & worst week */}
        {(recap.bestWeek || recap.worstWeek) && (
          <Scene wash1={w1} wash2="rgba(10,30,20,0.7)">
            <Reveal i={0}>
              <p className="kicker">The highs and the lows</p>
            </Reveal>
            <Reveal i={1}>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 max-w-lg">
                {recap.bestWeek && (
                  <div className="glass p-4">
                    <div className="kicker" style={{ color: "var(--positive)" }}>
                      Ceiling
                    </div>
                    <div className="pts mt-1 text-4xl">
                      {pts(recap.bestWeek.points)}
                    </div>
                    <div className="text-xs" style={{ color: "var(--scene-dim)" }}>
                      Week {recap.bestWeek.week}
                    </div>
                  </div>
                )}
                {recap.worstWeek && (
                  <div className="glass p-4">
                    <div className="kicker" style={{ color: "var(--negative)" }}>
                      Floor
                    </div>
                    <div className="pts mt-1 text-4xl">
                      {pts(recap.worstWeek.points)}
                    </div>
                    <div className="text-xs" style={{ color: "var(--scene-dim)" }}>
                      Week {recap.worstWeek.week}
                    </div>
                  </div>
                )}
              </div>
            </Reveal>
          </Scene>
        )}

        {/* 4 — MVP */}
        {recap.mvp && (
          <Scene wash1={w2} wash2="rgba(20,16,45,0.7)">
            <Reveal i={0}>
              <p className="kicker">Your MVP</p>
            </Reveal>
            <Reveal i={1}>
              <h2 className="scene-title mt-2">{recap.mvp.fullName}</h2>
            </Reveal>
            <Reveal i={2}>
              <div className="mt-3 flex items-center gap-3">
                <PosChip position={recap.mvp.position} />
                <span className="lede">{recap.mvp.teamAbbr ?? "FA"}</span>
                <span className="pts text-2xl" style={{ color: t.color }}>
                  {pts(recap.mvp.points)} pts started
                </span>
              </div>
            </Reveal>
            <Reveal i={3}>
              <p className="lede mt-3">
                Nobody did more to win you weeks.
              </p>
            </Reveal>
          </Scene>
        )}

        {/* 5 — draft */}
        {recap.steal && (
          <Scene wash1={w1} wash2="rgba(8,30,38,0.7)">
            <Reveal i={0}>
              <p className="kicker">Your best pick</p>
            </Reveal>
            <Reveal i={1}>
              <h2 className="scene-title mt-2">{recap.steal.fullName}</h2>
            </Reveal>
            <Reveal i={2}>
              <div className="mt-4 grid grid-cols-2 gap-3 max-w-md">
                <StatBox
                  label="Round"
                  value={recap.steal.round}
                  foot={`Pick #${recap.steal.pickNumber}`}
                />
                <StatBox
                  label="Season points"
                  value={pts(recap.steal.seasonPoints)}
                  foot={`#${recap.steal.productionRank} among all picks`}
                />
              </div>
            </Reveal>
            {recap.bust && recap.bust.playerId !== recap.steal.playerId && (
              <Reveal i={3}>
                <p className="lede mt-4">
                  …and the one you&apos;d take back:{" "}
                  <strong>{recap.bust.fullName}</strong>, a Round{" "}
                  {recap.bust.round} pick for just {pts(recap.bust.seasonPoints)}{" "}
                  points.
                </p>
              </Reveal>
            )}
          </Scene>
        )}

        {/* 6 — waivers */}
        <Scene wash1={w2} wash2="rgba(12,16,42,0.7)">
          <Reveal i={0}>
            <p className="kicker">Working the wire</p>
          </Reveal>
          <Reveal i={1}>
            <div className="mt-2 grid grid-cols-2 gap-3 max-w-md">
              <StatBox
                label="Pickups"
                value={recap.waiverMoveCount}
                foot="adds this season"
              />
              <StatBox label="FAAB spent" value={`$${recap.waiverSpend}`} />
            </div>
          </Reveal>
          {recap.bestWaiver ? (
            <Reveal i={2}>
              <div className="glass mt-3 max-w-md p-4">
                <div className="kicker" style={{ color: "var(--scene-dim)" }}>
                  Best grab
                </div>
                <div className="mt-2">
                  <PlayerLine
                    player={recap.bestWaiver}
                    trailing={`${pts(recap.bestWaiver.pointsSince)} pts`}
                    sub={
                      recap.bestWaiver.faab != null
                        ? `$${recap.bestWaiver.faab} FAAB`
                        : undefined
                    }
                  />
                </div>
              </div>
            </Reveal>
          ) : (
            <Reveal i={2}>
              <p className="lede mt-3">
                Stood pat — rode the draft board all season.
              </p>
            </Reveal>
          )}
        </Scene>

        {/* 7 — trades */}
        {recap.trades.length > 0 &&
          recap.trades.map((trade, idx) => (
            <TeamTradeScene
              key={idx}
              trade={trade}
              teamId={teamId}
              teamById={teamById}
              w1={w1}
            />
          ))}

        {/* 8 — close */}
        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0}>
            <h2 className="scene-title">That&apos;s a wrap.</h2>
          </Reveal>
          <Reveal i={1}>
            <p className="lede mt-2 max-w-md">{recap.headline}</p>
          </Reveal>
          <Reveal i={2}>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link
                href={`/wrapped/${leagueId}`}
                className="chip"
                style={{ background: t.color, borderColor: t.color }}
              >
                ← Back to the league
              </Link>
              {teams
                .filter((o) => o.team.id !== teamId)
                .slice(0, 5)
                .map((o) => (
                  <Link
                    key={o.team.id}
                    href={`/wrapped/${leagueId}/${o.team.id}`}
                    className="chip"
                  >
                    {o.team.abbreviation.slice(0, 4)}
                  </Link>
                ))}
            </div>
          </Reveal>
        </Scene>
      </Scenes>
    </>
  );
}

/** A trade scene told from one team's point of view. */
function TeamTradeScene({
  trade,
  teamId,
  teamById,
  w1,
}: {
  trade: TradeRecap;
  teamId: string;
  teamById: Map<string, WrappedTeam>;
  w1: string;
}) {
  const mine = trade.sides.find((s) => s.teamId === teamId);
  const theirs = trade.sides.find((s) => s.teamId !== teamId);
  if (!mine) return null;

  const won = trade.winnerTeamId === teamId;
  const lost = trade.loserTeamId === teamId;
  const otherTeam = theirs ? teamById.get(theirs.teamId) : null;

  // On-paper edge, for when the lineup swing is still a wash.
  const paperGap = theirs
    ? mine.receivedSeasonPoints - theirs.receivedSeasonPoints
    : 0;
  const title = won
    ? "You won the trade."
    : lost
      ? "This one stung."
      : paperGap > 5
        ? "You got the better player."
        : paperGap < -5
          ? "Buyer's remorse?"
          : "Even deal.";

  return (
    <Scene wash1={w1} wash2="rgba(45,12,40,0.75)">
      <Reveal i={0}>
        <p className="kicker">Week {trade.week} — you made a move</p>
      </Reveal>
      <Reveal i={1}>
        <h2 className="scene-title mt-2 text-4xl md:text-6xl">{title}</h2>
      </Reveal>

      <Reveal i={2}>
        <div className="glass mt-4 max-w-md p-4">
          <div className="kicker" style={{ color: "var(--scene-dim)" }}>
            You got
          </div>
          <div className="mt-2 space-y-2">
            {mine.received.map((p) => (
              <PlayerLine
                key={p.playerId}
                player={p}
                trailing={pts(p.seasonPoints)}
                sub="season pts"
              />
            ))}
          </div>
          {theirs && (
            <>
              <div
                className="kicker mt-3 pt-2"
                style={{
                  color: "var(--scene-dim)",
                  borderTop: "1px solid rgba(255,255,255,0.12)",
                }}
              >
                {otherTeam?.name ?? "They"} got
              </div>
              <div className="mt-2 space-y-2">
                {theirs.received.map((p) => (
                  <PlayerLine
                    key={p.playerId}
                    player={p}
                    trailing={pts(p.seasonPoints)}
                    sub="season pts"
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </Reveal>

      <Reveal i={3}>
        <p className="lede mt-4">
          {trade.winnerTeamId
            ? won
              ? `Your lineup is ${pts(trade.margin)} points better off for it.`
              : lost
                ? `It cost your lineup about ${pts(trade.margin)} points versus standing pat.`
                : `A wash so far — ${pts(mine.lineupSwing)} to your starting lineup.`
            : theirs
              ? mine.receivedSeasonPoints >= theirs.receivedSeasonPoints
                ? `Too soon to judge on lineups, but you landed the bigger season — ${pts(
                    mine.receivedSeasonPoints,
                  )} points of production to their ${pts(
                    theirs.receivedSeasonPoints,
                  )}.`
                : `Too soon to judge on lineups, but they got the bigger season so far — ${pts(
                    theirs.receivedSeasonPoints,
                  )} points to your ${pts(mine.receivedSeasonPoints)}.`
              : "Too soon to call — the verdict is still being written."}
        </p>
      </Reveal>
    </Scene>
  );
}
