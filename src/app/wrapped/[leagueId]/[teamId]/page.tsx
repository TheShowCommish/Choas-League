import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { loadWrapped } from "../data";
import { Scenes } from "../scenes";
import { Scene, Reveal, PlayerLine, StatBox, WeekSpark, pts, OwnerFace } from "../ui";
import { SeasonLine, PeakBars, Headshot, CountUp } from "../charts";
import { TradeCard } from "../trade-card";
import { buildBetsRecap, type BetRecord } from "@/lib/wrapped/bets/compute";
import { ownerAvatar, ownerFace } from "@/lib/wrapped/avatars";

/** Escalating mockery for every week an owner ducked the weekly bet. */
function duckRoast(n: number): string {
  if (n <= 0) return "";
  if (n === 1) return "One week you simply couldn't be bothered. The whole group chat noticed. We put it in your Wrapped.";
  if (n === 2) return "Twice. Not a fluke — a pattern. The Ass Clown nose is practically yours now.";
  if (n === 3) return "Three no-shows. At this point the weekly bet is optional and you've opted all the way out. Honk honk.";
  return `${n} separate weeks you ghosted the bet. That's not forgetfulness, that's a lifestyle. A deadbeat hall-of-famer.`;
}

/** A short, affectionate label for a bet result. */
function betResult(b: BetRecord): { label: string; cls: string } {
  if (b.status === "win") return { label: "WON", cls: "won" };
  if (b.status === "loss") return { label: "LOST", cls: "lost" };
  if (b.status === "push") return { label: "PUSH", cls: "push" };
  if (b.status === "ducked") return { label: "DID NOT BET", cls: "duck" };
  return { label: "FINANCIER", cls: "backer" };
}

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

/** Short name for tight rows: the surname without its suffix ("James Cook III"
 * is Cook), and a defense keeps its whole name. */
