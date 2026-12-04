import Link from "next/link";
import type { Metadata } from "next";
import { loadWrapped } from "./data";
import { Scenes } from "./scenes";
import { Scene, Reveal, PlayerLine, StatBox, PosChip, pts } from "./ui";
import type { TradeRecap, WrappedTeam } from "@/lib/wrapped/compute";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ leagueId: string }>;
}): Promise<Metadata> {
  const { leagueId } = await params;
  try {
    const { league } = await loadWrapped(leagueId);
    return {
      title: `${league.league.name} · ${league.league.season} Wrapped`,
      description: `The ${league.league.season} season of ${league.league.name}, unwrapped.`,
    };
  } catch {
    return { title: "Season Wrapped" };
  }
}

export default async function LeagueWrappedPage({
  params,
}: {
  params: Promise<{ leagueId: string }>;
}) {
  const { leagueId } = await params;
  const { league } = await loadWrapped(leagueId);
  const teamById = new Map(league.scoringRanks.map((r) => [r.team.id, r.team]));
  const team = (id: string | null): WrappedTeam | null =>
    id ? teamById.get(id) ?? null : null;

  const season = league.league.season;

  return (
    <>
      <div className="wrap-top">
        <span className="kicker">
          {league.league.name} · {season} Wrapped
        </span>
        <span className="chip">{league.teamCount} teams</span>
      </div>

      <Scenes>
        {/* 1 — open */}
        <Scene wash1="rgba(255,122,47,0.4)" wash2="rgba(30,20,60,0.7)" cue>
          <Reveal i={0}>
            <p className="kicker">Chaos League presents</p>
          </Reveal>
          <Reveal i={1}>
            <h1 className="scene-title mt-3">{league.league.name}</h1>
          </Reveal>
          <Reveal i={2}>
            <p className="mega mt-1" style={{ color: "var(--accent)" }}>
              {season}
            </p>
          </Reveal>
          <Reveal i={3}>
            <p className="lede mt-3 max-w-md">
              {league.weeksPlayed} weeks. {league.teamCount} managers. One
              season, unwrapped — the picks, the pickups, the trades, the
              trophies.
            </p>
          </Reveal>
        </Scene>

        {/* 2 — points */}
        <Scene wash1="rgba(63,185,80,0.32)" wash2="rgba(10,40,30,0.7)">
          <Reveal i={0}>
            <p className="kicker">The league poured in</p>
          </Reveal>
          <Reveal i={1}>
            <p className="mega mt-2">{pts(league.totalPointsScored)}</p>
          </Reveal>
          <Reveal i={2}>
            <p className="lede mt-3">
              fantasy points across {league.weeksPlayed} finalized weeks —
              every yard, catch and kick, counted.
            </p>
          </Reveal>
        </Scene>

        {/* 3 — top week */}
        {league.topWeek && (
          <Scene wash1="rgba(255,122,47,0.36)" wash2="rgba(40,16,8,0.7)">
            <Reveal i={0}>
              <p className="kicker">Biggest week of the year</p>
            </Reveal>
            <Reveal i={1}>
              <p className="mega mt-2" style={{ color: "var(--accent)" }}>
                {pts(league.topWeek.points)}
              </p>
            </Reveal>
            <Reveal i={2}>
              <p className="scene-title mt-2 text-3xl md:text-5xl">
                {league.topWeek.team.name}
              </p>
            </Reveal>
            <Reveal i={3}>
              <p className="lede mt-2">
                dropped it in Week {league.topWeek.week} — nobody else came
                close to that single-week ceiling.
              </p>
            </Reveal>
          </Scene>
        )}

        {/* 4 — MVP */}
        {league.mvp && (
          <Scene wash1="rgba(174,62,201,0.34)" wash2="rgba(20,16,50,0.7)">
            <Reveal i={0}>
              <p className="kicker">League MVP</p>
            </Reveal>
            <Reveal i={1}>
              <h2 className="scene-title mt-2">{league.mvp.fullName}</h2>
            </Reveal>
            <Reveal i={2}>
              <div className="mt-3 flex items-center gap-3">
                <PosChip position={league.mvp.position} />
                <span className="lede">{league.mvp.teamAbbr ?? "FA"}</span>
                <span className="pts text-2xl" style={{ color: "var(--accent)" }}>
                  {pts(league.mvp.points)} pts
                </span>
              </div>
            </Reveal>
            {team(league.mvp.teamId) && (
              <Reveal i={3}>
                <p className="lede mt-3">
                  The season's single most productive player — rostered by{" "}
                  <strong>{team(league.mvp.teamId)!.name}</strong>.
                </p>
              </Reveal>
            )}
          </Scene>
        )}

        {/* 5 — draft steal */}
        {league.steal && (
          <Scene wash1="rgba(21,170,191,0.32)" wash2="rgba(8,30,40,0.7)">
            <Reveal i={0}>
              <p className="kicker">Steal of the draft</p>
            </Reveal>
            <Reveal i={1}>
              <h2 className="scene-title mt-2">{league.steal.fullName}</h2>
            </Reveal>
            <Reveal i={2}>
              <div className="mt-4 grid grid-cols-2 gap-3 max-w-md">
                <StatBox
                  label="Taken at"
                  value={`#${league.steal.pickNumber}`}
                  foot={`Round ${league.steal.round}`}
                />
                <StatBox
                  label="Finished"
                  value={pts(league.steal.seasonPoints)}
                  foot={`#${league.steal.productionRank} in production`}
                />
              </div>
            </Reveal>
            <Reveal i={3}>
              <p className="lede mt-3">
                {league.steal.team.name} found a Round {league.steal.round}{" "}
                starter where everyone else saw a bench flyer.
              </p>
            </Reveal>
          </Scene>
        )}

        {/* 6 — draft bust */}
        {league.bust && (
          <Scene wash1="rgba(248,81,73,0.3)" wash2="rgba(40,10,10,0.7)">
            <Reveal i={0}>
              <p className="kicker">Draft-day heartbreak</p>
            </Reveal>
            <Reveal i={1}>
              <h2 className="scene-title mt-2">{league.bust.fullName}</h2>
            </Reveal>
            <Reveal i={2}>
              <div className="mt-4 grid grid-cols-2 gap-3 max-w-md">
                <StatBox
                  label="Spent"
                  value={`#${league.bust.pickNumber}`}
                  foot={`Round ${league.bust.round}`}
                />
                <StatBox
                  label="Returned"
                  value={pts(league.bust.seasonPoints)}
                  foot={`#${league.bust.productionRank} in production`}
                />
              </div>
            </Reveal>
            <Reveal i={3}>
              <p className="lede mt-3">
                {league.bust.team.name} spent a premium pick and is still
                waiting on the payoff.
              </p>
            </Reveal>
          </Scene>
        )}

        {/* 7 — best waiver */}
        {league.bestWaiver && (
          <Scene wash1="rgba(66,99,235,0.32)" wash2="rgba(12,16,45,0.7)">
            <Reveal i={0}>
              <p className="kicker">Waiver-wire gem</p>
            </Reveal>
            <Reveal i={1}>
              <h2 className="scene-title mt-2">
                {league.bestWaiver.fullName}
              </h2>
            </Reveal>
            <Reveal i={2}>
              <div className="mt-4 grid grid-cols-2 gap-3 max-w-md">
                <StatBox
                  label="Cost"
                  value={
                    league.bestWaiver.faab != null
                      ? `$${league.bestWaiver.faab}`
                      : "Free"
                  }
                  foot="FAAB"
                />
                <StatBox
                  label="Points since"
                  value={pts(league.bestWaiver.pointsSince)}
                  foot={`added Week ${league.bestWaiver.week}`}
                />
              </div>
            </Reveal>
            <Reveal i={3}>
              <p className="lede mt-3">
                {league.bestWaiver.team.name} mined the wire for the best
                bang-per-buck pickup of the year.
              </p>
            </Reveal>
          </Scene>
        )}

        {/* 8 — the trade */}
        {league.headlineTrade && (
          <TradeScene trade={league.headlineTrade} team={team} />
        )}

        {/* 9 — scoring ladder + team picker */}
        <Scene wash1="rgba(255,122,47,0.3)" wash2="rgba(20,20,40,0.7)">
          <Reveal i={0}>
            <p className="kicker">Points-for leaderboard</p>
          </Reveal>
          <Reveal i={1}>
            <ol className="mt-3 space-y-1.5 max-w-lg">
              {league.scoringRanks.slice(0, 6).map((row, idx) => (
                <li
                  key={row.team.id}
                  className="glass flex items-center gap-3 px-3 py-2"
                >
                  <span className="pts w-7 text-center text-lg opacity-70">
                    {idx + 1}
                  </span>
                  <span
                    className="h-6 w-1.5 rounded"
                    style={{ background: row.team.color }}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate font-semibold">
                    {row.team.name}
                  </span>
                  <span className="pts">{pts(row.pointsFor)}</span>
                </li>
              ))}
            </ol>
          </Reveal>
        </Scene>

        {/* 10 — pick your team */}
        <Scene wash1="rgba(255,122,47,0.4)" wash2="rgba(30,18,55,0.75)">
          <Reveal i={0}>
            <h2 className="scene-title">Your turn.</h2>
          </Reveal>
          <Reveal i={1}>
            <p className="lede mt-2">
              Every manager gets their own Wrapped. Pick a franchise to see its
              season.
            </p>
          </Reveal>
          <Reveal i={2}>
            <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {league.scoringRanks.map((row) => (
                <Link
                  key={row.team.id}
                  href={`/wrapped/${leagueId}/${row.team.id}`}
                  className="glass flex items-center gap-2.5 px-3 py-2.5 transition-transform hover:scale-[1.03]"
                  style={{
                    borderColor: `color-mix(in srgb, ${row.team.color} 55%, transparent)`,
                  }}
                >
                  <span
                    className="flex size-7 flex-none items-center justify-center rounded-md text-[0.6rem] font-bold"
                    style={{ background: row.team.color, color: "#fff" }}
                  >
                    {row.team.abbreviation.slice(0, 3)}
                  </span>
                  <span className="min-w-0 truncate text-sm font-semibold">
                    {row.team.name}
                  </span>
                </Link>
              ))}
            </div>
          </Reveal>
        </Scene>
      </Scenes>
    </>
  );
}

