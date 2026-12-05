import Link from "next/link";
import type { Metadata } from "next";
import { loadWrapped } from "./data";
import { Scenes } from "./scenes";
import { Scene, Reveal, PlayerLine, WeekSpark, pts } from "./ui";
import { RaceBars, StandingsLine, VarianceChart, BetScatter, Headshot, CountUp, type BarSeries, type OutlierMark, type RaceTeam } from "./charts";
import { TradeCard } from "./trade-card";
import { buildBetsRecap } from "@/lib/wrapped/bets/compute";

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

  const bets = buildBetsRecap(recap.teams.map((t) => ({ id: t.team.id, nick: t.team.nickname, color: t.team.color })));
  const betMaxPct = Math.max(0.01, ...bets.owners.map((o) => (o.w + o.l > 0 ? o.pct : 0)));
  const betScatter = bets.owners
    .filter((o) => o.avgDecimal != null && o.graded >= 3)
    .map((o) => ({ teamId: o.teamId, nick: o.nick, color: o.color, pct: o.pct, avgDecimal: o.avgDecimal as number }));
  const betAwards = [
    { label: "Sharpest", icon: "🎯", a: bets.sharpest },
    { label: "Biggest hit", icon: "💰", a: bets.biggestHit, foot: bets.biggestHit ? `${bets.biggestHit.wager} · Wk${bets.biggestHit.week}` : undefined },
    { label: "Riskiest", icon: "🎲", a: bets.riskiest },
    { label: "Chalk merchant", icon: "🧱", a: bets.chalkiest },
    { label: "Ice cold", icon: "🧊", a: bets.coldest },
    { label: "Ass Clown", icon: "🤡", a: bets.assClown },
  ].filter((x) => x.a);

  const maxPF = L.scoringRanks[0];
  const minPF = L.scoringRanks[L.scoringRanks.length - 1];
  const maxMargin = Math.max(1, ...L.marginByWeek.map((m) => m.maxMargin));
  const avg = (id: string) => L.playerAvg[id] ?? 0;

  const highOut = L.scoreOutliers.filter((o) => o.kind === "high").sort((a, b) => b.points - a.points).slice(0, 3);
  const lowOut = L.scoreOutliers.filter((o) => o.kind === "low").sort((a, b) => a.points - b.points).slice(0, 3);

  const blowMax = Math.max(1, ...L.blowouts.map((g) => g.margin));
  const nailMax = Math.max(1, ...L.nailbiters.map((g) => g.margin));
  const depthMax = Math.max(1, ...L.depth.map((d) => d.benchPoints));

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
          <Reveal i={2}><p className="lede mt-2">points scored across the league. It builds a lot slower now — watch the columns slide past each other as the order changes, every team in its own colour all year.</p></Reveal>
          <Reveal i={3} className="mt-6"><RaceBars series={forSeries} weeks={L.weeks} accent="#ff7a2f" outliers={outliers} /></Reveal>
          <Reveal i={4}><p className="muted-fine mt-3">
            <b style={{ color: "#ffd43b" }}>Outlier highs:</b> {highOut.map((o) => `${nick(o.teamId)} ${pts(o.points)} (Wk${o.week})`).join(", ")}.{" "}
            <b style={{ color: "#fff" }}>Lows:</b> {lowOut.map((o) => `${nick(o.teamId)} ${pts(o.points)} (Wk${o.week})`).join(", ")}.
          </p></Reveal>
          <Reveal i={5}><p className="muted-fine mt-2">{nick(maxPF.teamId)} led everyone with {pts(maxPF.pointsFor)}. {nick(minPF.teamId)} brought up the rear on {pts(minPF.pointsFor)}.</p></Reveal>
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
              <p className="kicker mb-2" style={{ color: "var(--scene-dim)" }}>Who did the damage <span style={{ textTransform: "none", letterSpacing: 0 }}>(season avg per game)</span></p>
              {L.topWeek.starters.slice(0, 4).map((c) => (
                <div className="mt-2" key={c.playerId}><PlayerLine player={c} face sub={`${c.slot} · ${pts(avg(c.playerId))}/gm avg`} trailing={pts(c.points)} /></div>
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
              <p className="kicker mb-2" style={{ color: "var(--scene-dim)" }}>His best players all year — their season avg vs that week</p>
              {L.lowWeekDetail.coreThatWeek.map((c) => (
                <div className="core-row" key={c.player.playerId}>
                  <Headshot playerId={c.player.playerId} pos={c.player.pos} name={c.player.name} size={34} />
                  <span className="core-name">{c.player.name}</span>
                  <span className="core-szn">{pts(c.seasonAvg)}/gm avg</span>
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

        {/* biggest beatdowns + closest calls — ranked graphs */}
        <Scene wash1="rgba(240,70,70,0.3)" wash2="rgba(20,20,40,0.6)">
          <Reveal i={0}><p className="kicker">The margins, ranked</p></Reveal>
          <div className="grid gap-4 lg:grid-cols-2 mt-3">
            <Reveal i={1}>
              <p className="kicker mb-2" style={{ color: "#f04646" }}>Biggest beatdowns</p>
              <div className="marginlist">
                {L.blowouts.map((g, i) => (
                  <div className="ml-row" key={i}>
                    <span className="ml-wk">Wk{g.week}</span>
                    <span className="ml-teams"><b style={{ color: color(g.winnerTeamId) }}>{nick(g.winnerTeamId)}</b> {pts(g.winnerScore)} <span className="ml-vs">—</span> {pts(g.loserScore)} {nick(g.loserTeamId)}</span>
                    <span className="ml-bar"><span style={{ width: `${(g.margin / blowMax) * 100}%`, background: "#f04646" }} /></span>
                    <span className="ml-mar">+{pts(g.margin)}</span>
                  </div>
                ))}
              </div>
            </Reveal>
            <Reveal i={2}>
              <p className="kicker mb-2" style={{ color: "#2fc478" }}>Closest calls</p>
              <div className="marginlist">
                {L.nailbiters.map((g, i) => (
                  <div className="ml-row" key={i}>
                    <span className="ml-wk">Wk{g.week}</span>
                    <span className="ml-teams"><b style={{ color: color(g.winnerTeamId) }}>{nick(g.winnerTeamId)}</b> {pts(g.winnerScore)} <span className="ml-vs">—</span> {pts(g.loserScore)} {nick(g.loserTeamId)}</span>
                    <span className="ml-bar"><span style={{ width: `${(1 - g.margin / nailMax) * 100}%`, background: "#2fc478" }} /></span>
                    <span className="ml-mar">{pts(g.margin)}</span>
                  </div>
                ))}
              </div>
            </Reveal>
          </div>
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
              <p className="kicker mb-1" style={{ color: "var(--scene-dim)" }}>Week by week <span style={{ textTransform: "none", letterSpacing: 0 }}>(dashed = average)</span></p>
              <WeekSpark weekly={L.mvp.weekly} weeks={L.weeks} color="#ffc400" showAvg />
            </Reveal>
          </Scene>
        )}

        {/* MVP by position */}
        <Scene wash1="rgba(255,196,0,0.26)" wash2="rgba(30,25,10,0.6)">
          <Reveal i={0}><p className="kicker">Position by position</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-2" style={{ fontSize: "clamp(1.6rem,6vw,3rem)" }}>Best at every spot</h2></Reveal>
          <Reveal i={2}><p className="lede mt-2">The overall MVP is one man — but someone topped every position. Here&apos;s the all-league starting lineup, by started points.</p></Reveal>
          <Reveal i={3} className="mt-4">
            <div className="posmvp-grid">
              {L.mvp && (
                <div className="posmvp overall">
                  <span className="posmvp-pos">MVP</span>
                  <Headshot playerId={L.mvp.playerId} pos={L.mvp.pos} name={L.mvp.name} size={56} />
                  <div className="min-w-0">
                    <p className="posmvp-name">{L.mvp.name}</p>
                    <p className="muted-fine">{pts(L.mvp.points)} · {nick(L.mvp.teamId)}</p>
                  </div>
                </div>
              )}
              {L.positionMvps.filter((p) => p.player).map((p) => (
                <div className="posmvp" key={p.pos}>
                  <span className={`posmvp-pos pill-pos pos-${p.pos.toLowerCase()}`}>{p.pos}</span>
                  <Headshot playerId={p.player!.playerId} pos={p.pos} name={p.player!.name} size={44} />
                  <div className="min-w-0">
                    <p className="posmvp-name">{p.player!.name}</p>
                    <p className="muted-fine">{pts(p.player!.points)} · {nick(p.player!.teamId)}</p>
                  </div>
                </div>
              ))}
            </div>
          </Reveal>
        </Scene>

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

        {/* draft: grade right after the draft vs end of season */}
        <Scene wash1="rgba(66,99,235,0.3)" wash2="rgba(10,20,50,0.6)">
          <Reveal i={0}><p className="kicker">The draft, regraded</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-2" style={{ fontSize: "clamp(1.6rem,6vw,3rem)" }}>Draft day vs reality</h2></Reveal>
          <Reveal i={2}><p className="lede mt-2">The grade each owner got in the post-draft recap — against what the season actually said. The full pick-by-pick breakdown lives in each team&apos;s own Wrapped.</p></Reveal>
          <Reveal i={3} className="mt-4">
            <div className="gradecompare">
              <div className="gc-head"><span>Owner</span><span>Draft day</span><span /><span>Season end</span></div>
              {L.draftGrades.map((g) => (
                <div className="gc-row" key={g.teamId} style={{ ["--tc" as string]: color(g.teamId) }}>
                  <span className="gc-name">{nick(g.teamId)}</span>
                  <span className={`gc-grade gc-${(g.postGrade ?? "").replace("+", "p").replace("-", "m").toLowerCase() || "na"}`}>{g.postGrade ?? "—"}</span>
                  <span className={`gc-arrow ${g.delta != null && g.delta > 0.5 ? "up" : g.delta != null && g.delta < -0.5 ? "down" : "flat"}`}>
                    {g.delta != null && g.delta > 0.5 ? "▲" : g.delta != null && g.delta < -0.5 ? "▼" : "▬"} {g.delta != null ? `${g.delta > 0 ? "+" : ""}${pts(g.delta)}` : ""}
                  </span>
                  <span className={`gc-grade gc-${g.endGrade.replace("+", "p").replace("-", "m").toLowerCase()}`}>{g.endGrade}</span>
                </div>
              ))}
            </div>
          </Reveal>
          <Reveal i={4}><p className="muted-fine mt-3">Draft-day grades from the committed post-draft recap. Season-end grades weigh every pick&apos;s real production, early rounds heaviest, centred on the league.</p></Reveal>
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

        {/* team depth — bench scoring behind the optimal lineup */}
        <Scene wash1="rgba(12,166,120,0.26)" wash2="rgba(10,30,25,0.6)">
          <Reveal i={0}><p className="kicker">Roster depth</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-2" style={{ fontSize: "clamp(1.6rem,6vw,3rem)" }}>Points on the pine</h2></Reveal>
          <Reveal i={2}><p className="lede mt-2">If everyone had played their optimal lineup, how much was <i>still</i> scoring on the bench? The deepest rosters in the league — talent to spare, every week.</p></Reveal>
          <Reveal i={3} className="mt-4">
            <div className="coachboard">
              {L.depth.map((d, i) => (
                <div className="cb-row" key={d.teamId} style={{ ["--tc" as string]: color(d.teamId), gridTemplateAreas: "'rank name bar eff bench'" }}>
                  <span className="cb-rank">{i + 1}</span>
                  <span className="cb-name">{nick(d.teamId)}</span>
                  <span className="cb-bar"><span style={{ width: `${(d.benchPoints / depthMax) * 100}%`, background: color(d.teamId) }} /></span>
                  <span className="cb-eff">{pts(d.benchPoints)}</span>
                  <span className="cb-bench">peak Wk{d.bestWeek} ({pts(d.bestWeekPoints)})</span>
                </div>
              ))}
            </div>
          </Reveal>
        </Scene>

        {/* team variability — consistency vs chaos */}
        <Scene wash1="rgba(174,62,201,0.26)" wash2="rgba(20,12,30,0.6)">
          <Reveal i={0}><p className="kicker">Consistency vs chaos</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-2" style={{ fontSize: "clamp(1.6rem,6vw,3rem)" }}>All over the place</h2></Reveal>
          <Reveal i={2}><p className="lede mt-2">Each team&apos;s weekly scores, scattered on one scale. Watch them spring out from their average — the wild ones fling everywhere, {nick(L.variability[L.variability.length - 1].teamId)} barely moves.</p></Reveal>
          <Reveal i={3} className="mt-4">
            <VarianceChart teams={L.variability.map((v) => ({ teamId: v.teamId, nickname: nick(v.teamId), color: color(v.teamId), weekly: v.weekly, mean: v.mean, std: v.std }))} />
          </Reveal>
        </Scene>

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

        {/* standings over the season — games above/below .500, one line per team */}
        <Scene wash1="rgba(232,89,12,0.3)" wash2="rgba(10,20,40,0.6)">
          <Reveal i={0}><p className="kicker">The whole season, in standings</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-2" style={{ fontSize: "clamp(1.6rem,6vw,3rem)" }}>Games above .500</h2></Reveal>
          <Reveal i={2}><p className="lede mt-2">Every team&apos;s climb (or slide) through the year — wins minus losses, week by week, each owner in their colour.</p></Reveal>
          <Reveal i={3} className="mt-5"><StandingsLine standings={L.standingsByWeek} teams={raceTeams} /></Reveal>
        </Scene>

        {/* weekly wager — intro */}
        <Scene wash1="rgba(47,196,120,0.26)" wash2="rgba(8,24,16,0.7)">
          <Reveal i={0}><p className="kicker">Side action</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-2" style={{ fontSize: "clamp(1.8rem,7vw,3.4rem)" }}>The Weekly Wager</h2></Reveal>
          <Reveal i={2}><p className="lede mt-2">Every week, every owner posts one bet. Duck it and you&apos;re the week&apos;s Ass Clown. Through Week {bets.throughWeek}, here&apos;s who&apos;s actually good at this — and who should never touch a sportsbook again.</p></Reveal>
        </Scene>

        {/* weekly wager — leaderboard */}
        <Scene wash1="rgba(47,196,120,0.3)" wash2="rgba(8,24,16,0.72)">
          <Reveal i={0}><p className="kicker">The book · ranked by win rate</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-1" style={{ fontSize: "clamp(1.5rem,5.5vw,2.6rem)" }}>Against the spread</h2></Reveal>
          <Reveal i={2} className="mt-4">
            <div className="betboard">
              {bets.owners.map((o, i) => (
                <div className="bb-row" key={o.teamId} style={{ ["--tc" as string]: o.color }}>
                  <span className="bb-rank">{i + 1}</span>
                  <span className="bb-name">{o.nick}{o.ducked > 0 ? <span className="bb-duck" title={`Ducked ${o.ducked}×`}> 🤡</span> : null}</span>
                  <span className="bb-rec">{o.w}-{o.l}{o.p ? `-${o.p}` : ""}</span>
                  <span className="bb-bar"><span style={{ width: `${(o.w + o.l > 0 ? o.pct / betMaxPct : 0) * 100}%`, background: o.color }} /></span>
                  <span className="bb-pct">{o.w + o.l > 0 ? `${Math.round(o.pct * 100)}%` : "—"}</span>
                  <span className="bb-odds">{o.avgDecimal != null ? `${o.avgDecimal.toFixed(2)}x` : "—"}</span>
                </div>
              ))}
            </div>
          </Reveal>
          <Reveal i={3}><p className="muted-fine mt-3">Win rate = wins ÷ (wins + losses); pushes set aside. Right column is average payout — how big a price they take on. 🤡 = ducked the weekly bet.</p></Reveal>
        </Scene>

        {/* weekly wager — risk vs reward */}
        {betScatter.length > 0 && (
          <Scene wash1="rgba(47,196,120,0.28)" wash2="rgba(8,20,30,0.72)">
            <Reveal i={0}><p className="kicker">Risk vs. reward</p></Reveal>
            <Reveal i={1}><h2 className="scene-title mt-1" style={{ fontSize: "clamp(1.5rem,5.5vw,2.6rem)" }}>Who&apos;s a sharp, who&apos;s a degenerate</h2></Reveal>
            <Reveal i={2}><p className="lede mt-2">Up the wall is win rate. Across the floor is how long a price they chase. Top-left: cashing chalk. Bottom-right: lighting money on fire with a smile.</p></Reveal>
            <Reveal i={3} className="mt-4"><BetScatter owners={betScatter} xMax={bets.maxDecimal} /></Reveal>
          </Scene>
        )}

        {/* weekly wager — superlatives */}
        <Scene wash1="rgba(47,196,120,0.3)" wash2="rgba(8,24,16,0.72)">
          <Reveal i={0}><p className="kicker">The wager awards</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-1" style={{ fontSize: "clamp(1.5rem,5.5vw,2.6rem)" }}>Superlatives at the window</h2></Reveal>
          <Reveal i={2} className="mt-4">
            <div className="betawards">
              {betAwards.map((x) => (
                <div className="ba" key={x.label} style={{ ["--tc" as string]: x.a!.color }}>
                  <span className="ba-icon" aria-hidden="true">{x.icon}</span>
                  <span className="ba-label">{x.label}</span>
                  <span className="ba-name">{x.a!.nick}</span>
                  <span className="ba-value">{x.a!.value}</span>
                  <span className="ba-foot">{("foot" in x && x.foot) ? x.foot : x.a!.detail}</span>
                </div>
              ))}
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