function surname(name: string) {
  if (/D\/ST$/.test(name)) return name;
  return name.replace(/\s+(Jr\.?|Sr\.?|II|III|IV|V)$/, "").split(/\s+/).slice(-1)[0];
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

  const bets = buildBetsRecap(recap.teams.map((x) => ({ id: x.team.id, nick: x.team.nickname, color: x.team.color })));
  const myBets = bets.owners.find((o) => o.teamId === t.id) ?? null;
  const ord = (n: number) => `${n}${["th", "st", "nd", "rd"][n % 100 >= 11 && n % 100 <= 13 ? 0 : Math.min(n % 10, 4)] ?? "th"}`;

  // Optimal-lineup record: who you'd be if you always started your best players.
  const myOpt = L.optimalStandings.find((o) => o.teamId === t.id) ?? null;

  // Top / bottom pickups by what they averaged after you added them.
  const waiverAdds = tr.waiverLog.filter((m) => m.kind === "add");
  const addsByVal = [...waiverAdds].sort((a, b) => b.avgSince - a.avgSince || b.gamesSince - a.gamesSince);
  const topAdds = addsByVal.slice(0, 10);
  const bottomAdds = addsByVal.length > 10 ? addsByVal.slice(-10).reverse() : [];

  // A verdict that always lands on something real.
  const verdictFacts: string[] = [];
  verdictFacts.push(`${tr.wins}-${tr.losses}${tr.ties ? `-${tr.ties}` : ""}, #${tr.pointsRank} of ${L.teamCount} in scoring`);
  verdictFacts.push(`${(tr.management.efficiency * 100).toFixed(0)}% lineup efficiency, ${pts(tr.management.leftOnBench)} left on the bench`);
  if (tr.scheduleLuck) {
    const s = tr.scheduleLuck;
    const ap = Math.round(s.allPlayPct * 100);
    if (s.luckWins >= 1) verdictFacts.push(`schedule did them favours — ${s.actualWins}-${s.actualLosses} off a ${ap}% all-play rate, ${s.stolenWins} win${s.stolenWins === 1 ? "" : "s"} stolen in weeks they scored low`);
    else if (s.luckWins <= -1) verdictFacts.push(`robbed by the schedule — a ${ap}% all-play rate but only ${s.actualWins}-${s.actualLosses}, ${s.robbedLosses} loss${s.robbedLosses === 1 ? "" : "es"} while outscoring most of the league`);
    else verdictFacts.push(`${ap}% all-play rate — the record is roughly what they earned`);
  }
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
          {ownerAvatar(t.id) && (
            <Reveal i={1} className="owner-hero mt-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="owner-hero-img" src={ownerAvatar(t.id)!} alt={t.nickname} style={{ ["--tc" as string]: t.color }} />
            </Reveal>
          )}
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
              <p className="kicker mb-2" style={{ color: "var(--scene-dim)" }}>Every week · bar = team total, filled = top scorer</p>
              <PeakBars color={t.color} data={tr.weeklyPeaks.map((p) => ({ week: p.week, total: p.teamPoints, topName: p.player.name, topPoints: p.points }))} />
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
          <Reveal i={2}><p className="lede mt-2" style={{ fontSize: "1rem" }}>Every pick, what it scored, and the verdict — plus the better player on the board nearby when you whiffed.</p></Reveal>
          <Reveal i={3} className="mt-3">
            <div className="board">
              {tr.draftTeam.picks.map((d) => (
                <div className="board-row" key={d.overall}>
                  <span className="br-pick">{d.round}.{String(d.roundPick).padStart(2, "0")}</span>
                  <Headshot playerId={d.playerId} pos={d.pos} name={d.name} size={30} />
                  <div className="br-body">
                    <div className="br-top">
                      <span className="br-name">{d.name}</span>
                      <span className={`pill-pos pos-${d.pos.toLowerCase()} br-pos`}>{d.pos}</span>
                      <span className="br-pts">{pts(d.startedPoints)} pts</span>
                      <span className={`db-grade grade-${d.grade.toLowerCase()}`}>{d.grade}</span>
                    </div>
                    <p className="br-note">
                      {d.verdict}
                      {d.bestAvailable && <span className="br-miss"> Could&apos;ve had {d.bestAvailable.player.name} ({pts(d.bestAvailable.seasonPoints)}) — {pts(d.optimalDiff)} more.</span>}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </Reveal>
        </Scene>

        {/* waiver wire — FAAB ledger + best/worst pickups */}
        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0}><p className="kicker">Waiver wire · the FAAB book</p></Reveal>
          <Reveal i={1}><h2 className="scene-title mt-2" style={{ fontSize: "clamp(1.4rem,5vw,2.4rem)" }}>The whole wire</h2></Reveal>
          <Reveal i={2} className="mt-3">
            <div className="grid grid-cols-2 gap-3">
              <StatBox label="Claims won" value={tr.faab.txns} foot={`${tr.waiverLog.length} total moves`} />
              <StatBox label="FAAB spent" value={`$${tr.faab.faabSpent}`} foot="on winning claims" />
              <StatBox label="FAAB blocked" value={`$${tr.faab.faabBlocked}`} foot="bid but got outbid" />
              <StatBox label="Bids won" value={`${Math.round(tr.faab.winPct * 100)}%`} foot={`${tr.faab.bidsWon} of ${tr.faab.bidsContested} contested`} />
            </div>
          </Reveal>
          {topAdds.length === 0 ? (
            <Reveal i={3}><p className="lede mt-4">You never touched the wire. Disciplined, or asleep. We&apos;ll say disciplined.</p></Reveal>
          ) : (
            <Reveal i={3} className="mt-4">
              <div className="wirelog-cols">
                <div className="wirecol">
                  <p className="kicker mb-2" style={{ color: "#2fc478" }}>Best pickups</p>
                  <div className="wirelog">
                    {topAdds.map((m, i) => (
                      <div className="wl-row wl-add" key={i}>
                        <span className="wl-wk">Wk{m.week}</span>
                        <Headshot playerId={m.playerId} pos={m.pos} name={m.name} size={22} />
                        <span className="wl-name">{m.name}</span>
                        <span className="wl-avg">{pts(m.avgSince)}/gm</span>
                        <span className={`db-grade grade-${gradeClass(m.grade)}`}>{m.grade}</span>
                      </div>
                    ))}
                  </div>
                </div>
                {bottomAdds.length > 0 && (
                  <div className="wirecol">
                    <p className="kicker mb-2" style={{ color: "#f04646" }}>Worst pickups</p>
                    <div className="wirelog">
                      {bottomAdds.map((m, i) => (
                        <div className="wl-row wl-add" key={i}>
                          <span className="wl-wk">Wk{m.week}</span>
                          <Headshot playerId={m.playerId} pos={m.pos} name={m.name} size={22} />
                          <span className="wl-name">{m.name}</span>
                          <span className="wl-avg">{pts(m.avgSince)}/gm</span>
                          <span className={`db-grade grade-${gradeClass(m.grade)}`}>{m.grade}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </Reveal>
          )}
        </Scene>

        {/* management */}
        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0}><p className="kicker">Coaching tape</p></Reveal>
          <Reveal i={1}><p className="mega mt-1" style={{ color: t.color }}>{(tr.management.efficiency * 100).toFixed(0)}%</p></Reveal>
          <Reveal i={2}><p className="lede mt-1">lineup efficiency — you captured {(tr.management.efficiency * 100).toFixed(1)}% of your roster&apos;s best possible points.</p></Reveal>
          {myOpt && (
            <Reveal i={2} className="glass optrec mt-3 p-4">
              <p className="kicker" style={{ color: "var(--scene-dim)" }}>If everyone always started their best</p>
              <p className="lede mt-1" style={{ fontSize: "1.05rem" }}>
                Replay the season with every team at its optimal lineup and you finish <b style={{ color: t.color }}>{myOpt.wins}&ndash;{myOpt.losses}</b> instead of your real {myOpt.actualWins}&ndash;{myOpt.actualLosses} — a swing of <b style={{ color: myOpt.deltaWins > 0 ? "#2fc478" : myOpt.deltaWins < 0 ? "#f04646" : "var(--scene-dim)" }}>{myOpt.deltaWins > 0 ? "+" : ""}{myOpt.deltaWins} win{Math.abs(myOpt.deltaWins) === 1 ? "" : "s"}</b>.
              </p>
            </Reveal>
          )}
          <Reveal i={2} className="glass mt-3 p-4">
            <p className="kicker" style={{ color: "var(--scene-dim)" }}>If you&apos;d managed perfectly</p>
            <p className="lede mt-1" style={{ fontSize: "1rem" }}>Starting your optimal lineup every week, you&apos;d have scored <b style={{ color: t.color }}>{pts(tr.management.optimalTotal)}</b> instead of {pts(tr.management.startedTotal)} — a <b>{pts(tr.management.leftOnBench)}</b>-point ceiling left on the bench. That&apos;s the team a perfect manager fields.</p>
          </Reveal>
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
            <div className="coachweeks-cols">
              {[0, 1].map((ci) => {
                const half = Math.ceil(tr.weeklyCoaching.length / 2);
                const col = tr.weeklyCoaching.slice(ci * half, ci * half + half);
                return (
                  <div className="coachweeks" key={ci}>
                    {col.map((c) => (
                      <div className="cw-row" key={c.week}>
                        <span className="cw-wk">Wk{c.week}</span>
                        <span className="cw-wasted" style={{ color: c.wasted > 15 ? "#f04646" : c.wasted > 5 ? "#f08c00" : "#2fc478" }}>{pts(c.wasted)}</span>
                        <span className="cw-sub">
                          {c.sub ? <><b>{surname(c.sub.in.name)}</b> &gt; {surname(c.sub.out.name)} <span style={{ color: "#2fc478" }}>+{pts(c.sub.gain)}</span></> : <span style={{ color: "#2fc478" }}>perfect ✓</span>}
                        </span>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </Reveal>
        </Scene>

        {/* the weekly wager — this owner's book */}
        {myBets && (
          <Scene wash1={w1} wash2={w2}>
            <Reveal i={0}><p className="kicker">The weekly wager</p></Reveal>
            <Reveal i={1}><p className="mega mt-1" style={{ color: t.color, display: "flex", alignItems: "center", gap: "0.7rem", flexWrap: "wrap" }}><OwnerFace teamId={t.id} nick={t.nickname} color={t.color} size={64} />{myBets.w}-{myBets.l}{myBets.p ? `-${myBets.p}` : ""}</p></Reveal>
            <Reveal i={2}><p className="lede mt-1">
              {myBets.w + myBets.l > 0 ? `${Math.round(myBets.pct * 100)}% against the book` : "no graded bets yet"} — <b>{ord(myBets.rankPct)}</b> of {bets.ownerCount} by record, <b>{ord(myBets.rankRisk)}</b> riskiest{myBets.avgDecimal ? ` (${myBets.avgDecimal.toFixed(2)}× avg payout)` : ""}.
            </p></Reveal>
            {myBets.ducked > 0 && (
              <Reveal i={3} className="glass duck-warn mt-3 p-4">
                <p className="lede" style={{ fontSize: "1.02rem" }}>🤡 You <b style={{ color: "#f04646" }}>Did Not Bet {myBets.ducked}×</b>. {duckRoast(myBets.ducked)}</p>
              </Reveal>
            )}
            <Reveal i={4} className="mt-3">
              <div className="betlog-cols">
                {[0, 1].map((ci) => {
                  const half = Math.ceil(myBets.log.length / 2);
                  const col = myBets.log.slice(ci * half, ci * half + half);
                  return (
                    <div className="betlog" key={ci}>
                      {col.map((b, i) => {
                        const r = betResult(b);
                        return (
                          <div className={`bl-row bl-${r.cls}`} key={i} title={b.details || undefined}>
                            <span className="bl-wk">Wk{b.week}</span>
                            <span className={`bl-res bl-res-${r.cls}`}>{r.label}</span>
                            <span className="bl-body">
                              <span className="bl-wager">{b.wager}</span>
                              {b.details && <span className="bl-det">{b.details}</span>}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </Reveal>
          </Scene>
        )}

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

        {/* the moves that actually swung this team's games */}
        {tr.decisiveMoves.length > 0 && (
          <Scene wash1={w1} wash2={w2}>
            <Reveal i={0}><p className="kicker">The moves that mattered</p></Reveal>
            <Reveal i={1}><h2 className="scene-title mt-2" style={{ fontSize: "clamp(1.4rem,5vw,2.4rem)" }}>Calls that swung your games</h2></Reveal>
            <Reveal i={2}><p className="lede mt-2">Every one of these was bigger than the final margin — start it and you win, leave it on the bench and you lose.</p></Reveal>
            <Reveal i={3} className="mt-4">
              <div className="moves">
                {tr.decisiveMoves.map((d, i) => {
                  const meta = d.kind === "bench" ? { label: "BENCH", c: "#f04646" }
                    : d.kind === "pickup" ? { label: "PICKUP", c: "#6b8cff" }
                    : d.kind === "trade" ? { label: "TRADE", c: "#c678dd" }
                    : { label: "START", c: "#ffc400" };
                  return (
                    <div className="move-row glass" key={i}>
                      <Headshot playerId={d.player.playerId} pos={d.player.pos} name={d.player.name} size={40} />
                      <div className="move-body">
                        <p className="move-name">{d.player.name} <span className="move-badge" style={{ color: meta.c, borderColor: meta.c }}>{meta.label}</span></p>
                        <p className="move-sub">Wk {d.week} · {d.result === "W" ? `won by ${pts(d.margin)}` : `lost by ${pts(d.margin)}`} vs {nick(d.opponentId)}{d.over ? ` · sat behind ${d.over.name} (${pts(d.overPoints ?? 0)})` : ""}</p>
                      </div>
                      <div className="move-pts">
                        <p className="move-big" style={{ color: meta.c }}>{d.kind === "bench" ? "+" : ""}{pts(d.points)}</p>
                        <p className="move-fine">{d.kind === "bench" ? "swing" : "pts"}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Reveal>
          </Scene>
        )}

        {/* verdict — now with receipts */}
        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0}><p className="kicker">The verdict</p></Reveal>
          {ownerFace(t.id) && (
            <Reveal i={1} className="mt-3"><OwnerFace teamId={t.id} nick={t.nickname} color={t.color} size={104} className="verdict-face" /></Reveal>
          )}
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
                  {ownerFace(o.team.id) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={ownerFace(o.team.id)!} alt="" />
                  ) : o.team.iconUrl ? (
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
