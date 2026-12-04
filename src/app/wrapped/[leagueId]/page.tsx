import Link from "next/link";
import type { Metadata } from "next";
import { loadWrapped } from "./data";
import { Scenes } from "./scenes";
import { Scene, Reveal, PlayerLine, WeekSpark, pts } from "./ui";
import { RaceBars, StandingsRace, Headshot, CountUp, type BarSeries, type OutlierMark, type RaceTeam } from "./charts";
import { TradeCard } from "./trade-card";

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
  const nick = (id: number | null | undefined) => (id != null ? recap.teamsById[id]?.nickname ?? "—" : "—");
  const color = (id: number | null | undefined) => (id != null ? recap.teamsById[id]?.color ?? "var(--accent)" : "var(--accent)");

  const forSeries: BarSeries[] = L.scoreboard.map((s) => ({
    id: s.team.id, name: s.team.name, abbrev: s.team.abbrev, nickname: s.team.nickname, manager: s.team.manager, color: s.team.color, weekly: s.pointsFor,
  }));
  const againstSeries: BarSeries[] = L.scoreboard.map((s) => ({
    id: s.team.id, name: s.team.name, abbrev: s.team.abbrev, nickname: s.team.nickname, manager: s.team.manager, color: s.team.color, weekly: s.pointsAgainst,
  }));
  const outliers: OutlierMark[] = L.scoreOutliers.map((o) => ({ teamId: o.teamId, week: o.week, kind: o.kind }));
  const raceTeams: RaceTeam[] = recap.teams.map((t) => ({ id: t.team.id, nickname: t.team.nickname, color: t.team.color, iconUrl: t.team.iconUrl }));

  const maxPF = L.scoringRanks[0];
  const minPF = L.scoringRanks[L.scoringRanks.length - 1];
  const maxMargin = Math.max(1, ...L.marginByWeek.map((m) => m.maxMargin));

  const steals = L.draftReport.filter((d) => d.grade === "STEAL");
  const busts = L.draftReport.filter((d) => d.grade === "BUST");
  const bestDeal = [...L.draftReport].filter((d) => d.adpDelta != null && d.gamesStarted > 1).sort((a, b) => (b.adpDelta! - a.adpDelta!))[0];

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
          <Reveal i={2}><p className="lede mt-2">points scored across the league. Watch the pile grow, week by week — the brightest-ringed bars are the league&apos;s biggest single weeks.</p></Reveal>
          <Reveal i={3} className="mt-6"><RaceBars series={forSeries} weeks={L.weeks} accent="#ff7a2f" outliers={outliers} /></Reveal>
          <Reveal i={4}><p className="muted-fine mt-3">{nick(maxPF.teamId)} led everyone with {pts(maxPF.pointsFor)}. {nick(minPF.teamId)} brought up the rear on {pts(minPF.pointsFor)} — we don&apos;t make the rules.</p></Reveal>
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
            <Reveal i={2}><p className="scene-title mt-1" style={{ fontSize: "clamp(1.4rem,5vw,2.4rem)" }}>{nick(L.topWeek.teamId)}</p></Reveal>
            <Reveal i={3}>
              <p className="matchup mt-2">
                Week {L.topWeek.week} · {L.topWeek.result === "W" ? "beat" : "fell to"} <b>{nick(L.topWeek.opponentId)}</b>
                <span className="matchup-score"> {pts(L.topWeek.points)}–{pts(L.topWeek.opponentPoints)}</span>
              </p>
            </Reveal>
            <Reveal i={4} className="glass mt-4 p-4">
              <p className="kicker mb-2" style={{ color: "var(--scene-dim)" }}>Who did the damage</p>
              {L.topWeek.starters.slice(0, 4).map((c) => (
                <div className="mt-2" key={c.playerId}><PlayerLine player={c} face sub={c.slot} trailing={pts(c.points)} /></div>
              ))}
            </Reveal>
          </Scene>
        )}

        {/* low week — full autopsy */}
        {L.lowWeek && L.lowWeekDetail && (
          <Scene wash1="rgba(120,120,140,0.26)" wash2="rgba(20,20,28,0.7)">
            <Reveal i={0}><p className="kicker">And the week to forget</p></Reveal>
            <Reveal i={1}><p className="mega mt-1" style={{ color: "#9aa3af" }}>{pts(L.lowWeek.points)}</p></Reveal>
            <Reveal i={2}><p className="scene-title mt-1" style={{ fontSize: "clamp(1.4rem,5vw,2.4rem)" }}>{nick(L.lowWeek.teamId)}</p></Reveal>
            <Reveal i={3}>
              <p className="matchup mt-2">
                Week {L.lowWeek.week} · lost to <b>{nick(L.lowWeek.opponentId)}</b>
                <span className="matchup-score"> {pts(L.lowWeek.points)}–{pts(L.lowWeek.opponentPoints)}</span> · {pts(L.lowWeekDetail.benchLeft)} left on the bench
              </p>
            </Reveal>
            <Reveal i={4} className="glass mt-4 p-4">
              <p className="kicker mb-2" style={{ color: "var(--scene-dim)" }}>His best players all year — and what they managed that week</p>
              {L.lowWeekDetail.coreThatWeek.map((c) => (
                <div className="core-row" key={c.player.playerId}>
                  <Headshot playerId={c.player.playerId} pos={c.player.pos} name={c.player.name} size={34} />
                  <span className="core-name">{c.player.name}</span>
                  <span className="core-szn">{pts(c.seasonStarted)} all yr</span>
                  <span className="core-wk" style={{ color: c.thisWeek <= 5 ? "#f04646" : "var(--scene-ink)" }}>{c.started ? pts(c.thisWeek) : "benched"}</span>
                </div>
              ))}
            </Reveal>
            {L.lowWeekDetail.goose.length > 0 && (
              <Reveal i={5}><p className="muted-fine mt-3">Flatlined in the lineup: {L.lowWeekDetail.goose.map((g) => `${g.name} (${pts(g.points)})`).join(", ")} — byes, injuries, or just vanishing acts.</p></Reveal>
            )}
          </Scene>
        )}

        {/* margins: totals + margin by week */}
        <Scene wash1="rgba(232,89,12,0.3)" wash2="rgba(20,30,60,0.6)">
          <Reveal i={0}><p className="kicker">The margins</p></Reveal>
          <div className="grid gap-3 sm:grid-cols-2 mt-3">
            {L.biggestBlowout && (
              <Reveal i={1}>
                <div className="glass p-4 h-full">
                  <p className="kicker" style={{ color: "var(--scene-dim)" }}>Biggest beatdown</p>
                  <p className="pts text-4xl mt-1">+{pts(L.biggestBlowout.margin)}</p>
                  <p className="lede mt-1" style={{ fontSize: "1rem" }}>{nick(L.biggestBlowout.winnerTeamId)} {pts(L.biggestBlowout.winnerScore)} — {pts(L.biggestBlowout.loserScore)} {nick(L.biggestBlowout.loserTeamId)} · Wk {L.biggestBlowout.week}</p>
                  <p className="muted-fine mt-1">{pts(L.biggestBlowout.total)} total points on the board.</p>
                </div>
              </Reveal>
            )}
            {L.closestGame && (
              <Reveal i={2}>
                <div className="glass p-4 h-full">
                  <p className="kicker" style={{ color: "var(--scene-dim)" }}>Closest call</p>
                  <p className="pts text-4xl mt-1">{pts(L.closestGame.margin)}</p>
                  <p className="lede mt-1" style={{ fontSize: "1rem" }}>{nick(L.closestGame.winnerTeamId)} edged {nick(L.closestGame.loserTeamId)} · Wk {L.closestGame.week}</p>
                  <p className="muted-fine mt-1">{pts(L.closestGame.total)} total points — decided by a hair.</p>
                </div>
              </Reveal>
            )}
          </div>
          <Reveal i={3} className="mt-5">
            <p className="kicker mb-2" style={{ color: "var(--scene-dim)" }}>Biggest winning margin, week by week</p>
            <div className="marginweeks">
              {L.marginByWeek.map((m) => (
                <div className="mw-col" key={m.week} title={`Wk ${m.week}: ${nick(m.winnerTeamId)} by ${pts(m.maxMargin)} (league avg ${pts(m.avgMargin)})`}>
                  <span className="mw-val">{Math.round(m.maxMargin)}</span>
                  <span className="mw-bar" style={{ height: `${(m.maxMargin / maxMargin) * 100}%` }} />
                  <span className="mw-wk">{m.week}</span>
                </div>
              ))}
            </div>
            <p className="muted-fine mt-2">Tallest bar = the week&apos;s most lopsided result. The number is the margin; hover for who dealt it.</p>
          </Reveal>
        </Scene>

        {/* MVP + weekly performances */}
        {L.mvp && (
          <Scene wash1="rgba(255,196,0,0.3)" wash2="rgba(40,30,10,0.6)">
            <Reveal i={0}><p className="kicker">League MVP</p></Reveal>
            <Reveal i={1} className="mvp-head mt-2">
              <Headshot playerId={L.mvp.playerId} pos={L.mvp.pos} name={L.mvp.name} size={84} />
              <div>
                <h2 className="scene-title" style={{ fontSize: "clamp(1.6rem,6vw,3rem)" }}>{L.mvp.name}</h2>
                <p className="lede" style={{ fontSize: "1rem" }}>{L.mvp.pos} · {L.mvp.proTeam ?? "FA"} · carried {nick(L.mvp.teamId)}</p>
              </div>
            </Reveal>
            <Reveal i={2}><p className="mega mt-2" style={{ color: "#ffc400", fontSize: "clamp(3rem,16vw,8rem)" }}>{pts(L.mvp.points)}</p></Reveal>
            <Reveal i={3}><p className="lede mt-1">started points — the most of anyone, all season.</p></Reveal>
            <Reveal i={4} className="mt-4">
              <p className="kicker mb-1" style={{ color: "var(--scene-dim)" }}>Week by week</p>
              <WeekSpark weekly={L.mvp.weekly} weeks={L.weeks} color="#ffc400" />
            </Reveal>
          </Scene>
        )}

        {/* steal */}
        {L.steal && (
          <Scene wash1="rgba(47,196,120,0.32)" wash2="rgba(10,30,40,0.6)">
            <Reveal i={0}><p className="kicker">Steal of the draft</p></Reveal>
            <Reveal i={1} className="mvp-head mt-2">
              <Headshot playerId={L.steal.playerId} pos={L.steal.pos} name={L.steal.name} size={72} />
              <h2 className="scene-title" style={{ fontSize: "clamp(1.6rem,6vw,3rem)" }}>{L.steal.name}</h2>
            </Reveal>
            <Reveal i={2}>
              <p className="lede mt-3">Pick <b>{L.steal.overall}</b> (Round {L.steal.round}). Put up <b style={{ color: "#2fc478" }}>{pts(L.steal.startedPoints)}</b> points in {L.steal.gamesStarted} starts for {nick(L.steal.teamId)}.</p>
            </Reveal>
            <Reveal i={3}><p className="lede mt-2" style={{ color: "var(--scene-dim)" }}>Drafted like an afterthought, produced like a first-rounder. {nick(L.steal.teamId)} will remind you of this until next August.</p></Reveal>
          </Scene>
        )}

        {/* bust */}
        {L.bust && (
          <Scene wash1="rgba(240,70,70,0.32)" wash2="rgba(30,10,10,0.6)">
            <Reveal i={0}><p className="kicker">Bust of the draft</p></Reveal>
            <Reveal i={1} className="mvp-head mt-2">
              <Headshot playerId={L.bust.playerId} pos={L.bust.pos} name={L.bust.name} size={72} />
              <h2 className="scene-title" style={{ fontSize: "clamp(1.6rem,6vw,3rem)" }}>{L.bust.name}</h2>
            </Reveal>
            <Reveal i={2}>
              <p className="lede mt-3">Spent pick <b>{L.bust.overall}</b> (Round {L.bust.round}) and got <b style={{ color: "#f04646" }}>{pts(L.bust.startedPoints)}</b> startable points for it.</p>
            </Reveal>
            <Reveal i={3}><p className="lede mt-2" style={{ color: "var(--scene-dim)" }}>{nick(L.bust.teamId)} does not want to talk about it. So naturally, here it is, in lights.</p></Reveal>
          </Scene>
        )}

        {/* full draft report — market vs hindsight */}
        <Scene wash1="rgba(66,99,235,0.3)" wash2="rgba(10,20,50,0.6)">
          <Reveal i={0}><p className="kicker">The draft, regraded</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-2" style={{ fontSize: "clamp(1.6rem,6vw,3rem)" }}>Hindsight is undefeated</h2></Reveal>
          <Reveal i={2}><p className="lede mt-2">Every pick, graded against where ESPN&apos;s board had him on draft day (the market) and what he actually started for — all season of hindsight baked in.</p></Reveal>
          <Reveal i={3} className="grid grid-cols-3 gap-2 mt-4">
            <div className="glass p-3 text-center"><p className="pts text-3xl" style={{ color: "#2fc478" }}>{steals.length}</p><p className="muted-fine">steals</p></div>
            <div className="glass p-3 text-center"><p className="pts text-3xl" style={{ color: "#f04646" }}>{busts.length}</p><p className="muted-fine">busts</p></div>
            <div className="glass p-3 text-center"><p className="pts text-3xl">{L.draftReport.length}</p><p className="muted-fine">picks</p></div>
          </Reveal>
          {bestDeal && (
            <Reveal i={4}><p className="muted-fine mt-3">Best value vs the board: <b style={{ color: "var(--scene-ink)" }}>{bestDeal.name}</b> to {nick(bestDeal.teamId)} at pick {bestDeal.overall}, ~{Math.round(bestDeal.adpDelta!)} spots after ESPN&apos;s ADP of {bestDeal.adp}.</p></Reveal>
          )}
          <Reveal i={5} className="mt-4">
            <div className="draftboard">
              {L.draftReport.map((d) => (
                <div className="db-row" key={d.overall}>
                  <span className="db-pick">{d.overall}</span>
                  <Headshot playerId={d.playerId} pos={d.pos} name={d.name} size={30} />
                  <span className="db-name">{d.name}</span>
                  <span className="db-team">{nick(d.teamId)}</span>
                  <span className="db-adp">{d.adp != null ? `ADP ${d.adp}` : "no ADP"}</span>
                  <span className="db-pts">{pts(d.startedPoints)}</span>
                  <span className={`db-grade grade-${d.grade.toLowerCase()}`}>{d.grade}</span>
                </div>
              ))}
            </div>
          </Reveal>
        </Scene>

        {/* best waiver */}
        {L.bestWaiver && (
          <Scene wash1="rgba(66,99,235,0.3)" wash2="rgba(10,20,50,0.6)">
            <Reveal i={0}><p className="kicker">Waiver wire heist</p></Reveal>
            <Reveal i={1} className="mvp-head mt-2">
              <Headshot playerId={L.bestWaiver.playerId} pos={L.bestWaiver.pos} name={L.bestWaiver.name} size={72} />
              <h2 className="scene-title" style={{ fontSize: "clamp(1.6rem,6vw,3rem)" }}>{L.bestWaiver.name}</h2>
            </Reveal>
            <Reveal i={2}><p className="lede mt-3">Grabbed in Week {L.bestWaiver.week} by {nick(L.bestWaiver.teamId)} — then added <b style={{ color: "#6b8cff" }}>{pts(L.bestWaiver.valueAdded)}</b> points to their best lineup. Free money.</p></Reveal>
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
            <Reveal i={2}><p className="lede mt-2">{nick(L.worstPickup.teamId)} dropped <b>{L.worstPickup.dropped.name}</b> ({L.worstPickup.dropped.pos}) to pick up <b>{L.worstPickup.name}</b> ({L.worstPickup.pos}).</p></Reveal>
            <Reveal i={3}>
              <div className="glass mt-4 p-4">
                <p className="lede" style={{ fontSize: "1rem" }}>Keeping {L.worstPickup.dropped.name} would have added <b style={{ color: "#2fc478" }}>{pts(L.worstPickup.droppedValue)}</b> to the lineup. The pickup added <b style={{ color: "#f04646" }}>{pts(L.worstPickup.valueAdded)}</b>.</p>
                <p className="lede mt-2" style={{ fontSize: "1rem", color: "var(--scene-dim)" }}>Net regret: <b>{pts(L.worstPickup.regret)}</b> points. And yes — we accounted for position. This one actually would&apos;ve started.</p>
              </div>
            </Reveal>
          </Scene>
        )}

        {/* coaching leaderboard */}
        <Scene wash1="rgba(47,196,120,0.26)" wash2="rgba(40,10,20,0.6)">
          <Reveal i={0}><p className="kicker">The lineup card</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-2" style={{ fontSize: "clamp(1.6rem,6vw,3rem)" }}>Coaching efficiency</h2></Reveal>
          <Reveal i={2}><p className="lede mt-2">How much of each roster&apos;s best possible points actually made it into the lineup — and the single worst start/sit each one is still living down.</p></Reveal>
          <Reveal i={3} className="mt-4">
            <div className="coachboard">
              {L.coaching.map((c, i) => (
                <div className="cb-row" key={c.line.teamId} style={{ ["--tc" as string]: color(c.line.teamId) }}>
                  <span className="cb-rank">{i + 1}</span>
                  <span className="cb-name">{nick(c.line.teamId)}</span>
                  <span className="cb-bar"><span style={{ width: `${c.line.efficiency * 100}%`, background: color(c.line.teamId) }} /></span>
                  <span className="cb-eff">{(c.line.efficiency * 100).toFixed(1)}%</span>
                  <span className="cb-bench">{pts(c.line.leftOnBench)} benched</span>
                  {c.worstStart && (
                    <span className="cb-worst">worst: Wk {c.worstStart.week} started {c.worstStart.started.name} ({pts(c.worstStart.started.points)}) over {c.worstStart.benched.name} ({pts(c.worstStart.benched.points)})</span>
                  )}
                </div>
              ))}
            </div>
          </Reveal>
        </Scene>

        {/* hero starts */}
        {L.heroStarts.length > 0 && (
          <Scene wash1="rgba(255,196,0,0.26)" wash2="rgba(30,25,10,0.6)">
            <Reveal i={0}><p className="kicker">Hero starts</p></Reveal>
            <Reveal i={1}><h2 className="scene-title mt-2" style={{ fontSize: "clamp(1.6rem,6vw,3rem)" }}>Nobody saw it coming</h2></Reveal>
            <Reveal i={2}><p className="lede mt-2">Low projection, benched by everyone else, started anyway — and paid off huge. The gutsiest (or luckiest) calls of the year.</p></Reveal>
            <Reveal i={3} className="mt-4">
              <div className="herolist">
                {L.heroStarts.map((h) => (
                  <div className="hero-row glass" key={`${h.playerId}-${h.week}`}>
                    <Headshot playerId={h.playerId} pos={h.pos} name={h.name} size={46} />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold leading-tight truncate">{h.name}</p>
                      <p className="muted-fine">Wk {h.week} · {nick(h.teamId)} · projected just {pts(h.proj)}</p>
                    </div>
                    <div className="text-right">
                      <p className="pts text-2xl" style={{ color: "#ffc400" }}>{pts(h.points)}</p>
                      <p className="muted-fine">+{pts(h.over)} over</p>
                    </div>
                  </div>
                ))}
              </div>
            </Reveal>
          </Scene>
        )}

        {/* trades intro */}
        <Scene wash1="rgba(174,62,201,0.32)" wash2="rgba(20,10,40,0.6)">
          <Reveal i={0}><p className="kicker">The trade desk</p></Reveal>
          <Reveal i={1}><p className="mega mt-1" style={{ color: "#c678dd" }}>{L.trades.length}</p></Reveal>
          <Reveal i={2}><h2 className="scene-title mt-1" style={{ fontSize: "clamp(1.6rem,6vw,3rem)" }}>trades. All reviewed.</h2></Reveal>
          <Reveal i={3}><p className="lede mt-2">Winners, losers, FAAB and all — and exactly how it would&apos;ve gone if you&apos;d just hung up the phone. No mercy. Keep scrolling.</p></Reveal>
        </Scene>

        {/* every trade */}
        {L.trades.map((t, i) => (
          <Scene key={i} wash1="rgba(174,62,201,0.26)" wash2="rgba(15,12,30,0.65)">
            <Reveal i={0}><p className="kicker">Trade · Week {t.week}{L.headlineTrade === t ? " · headline deal" : ""}</p></Reveal>
            <Reveal i={1} className="mt-3"><TradeCard trade={t} teamsById={recap.teamsById} /></Reveal>
          </Scene>
        ))}

        {/* standings race (replaces the static ladder) */}
        <Scene wash1="rgba(232,89,12,0.3)" wash2="rgba(10,20,40,0.6)">
          <Reveal i={0}><p className="kicker">The whole season, in standings</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-2" style={{ fontSize: "clamp(1.6rem,6vw,3rem)" }}>The race, week by week</h2></Reveal>
          <Reveal i={2}><p className="lede mt-2">Watch the table shake out from Week 1 to the finish. Icons are placeholders — drop in your team crests and they&apos;ll ride along.</p></Reveal>
          <Reveal i={3} className="mt-5"><StandingsRace standings={L.standingsByWeek} teams={raceTeams} /></Reveal>
        </Scene>

        {/* team picker */}
        <Scene wash1="rgba(232,89,12,0.4)" wash2="rgba(20,20,50,0.7)">
          <Reveal i={0}><p className="kicker">Now the personal damage</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-2">Get your own Wrapped</h2></Reveal>
          <Reveal i={2}><p className="lede mt-2">Twelve managers. Twelve reckonings. Tap your team — or your rival&apos;s.</p></Reveal>
          <Reveal i={3} className="team-grid mt-5">
            {recap.teams.map((t) => (
              <Link key={t.team.id} href={`/wrapped/${leagueId}/${t.team.id}`} className="team-card" style={{ ["--tc" as string]: t.team.color }}>
                <span className="team-card-icon" style={{ ["--tc" as string]: t.team.color }}>
                  {t.team.iconUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={t.team.iconUrl} alt="" />
                  ) : (
                    <span>{t.team.nickname.slice(0, 2).toUpperCase()}</span>
                  )}
                </span>
                <span className="team-card-body">
                  <span className="team-card-abbr">{t.team.nickname}</span>
                  <span className="team-card-name">{t.team.name}</span>
                  <span className="team-card-mgr">{t.wins}-{t.losses}{t.ties ? `-${t.ties}` : ""}</span>
                </span>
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