/** The marquee trade scene: both hauls, side by side, with the verdict. */
function TradeScene({
  trade,
  team,
}: {
  trade: TradeRecap;
  team: (id: string | null) => WrappedTeam | null;
}) {
  const winner = team(trade.winnerTeamId);
  const loser = team(trade.loserTeamId);

  // When the lineup swing is still a wash (a deal only weeks old), fall
  // back to who landed the more productive players this season.
  const onPaper = [...trade.sides].sort(
    (a, b) => b.receivedSeasonPoints - a.receivedSeasonPoints,
  );
  const onPaperWinner = team(onPaper[0]?.teamId ?? null);
  const onPaperGap =
    onPaper.length >= 2
      ? onPaper[0].receivedSeasonPoints - onPaper[1].receivedSeasonPoints
      : 0;

  return (
    <Scene wash1="rgba(240,140,0,0.34)" wash2="rgba(45,12,50,0.75)">
      <Reveal i={0}>
        <p className="kicker">The trade everyone's still arguing about</p>
      </Reveal>
      <Reveal i={1}>
        <h2 className="scene-title mt-2 text-4xl md:text-6xl">
          Who won the deal?
        </h2>
      </Reveal>

      <Reveal i={2}>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {trade.sides.map((side) => {
            const t = team(side.teamId);
            const won = side.teamId === trade.winnerTeamId;
            return (
              <div
                key={side.teamId}
                className="glass p-4"
                style={{
                  borderColor: won
                    ? "color-mix(in srgb, var(--accent) 70%, transparent)"
                    : undefined,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-display text-lg font-bold">
                    {t?.name ?? "Team"}
                  </span>
                  {won && <span className="chip">Winner</span>}
                </div>
                <div className="mt-2 space-y-2">
                  {side.received.map((p) => (
                    <PlayerLine
                      key={p.playerId}
                      player={p}
                      trailing={pts(p.seasonPoints)}
                      sub="season pts"
                    />
                  ))}
                </div>
                <div
                  className="mt-3 flex items-center justify-between border-t pt-2 text-sm"
                  style={{ borderColor: "rgba(255,255,255,0.12)" }}
                >
                  <span style={{ color: "var(--scene-dim)" }}>
                    Lineup swing since
                  </span>
                  <span
                    className="pts"
                    style={{
                      color:
                        side.lineupSwing >= 0
                          ? "var(--positive)"
                          : "var(--negative)",
                    }}
                  >
                    {side.lineupSwing >= 0 ? "+" : ""}
                    {pts(side.lineupSwing)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </Reveal>

      <Reveal i={3}>
        {winner && loser ? (
          <p className="lede mt-4">
            <strong style={{ color: "var(--accent)" }}>{winner.name}</strong>{" "}
            won it — worth{" "}
            <strong>{pts(trade.margin)} more points</strong> to their starting
            lineup than if the deal had never happened
            {trade.weeksSince > 0 ? (
              <> over {trade.weeksSince} week{trade.weeksSince === 1 ? "" : "s"}</>
            ) : null}
            .
          </p>
        ) : onPaperWinner && onPaperGap > 0.05 ? (
          <p className="lede mt-4">
            Too fresh to judge on lineups — but on paper,{" "}
            <strong style={{ color: "var(--accent)" }}>
              {onPaperWinner.name}
            </strong>{" "}
            landed the better season so far, by{" "}
            <strong>{pts(onPaperGap)} points</strong> of production. The real
            verdict is still being written.
          </p>
        ) : (
          <p className="lede mt-4">
            Too close to call — both hauls came out about even. The real
            verdict is still being written.
          </p>
        )}
      </Reveal>
    </Scene>
  );
}
