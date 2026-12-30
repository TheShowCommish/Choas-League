import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { loadWrapped } from "../data";
import { Scenes } from "../scenes";
import {
  Scene, Reveal, Head, MoveRow, WeekDuo, WeekBars, WeekPairs, TradeRow, TeamGrid,
  pts, losses, record, ordinal, dollars, signed, surname, type Owner, without,
} from "../ui";
import { Cartoon } from "../cartoons";
import { FaceBars, Headshot, OwnerFace, ProfitShape } from "../charts";
import { americanLabel, betStat, buildBetsRecap, type BetStatus } from "@/lib/wrapped/bets/compute";
import { draftBusts, draftSteals, draftGrade, draftVersus, type DraftPick, type WhatIf } from "@/lib/wrapped/espn/impact";
import { SEASON_TITLES } from "@/lib/wrapped/espn/notes";
import { ownerAvatar } from "@/lib/wrapped/avatars";
import type { TeamRecap } from "@/lib/wrapped/espn/compute";

const wash = (color: string, pct: number) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

const BET_RESULT: Record<BetStatus, { label: string; tone: string }> = {
  win: { label: "Won", tone: "good" },
  loss: { label: "Lost", tone: "bad" },
  push: { label: "Push", tone: "" },
  ducked: { label: "🤡", tone: "" },
  backer: { label: "💸", tone: "" },
};

