import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { loadWrapped } from "../data";
import { Scenes } from "../scenes";
import { Scene, Reveal, PlayerLine, StatBox, pts } from "../ui";
import { SeasonLine, CountUp } from "../charts";
import { TradeCard } from "../trade-card";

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
  const otherName = (id: number) => recap.teamsById[id]?.name ?? "—";

  return (
    <>
      <div className="wrap-top">
        <Link href={`/wrapped/${leagueId}`} className="kicker" style={{ textDecoration: "none" }}>← {L.name} Wrapped</Link>
        <span className="chip" style={{ background: wash(t.color, 30), borderColor: wash(t.color, 50) }}>{t.abbrev}</span>
      </div>

      <Scenes>
        {/* intro */}
        <Scene wash1={w1} wash2={w2} cue>
          <Reveal i={0}><p className="kicker">{season} Wrapped · {t.manager}</p></Reveal>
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
            {tr.bestWeek && <Reveal i={3}><StatBox label={`Best week · Wk ${tr.bestWeek.week}`} value={pts(tr.bestWeek.points)} foot={tr.bestWeek.starters[0]?.name} /></Reveal>}
            {tr.worstWeek && <Reveal i={4}><StatBox label={`Worst week · Wk ${tr.worstWeek.week}`} value={pts(tr.worstWeek.points)} foot="we don't talk about it" /></Reveal>}
          </div>
        </Scene>

        {/* best week contributors */}
        {tr.bestWeek && (
          <Scene wash1={w1} wash2={w2}>
            <Reveal i={0}><p className="kicker">Peak {t.abbrev} · Week {tr.bestWeek.week}</p></Reveal>
            <Reveal i={1}><p className="mega mt-1" style={{ color: t.color }}>{pts(tr.bestWeek.points)}</p></Reveal>
            <Reveal i={2} className="glass mt-4 p-4">
              <p className="kicker mb-1" style={{ color: "var(--scene-dim)" }}>Who showed up</p>
              {tr.bestWeek.starters.slice(0, 4).map((c) => (
                <div className="mt-2" key={c.playerId}><PlayerLine player={c} sub={c.slot} trailing={pts(c.points)} /></div>
              ))}
            </Reveal>
          </Scene>
        )}

        {/* MVP */}
        {tr.mvp && (
          <Scene wash1={w1} wash2={w2}>
            <Reveal i={0}><p className="kicker">Team MVP</p></Reveal>
            <Reveal i={1}><h2 className="scene-title mt-2">{tr.mvp.name}</h2></Reveal>
            <Reveal i={2}><p className="mega mt-1" style={{ color: t.color }}>{pts(tr.mvp.points)}</p></Reveal>
            <Reveal i={3}><p className="lede mt-1">started points. The one you could actually trust.</p></Reveal>
          </Scene>
        )}

        {/* steal + bust */}
        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0}><p className="kicker">Draft report card</p></Reveal>
          <div className="grid gap-3 sm:grid-cols-2 mt-3">
            {tr.steal ? (
              <Reveal i={1}>
                <div className="glass p-4 h-full">
                  <p className="kicker" style={{ color: "#2fc478" }}>Your steal</p>
                  <p className="font-semibold text-lg mt-1">{tr.steal.name}</p>
                  <p className="lede mt-1" style={{ fontSize: "0.98rem" }}>Pick {tr.steal.overall} · {pts(tr.steal.startedPoints)} started pts in {tr.steal.gamesStarted} starts.</p>
                </div>
              </Reveal>
            ) : <Reveal i={1}><div className="glass p-4 h-full"><p className="lede">No standout steal this year. Safe. Boring. Safe.</p></div></Reveal>}
            {tr.bust ? (
              <Reveal i={2}>
                <div className="glass p-4 h-full">
                  <p className="kicker" style={{ color: "#f04646" }}>Your bust</p>
                  <p className="font-semibold text-lg mt-1">{tr.bust.name}</p>
                  <p className="lede mt-1" style={{ fontSize: "0.98rem" }}>Pick {tr.bust.overall} (Rd {tr.bust.round}) · {pts(tr.bust.startedPoints)} startable pts. Yikes.</p>
                </div>
              </Reveal>
            ) : <Reveal i={2}><div className="glass p-4 h-full"><p className="lede">Somehow, no early-round disaster. Who are you?</p></div></Reveal>}
          </div>
        </Scene>

        {/* waivers */}
        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0}><p className="kicker">Waiver wire · {tr.waiverCount} moves</p></Reveal>
          <div className="grid gap-3 sm:grid-cols-2 mt-3">
            {tr.bestWaiver ? (
              <Reveal i={1}>
                <div className="glass p-4 h-full">
                  <p className="kicker" style={{ color: "#6b8cff" }}>Best pickup</p>
                  <p className="font-semibold text-lg mt-1">{tr.bestWaiver.name}</p>
                  <p className="lede mt-1" style={{ fontSize: "0.98rem" }}>Wk {tr.bestWaiver.week} · +{pts(tr.bestWaiver.valueAdded)} to your lineup.</p>
                </div>
              </Reveal>
            ) : <Reveal i={1}><div className="glass p-4 h-full"><p className="lede">You basically never touched the wire. Bold strategy.</p></div></Reveal>}
            {tr.worstPickup && tr.worstPickup.dropped ? (
              <Reveal i={2}>
                <div className="glass p-4 h-full">
                  <p className="kicker" style={{ color: "#f08c00" }}>The one to take back</p>
                  <p className="font-semibold mt-1">Dropped {tr.worstPickup.dropped.name} ({tr.worstPickup.dropped.pos})</p>
                  <p className="lede mt-1" style={{ fontSize: "0.98rem" }}>for {tr.worstPickup.name} — and lost {pts(tr.worstPickup.regret)} startable points doing it. Position-adjusted, so no excuses.</p>
                </div>
              </Reveal>
            ) : <Reveal i={2}><div className="glass p-4 h-full"><p className="lede">No regrettable drops. Clean wire work.</p></div></Reveal>}
          </div>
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

        {/* roast */}
        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0}><p className="kicker">The verdict</p></Reveal>
          <Reveal i={1}><p className="lede mt-3" style={{ fontSize: "clamp(1.3rem,4vw,2rem)", color: "var(--scene-ink)", lineHeight: 1.3 }}>{tr.roast}</p></Reveal>
        </Scene>

        {/* all teams */}
        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0}><p className="kicker">The rest of the league</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-2">See everyone&apos;s</h2></Reveal>
          <Reveal i={2} className="team-grid mt-5">
            {recap.teams.map((o) => (
              <Link key={o.team.id} href={`/wrapped/${leagueId}/${o.team.id}`} className={`team-card${o.team.id === t.id ? " is-current" : ""}`} style={{ ["--tc" as string]: o.team.color }}>
                <span className="team-card-abbr">{o.team.abbrev}</span>
                <span className="team-card-name">{o.team.name}</span>
                <span className="team-card-mgr">{o.team.manager} · {o.wins}-{o.losses}</span>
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
