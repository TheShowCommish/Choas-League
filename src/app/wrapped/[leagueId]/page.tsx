import Link from "next/link";
import type { Metadata } from "next";
import { loadWrapped } from "./data";
import { Scenes } from "./scenes";
import { Scene, Reveal, WeekSpark, pts, OwnerFace } from "./ui";
import { RaceBars, StandingsLine, VarianceChart, BetScatter, Headshot, CountUp, type BarSeries, type OutlierMark, type RaceTeam } from "./charts";
import { TradeCard } from "./trade-card";
import { buildBetsRecap } from "@/lib/wrapped/bets/compute";
import { ownerFace } from "@/lib/wrapped/avatars";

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
  // If everyone had staked $10 on every graded bet, this is the season's
  // net PROFIT: a win pays $10 x (decimal odds - 1), a loss costs $10, a push
  // is a wash. Ranked richest to most broke.
  const stakePerBet = 10;
  const profitList = bets.owners
    .filter((o) => o.graded > 0)
    .map((o) => {
      let profit = 0;
      for (const b of o.log) {
        if (b.status === "win") profit += stakePerBet * ((b.decimal ?? 2) - 1);
        else if (b.status === "loss") profit -= stakePerBet;
      }
      return { teamId: o.teamId, nick: o.nick, color: o.color, bets: o.graded, profit };
    })
    .sort((a, b) => b.profit - a.profit);
  const profitMax = Math.max(1, ...profitList.map((r) => Math.abs(r.profit)));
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
    { label: "Deadbeat", icon: "💸", a: bets.deadbeat },
  ].filter((x) => x.a);

  const maxPF = L.scoringRanks[0];
  const minPF = L.scoringRanks[L.scoringRanks.length - 1];

  const highOut = L.scoreOutliers.filter((o) => o.kind === "high").sort((a, b) => b.points - a.points).slice(0, 3);
  const lowOut = L.scoreOutliers.filter((o) => o.kind === "low").sort((a, b) => a.points - b.points).slice(0, 3);
  const depthMax = Math.max(1, ...L.depth.map((d) => d.benchPoints));

  // Points-against standouts, for the schedule-luck callout.
  const againstTotals = againstSeries
    .map((s) => ({ teamId: s.id, pa: s.weekly.reduce((a: number, b) => a + (b ?? 0), 0) }))
    .sort((a, b) => b.pa - a.pa);
  const paLeader = againstTotals[0];
  const paGap = againstTotals.length > 1 ? paLeader.pa - againstTotals[1].pa : 0;
  const paPerWeek = paLeader.pa / Math.max(1, L.weeks.length);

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
          <Reveal i={4} className="mt-4">
            <div className="outliers">
              <div className="ol-col ol-high">
                <p className="ol-head">Outlier highs</p>
                {highOut.map((o) => (
                  <div className="ol-row" key={`h${o.teamId}${o.week}`} style={{ ["--tc" as string]: color(o.teamId) }}>
                    <span className="ol-name">{nick(o.teamId)}</span>
                    <span className="ol-pts">{pts(o.points)}</span>
                    <span className="ol-wk">Wk{o.week}</span>
                  </div>
                ))}
              </div>
              <div className="ol-col ol-low">
                <p className="ol-head">Outlier lows</p>
                {lowOut.map((o) => (
                  <div className="ol-row" key={`l${o.teamId}${o.week}`} style={{ ["--tc" as string]: color(o.teamId) }}>
                    <span className="ol-name">{nick(o.teamId)}</span>
                    <span className="ol-pts">{pts(o.points)}</span>
                    <span className="ol-wk">Wk{o.week}</span>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>
          <Reveal i={5}><p className="muted-fine mt-2">{nick(maxPF.teamId)} led everyone with {pts(maxPF.pointsFor)}. {nick(minPF.teamId)} brought up the rear on {pts(minPF.pointsFor)}.</p></Reveal>
        </Scene>

        {/* points against */}
        <Scene wash1="rgba(240,70,70,0.32)" wash2="rgba(20,20,40,0.6)">
          <Reveal i={0}><p className="kicker">Points against</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-2">Who got shot at</h2></Reveal>
          <Reveal i={2}><p className="lede mt-2">The schedule doesn&apos;t care about your feelings. Here&apos;s what everyone had to outscore.</p></Reveal>
          <Reveal i={3} className="mt-6"><RaceBars series={againstSeries} weeks={L.weeks} accent="#f04646" /></Reveal>
          <Reveal i={4} className="glass mt-4 p-4">
            <div className="owner-callout">
              <OwnerFace teamId={paLeader.teamId} nick={nick(paLeader.teamId)} color={color(paLeader.teamId)} size={66} />
              <p className="lede" style={{ fontSize: "1rem" }}>
                Spare a thought for <b style={{ color: color(paLeader.teamId) }}>{nick(paLeader.teamId)}</b>: <b>{pts(paLeader.pa)}</b> points thrown at them all season — the most in the league, <b>{pts(paGap)}</b> clear of anyone else and <b>{pts(paPerWeek)}</b>/week on average. The schedule had a personal vendetta.
              </p>
            </div>
          </Reveal>
        </Scene>

        {/* highest + lowest single week — one slide, side by side */}
        {(L.topWeek || L.lowWeek) && (
          <Scene wash1="rgba(47,196,120,0.26)" wash2="rgba(20,20,28,0.66)">
            <Reveal i={0}><p className="kicker">The best and worst weeks of {season}</p></Reveal>
            <Reveal i={1}><h2 className="scene-title mt-1" style={{ fontSize: "clamp(1.5rem,5.5vw,2.6rem)" }}>One peak, one valley</h2></Reveal>
            <Reveal i={2} className="hilo mt-4">
              {L.topWeek && (
                <div className="hl-col hl-high">
                  <p className="hl-tag">Highest week</p>
                  <OwnerFace teamId={L.topWeek.teamId} nick={nick(L.topWeek.teamId)} color={color(L.topWeek.teamId)} size={60} className="hl-face" />
                  <p className="hl-mega" style={{ color: color(L.topWeek.teamId) }}>{pts(L.topWeek.points)}</p>
                  <p className="hl-nick" style={{ color: color(L.topWeek.teamId) }}>{nick(L.topWeek.teamId)}</p>
                  <p className="hl-match">Wk {L.topWeek.week} · {L.topWeek.result === "W" ? "beat" : "fell to"} {nick(L.topWeek.opponentId)} {pts(L.topWeek.points)}–{pts(L.topWeek.opponentPoints)}</p>
                  <div className="hl-players">
                    {L.topWeek.starters.slice(0, 3).map((c) => (
                      <div className="hl-p" key={c.playerId}>
                        <Headshot playerId={c.playerId} pos={c.pos} name={c.name} size={24} />
                        <span className="hl-p-name">{c.name}</span>
                        <span className="hl-p-pts">{pts(c.points)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {L.lowWeek && (
                <div className="hl-col hl-low">
                  <p className="hl-tag">Lowest week</p>
                  <OwnerFace teamId={L.lowWeek.teamId} nick={nick(L.lowWeek.teamId)} color={color(L.lowWeek.teamId)} size={60} className="hl-face" />
                  <p className="hl-mega" style={{ color: "#9aa3af" }}>{pts(L.lowWeek.points)}</p>
                  <p className="hl-nick" style={{ color: "#9aa3af" }}>{nick(L.lowWeek.teamId)}</p>
                  <p className="hl-match">Wk {L.lowWeek.week} · lost to {nick(L.lowWeek.opponentId)} {pts(L.lowWeek.points)}–{pts(L.lowWeek.opponentPoints)}{L.lowWeekDetail ? ` · ${pts(L.lowWeekDetail.benchLeft)} benched` : ""}</p>
                  <div className="hl-players">
                    {L.lowWeek.starters.slice(0, 3).map((c) => (
                      <div className="hl-p" key={c.playerId}>
                        <Headshot playerId={c.playerId} pos={c.pos} name={c.name} size={24} />
                        <span className="hl-p-name">{c.name}</span>
                        <span className="hl-p-pts" style={{ color: c.points <= 5 ? "#f04646" : undefined }}>{pts(c.points)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Reveal>
          </Scene>
        )}

        {/* margins — biggest beatdowns + closest calls on one slide, names on all */}
        <Scene wash1="rgba(240,70,70,0.3)" wash2="rgba(20,20,40,0.6)">
          <Reveal i={0}><p className="kicker">The margins</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-1" style={{ fontSize: "clamp(1.5rem,5.5vw,2.6rem)" }}>Beatdowns &amp; nailbiters</h2></Reveal>
          <div className="margins-stack mt-4">
            <Reveal i={2}>
              <p className="kicker mb-2" style={{ color: "#f04646" }}>Biggest beatdowns</p>
              <div className="marginlist">
                {L.blowouts.map((g, i) => (
                  <div className="ml-row" key={i}>
                    <span className="ml-wk">Wk{g.week}</span>
                    <span className="ml-teams"><OwnerFace teamId={g.winnerTeamId} nick={nick(g.winnerTeamId)} color={color(g.winnerTeamId)} size={18} /><b style={{ color: color(g.winnerTeamId) }}>{nick(g.winnerTeamId)}</b> {pts(g.winnerScore)} <span className="ml-vs">beat</span> <OwnerFace teamId={g.loserTeamId} nick={nick(g.loserTeamId)} color={color(g.loserTeamId)} size={18} /><b style={{ color: color(g.loserTeamId) }}>{nick(g.loserTeamId)}</b> {pts(g.loserScore)}</span>
                    <span className="ml-mar" style={{ color: "#f04646" }}>+{pts(g.margin)}</span>
                  </div>
                ))}
              </div>
            </Reveal>
            <Reveal i={3}>
              <p className="kicker mb-2 mt-4" style={{ color: "#2fc478" }}>Closest calls</p>
              <div className="marginlist">
                {L.nailbiters.map((g, i) => (
                  <div className="ml-row" key={i}>
                    <span className="ml-wk">Wk{g.week}</span>
                    <span className="ml-teams"><OwnerFace teamId={g.winnerTeamId} nick={nick(g.winnerTeamId)} color={color(g.winnerTeamId)} size={18} /><b style={{ color: color(g.winnerTeamId) }}>{nick(g.winnerTeamId)}</b> {pts(g.winnerScore)} <span className="ml-vs">edged</span> <OwnerFace teamId={g.loserTeamId} nick={nick(g.loserTeamId)} color={color(g.loserTeamId)} size={18} /><b style={{ color: color(g.loserTeamId) }}>{nick(g.loserTeamId)}</b> {pts(g.loserScore)}</span>
                    <span className="ml-mar" style={{ color: "#2fc478" }}>{pts(g.margin)}</span>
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
                <p className="lede" style={{ fontSize: "1rem", display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap" }}>{L.mvp.pos} · {L.mvp.proTeam ?? "FA"} · carried <OwnerFace teamId={L.mvp.teamId} nick={nick(L.mvp.teamId)} color={color(L.mvp.teamId)} size={26} /> <b style={{ color: color(L.mvp.teamId) }}>{nick(L.mvp.teamId)}</b></p>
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
          <Reveal i={2}><p className="lede mt-2">The all-league starting lineups — the top scorer at every slot by started points, then the second team from everyone left.</p></Reveal>
          <Reveal i={3} className="mt-4">
            <div className="lineups2">
              {[
                { label: "1st team all-league", team: L.lineupMvps },
                { label: "2nd team all-league", team: L.lineupMvps2 },
              ].map((col) => (
                <div className="lineup-col" key={col.label}>
                  <p className="lineup-col-head">{col.label}</p>
                  <div className="lineup">
                    {col.team.filter((s) => s.player).map((s, i) => (
                      <div className="lu2-row" key={i}>
                        <span className="lu-owners">
                          {(s.ownerTeamIds.length ? s.ownerTeamIds : [s.player!.teamId]).slice(0, 2).map((tid) => {
                            const a = ownerFace(tid);
                            return a ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img key={tid} className="lu-face" src={a} alt={nick(tid)} title={nick(tid)} style={{ borderColor: color(tid) }} />
                            ) : (
                              <span key={tid} className="lu-face lu-face-txt" title={nick(tid)} style={{ background: color(tid) }}>{nick(tid).slice(0, 2).toUpperCase()}</span>
                            );
                          })}
                        </span>
                        <span className="lu2-name">{s.player!.name}</span>
                        <span className="lu-pts">{pts(s.player!.points)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </Reveal>
        </Scene>

        {/* steal + bust of the draft — one slide */}
        {(L.steal || L.bust) && (
          <Scene wash1="rgba(47,196,120,0.28)" wash2="rgba(24,16,16,0.66)">
            <Reveal i={0}><p className="kicker">Draft day, judged by reality</p></Reveal>
            <Reveal i={1}><h2 className="scene-title mt-1" style={{ fontSize: "clamp(1.5rem,5.5vw,2.6rem)" }}>Steal &amp; bust</h2></Reveal>
            <Reveal i={2} className="stealbust mt-4">
              {L.steal && (
                <div className="sb-col sb-steal">
                  <p className="sb-tag" style={{ color: "#2fc478" }}>Steal of the draft</p>
                  <div className="sb-head">
                    <Headshot playerId={L.steal.playerId} pos={L.steal.pos} name={L.steal.name} size={52} />
                    <span className="sb-name">{L.steal.name}</span>
                  </div>
                  <p className="sb-line">Pick <b>{L.steal.overall}</b> (Rd {L.steal.round}) · <b style={{ color: "#2fc478" }}>{pts(L.steal.startedPoints)}</b> pts in {L.steal.gamesStarted} starts for <OwnerFace teamId={L.steal.teamId} nick={nick(L.steal.teamId)} color={color(L.steal.teamId)} size={22} /> <b style={{ color: color(L.steal.teamId) }}>{nick(L.steal.teamId)}</b>.</p>
                  <p className="sb-sub">Drafted like an afterthought, produced like a first-rounder.</p>
                </div>
              )}
              {L.bust && (
                <div className="sb-col sb-bust">
                  <p className="sb-tag" style={{ color: "#f04646" }}>Bust of the draft</p>
                  <div className="sb-head">
                    <Headshot playerId={L.bust.playerId} pos={L.bust.pos} name={L.bust.name} size={52} />
                    <span className="sb-name">{L.bust.name}</span>
                  </div>
                  <p className="sb-line">Pick <b>{L.bust.overall}</b> (Rd {L.bust.round}) · just <b style={{ color: "#f04646" }}>{pts(L.bust.startedPoints)}</b> startable pts for <OwnerFace teamId={L.bust.teamId} nick={nick(L.bust.teamId)} color={color(L.bust.teamId)} size={22} /> <b style={{ color: color(L.bust.teamId) }}>{nick(L.bust.teamId)}</b>.</p>
                  <p className="sb-sub">{nick(L.bust.teamId)} does not want to talk about it. So naturally, here it is.</p>
                </div>
              )}
            </Reveal>
          </Scene>
        )}

        {/* draft: grade right after the draft vs end of season */}
        <Scene wash1="rgba(66,99,235,0.3)" wash2="rgba(10,20,50,0.6)">
          <Reveal i={0}><p className="kicker">The draft, regraded</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-2" style={{ fontSize: "clamp(1.6rem,6vw,3rem)" }}>Draft day vs reality</h2></Reveal>
          <Reveal i={2}><p className="lede mt-2">The grade each owner got in the post-draft recap — against what the season actually said. The middle column is the swing in grade points (0–100 scale): green if the season vindicated the draft, red if it didn&apos;t.</p></Reveal>
          <Reveal i={3} className="mt-4">
            <div className="gradecompare">
              <div className="gc-head"><span>Owner</span><span>Draft day</span><span>Swing</span><span>Season end</span></div>
              {L.draftGrades.map((g) => (
                <div className="gc-row" key={g.teamId} style={{ ["--tc" as string]: color(g.teamId) }}>
                  <span className="gc-name"><OwnerFace teamId={g.teamId} nick={nick(g.teamId)} color={color(g.teamId)} size={20} />{nick(g.teamId)}</span>
                  <span className={`gc-grade gc-${(g.postGrade ?? "").replace("+", "p").replace("-", "m").toLowerCase() || "na"}`}>{g.postGrade ?? "—"}</span>
                  <span className={`gc-arrow ${g.delta != null && g.delta > 0.5 ? "up" : g.delta != null && g.delta < -0.5 ? "down" : "flat"}`}>
                    {g.delta != null && g.delta > 0.5 ? "▲" : g.delta != null && g.delta < -0.5 ? "▼" : "▬"} {g.delta != null ? `${g.delta > 0 ? "+" : ""}${pts(g.delta)} pts` : ""}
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
            <Reveal i={2}><p className="lede mt-3" style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap", justifyContent: "center" }}>Grabbed in Week {L.bestWaiver.week} by <OwnerFace teamId={L.bestWaiver.teamId} nick={nick(L.bestWaiver.teamId)} color={color(L.bestWaiver.teamId)} size={26} /> <b style={{ color: color(L.bestWaiver.teamId) }}>{nick(L.bestWaiver.teamId)}</b> — then added <b style={{ color: "#6b8cff" }}>{pts(L.bestWaiver.valueAdded)}</b> points to their best lineup. Free money.</p></Reveal>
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
            <Reveal i={2}><p className="lede mt-2" style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap" }}><OwnerFace teamId={L.worstPickup.teamId} nick={nick(L.worstPickup.teamId)} color={color(L.worstPickup.teamId)} size={26} /> <b style={{ color: color(L.worstPickup.teamId) }}>{nick(L.worstPickup.teamId)}</b> dropped <b>{L.worstPickup.dropped.name}</b> ({L.worstPickup.dropped.pos}) to pick up <b>{L.worstPickup.name}</b> ({L.worstPickup.pos}).</p></Reveal>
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
                  <span className="cb-name"><OwnerFace teamId={c.line.teamId} nick={nick(c.line.teamId)} color={color(c.line.teamId)} size={22} />{nick(c.line.teamId)}</span>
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

        {/* decisive moves — the calls that actually swung a game */}
        {L.decisiveMoves.length > 0 && (() => {
          const groups = [
            { kind: "start" as const, label: "Clutch starts", color: "#ffc400" },
            { kind: "pickup" as const, label: "Pickups that won a game", color: "#6b8cff" },
            { kind: "trade" as const, label: "Trades that won a game", color: "#c678dd" },
            { kind: "bench" as const, label: "Bench calls that cost a game", color: "#f04646" },
          ];
          return (
            <Scene wash1="rgba(47,196,120,0.24)" wash2="rgba(16,16,28,0.68)">
              <Reveal i={0}><p className="kicker">The moves that mattered</p></Reveal>
              <Reveal i={1}><h2 className="scene-title mt-1" style={{ fontSize: "clamp(1.5rem,5.5vw,2.6rem)" }}>Decided on the margin</h2></Reveal>
              <Reveal i={2}><p className="lede mt-2">The calls that actually swung a result — a start whose points alone covered the win, or a benched player who would have flipped a loss. Every one of these was bigger than the final margin.</p></Reveal>
              <Reveal i={3} className="mt-4">
                <div className="moves">
                  {groups.map((g) => {
                    const rows = L.decisiveMoves.filter((d) => d.kind === g.kind);
                    if (!rows.length) return null;
                    return (
                      <div className="move-group" key={g.kind}>
                        <p className="move-head" style={{ color: g.color }}>{g.label}</p>
                        {rows.map((d, i) => (
                          <div className="move-row glass" key={i}>
                            <Headshot playerId={d.player.playerId} pos={d.player.pos} name={d.player.name} size={40} />
                            <div className="move-body">
                              <p className="move-name">{d.player.name}</p>
                              <p className="move-sub">
                                <OwnerFace teamId={d.teamId} nick={nick(d.teamId)} color={color(d.teamId)} size={16} /> {nick(d.teamId)} · Wk {d.week} · {d.result === "W" ? `won by ${pts(d.margin)}` : `lost by ${pts(d.margin)}`}
                                {d.over ? ` · sat behind ${d.over.name} (${pts(d.overPoints ?? 0)})` : ` vs ${nick(d.opponentId)}`}
                              </p>
                            </div>
                            <div className="move-pts">
                              <p className="move-big" style={{ color: g.color }}>{d.kind === "bench" ? "+" : ""}{pts(d.points)}</p>
                              <p className="move-fine">{d.kind === "bench" ? "swing" : "pts"}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </Reveal>
            </Scene>
          );
        })()}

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
                  <span className="cb-name"><OwnerFace teamId={d.teamId} nick={nick(d.teamId)} color={color(d.teamId)} size={22} />{nick(d.teamId)}</span>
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
          <Reveal i={2}><p className="lede mt-2">Each team&apos;s weekly scores, scattered on one scale. The steadiest sit at the top — {nick(L.variability[L.variability.length - 1].teamId)} barely moves week to week — and the wild ones fling everywhere down below.</p></Reveal>
          <Reveal i={3} className="mt-4">
            <VarianceChart teams={[...L.variability].reverse().map((v) => ({ teamId: v.teamId, nickname: nick(v.teamId), color: color(v.teamId), weekly: v.weekly, mean: v.mean, std: v.std }))} />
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

        {/* schedule luck — real record vs an all-play (vs-everyone) record */}
        {L.scheduleLuck.length > 0 && (() => {
          const luckiest = L.scheduleLuck[0];
          const unluckiest = L.scheduleLuck[L.scheduleLuck.length - 1];
          const luckMax = Math.max(0.5, ...L.scheduleLuck.map((s) => Math.abs(s.luckWins)));
          return (
            <Scene wash1="rgba(255,196,0,0.26)" wash2="rgba(20,14,34,0.66)">
              <Reveal i={0}><p className="kicker">Schedule luck · all-play vs reality</p></Reveal>
              <Reveal i={1}><h2 className="scene-title mt-1" style={{ fontSize: "clamp(1.5rem,5.5vw,2.6rem)" }}>The luck of the draw</h2></Reveal>
              <Reveal i={2}><p className="lede mt-2">What if everyone played <i>everyone</i> every week? That all-play record strips out who you happened to be scheduled against. Above the line, the schedule did you favours; below it, you got robbed.</p></Reveal>
              <Reveal i={3} className="mt-4">
                <div className="luckboard">
                  {L.scheduleLuck.map((s) => {
                    const up = s.luckWins >= 0;
                    const c = up ? "#2fc478" : "#f04646";
                    return (
                      <div className="luck-row" key={s.teamId} style={{ ["--tc" as string]: color(s.teamId) }}>
                        <span className="luck-name"><OwnerFace teamId={s.teamId} nick={nick(s.teamId)} color={color(s.teamId)} size={22} />{nick(s.teamId)}</span>
                        <span className="luck-rec">{s.actualWins}-{s.actualLosses}{s.actualTies ? `-${s.actualTies}` : ""}</span>
                        <span className="luck-ap">{Math.round(s.allPlayPct * 100)}%<span className="luck-ap-tag"> all-play</span></span>
                        <span className="luck-track"><span className="luck-fill" style={{ width: `${(Math.abs(s.luckWins) / luckMax) * 50}%`, [up ? "left" : "right"]: "50%", background: c }} /></span>
                        <span className="luck-val" style={{ color: c }}>{up ? "+" : "−"}{Math.abs(s.luckWins)}</span>
                      </div>
                    );
                  })}
                </div>
              </Reveal>
              <Reveal i={4} className="glass mt-4 p-4">
                <p className="lede" style={{ fontSize: "1rem" }}>
                  <b style={{ color: color(luckiest.teamId) }}>{nick(luckiest.teamId)}</b> drew the softest slate in the league: a real <b>{luckiest.actualWins}-{luckiest.actualLosses}</b> off just a <b>{Math.round(luckiest.allPlayPct * 100)}%</b> all-play rate — <b>{luckiest.stolenWins}</b> win{luckiest.stolenWins === 1 ? "" : "s"} came in weeks they scored in the bottom half and won anyway. Meanwhile <b style={{ color: color(unluckiest.teamId) }}>{nick(unluckiest.teamId)}</b> went <b>{unluckiest.actualWins}-{unluckiest.actualLosses}</b> despite a <b>{Math.round(unluckiest.allPlayPct * 100)}%</b> all-play rate and <b>{unluckiest.robbedLosses}</b> loss{unluckiest.robbedLosses === 1 ? "" : "es"} while outscoring most of the league.
                </p>
              </Reveal>
            </Scene>
          );
        })()}

        {/* weekly wager — leaderboard (straight to the results) */}
        <Scene wash1="rgba(47,196,120,0.3)" wash2="rgba(8,24,16,0.72)">
          <Reveal i={0}><p className="kicker">The weekly wager · ranked by win rate</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-1" style={{ fontSize: "clamp(1.5rem,5.5vw,2.6rem)" }}>Against the spread</h2></Reveal>
          <Reveal i={2} className="mt-4">
            <div className="betboard">
              <div className="bb-head">
                <span className="bb-rank">#</span>
                <span className="bb-name">Owner</span>
                <span className="bb-rec">Rec</span>
                <span className="bb-pct">Win%</span>
                <span className="bb-clowns" title="Did Not Bet">🤡</span>
                <span className="bb-cash" title="Financial Backer">💸</span>
              </div>
              {bets.owners.map((o, i) => (
                <div className="bb-row" key={o.teamId} style={{ ["--tc" as string]: o.color }}>
                  <span className="bb-rank">{i + 1}</span>
                  <span className="bb-name"><OwnerFace teamId={o.teamId} nick={o.nick} color={o.color} size={20} />{o.nick}</span>
                  <span className="bb-rec">{o.w}-{o.l}{o.p ? `-${o.p}` : ""}</span>
                  <span className="bb-pct">{o.w + o.l > 0 ? `${Math.round(o.pct * 100)}%` : "—"}</span>
                  <span className="bb-clowns">{"🤡".repeat(o.ducked)}</span>
                  <span className="bb-cash">{"💸".repeat(o.backed)}</span>
                </div>
              ))}
            </div>
          </Reveal>
          <Reveal i={3}><p className="muted-fine mt-3">Win rate = wins ÷ (wins + losses); pushes set aside. One 🤡 for every week they Did Not Bet, one 💸 for every week they had to be the Financial Backer — count the columns. Through Week {bets.throughWeek}.</p></Reveal>
        </Scene>

        {/* weekly wager — risk vs reward */}
        {betScatter.length > 0 && (
          <Scene wash1="rgba(47,196,120,0.28)" wash2="rgba(8,20,30,0.72)">
            <Reveal i={0}><p className="kicker">Risk vs. reward</p></Reveal>
            <Reveal i={1}><h2 className="scene-title mt-1" style={{ fontSize: "clamp(1.5rem,5.5vw,2.6rem)" }}>Who&apos;s a sharp, who&apos;s a degenerate</h2></Reveal>
            <Reveal i={2}><p className="lede mt-2">Up the wall is win rate. Across the floor is how long a price they chase. Top-left: cashing chalk. Bottom-right: lighting money on fire with a smile.</p></Reveal>
            <Reveal i={3} className="mt-4"><BetScatter owners={betScatter} xMax={bets.maxDecimal} /></Reveal>
            <Reveal i={4} className="mt-5">
              <p className="kicker mb-2">If everyone staked ${stakePerBet} a bet · season profit</p>
              <div className="riskedlist">
                {profitList.map((r) => {
                  const up = r.profit >= 0;
                  const c = up ? "#2fc478" : "#f04646";
                  return (
                    <div className="rk-row" key={r.teamId} style={{ ["--tc" as string]: r.color }}>
                      <span className="rk-name"><OwnerFace teamId={r.teamId} nick={r.nick} color={r.color} size={20} />{r.nick}</span>
                      <span className="rk-bar"><span style={{ width: `${(Math.abs(r.profit) / profitMax) * 100}%`, background: c }} /></span>
                      <span className="rk-amt" style={{ color: c }}>{up ? "+" : "−"}${Math.abs(Math.round(r.profit))}</span>
                      <span className="rk-bets">{r.bets} bets</span>
                    </div>
                  );
                })}
              </div>
            </Reveal>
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
                  <span className="ba-facewrap">
                    <OwnerFace teamId={x.a!.teamId} nick={x.a!.nick} color={x.a!.color} size={56} />
                    <span className="ba-icon" aria-hidden="true">{x.icon}</span>
                  </span>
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
                  {ownerFace(t.team.id) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={ownerFace(t.team.id)!} alt="" />
                  ) : t.team.iconUrl ? (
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