export async function generateMetadata({ params }: {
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

export default async function TeamWrappedPage({ params }: {
  params: Promise<{ leagueId: string; teamId: string }>;
}) {
  const { leagueId, teamId } = await params;
  const { recap, impact } = await loadWrapped(leagueId);
  const tr = recap?.teams.find((x) => String(x.team.id) === teamId);
  if (!recap || !impact || !tr) notFound();

  const L = recap.league;
  const t = tr.team;
  const w1 = wash(t.color, 46);
  const w2 = wash(t.secondary, 60);
  const owner = (id: number): Owner => {
    const x = recap.teamsById[id];
    return { id, nick: x?.nickname ?? "—", team: x?.name ?? "—", color: x?.color ?? "var(--accent)" };
  };
  const mine = <T extends { teamId: number }>(rows: T[]) => rows.filter((r) => r.teamId === t.id);
  const byRecord = [...recap.teams].sort((a, b) => b.wins - a.wins || b.pointsFor - a.pointsFor);

  const bets = buildBetsRecap(recap.teams.map((x) => ({ id: x.team.id, nick: x.team.nickname, color: x.team.color })));
  const myBets = bets.owners.find((o) => o.teamId === t.id);

  // ---- the ledger: every stat with its league rank and who leads it -------
  const thrown = (x: TeamRecap) => impact.winnable.filter((g) => g.teamId === x.team.id).length;
  const profit = (x: TeamRecap) => bets.owners.find((o) => o.teamId === x.team.id)?.profit ?? 0;
  const pickedUp = (x: TeamRecap) =>
    impact.playerWins.filter((p) => p.teamId === x.team.id && p.arrival === "pickup").reduce((n, p) => n + p.startedPoints, 0);
  const whole = (n: number) => `${Math.round(n).toLocaleString("en-US")} points`;
  const line = (label: string, get: (x: TeamRecap) => number, show: (n: number, x: TeamRecap) => string, lowIsBest = false) => {
    const order = [...byRecord].sort((a, b) => (lowIsBest ? get(a) - get(b) : get(b) - get(a)));
    const v = get(tr);
    const rank = order.findIndex((x) => get(x) === v) + 1;
    const top = get(tr) === get(order[0]) ? tr : order[0];
    return { label, show: show(v, tr), rank, top: owner(top.team.id), topShow: show(get(top), top) };
  };
  const ledger = [
    line("Record", (x) => -byRecord.indexOf(x), (_, x) => record(x)),
    line("Points scored", (x) => x.pointsFor, whole),
    line("Points against", (x) => x.pointsAgainst, whole, true),
    line("Best week", (x) => x.bestWeek?.points ?? 0, (n) => `${pts(n)} points`),
    line("Worst week", (x) => x.worstWeek?.points ?? 0, (n) => `${pts(n)} points`),
    line("Draft vs next 3 picks", (x) => draftVersus(impact.draft, x.team.id), (n) => `${signed(n)} points`),
    line("From pickups", pickedUp, whole),
    line("Lost on the bench", thrown, losses, true),
    line("Schedule luck", (x) => Math.round((x.scheduleLuck?.luckWins ?? 0) * 10) / 10, (n) => `${signed(n)} wins`),
    line("Betting $10 a week", profit, dollars),
  ];

  const skill = (p: { pos: string }) => p.pos !== "K" && p.pos !== "DEF";
  const stars = mine(impact.playerWins).sort((a, b) => b.startedPoints - a.startedPoints);
  const mvp = stars[0];
  const mvpGames = mvp?.weekly.filter((v) => v != null).length ?? 0;
  const pickups = stars.filter((p) => p.arrival === "pickup" && skill(p));
  const cuts = mine(impact.dropCosts);
  const calls = mine(impact.smartStarts).slice(0, 5);
  const lost = mine(impact.winnable);
  const trades = impact.trades.filter((x) => x.winnerTeamId != null && x.trade.sides.some((s) => s.teamId === t.id));

  const draft = mine(impact.draft);
  const steals = draftSteals(draft).slice(0, 3);
  const busts = draftBusts(draft).slice(0, 3);
  // A draft with neither still has a best and a worst pick to show.
  const even = steals.length === 0 && busts.length === 0;
  const byValue = draft.filter(skill).sort((a, b) => b.versus - a.versus);
  const grade = tr.draftTeam.postGrade;
  const title = SEASON_TITLES[t.id];

  const versus = draftVersus(impact.draft, t.id);
  const endGrade = draftGrade(versus);
  const luck = tr.scheduleLuck;
  const hit = impact.hits.find((h) => h.pick.teamId === t.id);
  const miss = impact.misses.find((m) => m.pick.teamId === t.id);

  return (
    <>
      <div className="wrap-top">
        <Link href={`/wrapped/${leagueId}`} className="kicker" style={{ textDecoration: "none" }}>← {L.name} Wrapped</Link>
      </div>

      <Scenes>
        <Scene wash1={w1} wash2={w2} cue>
          <Reveal i={0} className="intro">
            {ownerAvatar(t.id) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={ownerAvatar(t.id)!} alt={t.nickname} />
            ) : (
              <OwnerFace teamId={t.id} nick={t.nickname} color={t.color} size={240} />
            )}
          </Reveal>
          <Reveal i={1} className="intro">
            <h1>{t.name}</h1>
            <p style={{ color: t.color }}>{record(tr)}</p>
          </Reveal>
        </Scene>

        <Scene wash1={w1} wash2={w2}>
          <Head title="Every game" />
          <Reveal i={1}>
            <FaceBars
              mode="split"
              sort={false}
              rowH={40}
              face={38}
              rows={tr.weekly.filter((g) => g.opponentId != null).map((g) => {
                const o = owner(g.opponentId!);
                return {
                  key: g.week, teamId: o.id, nick: o.nick, color: o.color,
                  values: [g.margin],
                  title: [o.team],
                  detail: `Week ${g.week} · ${g.result === "W" ? "Won" : g.result === "L" ? "Lost" : "Tied"} ${pts(g.pointsFor)}–${pts(g.pointsAgainst)}`,
                };
              })}
            />
          </Reveal>
        </Scene>

        {luck && (
          <Scene wash1={w1} wash2={w2}>
            <Head
              title="Your luck, week by week"
              sub={<>You won {luck.actualWins} and earned {luck.expectedWins}, so your schedule {luck.luckWins === 0 ? "evened out" : <>{luck.luckWins > 0 ? "gave you" : "cost you"} <b className={luck.luckWins > 0 ? "good" : "bad"}>{Math.abs(luck.luckWins)} wins</b></>}. Each week you earn a share of a win for every team your score beats.</>}
            />
            <Reveal i={1}>
              <FaceBars
                mode="split"
                sort={false}
                rowH={38}
                face={36}
                rows={luck.weekly.map((g) => {
                  const o = owner(g.opponentId);
                  return {
                    key: g.week, teamId: o.id, nick: o.nick, color: o.color,
                    values: [g.luck],
                    title: [`Week ${g.week}: ${g.result === "W" ? "Won" : g.result === "L" ? "Lost" : "Tied"}`],
                    detail: `${signed(Math.round(g.luck * 10) / 10)} wins. Beats ${g.beats} of ${g.others}`,
                  };
                })}
              />
            </Reveal>
          </Scene>
        )}

        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0} className="ledger-top">
            <OwnerFace teamId={t.id} nick={t.nickname} color={t.color} size={104} />
            <div className="head"><h2>Your ledger</h2></div>
          </Reveal>
          <Reveal i={1} className="ledger">
            <div className="ledger-head"><span>You</span><span>Rank</span><span>The leader</span></div>
            {ledger.map((r) => (
              <div key={r.label}>
                <span><small>{r.label}</small><b>{r.show}</b></span>
                <span className="ledger-rank">
                  <b className={r.rank <= 3 ? "good" : r.rank >= 10 ? "bad" : ""}>{ordinal(r.rank)}</b> <small style={{ display: "inline" }}>of {recap.teams.length}</small>
                </span>
                <span className="ledger-top1">
                  <OwnerFace teamId={r.top.id} nick={r.top.nick} color={r.top.color} size={36} />
                  <b>{r.topShow}</b>
                </span>
              </div>
            ))}
          </Reveal>
        </Scene>

        {tr.bestWeek && tr.worstWeek && (
          <Scene wash1={w1} wash2={w2}>
            <Head title="Best and worst week" />
            <WeekDuo best={tr.bestWeek} worst={tr.worstWeek} bestNext={tr.bestNext} worstNext={tr.worstNext} owner={owner} performances={impact.performances} solo />
          </Scene>
        )}

        {mvp && (
          <Scene wash1={w1} wash2={w2}>
            <Head title="Your MVP" />
            <Reveal i={1}>
              <div className="mvp">
                <Headshot playerId={mvp.playerId} pos={mvp.pos} name={mvp.name} size={150} />
                <div>
                  <h3>{mvp.name}</h3>
                  <p><b className="good">{pts(mvp.startedPoints)}</b> points for you</p>
                </div>
              </div>
              <WeekBars weekly={mvp.weekly} average={mvp.startedPoints / Math.max(1, mvpGames)} color={t.color} />
            </Reveal>
            <Reveal i={2} className="chips">
              {stars.slice(1, 5).map((p) => (
                <div key={`${p.playerId}-${p.arrival}`}>
                  <Headshot playerId={p.playerId} pos={p.pos} name={p.name} size={62} />
                  <b>{surname(p.name)}</b>
                  <small className="good">{pts(p.startedPoints)} points</small>
                </div>
              ))}
            </Reveal>
          </Scene>
        )}

        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0} className="ledger-top">
            <OwnerFace teamId={t.id} nick={t.nickname} color={t.color} size={104} />
            <div className="grades">
              <div className="head"><h2>Your draft</h2></div>
              {grade && <p className={`g-${grade[0].toLowerCase()}`}><small>Draft day</small><b>{grade}</b></p>}
              <p className={`g-${endGrade[0].toLowerCase()}`}><small>End of season</small><b>{endGrade}</b></p>
            </div>
          </Reveal>
          <Reveal i={0} className="grade-why">
            <b className={versus < 0 ? "bad" : "good"}>{Math.abs(versus)} points {versus < 0 ? "less" : "more"}</b> than the next 3 picked at each position
          </Reveal>
          <Picks title={even ? "Best pick" : "Steals"} rows={even ? byValue.slice(0, 1) : steals} tone="good" i={1} whatIf={impact.whatIf} actual={record(tr)} />
          <Picks title={even ? "Worst pick" : "Busts"} rows={even ? byValue.slice(-1) : busts} tone="bad" i={2} whatIf={impact.whatIf} actual={record(tr)} />
        </Scene>

        {hit && (
          <Scene wash1={w1} wash2="rgba(12,60,36,0.6)">
            <Head title="Your best pick" />
            <div className="duo is-even">
              <Reveal i={1} className="hero">
                <p className="hero-tag good">You took</p>
                <Headshot playerId={hit.pick.playerId} pos={hit.pick.pos} name={hit.pick.name} size={104} />
                <p className="hero-name">{hit.pick.name}</p>
                <p className="hero-line">{hit.pick.pos} · Pick {hit.pick.overall}</p>
                <p className="hero-val good">{Math.round(hit.pick.points)}</p>
                <p className="hero-line">points</p>
              </Reveal>
              <Reveal i={2} className="hero">
                <p className="hero-tag bad">Next 3 {hit.pick.pos}s picked</p>
                <span className="trio">
                  {hit.pick.next.map((n) => <Headshot key={n.playerId} playerId={n.playerId} pos={n.pos} name={n.name} size={58} />)}
                </span>
                <p className="hero-name trio-names">{hit.pick.next.map((n) => surname(n.name)).join(", ")}</p>
                <p className="hero-line">Picks {hit.pick.next.map((n) => n.overall).join(", ")}</p>
                <p className="hero-val bad">{Math.round(hit.pick.peerPoints)}</p>
                <p className="hero-line">points on average{without(hit.pick)}</p>
              </Reveal>
            </div>
            <Reveal i={3}><WeekPairs left={hit.weekly.pick} right={hit.weekly.next} good="left" per="week" /></Reveal>
            {hit.season.wins < tr.wins && (
              <Reveal i={4}>
                <p className="ph-alt miss-end">With {surname(hit.season.next.name)} you go <b className="bad">{record(hit.season)}</b> instead of {record(tr)}.</p>
              </Reveal>
            )}
          </Scene>
        )}

        {miss && (
          <Scene wash1={w1} wash2="rgba(60,16,16,0.6)">
            <Head title="Who you passed up" />
            <div className="duo is-even">
              {([["You took", miss.pick, "bad"], ["Still there", miss.passed, "good"]] as const).map(([tag, p, tone], i) => (
                <Reveal i={i + 1} className="hero" key={tag}>
                  <p className={`hero-tag ${tone}`}>{tag}</p>
                  <Headshot playerId={p.playerId} pos={p.pos} name={p.name} size={104} />
                  <p className="hero-name">{p.name}</p>
                  <p className="hero-line">{p.pos} · Pick {p.overall}</p>
                  <p className={`hero-val ${tone}`}>{Math.round(p.points)}</p>
                  <p className="hero-line">points</p>
                </Reveal>
              ))}
            </div>
            <Reveal i={3}><WeekPairs left={miss.weekly.pick} right={miss.weekly.passed} good="right" /></Reveal>
            {miss.season.wins > tr.wins && (
              <Reveal i={4}>
                <p className="ph-alt miss-end">With {surname(miss.passed.name)} you go <b className="good">{record(miss.season)}</b> instead of {record(tr)}.</p>
              </Reveal>
            )}
          </Scene>
        )}

        <Scene wash1={w1} wash2={w2}>
          <Head title="Every pick" sub="Points compared to the average of the next 3 picked at that position, minus any big outlier" />
          <Reveal i={1} className="board">
            {draft.map((d) => (
              <div key={d.overall} className={steals.includes(d) ? "is-good" : busts.includes(d) ? "is-bad" : ""}>
                <small>{d.round}</small>
                <Headshot playerId={d.playerId} pos={d.pos} name={d.name} size={34} />
                <span>{surname(d.name)}</span>
                <b className={d.versus < 0 ? "bad" : "good"}>{signed(Math.round(d.versus))}</b>
              </div>
            ))}
          </Reveal>
        </Scene>

        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0} className="ledger-top">
            <OwnerFace teamId={t.id} nick={t.nickname} color={t.color} size={104} />
            <div className="head">
              <h2>Your waiver wire</h2>
            </div>
          </Reveal>
          <Reveal i={1} className="faab">
            <div><b>{tr.faab.txns}</b><small>claims won</small></div>
            <div><b>${tr.faab.faabSpent}</b><small>FAB spent</small></div>
            <div><b>${tr.faab.faabBlocked}</b><small>FAB blocked</small></div>
            <div><b>{Math.round(tr.faab.winPct * 100)}%</b><small>of bids won</small></div>
          </Reveal>
          <Reveal i={1} className="list">
            <h3 className="good">Best pickups</h3>
            {pickups.length === 0 && <p>None.</p>}
            {pickups.slice(0, 4).map((p) => (
              <div key={p.playerId}>
                <Headshot playerId={p.playerId} pos={p.pos} name={p.name} size={42} />
                <span>{p.name}<small>${impact.paid(t.id, p.playerId)} FAB</small></span>
                <b className="good">{pts(p.startedPoints)} points</b>
              </div>
            ))}
          </Reveal>
          {cuts.length > 0 && <Reveal i={2} className="list">
            <h3 className="bad">Cuts that cost a game</h3>
            {cuts.slice(0, 3).map((d) => (
              <div key={`${d.week}-${d.dropped.playerId}`}>
                <Headshot playerId={d.dropped.playerId} pos={d.dropped.pos} name={d.dropped.name} size={42} />
                <span>{d.dropped.name}<small>for {d.added.name}, Week {d.week}</small></span>
                <b className="bad">{Math.round(d.points)} points lost</b>
              </div>
            ))}
          </Reveal>}
        </Scene>

        {calls.length > 0 && (
          <Scene wash1={w1} wash2={w2}>
            <Reveal i={0} className="ledger-top">
              <OwnerFace teamId={t.id} nick={t.nickname} color={t.color} size={104} />
              <div className="head"><h2>Calls that won you a game</h2></div>
            </Reveal>
            <Reveal i={1} className="stack">
              {calls.map((c) => (
                <MoveRow key={`${c.week}-${c.started.playerId}`} o={owner(c.opponentId)} title={`Week ${c.week} vs ${owner(c.opponentId).team}`} value={pts(c.margin)} unit="point win" tone="good">
                  Started {c.started.name} ({pts(c.startedPoints)}) over {c.over.name} ({pts(c.overPoints)})
                </MoveRow>
              ))}
            </Reveal>
          </Scene>
        )}

        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0} className="ledger-top">
            <OwnerFace teamId={t.id} nick={t.nickname} color={t.color} size={104} />
            <div className="head">
              <h2>{lost.length ? `${losses(lost.length)} you threw away` : "No game thrown away"}</h2>
              <p>
                {lost.length
                  ? <>You went {record(tr)}. Your best lineup goes <b className="good">{record({ wins: tr.wins + lost.length, losses: tr.losses - lost.length, ties: tr.ties })}</b>.</>
                  : "No lineup you had wins you another game."}
              </p>
            </div>
          </Reveal>
          {lost.length > 0 && (
            <Reveal i={1} className="stack">
              {lost.map((g) => (
                <MoveRow key={g.week} o={owner(g.opponentId)} size={60} title={`Week ${g.week} vs ${owner(g.opponentId).team}`} value={pts(g.margin)} unit="point loss" tone="bad">
                  {g.swaps.map((x) => (
                    <span key={x.bench.playerId} className="mv-line">Sat {surname(x.bench.name)} ({pts(x.benchPoints)}) for {surname(x.started.name)} ({pts(x.startedPoints)})</span>
                  ))}
                </MoveRow>
              ))}
            </Reveal>
          )}
        </Scene>

        {trades.length > 0 && (
          <Scene wash1={w1} wash2={w2}>
            <Head title={trades.length > 1 ? "Your trades" : "Your trade"} />
            <Reveal i={1} className="stack">
              {trades.slice(0, 4).map((x) => <TradeRow key={`${x.trade.week}-${x.winnerTeamId}`} t={x} owner={owner} />)}
            </Reveal>
          </Scene>
        )}

        {myBets && (
          <Scene wash1={w1} wash2={w2}>
            <Reveal i={0} className="ledger-top">
              <OwnerFace teamId={t.id} nick={t.nickname} color={t.color} size={104} />
              <div className="head has-shape">
                <h2>{myBets.w}-{myBets.l}{myBets.p ? `-${myBets.p}` : ""} betting</h2>
                <p>$10 on every leg: <b className={myBets.profit < 0 ? "bad" : "good"}>{dollars(myBets.profit)}</b></p>
                <ProfitShape values={myBets.running} />
              </div>
            </Reveal>
            <Reveal i={1} className="bets">
              {myBets.log.map((b, i) => (
                <div key={i}>
                  <small>Week {b.week}</small>
                  <span>{b.status === "ducked" ? "Did not bet" : b.status === "backer" ? "Paid for the bet" : <>{b.wager}{b.american != null && <small> {americanLabel(b.american)}</small>}</>}</span>
                  <em>{b.status === "ducked" || b.status === "backer" ? "" : betStat(b)}</em>
                  <b className={BET_RESULT[b.status].tone}>{BET_RESULT[b.status].label}</b>
                </div>
              ))}
            </Reveal>
          </Scene>
        )}

        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0} className="verdict">
            <OwnerFace teamId={t.id} nick={t.nickname} color={t.color} size={150} />
            <h2>{title.title}</h2>
          </Reveal>
          <Reveal i={1} className="verdict"><Cartoon teamId={t.id} /></Reveal>
          <Reveal i={2} className="verdict"><p>{title.why}</p></Reveal>
        </Scene>

        <Scene wash1={w1} wash2={w2}>
          <Head title="See everyone's" />
          <TeamGrid leagueId={leagueId} current={t.id} teams={byRecord.map((x) => ({ ...owner(x.team.id), rec: record(x) }))} />
          <Reveal i={2}><Link href={`/wrapped/${leagueId}/animations`} className="toons-link">Watch all {byRecord.length} animations <i aria-hidden="true">›</i></Link></Reveal>
        </Scene>
      </Scenes>
    </>
  );
}

