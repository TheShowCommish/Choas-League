import Link from "next/link";
import type { Metadata } from "next";
import { loadWrapped } from "./data";
import { Scenes } from "./scenes";
import { Scene, Reveal, PlayerLine, StatBox, pts } from "./ui";
import { RaceBars, CountUp, type BarSeries } from "./charts";
import { TradeCard } from "./trade-card";
import type { ShowRecap } from "@/lib/wrapped/espn/compute";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ leagueId: string }>;
}): Promise<Metadata> {
  const { leagueId } = await params;
  try {
    const { recap } = await loadWrapped(leagueId);
    if (!recap) return { title: "Season Wrapped" };
    return {
      title: `${recap.league.name} · ${recap.league.season} Wrapped`,
      description: `The ${recap.league.season} season of ${recap.league.name}, unwrapped — every point, pick, waiver and trade.`,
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
  const { recap } = await loadWrapped(leagueId);
  if (!recap) return <NotReady />;

  const L = recap.league;
  const season = L.season;
  const name = (id: number | null | undefined) => (id != null ? recap.teamsById[id]?.name ?? "—" : "—");
  const abbr = (id: number | null | undefined) => (id != null ? recap.teamsById[id]?.abbrev ?? "—" : "—");
  const mgr = (id: number | null | undefined) => (id != null ? recap.teamsById[id]?.manager ?? "" : "");
  const color = (id: number | null | undefined) => (id != null ? recap.teamsById[id]?.color ?? "var(--accent)" : "var(--accent)");

  const forSeries: BarSeries[] = L.scoreboard.map((s) => ({
    id: s.team.id, name: s.team.name, abbrev: s.team.abbrev, manager: s.team.manager, color: s.team.color, weekly: s.pointsFor,
  }));
  const againstSeries: BarSeries[] = L.scoreboard.map((s) => ({
    id: s.team.id, name: s.team.name, abbrev: s.team.abbrev, manager: s.team.manager, color: s.team.color, weekly: s.pointsAgainst,
  }));

  const maxPF = L.scoringRanks[0];
  const minPF = L.scoringRanks[L.scoringRanks.length - 1];

  return (
    <>
      <div className="wrap-top">
        <span className="kicker">{L.name} · {season} Wrapped</span>
        <span className="chip">{L.teamCount} teams · {L.weeks.length} weeks</span>
      </div>

      <Scenes>
        {/* open */}
        <Scene wash1="rgba(232,89,12,0.45)" wash2="rgba(30,20,60,0.7)" cue>
          <Reveal i={0}><p className="kicker">Chaos League presents</p></Reveal>
          <Reveal i={1}><h1 className="scene-title mt-3">{L.name}</h1></Reveal>
          <Reveal i={2}><p className="mega mt-1" style={{ color: "var(--accent)" }}>{season}</p></Reveal>
          <Reveal i={3}><p className="lede mt-4">Wrapped. Every point, every pick, every panic waiver, every trade you&apos;re still mad about. Scroll.</p></Reveal>
        </Scene>

        {/* total points + race bars (FOR) */}
        <Scene wash1="rgba(232,89,12,0.4)" wash2="rgba(10,40,60,0.6)">
          <Reveal i={0}><p className="kicker">The whole season, in points</p></Reveal>
          <Reveal i={1}>
            <p className="mega mt-2"><CountUp value={L.totalPoints} decimals={0} /></p>
          </Reveal>
          <Reveal i={2}><p className="lede mt-2">points scored across the league. Watch the pile grow, week by week — tallest bar wins bragging rights.</p></Reveal>
          <Reveal i={3} className="mt-6"><RaceBars series={forSeries} weeks={L.weeks} accent="#ff7a2f" /></Reveal>
          <Reveal i={4}><p className="muted-fine mt-3">{name(maxPF.teamId)} led everyone with {pts(maxPF.pointsFor)}. {name(minPF.teamId)} brought up the rear on {pts(minPF.pointsFor)} — we don&apos;t make the rules.</p></Reveal>
        </Scene>

        {/* points against */}
        <Scene wash1="rgba(240,70,70,0.32)" wash2="rgba(20,20,40,0.6)">
          <Reveal i={0}><p className="kicker">Points against</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-2">Who got shot at</h2></Reveal>
          <Reveal i={2}><p className="lede mt-2">The schedule doesn&apos;t care about your feelings. Here&apos;s what everyone had to outscore.</p></Reveal>
          <Reveal i={3} className="mt-6"><RaceBars series={againstSeries} weeks={L.weeks} accent="#f04646" /></Reveal>
        </Scene>

        {/* top week */}
        {L.topWeek && (
          <Scene wash1="rgba(47,196,120,0.3)" wash2="rgba(10,40,30,0.6)">
            <Reveal i={0}><p className="kicker">Highest single week of {season}</p></Reveal>
            <Reveal i={1}><p className="mega mt-1" style={{ color: color(L.topWeek.teamId) }}>{pts(L.topWeek.points)}</p></Reveal>
            <Reveal i={2}><p className="scene-title mt-1" style={{ fontSize: "clamp(1.4rem,5vw,2.4rem)" }}>{name(L.topWeek.teamId)}</p></Reveal>
            <Reveal i={3}><p className="lede mt-1">Week {L.topWeek.week} · {mgr(L.topWeek.teamId)}. The dream week everyone else screenshots and resents.</p></Reveal>
            <Reveal i={4} className="glass mt-5 p-4">
              <p className="kicker mb-2" style={{ color: "var(--scene-dim)" }}>Who did the damage</p>
              {L.topWeek.starters.slice(0, 4).map((c) => (
                <div className="mt-2" key={c.playerId}><PlayerLine player={c} sub={c.slot} trailing={pts(c.points)} /></div>
              ))}
            </Reveal>
          </Scene>
        )}

        {/* low week */}
        {L.lowWeek && (
          <Scene wash1="rgba(120,120,140,0.26)" wash2="rgba(20,20,28,0.7)">
            <Reveal i={0}><p className="kicker">And the week to forget</p></Reveal>
            <Reveal i={1}><p className="mega mt-1" style={{ color: "#9aa3af" }}>{pts(L.lowWeek.points)}</p></Reveal>
            <Reveal i={2}><p className="scene-title mt-1" style={{ fontSize: "clamp(1.4rem,5vw,2.4rem)" }}>{name(L.lowWeek.teamId)}</p></Reveal>
            <Reveal i={3}><p className="lede mt-1">Week {L.lowWeek.week}. A full starting lineup, and that&apos;s what came out. Framed and hung in the group chat forever.</p></Reveal>
          </Scene>
        )}

        {/* blowout + nailbiter */}
        <Scene wash1="rgba(232,89,12,0.3)" wash2="rgba(20,30,60,0.6)">
          <Reveal i={0}><p className="kicker">The margins</p></Reveal>
          <div className="grid gap-3 sm:grid-cols-2 mt-3">
            {L.biggestBlowout && (
              <Reveal i={1}>
                <div className="glass p-4 h-full">
                  <p className="kicker" style={{ color: "var(--scene-dim)" }}>Biggest beatdown</p>
                  <p className="pts text-4xl mt-1">+{pts(L.biggestBlowout.margin)}</p>
                  <p className="lede mt-1" style={{ fontSize: "1rem" }}>{name(L.biggestBlowout.winnerTeamId)} {pts(L.biggestBlowout.winnerScore)} — {pts(L.biggestBlowout.loserScore)} {name(L.biggestBlowout.loserTeamId)} · Wk {L.biggestBlowout.week}</p>
                </div>
              </Reveal>
            )}
            {L.closestGame && (
              <Reveal i={2}>
                <div className="glass p-4 h-full">
                  <p className="kicker" style={{ color: "var(--scene-dim)" }}>Closest call</p>
                  <p className="pts text-4xl mt-1">{pts(L.closestGame.margin)}</p>
                  <p className="lede mt-1" style={{ fontSize: "1rem" }}>{name(L.closestGame.winnerTeamId)} edged {name(L.closestGame.loserTeamId)} by a whisker · Wk {L.closestGame.week}</p>
                </div>
              </Reveal>
            )}
          </div>
        </Scene>

        {/* MVP */}
        {L.mvp && (
          <Scene wash1="rgba(255,196,0,0.3)" wash2="rgba(40,30,10,0.6)">
            <Reveal i={0}><p className="kicker">League MVP</p></Reveal>
            <Reveal i={1}><h2 className="scene-title mt-2">{L.mvp.name}</h2></Reveal>
            <Reveal i={2}><p className="mega mt-1" style={{ color: "#ffc400" }}>{pts(L.mvp.points)}</p></Reveal>
            <Reveal i={3}><p className="lede mt-1">started points — the most of anyone. Carried {name(L.mvp.teamId)} on his back all year.</p></Reveal>
          </Scene>
        )}

        {/* steal */}
        {L.steal && (
          <Scene wash1="rgba(47,196,120,0.32)" wash2="rgba(10,30,40,0.6)">
            <Reveal i={0}><p className="kicker">Steal of the draft</p></Reveal>
            <Reveal i={1}><h2 className="scene-title mt-2">{L.steal.name}</h2></Reveal>
            <Reveal i={2}>
              <p className="lede mt-2">Pick <b>{L.steal.overall}</b> (Round {L.steal.round}). Put up <b style={{ color: "#2fc478" }}>{pts(L.steal.startedPoints)}</b> points in {L.steal.gamesStarted} starts for {name(L.steal.teamId)}.</p>
            </Reveal>
            <Reveal i={3}><p className="lede mt-2" style={{ color: "var(--scene-dim)" }}>Drafted like an afterthought, produced like a first-rounder. {mgr(L.steal.teamId)} will remind you of this until next August.</p></Reveal>
          </Scene>
        )}

        {/* bust */}
        {L.bust && (
          <Scene wash1="rgba(240,70,70,0.32)" wash2="rgba(30,10,10,0.6)">
            <Reveal i={0}><p className="kicker">Bust of the draft</p></Reveal>
            <Reveal i={1}><h2 className="scene-title mt-2">{L.bust.name}</h2></Reveal>
            <Reveal i={2}>
              <p className="lede mt-2">Spent pick <b>{L.bust.overall}</b> (Round {L.bust.round}) and got <b style={{ color: "#f04646" }}>{pts(L.bust.startedPoints)}</b> startable points for it.</p>
            </Reveal>
            <Reveal i={3}><p className="lede mt-2" style={{ color: "var(--scene-dim)" }}>{mgr(L.bust.teamId)} does not want to talk about it. So naturally, here it is, in lights.</p></Reveal>
          </Scene>
        )}

        {/* best waiver */}
        {L.bestWaiver && (
          <Scene wash1="rgba(66,99,235,0.3)" wash2="rgba(10,20,50,0.6)">
            <Reveal i={0}><p className="kicker">Waiver wire heist</p></Reveal>
            <Reveal i={1}><h2 className="scene-title mt-2">{L.bestWaiver.name}</h2></Reveal>
            <Reveal i={2}><p className="lede mt-2">Grabbed in Week {L.bestWaiver.week} by {name(L.bestWaiver.teamId)} — then added <b style={{ color: "#6b8cff" }}>{pts(L.bestWaiver.valueAdded)}</b> points to their best lineup. Free money.</p></Reveal>
            {L.bestWaiver.dropped && (
              <Reveal i={3}><p className="lede mt-2" style={{ color: "var(--scene-dim)" }}>Dropped {L.bestWaiver.dropped.name} to do it. Nobody remembers the player you cut when the pickup hits.</p></Reveal>
            )}
          </Scene>
        )}

        {/* worst pickup / mistake */}
        {L.worstPickup && L.worstPickup.dropped && (
          <Scene wash1="rgba(240,120,40,0.3)" wash2="rgba(30,15,10,0.6)">
            <Reveal i={0}><p className="kicker">The one they&apos;d take back</p></Reveal>
            <Reveal i={1}><h2 className="scene-title mt-2">{L.worstPickup.dropped.name} <span style={{ color: "var(--scene-dim)" }}>→</span> {L.worstPickup.name}</h2></Reveal>
            <Reveal i={2}><p className="lede mt-2">{name(L.worstPickup.teamId)} dropped <b>{L.worstPickup.dropped.name}</b> ({L.worstPickup.dropped.pos}) to pick up <b>{L.worstPickup.name}</b> ({L.worstPickup.pos}).</p></Reveal>
            <Reveal i={3}>
              <div className="glass mt-4 p-4">
                <p className="lede" style={{ fontSize: "1rem" }}>Keeping {L.worstPickup.dropped.name} would have added <b style={{ color: "#2fc478" }}>{pts(L.worstPickup.droppedValue)}</b> to the lineup. The pickup added <b style={{ color: "#f04646" }}>{pts(L.worstPickup.valueAdded)}</b>.</p>
                <p className="lede mt-2" style={{ fontSize: "1rem", color: "var(--scene-dim)" }}>Net regret: <b>{pts(L.worstPickup.regret)}</b> points. And yes — we accounted for position. This one actually would&apos;ve started.</p>
              </div>
            </Reveal>
          </Scene>
        )}

        {/* managers */}
        {L.bestManager && L.worstManager && (
          <Scene wash1="rgba(47,196,120,0.26)" wash2="rgba(40,10,20,0.6)">
            <Reveal i={0}><p className="kicker">The lineup card</p></Reveal>
            <Reveal i={1}><h2 className="scene-title mt-2">Set it and forget it?</h2></Reveal>
            <div className="grid gap-3 sm:grid-cols-2 mt-4">
              <Reveal i={2}>
                <div className="glass p-4 h-full">
                  <p className="kicker" style={{ color: "#2fc478" }}>Best manager</p>
                  <p className="pts text-3xl mt-1">{(L.bestManager.efficiency * 100).toFixed(1)}%</p>
                  <p className="lede mt-1" style={{ fontSize: "1rem" }}>{name(L.bestManager.teamId)} squeezed nearly everything out of the roster — only {pts(L.bestManager.leftOnBench)} left on the bench all year.</p>
                </div>
              </Reveal>
              <Reveal i={3}>
                <div className="glass p-4 h-full">
                  <p className="kicker" style={{ color: "#f04646" }}>…and the other guy</p>
                  <p className="pts text-3xl mt-1">{(L.worstManager.efficiency * 100).toFixed(1)}%</p>
                  <p className="lede mt-1" style={{ fontSize: "1rem" }}>{name(L.worstManager.teamId)} left <b>{pts(L.worstManager.leftOnBench)}</b> points rotting on the bench. That&apos;s a whole extra draft pick, benched.</p>
                </div>
              </Reveal>
            </div>
          </Scene>
        )}

        {/* blunder */}
        {L.biggestBlunder && (
          <Scene wash1="rgba(240,70,70,0.3)" wash2="rgba(20,10,20,0.6)">
            <Reveal i={0}><p className="kicker">Start/sit crime of the year</p></Reveal>
            <Reveal i={1}><h2 className="scene-title mt-2">Week {L.biggestBlunder.week}, {abbr(L.biggestBlunder.teamId)}</h2></Reveal>
            <Reveal i={2} className="glass mt-4 p-4">
              <div className="flex items-center justify-between gap-3">
                <div><p className="kicker" style={{ color: "#f04646" }}>Started</p><p className="font-semibold mt-1">{L.biggestBlunder.started.name}</p></div>
                <p className="pts text-3xl" style={{ color: "#f04646" }}>{pts(L.biggestBlunder.started.points)}</p>
              </div>
              <div className="flex items-center justify-between gap-3 mt-3 pt-3" style={{ borderTop: "1px solid rgba(255,255,255,0.1)" }}>
                <div><p className="kicker" style={{ color: "#2fc478" }}>Benched</p><p className="font-semibold mt-1">{L.biggestBlunder.benched.name}</p></div>
                <p className="pts text-3xl" style={{ color: "#2fc478" }}>{pts(L.biggestBlunder.benched.points)}</p>
              </div>
            </Reveal>
            <Reveal i={3}><p className="lede mt-3">A <b>{pts(L.biggestBlunder.gap)}</b>-point swing, on the bench, because of one lineup click. {mgr(L.biggestBlunder.teamId)} — we&apos;re so sorry. Actually, we&apos;re not.</p></Reveal>
          </Scene>
        )}

        {/* trades intro */}
        <Scene wash1="rgba(174,62,201,0.32)" wash2="rgba(20,10,40,0.6)">
          <Reveal i={0}><p className="kicker">The trade desk</p></Reveal>
          <Reveal i={1}><p className="mega mt-1" style={{ color: "#c678dd" }}>{L.trades.length}</p></Reveal>
          <Reveal i={2}><h2 className="scene-title mt-1" style={{ fontSize: "clamp(1.6rem,6vw,3rem)" }}>trades. All reviewed.</h2></Reveal>
          <Reveal i={3}><p className="lede mt-2">Winners, losers, and exactly how it would&apos;ve gone if you&apos;d just hung up the phone. No mercy. Keep scrolling.</p></Reveal>
        </Scene>

        {/* every trade */}
        {L.trades.map((t, i) => (
          <Scene key={i} wash1="rgba(174,62,201,0.26)" wash2="rgba(15,12,30,0.65)">
            <Reveal i={0}><p className="kicker">Trade · Week {t.week}{L.headlineTrade === t ? " · headline deal" : ""}</p></Reveal>
            <Reveal i={1} className="mt-3"><TradeCard trade={t} teamsById={recap.teamsById} /></Reveal>
          </Scene>
        ))}

        {/* scoring ladder */}
        <Scene wash1="rgba(232,89,12,0.3)" wash2="rgba(10,20,40,0.6)">
          <Reveal i={0}><p className="kicker">Final scoring ladder</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-2">Who actually scored</h2></Reveal>
          <Reveal i={2} className="mt-4">
            <div className="ladder">
              {L.scoringRanks.map((r, i) => {
                const w = (r.pointsFor / L.scoringRanks[0].pointsFor) * 100;
                return (
                  <div className="ladder-row" key={r.teamId}>
                    <span className="ladder-rank">{i + 1}</span>
                    <span className="ladder-name">{name(r.teamId)}</span>
                    <span className="ladder-bar"><span style={{ width: `${w}%`, background: color(r.teamId) }} /></span>
                    <span className="ladder-val">{pts(r.pointsFor)}</span>
                  </div>
                );
              })}
            </div>
          </Reveal>
        </Scene>

        {/* team picker */}
        <Scene wash1="rgba(232,89,12,0.4)" wash2="rgba(20,20,50,0.7)">
          <Reveal i={0}><p className="kicker">Now the personal damage</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-2">Get your own Wrapped</h2></Reveal>
          <Reveal i={2}><p className="lede mt-2">Twelve managers. Twelve reckonings. Tap your team — or your rival&apos;s.</p></Reveal>
          <Reveal i={3} className="team-grid mt-5">
            {recap.teams.map((t) => (
              <Link key={t.team.id} href={`/wrapped/${leagueId}/${t.team.id}`} className="team-card" style={{ ["--tc" as string]: t.team.color }}>
                <span className="team-card-abbr">{t.team.abbrev}</span>
                <span className="team-card-name">{t.team.name}</span>
                <span className="team-card-mgr">{t.team.manager} · {t.wins}-{t.losses}</span>
              </Link>
            ))}
          </Reveal>
        </Scene>
      </Scenes>
    </>
  );
}

function NotReady() {
  return (
    <Scenes>
      <Scene wash1="rgba(232,89,12,0.35)" wash2="rgba(20,20,50,0.7)">
        <Reveal i={0}><p className="kicker">Season Wrapped</p></Reveal>
        <Reveal i={1}><h1 className="scene-title mt-3">Not unwrapped yet</h1></Reveal>
        <Reveal i={2}><p className="lede mt-3">This league&apos;s recap isn&apos;t built yet — Wrapped is live for The Show this season. Check back soon.</p></Reveal>
      </Scene>
    </Scenes>
  );
}
