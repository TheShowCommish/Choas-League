import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { loadWrapped } from "../data";
import { Scenes } from "../scenes";
import { Scene, Reveal, PlayerLine, StatBox, WeekSpark, pts } from "../ui";
import { SeasonLine, Headshot, CountUp } from "../charts";
import { TradeCard } from "../trade-card";

function wash(color: string, pct: number): string {
  return `color-mix(in srgb, ${color} ${pct}%, transparent)`;
}

/** Map a letter grade (A..F) to the shared grade-pill colour classes. */
function gradeClass(letter: string): string {
  const c = letter[0];
  return c === "A" ? "steal" : c === "B" ? "good" : c === "C" ? "fine" : c === "D" ? "meh" : "bust";
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ leagueId: string; teamId: string }>;
}): Promise<Metadata> {
  const { leagueId, teamId } = await params;
  try {
    const { recap } = await loadWrapped(leagueId);
    const t = recap?.teams.find((x) => String(x.team.id) === teamId);
    if (!recap || !t) return { title: "Season Wrapped" };
    return {
      title: `${t.team.name} · ${recap.league.season} Wrapped`,
      description: `${t.team.name}'s ${recap.league.season} season, unwrapped.`,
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
  const { recap } = await loadWrapped(leagueId);
  if (!recap) notFound();
  const tr = recap.teams.find((x) => String(x.team.id) === teamId);
  if (!tr) notFound();

  const L = recap.league;
  const t = tr.team;
  const season = L.season;
  const w1 = wash(t.color, 46);
  const w2 = wash(t.secondary, 60);
  const series = L.scoreboard.find((s) => s.team.id === t.id)!;
  const nick = (id: number | null | undefined) => (id != null ? recap.teamsById[id]?.nickname ?? "—" : "—");

  // A verdict that always lands on something real.
  const verdictFacts: string[] = [];
  verdictFacts.push(`${tr.wins}-${tr.losses}${tr.ties ? `-${tr.ties}` : ""}, #${tr.pointsRank} of ${L.teamCount} in scoring`);
  verdictFacts.push(`${(tr.management.efficiency * 100).toFixed(0)}% lineup efficiency, ${pts(tr.management.leftOnBench)} left on the bench`);
  if (tr.mvp) verdictFacts.push(`leaned on ${tr.mvp.name} for ${pts(tr.mvp.points)}`);
  if (tr.blunder && tr.blunder.gap > 10) verdictFacts.push(`still hasn't lived down Week ${tr.blunder.week}`);

  return (
    <>
      <div className="wrap-top">
        <Link href={`/wrapped/${leagueId}`} className="kicker" style={{ textDecoration: "none" }}>← {L.name} Wrapped</Link>
        <span className="chip" style={{ background: wash(t.color, 30), borderColor: wash(t.color, 50) }}>{t.nickname}</span>
      </div>

      <Scenes>
        {/* intro */}
        <Scene wash1={w1} wash2={w2} cue>
          <Reveal i={0}><p className="kicker">{season} Wrapped · {t.nickname}</p></Reveal>
          <Reveal i={1}><h1 className="scene-title mt-3">{t.name}</h1></Reveal>
          <Reveal i={2}><p className="mega mt-1" style={{ color: t.color }}>{tr.wins}&ndash;{tr.losses}{tr.ties ? `-${tr.ties}` : ""}</p></Reveal>
          <Reveal i={3}><p className="lede mt-3">{tr.headline}</p></Reveal>
        </Scene>

        {/* season line graphic */}
        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0}><p className="kicker">Your season, week by week</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-2" style={{ fontSize: "clamp(1.5rem,5vw,2.6rem)" }}>Scored vs. survived</h2></Reveal>
          <Reveal i={2}><p className="lede mt-2">Points you put up, points thrown at you, and who won the week — green means a W, red means a loss.</p></Reveal>
          <Reveal i={3} className="mt-5">
            <SeasonLine pointsFor={series.pointsFor} pointsAgainst={series.pointsAgainst} weeks={L.weeks} color={t.color} />
          </Reveal>
        </Scene>

        {/* record + for/against */}
        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0}><p className="kicker">The ledger</p></Reveal>
          <div className="grid grid-cols-2 gap-3 mt-3">
            <Reveal i={1}><StatBox label="Points for" value={<CountUp value={tr.pointsFor} decimals={0} />} foot={`#${tr.pointsRank} in the league`} /></Reveal>
            <Reveal i={2}><StatBox label="Points against" value={<CountUp value={tr.pointsAgainst} decimals={0} />} foot="the schedule's revenge" /></Reveal>
            {tr.bestWeek && <Reveal i={3}><StatBox label={`Best week · Wk ${tr.bestWeek.week}`} value={pts(tr.bestWeek.points)} foot={`vs ${nick(tr.bestWeek.opponentId)}`} /></Reveal>}
            {tr.worstWeek && <Reveal i={4}><StatBox label={`Worst week · Wk ${tr.worstWeek.week}`} value={pts(tr.worstWeek.points)} foot={`vs ${nick(tr.worstWeek.opponentId)}`} /></Reveal>}
          </div>
        </Scene>

        {/* best week contributors */}
        {tr.bestWeek && (
          <Scene wash1={w1} wash2={w2}>
            <Reveal i={0}><p className="kicker">Peak {t.nickname} · Week {tr.bestWeek.week}</p></Reveal>
            <Reveal i={1}><p className="mega mt-1" style={{ color: t.color }}>{pts(tr.bestWeek.points)}</p></Reveal>
            <Reveal i={2}><p className="matchup mt-1">{tr.bestWeek.result === "W" ? "beat" : "lost to"} <b>{nick(tr.bestWeek.opponentId)}</b><span className="matchup-score"> {pts(tr.bestWeek.points)}–{pts(tr.bestWeek.opponentPoints)}</span></p></Reveal>
            <Reveal i={3} className="glass mt-4 p-4">
              <p className="kicker mb-1" style={{ color: "var(--scene-dim)" }}>Who showed up</p>
              {tr.bestWeek.starters.slice(0, 4).map((c) => (
                <div className="mt-2" key={c.playerId}><PlayerLine player={c} face sub={c.slot} trailing={pts(c.points)} /></div>
              ))}
            </Reveal>
            <Reveal i={4} className="mt-4">
              <p className="kicker mb-2" style={{ color: "var(--scene-dim)" }}>Every week: top scorer &amp; team total</p>
              <div className="peakweeks">
                {tr.weeklyPeaks.map((p) => (
                  <div className="pw-row" key={p.week}>
                    <span className="pw-wk">Wk{p.week}</span>
                    <Headshot playerId={p.player.playerId} pos={p.player.pos} name={p.player.name} size={26} />
                    <span className="pw-name">{p.player.name}</span>
                    <span className="pw-pts">{pts(p.points)}</span>
                    <span className="pw-team">team {pts(p.teamPoints)}</span>
                  </div>
                ))}
              </div>
            </Reveal>
          </Scene>
        )}

        {/* MVP + weekly */}
        {tr.mvp && (
          <Scene wash1={w1} wash2={w2}>
            <Reveal i={0}><p className="kicker">Team MVP</p></Reveal>
            <Reveal i={1} className="mvp-head mt-2">
              <Headshot playerId={tr.mvp.playerId} pos={tr.mvp.pos} name={tr.mvp.name} size={80} />
              <div>
                <h2 className="scene-title" style={{ fontSize: "clamp(1.5rem,6vw,2.8rem)" }}>{tr.mvp.name}</h2>
                <p className="lede" style={{ fontSize: "1rem" }}>{tr.mvp.pos} · {tr.mvp.proTeam ?? "FA"}</p>
              </div>
            </Reveal>
            <Reveal i={2}><p className="mega mt-2" style={{ color: t.color, fontSize: "clamp(3rem,16vw,8rem)" }}>{pts(tr.mvp.points)}</p></Reveal>
            <Reveal i={3}><p className="lede mt-1">started points. The one you could actually trust.</p></Reveal>
            <Reveal i={4} className="mt-4">
              <p className="kicker mb-1" style={{ color: "var(--scene-dim)" }}>Week by week <span style={{ textTransform: "none", letterSpacing: 0 }}>(dashed = average)</span></p>
              <WeekSpark weekly={tr.mvp.weekly} weeks={L.weeks} color={t.color} showAvg />
            </Reveal>
          </Scene>
        )}

        {/* draft report card — grade before/after, steals, busts */}
        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0}><p className="kicker">Draft report card</p></Reveal>
          <Reveal i={1} className="draftgrade mt-2">
            <div className="dg-side">
              <p className="muted-fine">Draft day</p>
              <p className="dg-big">{tr.draftTeam.postGrade ?? "—"}</p>
              {tr.draftTeam.postScore != null && <p className="muted-fine">{tr.draftTeam.postScore}/100</p>}
            </div>
            <span className="dg-arrow" style={{ color: t.color }}>→</span>
            <div className="dg-side">
              <p className="muted-fine">Season end</p>
              <p className="dg-big" style={{ color: t.color }}>{tr.draftTeam.endGrade}</p>
              <p className="muted-fine">{tr.draftTeam.endScore}/100</p>
            </div>
          </Reveal>
          <div className="grid gap-3 sm:grid-cols-2 mt-4">
            <Reveal i={2}>
              <div className="glass p-4 h-full">
                <p className="kicker" style={{ color: "#2fc478" }}>Top 3 steals</p>
                {tr.draftTeam.best.map((d) => (
                  <div className="mt-2" key={d.overall}><PlayerLine player={d} face trailing={<span className={`db-grade grade-${d.grade.toLowerCase()}`}>{d.grade}</span>} sub={`pick ${d.overall} · ${pts(d.startedPoints)} pts`} /></div>
                ))}
              </div>
            </Reveal>
            <Reveal i={3}>
              <div className="glass p-4 h-full">
                <p className="kicker" style={{ color: "#f04646" }}>Top 3 busts</p>
                {tr.draftTeam.worst.map((d) => (
                  <div className="mt-2" key={d.overall}><PlayerLine player={d} face trailing={<span className={`db-grade grade-${d.grade.toLowerCase()}`}>{d.grade}</span>} sub={`pick ${d.overall} · ${pts(d.startedPoints)} pts`} /></div>
                ))}
              </div>
            </Reveal>
          </div>
        </Scene>

        {/* full pick-by-pick draft breakdown */}
        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0}><p className="kicker">Every pick, regraded</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-2" style={{ fontSize: "clamp(1.4rem,5vw,2.4rem)" }}>The whole board</h2></Reveal>
          <Reveal i={2}><p className="lede mt-2" style={{ fontSize: "1rem" }}>Each pick, what it scored, the best player still on the board you could have used instead, and how far short you fell.</p></Reveal>
          <Reveal i={3} className="mt-3">
            <div className="pickbreak">
              {tr.draftTeam.picks.map((d) => (
                <div className="pb-row" key={d.overall}>
                  <span className="pb-pick">{d.round}.{String(d.roundPick).padStart(2, "0")}</span>
                  <Headshot playerId={d.playerId} pos={d.pos} name={d.name} size={28} />
                  <span className="pb-name">{d.name}</span>
                  <span className="pb-pts">{pts(d.startedPoints)}</span>
                  <span className="pb-best">
                    {d.bestAvailable ? <>missed <b>{d.bestAvailable.player.name}</b> (−{pts(d.optimalDiff)})</> : <span style={{ color: "#2fc478" }}>best available ✓</span>}
                  </span>
                  <span className={`db-grade grade-${d.grade.toLowerCase()}`}>{d.grade}</span>
                </div>
              ))}
            </div>
          </Reveal>
        </Scene>

        {/* waiver wire — every transaction, graded */}
        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0}><p className="kicker">Waiver wire · {tr.waiverLog.length} transactions</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-2" style={{ fontSize: "clamp(1.4rem,5vw,2.4rem)" }}>The whole wire</h2></Reveal>
          <Reveal i={2}><p className="lede mt-2" style={{ fontSize: "1rem" }}>Every add and drop you made, graded — adds on what they scored for you after, drops on whether they came back to haunt you.</p></Reveal>
          {tr.waiverLog.length === 0 ? (
            <Reveal i={3}><p className="lede mt-4">You never touched the wire. Disciplined, or asleep. We&apos;ll say disciplined.</p></Reveal>
          ) : (
            <Reveal i={3} className="mt-3">
              <div className="wirelog">
                {tr.waiverLog.map((m, i) => (
                  <div className={`wl-row wl-${m.kind}`} key={i}>
                    <span className="wl-wk">Wk{m.week}</span>
                    <span className={`wl-kind wl-k-${m.kind}`}>{m.kind === "add" ? "＋" : "－"}</span>
                    <Headshot playerId={m.playerId} pos={m.pos} name={m.name} size={26} />
                    <span className="wl-name">{m.name}</span>
                    <span className="wl-avg">{m.kind === "add" ? "avg since pickup" : "avg since drop"}: <b>{pts(m.avgSince)}</b></span>
                    <span className={`db-grade grade-${gradeClass(m.grade)}`}>{m.grade}</span>
                  </div>
                ))}
              </div>
            </Reveal>
          )}
        </Scene>

        {/* management */}
        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0}><p className="kicker">Coaching tape</p></Reveal>
          <Reveal i={1}><p className="mega mt-1" style={{ color: t.color }}>{(tr.management.efficiency * 100).toFixed(0)}%</p></Reveal>
          <Reveal i={2}><p className="lede mt-1">lineup efficiency — you captured {(tr.management.efficiency * 100).toFixed(1)}% of your roster&apos;s best possible points.</p></Reveal>
          <div className="grid grid-cols-2 gap-3 mt-4">
            <Reveal i={3}><StatBox label="Left on bench" value={pts(tr.management.leftOnBench)} foot="all season" /></Reveal>
            <Reveal i={4}><StatBox label="Perfect weeks" value={tr.management.perfectWeeks} foot={tr.management.worstWeek ? `worst: Wk ${tr.management.worstWeek.week}, ${pts(tr.management.worstWeek.left)} wasted` : undefined} /></Reveal>
          </div>
          {tr.blunder && (
            <Reveal i={5} className="glass mt-3 p-4">
              <p className="kicker" style={{ color: "#f04646" }}>Worst start/sit · Week {tr.blunder.week}</p>
              <p className="lede mt-1" style={{ fontSize: "1rem" }}>Started <b>{tr.blunder.started.name}</b> ({pts(tr.blunder.started.points)}) over <b>{tr.blunder.benched.name}</b> ({pts(tr.blunder.benched.points)}). A {pts(tr.blunder.gap)}-point faceplant.</p>
            </Reveal>
          )}
          <Reveal i={6} className="mt-4">
            <p className="kicker mb-2" style={{ color: "var(--scene-dim)" }}>Points wasted &amp; best sub, every week</p>
            <div className="coachweeks">
              {tr.weeklyCoaching.map((c) => (
                <div className="cw-row" key={c.week}>
                  <span className="cw-wk">Wk{c.week}</span>
                  <span className="cw-wasted" style={{ color: c.wasted > 15 ? "#f04646" : c.wasted > 5 ? "#f08c00" : "#2fc478" }}>{pts(c.wasted)} wasted</span>
                  <span className="cw-sub">
                    {c.sub ? <>should&apos;ve started <b>{c.sub.in.name}</b> ({pts(c.sub.in.points)}) over {c.sub.out.name} ({pts(c.sub.out.points)}) <span style={{ color: "#2fc478" }}>+{pts(c.sub.gain)}</span></> : <span style={{ color: "#2fc478" }}>perfect lineup ✓</span>}
                  </span>
                </div>
              ))}
            </div>
          </Reveal>
        </Scene>

        {/* trades */}
        {tr.trades.length > 0 ? (
          tr.trades.map((trade, i) => (
            <Scene key={i} wash1={w1} wash2={w2}>
              <Reveal i={0}><p className="kicker">Your trade · Week {trade.week}</p></Reveal>
              <Reveal i={1} className="mt-3"><TradeCard trade={trade} teamsById={recap.teamsById} focusTeamId={t.id} /></Reveal>
            </Scene>
          ))
        ) : (
          <Scene wash1={w1} wash2={w2}>
            <Reveal i={0}><p className="kicker">The trade desk</p></Reveal>
            <Reveal i={1}><h2 className="scene-title mt-2">Zero trades</h2></Reveal>
            <Reveal i={2}><p className="lede mt-2">Never picked up the phone all year. Either disciplined or antisocial. Probably both.</p></Reveal>
          </Scene>
        )}

        {/* verdict — now with receipts */}
        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0}><p className="kicker">The verdict</p></Reveal>
          <Reveal i={1}><p className="lede mt-3" style={{ fontSize: "clamp(1.3rem,4vw,2rem)", color: "var(--scene-ink)", lineHeight: 1.3 }}>{tr.roast}</p></Reveal>
          <Reveal i={2} className="mt-5">
            <ul className="receipts">
              {verdictFacts.map((f, i) => (
                <li key={i} className="receipt"><span style={{ color: t.color }}>›</span> {f}</li>
              ))}
            </ul>
          </Reveal>
        </Scene>

        {/* all teams */}
        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0}><p className="kicker">The rest of the league</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-2">See everyone&apos;s</h2></Reveal>
          <Reveal i={2} className="team-grid mt-5">
            {recap.teams.map((o) => (
              <Link key={o.team.id} href={`/wrapped/${leagueId}/${o.team.id}`} className={`team-card${o.team.id === t.id ? " is-current" : ""}`} style={{ ["--tc" as string]: o.team.color }}>
                <span className="team-card-icon" style={{ ["--tc" as string]: o.team.color }}>
                  {o.team.iconUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={o.team.iconUrl} alt="" />
                  ) : (
                    <span>{o.team.nickname.slice(0, 2).toUpperCase()}</span>
                  )}
                </span>
                <span className="team-card-body">
                  <span className="team-card-abbr">{o.team.nickname}</span>
                  <span className="team-card-name">{o.team.name}</span>
                  <span className="team-card-mgr">{o.wins}-{o.losses}{o.ties ? `-${o.ties}` : ""}</span>
                </span>
              </Link>
            ))}
          </Reveal>
          <Reveal i={3} className="mt-5">
            <Link href={`/wrapped/${leagueId}`} className="chip" style={{ textDecoration: "none" }}>← Back to the league Wrapped</Link>
          </Reveal>
        </Scene>
      </Scenes>
    </>
  );
}