function Picks({ title, rows, tone, i, whatIf, actual }: {
  title: string; rows: DraftPick[]; tone: "good" | "bad"; i: number;
  whatIf: (d: DraftPick) => WhatIf | null; actual: string;
}) {
  if (rows.length === 0) return null;
  const alt = whatIf(rows[0]);
  return (
    <Reveal i={i} className="list">
      <h3 className={tone}>{title}</h3>
      {rows.map((d) => (
        <div key={d.overall}>
          <Headshot playerId={d.playerId} pos={d.pos} name={d.name} size={44} />
          <span>
            {d.name}{" "}
            <small className="is-inline"><b>{Math.round(d.points)} points</b> Pick {d.overall}</small>
            <small>Next {d.next.length} {d.pos}s: {d.next.map((n) => `${surname(n.name)} ${Math.round(n.points)}`).join(", ")}{d.skipped && `, averaged${without(d)}`}</small>
          </span>
          <b className={tone}>{signed(Math.round(d.versus))}</b>
        </div>
      ))}
      {alt && (
        <p className="ph-alt">
          If you took the next {rows[0].pos}, {alt.next.name}, over {surname(rows[0].name)}, you {record(alt) === actual ? "still go" : "go"} <b>{record(alt)}</b>.
        </p>
      )}
    </Reveal>
  );
}
