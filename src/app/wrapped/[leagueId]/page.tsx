import type { Metadata } from "next";
import { loadWrapped } from "./data";
import { Scenes } from "./scenes";
import {
  Scene, Reveal, Head, Face, MoveRow, BreakRows, WeekDuo, WeekBars, Margins, CloseCalls, TradeRow, TeamGrid,
  PlayerRow, PickHero, LuckHero, RosterTag, onePerTeam, pts, surname, record, dollars, signed, type Owner,
} from "./ui";
import { FaceBars, Headshot, OwnerFace, ProfitLines, RaceLines, RiskPlot } from "./charts";
import { buildBetsRecap } from "@/lib/wrapped/bets/compute";
import { draftBusts, draftSteals, draftVersus, type PlayerSeason } from "@/lib/wrapped/espn/impact";
import type { Pos } from "@/lib/wrapped/espn/types";

export async function generateMetadata({ params }: { params: Promise<{ leagueId: string }> }): Promise<Metadata> {
  const { leagueId } = await params;
  try {
    const { recap } = await loadWrapped(leagueId);
    if (!recap) return { title: "Season Wrapped" };
    return {
      title: `${recap.league.name} · ${recap.league.season} Wrapped`,
      description: `The ${recap.league.season} season of ${recap.league.name}, unwrapped.`,
    };
  } catch {
    return { title: "Season Wrapped" };
  }
}

const GOLD = "rgba(255,196,0,0.28)";
const GREEN = "rgba(47,196,120,0.28)";
const RED = "rgba(240,70,70,0.3)";
const BLUE = "rgba(66,99,235,0.32)";
const ORANGE = "rgba(232,89,12,0.4)";
const NIGHT = "rgba(16,18,40,0.66)";

/** All-league slots, filled by season points. */
const SLOTS: [string, Pos[]][] = [
  ["QB", ["QB"]], ["RB", ["RB"]], ["RB", ["RB"]], ["WR", ["WR"]], ["WR", ["WR"]],
  ["TE", ["TE"]], ["FLEX", ["RB", "WR", "TE"]], ["D/ST", ["DEF"]], ["K", ["K"]],
];

/** "39 below", from the average. */
const fromAverage = (n: number) => `${Math.abs(Math.round(n))} ${n < 0 ? "below" : "above"}`;

/** "Week 5", or "Weeks 5, 8, and 11". */
const weekList = (weeks: number[]) =>
  `${weeks.length === 1 ? "Week" : "Weeks"} ${new Intl.ListFormat("en-US").format(weeks.map(String))}`;

export default async function LeagueWrappedPage({ params }: { params: Promise<{ leagueId: string }> }) {
  const { leagueId } = await params;
  const { recap, impact } = await loadWrapped(leagueId);
  if (!recap || !impact) return <NotReady />;

  const L = recap.league;
  const owner = (id: number): Owner => {
    const t = recap.teamsById[id];
    return { id, nick: t?.nickname ?? "—", team: t?.name ?? "—", color: t?.color ?? "var(--accent)" };
  };
  const face = (id: number) => {
    const o = owner(id);
    return { key: id, teamId: id, nick: o.nick, color: o.color };
  };
  const byRecord = [...recap.teams].sort((a, b) => b.wins - a.wins || b.pointsFor - a.pointsFor);

  const weekLabels = L.weeks.map((w) => `Week ${w}`);
  const race = byRecord.map((t) => {
    const rows = L.standingsByWeek.map((w) => w.rows.find((r) => r.teamId === t.team.id)!);
    return { ...owner(t.team.id), teamId: t.team.id, values: rows.map((r) => r.wins - r.losses), records: rows.map(record) };
  });
  // The ten biggest scores of the season get called out by name.
  const pointRows = (which: "pointsFor" | "pointsAgainst") => {
    const huge = L.scoreboard.flatMap((s) => s[which].map((v) => v ?? 0)).sort((a, b) => b - a)[9];
    return L.scoreboard.map((s) => {
      const t = recap.teams.find((x) => x.team.id === s.team.id)!;
      const values = s[which].map((_, i) => s[which].slice(0, i + 1).reduce((a: number, b) => a + (b ?? 0), 0));
      return {
        ...face(s.team.id), values, title: [`${s.team.name} ${record(t)}`], tip: values.map((v) => Math.round(v).toLocaleString("en-US")),
        marks: s[which].flatMap((v, step) => (v != null && v >= huge ? [{ step, label: `Week ${L.weeks[step]} (${pts(v)})` }] : [])),
      };
    });
  };

  const [mvp, ...runners] = impact.seasons;
  const byPoints = [...impact.seasons, ...impact.specialists].sort((a, b) => b.points - a.points);
  const used = new Set<string>();
  const lineups = [0, 1].map(() =>
    SLOTS.flatMap(([slot, pos]) => {
      const p = byPoints.find((x) => pos.includes(x.pos) && !used.has(x.playerId));
      if (!p) return [];
      used.add(p.playerId);
      return [{ slot, p }];
    }),
  );
  const honors = byRecord
    .map((t) => ({ id: t.team.id, teams: lineups.map((l) => l.map((x) => x.p).filter((p) => p.teamId === t.team.id)) }))
    .sort((a, b) => b.teams.flat().length - a.teams.flat().length || b.teams[0].length - a.teams[0].length);

  const steal = draftSteals(impact.draft)[0];
  const bust = draftBusts(impact.draft)[0];
  const recordOf = (id: number) => record(recap.teams.find((t) => t.team.id === id)!);

  const wire = recap.teams.map((t) => ({ ...t.faab, o: owner(t.team.id) })).sort((a, b) => b.faabSpent - a.faabSpent || b.faabBlocked - a.faabBlocked);
  const spender = wire[0];
  const blocked = [...wire].sort((a, b) => b.faabBlocked - a.faabBlocked)[0];
  const most = {
    spent: spender.faabSpent, blocked: blocked.faabBlocked,
    won: Math.max(...wire.map((w) => w.bidsWon)), tried: Math.max(...wire.map((w) => w.bidsTried)),
  };

  const luckiest = L.scheduleLuck.find((s) => s.luckWins > 0 && s.luckyWins.length > 0);
  const unluckiest = [...L.scheduleLuck].reverse().find((s) => s.luckWins < 0 && s.unluckyLosses.length > 0);

  const isSkill = (pos: Pos) => pos !== "K" && pos !== "DEF";
  const pickups = onePerTeam(impact.playerWins.filter((p) => p.arrival === "pickup" && p.wins > 0 && isSkill(p.pos)), 6);
  const cuts = onePerTeam(impact.dropCosts, 6);
  const coaching = byRecord
    .map((t) => ({ t, lost: impact.winnable.filter((x) => x.teamId === t.team.id).length }))
    .sort((a, b) => b.lost - a.lost || b.t.wins - a.t.wins);
  const bigTrades = impact.trades.filter((t) => t.winnerTeamId != null);

  const bets = buildBetsRecap(recap.teams.map((t) => ({ id: t.team.id, nick: t.team.nickname, color: t.team.color })));
  const bettors = [...bets.owners].sort((a, b) => b.profit - a.profit);
  const risk = bets.owners.filter((o) => o.avgDecimal != null && o.graded >= 3);
  const betAwards = [
    { label: "Sharpest", icon: "🎯", a: bets.sharpest, foot: null },
    { label: "Biggest hit", icon: "💰", a: bets.biggestHit, foot: bets.biggestHit && `hit ${bets.biggestHit.wager} in Week ${bets.biggestHit.week}.` },
    { label: "Riskiest", icon: "🎲", a: bets.riskiest, foot: null },
    { label: "Chalk merchant", icon: "🧱", a: bets.chalkiest, foot: null },
    { label: "Ice cold", icon: "🧊", a: bets.coldest, foot: null },
    { label: "Ass Clown", icon: "🤡", a: bets.assClown, foot: null },
    { label: "Deadbeat", icon: "💸", a: bets.deadbeat, foot: null },
  ].filter((x) => x.a);

  return (
    <>
      <div className="wrap-top"><span className="kicker">{L.name} · {L.season} Wrapped</span></div>

      <Scenes>
        <Scene wash1={ORANGE} wash2="rgba(30,20,60,0.7)" cue>
          <Reveal i={0} className="open">
            <h1>{L.name}</h1>
            <p>{L.season} Wrapped</p>
          </Reveal>
          <Reveal i={2} className="facewall">
            {byRecord.map((t) => <OwnerFace key={t.team.id} teamId={t.team.id} nick={t.team.nickname} color={t.team.color} size={100} />)}
          </Reveal>
        </Scene>

        <Scene wash1={ORANGE} wash2={NIGHT}>
          <Head title="The standings race" sub="Games over or under .500" />
          <Reveal i={1}><RaceLines teams={race} weeks={L.weeks} /></Reveal>
        </Scene>

        <Scene wash1={ORANGE} wash2="rgba(10,40,60,0.6)">
          <Head title="Points scored" />
          <Reveal i={1}><FaceBars mode="total" rows={pointRows("pointsFor")} steps={weekLabels} tipRoom={50} /></Reveal>
        </Scene>

        <Scene wash1={RED} wash2={NIGHT}>
          <Head title="Points against" />
          <Reveal i={1}><FaceBars mode="total" rows={pointRows("pointsAgainst")} steps={weekLabels} tipRoom={50} /></Reveal>
        </Scene>

        <Scene wash1={GOLD} wash2={NIGHT}>
          <Head title="Schedule luck" sub="Each week we compare your score to all 11 other teams. Beat 6 of them and you earned 6/11 of a win. Luck is your real wins minus what you earned." />
          <Reveal i={1}>
            <FaceBars
              mode="split"
              rows={L.scheduleLuck.map((s) => ({
                ...face(s.teamId),
                values: [s.luckWins],
                title: [owner(s.teamId).team],
                detail: `${signed(s.luckWins)} wins. Won ${s.actualWins}, earned ${s.expectedWins}`,
              }))}
            />
          </Reveal>
        </Scene>

        {luckiest && unluckiest && (
          <Scene wash1={GREEN} wash2="rgba(60,16,16,0.6)">
            <Head title="Luckiest and unluckiest" />
            <div className="duo is-even">
              <Reveal i={1}><LuckHero s={luckiest} owner={owner} tone="good" /></Reveal>
              <Reveal i={2}><LuckHero s={unluckiest} owner={owner} tone="bad" /></Reveal>
            </div>
          </Scene>
        )}

        <Scene wash1={GREEN} wash2={NIGHT}>
          <Head title="Luckiest scoring" sub="Hot or cold is one standard deviation above or below a team's own average" />
          <Reveal i={1} className="stack"><BreakRows rows={L.scoringLuck.filter((s) => s.net >= 0)} owner={owner} kind="lucky" /></Reveal>
        </Scene>

        <Scene wash1={RED} wash2={NIGHT}>
          <Head title="Unluckiest scoring" sub="Hot opponents, cold weeks, and injuries that took 10+ points off their best lineup" />
          <Reveal i={1} className="stack"><BreakRows rows={L.scoringLuck.filter((s) => s.net < 0).reverse()} owner={owner} kind="unlucky" /></Reveal>
        </Scene>

        <Scene wash1={RED} wash2={NIGHT}>
          <Head title="Unluckiest weeks" sub="How far they fell below average, plus how far the opponent went above" />
          <Reveal i={1} className="stack">
            {L.unluckyWeeks.slice(0, 5).map((g) => (
              <MoveRow key={`${g.teamId}-${g.week}`} o={owner(g.teamId)} foe={owner(g.opponentId)} value={`−${Math.round(g.swing)}`} unit="points" tone="bad">
                Week {g.week}: <b className={g.result === "W" ? "good" : "bad"}>{g.result === "W" ? "won" : g.result === "L" ? "lost" : "tied"}</b> {Math.round(g.points)} to {Math.round(g.opponentPoints)}<br />
                <b className="miss">{fromAverage(g.vsAverage)}</b> average<br />
                {owner(g.opponentId).nick} {fromAverage(g.foeVsAverage)}
                {g.out.length > 0 && <><br />Hurt: {g.out.slice(0, 2).map((p) => surname(p.name)).join(", ")}</>}
              </MoveRow>
            ))}
          </Reveal>
        </Scene>

        {L.topWeek && L.lowWeek && (
          <Scene wash1={GREEN} wash2="rgba(60,16,16,0.6)">
            <Head title="Best and worst week" />
            <WeekDuo best={L.topWeek} worst={L.lowWeek} bestNext={L.topNext} worstNext={L.lowNext} owner={owner} performances={impact.performances} />
          </Scene>
        )}

        <Scene wash1={RED} wash2={NIGHT}>
          <Margins title="Biggest beatdowns" games={L.blowouts.slice(0, 3)} owner={owner} tone="bad" i={0} />
          <CloseCalls games={L.nailbiters.slice(0, 3)} owner={owner} i={3} />
        </Scene>

        {mvp && (
          <Scene wash1={GOLD} wash2="rgba(40,30,10,0.6)">
            <Head title="League MVP" />
            <Reveal i={1}>
              <div className="mvp">
                <Headshot playerId={mvp.playerId} pos={mvp.pos} name={mvp.name} size={150} />
                <div>
                  <h3>{mvp.name}</h3>
                  <p><b className="good">{pts(mvp.average)}</b> points a game</p>
                  <RosterTag o={owner(mvp.teamId)} size={44} />
                </div>
              </div>
              <WeekBars weekly={mvp.weekly} average={mvp.average} color={owner(mvp.teamId).color} />
            </Reveal>
            <Reveal i={2} className="runners">
              {runners.slice(0, 2).map((p) => (
                <div key={p.playerId}>
                  <Headshot playerId={p.playerId} pos={p.pos} name={p.name} size={84} />
                  <b>{p.name}</b>
                  <span><b className="good">{pts(p.average)}</b> a game</span>
                  <RosterTag o={owner(p.teamId)} />
                </div>
              ))}
            </Reveal>
          </Scene>
        )}

        {lineups.map((team, n) => (
          <Scene key={n} wash1={GOLD} wash2={NIGHT}>
            <Head title={n === 0 ? "All-league first team" : "All-league second team"} />
            <Reveal i={1} className="stack is-tight">
              {team.map(({ slot, p }) => <PlayerRow key={p.playerId} p={p} o={owner(p.teamId)} slot={slot} />)}
            </Reveal>
          </Scene>
        ))}

        <Scene wash1={GOLD} wash2={NIGHT}>
          <Head title="Who owns the all-league teams" sub="Gold ring is first team, silver is second" />
          <Reveal i={1}>
            {honors.map(({ id, teams }) => (
              <div className="al" key={id}>
                <OwnerFace teamId={id} nick={owner(id).nick} color={owner(id).color} size={42} />
                <span className="al-heads">
                  {teams.flatMap((list, n) => list.map((p: PlayerSeason) => (
                    <span key={p.playerId} className={`is-${n + 1}`}><Headshot playerId={p.playerId} pos={p.pos} name={p.name} size={42} /></span>
                  )))}
                </span>
                <b>{teams.flat().length}</b>
              </div>
            ))}
          </Reveal>
        </Scene>

        {steal && bust && (
          <Scene wash1={GREEN} wash2="rgba(60,16,16,0.6)">
            <Head title="Steal and bust" />
            <div className="duo">
              <Reveal i={1}><PickHero pick={steal} o={owner(steal.teamId)} tag="Steal" tone="good" alt={impact.whatIf(steal)} actual={recordOf(steal.teamId)} /></Reveal>
              <Reveal i={2}><PickHero pick={bust} o={owner(bust.teamId)} tag="Bust" tone="bad" alt={impact.whatIf(bust)} actual={recordOf(bust.teamId)} /></Reveal>
            </div>
          </Scene>
        )}

        <Scene wash1={BLUE} wash2={NIGHT}>
          <Head title="Who drafted best" sub="Points their picks scored, compared to the average of the next 3 players picked at that position" />
          <Reveal i={1}>
            <FaceBars
              mode="split"
              rows={recap.teams.map((t) => {
                const v = draftVersus(impact.draft, t.team.id);
                return { ...face(t.team.id), values: [v], title: [t.team.nickname], detail: `${signed(v)} points · ${t.draftTeam.postGrade ?? "—"} on draft day` };
              })}
            />
          </Reveal>
        </Scene>

        {impact.hits.length > 0 && (
          <Scene wash1={GREEN} wash2={NIGHT}>
            <Head title="Best draft picks" sub="Points compared to the average of the next 3 players picked at that position" />
            <Reveal i={1} className="stack">
              {impact.hits.slice(0, 6).map(({ pick, season }) => (
                <MoveRow key={pick.teamId} o={owner(pick.teamId)} player={pick} value={signed(Math.round(pick.versus))} unit="points" tone="good">
                  Took <b className="miss">{pick.name}</b> at {pick.overall} ({Math.round(pick.points)}). Next 3 {pick.pos}s averaged {Math.round(pick.peerPoints)}.
                  {season.wins < recap.teams.find((t) => t.team.id === pick.teamId)!.wins && <> <span className="nb">Without him, <b className="bad">{record(season)}</b>, not {recordOf(pick.teamId)}.</span></>}
                </MoveRow>
              ))}
            </Reveal>
          </Scene>
        )}

        {impact.misses.length > 0 && (
          <Scene wash1={RED} wash2={NIGHT}>
            <Head title="Who they passed up" sub="RBs and WRs in the first 3 rounds, against one who went within the next 12 picks" />
            <Reveal i={1} className="stack">
              {impact.misses.slice(0, 6).map((m) => (
                <MoveRow key={m.pick.teamId} o={owner(m.pick.teamId)} player={m.passed} value={`−${Math.round(m.points)}`} unit="points" tone="bad">
                  Took {m.pick.name} at {m.pick.overall} ({Math.round(m.pick.points)}). <b className="miss">{m.passed.name}</b> went at {m.passed.overall} ({Math.round(m.passed.points)}).
                  {m.season.wins > recap.teams.find((t) => t.team.id === m.pick.teamId)!.wins && <> <span className="nb">Goes <b className="good">{record(m.season)}</b>, not {recordOf(m.pick.teamId)}.</span></>}
                </MoveRow>
              ))}
            </Reveal>
          </Scene>
        )}

        {most.tried > 0 && (
          <Scene wash1={BLUE} wash2={NIGHT}>
            <Head title="Waiver wire money" />
            <div className="duo">
              <Reveal i={1} className="hero">
                <p className="hero-tag good">Most spent</p>
                <Face o={spender.o} player={spender.topBuy ?? undefined} size={136} />
                <p className="hero-name" style={{ color: spender.o.color }}>{spender.o.nick}</p>
                <p className="hero-val good">${spender.faabSpent}</p>
                <p className="hero-line">FAB spent. Won <b>{spender.bidsWon} of {spender.bidsTried}</b> claims.</p>
                {spender.topBuy && <p className="ph-alt">Biggest buy: <b>{spender.topBuy.name}</b> for ${spender.topBuy.bid}.</p>}
              </Reveal>
              <Reveal i={2} className="hero">
                <p className="hero-tag bad">Most blocked</p>
                <Face o={blocked.o} player={blocked.topMiss ?? undefined} size={136} />
                <p className="hero-name" style={{ color: blocked.o.color }}>{blocked.o.nick}</p>
                <p className="hero-val bad">${blocked.faabBlocked}</p>
                <p className="hero-line">FAB in losing bids. Won <b>{blocked.bidsWon} of {blocked.bidsTried}</b> claims.</p>
                {blocked.topMiss && (
                  <p className="ph-alt">
                    Biggest miss: bid ${blocked.topMiss.bid} on <b>{blocked.topMiss.name}</b>. {owner(blocked.topMiss.wonBy).nick} paid ${blocked.topMiss.wonFor}.
                  </p>
                )}
              </Reveal>
            </div>
          </Scene>
        )}

        {most.tried > 0 && (
          <Scene wash1={BLUE} wash2={NIGHT}>
            <Head title="Waiver claims" />
            <Reveal i={1} className="tbl tbl-wire">
              <div className="tbl-row tbl-head">
                <span /><span />
                <span>FAB spent</span><span>FAB blocked</span><span>Claims won</span><span>Claims tried</span>
              </div>
              {wire.map((w) => (
                <div className="tbl-row" key={w.teamId}>
                  <Face o={w.o} size={40} />
                  <b className="tbl-name">{w.o.nick}</b>
                  <span className={w.faabSpent === most.spent ? "is-most" : undefined}>${w.faabSpent}</span>
                  <span className={w.faabBlocked === most.blocked ? "is-most" : undefined}>${w.faabBlocked}</span>
                  <span className={w.bidsWon === most.won ? "is-most" : undefined}>{w.bidsWon}</span>
                  <span className={w.bidsTried === most.tried ? "is-most" : undefined}>{w.bidsTried}</span>
                </div>
              ))}
            </Reveal>
          </Scene>
        )}

        {pickups.length > 0 && (
          <Scene wash1={BLUE} wash2={NIGHT}>
            <Head title="Pickups that won games" />
            <Reveal i={1} className="stack">
              {pickups.map((p) => (
                <MoveRow key={p.teamId} o={owner(p.teamId)} player={p} value={p.wins} unit={p.wins === 1 ? "win" : "wins"} tone="good">
                  {p.name}, {Math.round(p.startedPoints)} points<br />
                  Picked up <b>Week {p.joined}</b> for ${impact.paid(p.teamId, p.playerId)} FAB<br />
                  Won <b className="good">{weekList(p.weeks)}</b>
                </MoveRow>
              ))}
            </Reveal>
          </Scene>
        )}

        {cuts.length > 0 && (
          <Scene wash1={RED} wash2={NIGHT}>
            <Head title="Cuts that cost games" />
            <Reveal i={1} className="stack">
              {cuts.map((d) => (
                <MoveRow key={d.teamId} o={owner(d.teamId)} player={d.dropped} value={d.weeks.length} unit={d.weeks.length === 1 ? "loss" : "losses"} tone="bad">
                  {d.dropped.name}, {Math.round(d.points)} points lost<br />
                  Cut <b>Week {d.week}</b> for {surname(d.added.name)}<br />
                  Lost <b className="bad">{weekList(d.weeks)}</b>
                </MoveRow>
              ))}
            </Reveal>
          </Scene>
        )}

        <Scene wash1={GREEN} wash2="rgba(40,10,20,0.6)">
          <Head title="Losses they had the bench to win" />
          <Reveal i={1} className="tbl tbl-coach">
            <div className="tbl-row tbl-head"><span /><span /><span>Thrown away</span><span>Record</span><span>With best lineup</span></div>
            {coaching.map(({ t, lost }) => (
              <div className="tbl-row" key={t.team.id}>
                <Face o={owner(t.team.id)} size={38} />
                <b className="tbl-name">{t.team.nickname}</b>
                <b className={lost ? "bad" : ""}>{lost}</b>
                <span>{record(t)}</span>
                <b className="good">{record({ wins: t.wins + lost, losses: t.losses - lost, ties: t.ties })}</b>
              </div>
            ))}
          </Reveal>
        </Scene>

        {bigTrades.length > 0 && (
          <Scene wash1="rgba(174,62,201,0.32)" wash2={NIGHT}>
            <Head title="Trades that changed records" />
            <Reveal i={1} className="stack">
              {bigTrades.slice(0, 4).map((t) => <TradeRow key={`${t.trade.week}-${t.winnerTeamId}`} t={t} owner={owner} />)}
            </Reveal>
          </Scene>
        )}

        <Scene wash1={GREEN} wash2="rgba(8,24,16,0.72)">
          <Head title="Ultimate Bumhole Parlay" />
          <Reveal i={1} className="tbl tbl-bets">
            <div className="tbl-row tbl-head">
              <span /><span /><span />
              <span className="slant"><i>Record</i></span>
              <span className="slant is-long"><i>A $10 bet on only your leg each week had a full season profit of...</i></span>
              <span className="slant"><i>Did not bet</i></span>
              <span className="slant"><i>Paid for bet</i></span>
            </div>
            {bettors.map((o, i) => (
              <div className="tbl-row" key={o.teamId}>
                <span className="tbl-rank">{i + 1}</span>
                <Face o={owner(o.teamId)} size={36} />
                <b className="tbl-name">{o.nick}</b>
                <span>{o.w}-{o.l}{o.p ? `-${o.p}` : ""}</span>
                <b className={o.profit < 0 ? "bad" : "good"}>{dollars(o.profit)}</b>
                <span className="emo">{"🤡".repeat(o.ducked)}</span>
                <span className="emo">{"💸".repeat(o.backed)}</span>
              </div>
            ))}
          </Reveal>
        </Scene>

        {risk.length > 0 && (
          <Scene wash1={GREEN} wash2="rgba(8,20,30,0.72)">
            <Head title="Record vs risk" sub="Higher wins more bets. Further right takes longer odds." />
            <Reveal i={1}>
              <RiskPlot owners={risk.map((o) => ({ teamId: o.teamId, nick: o.nick, color: o.color, pct: o.pct, decimal: o.avgDecimal! }))} />
              <p className="risk-axis"><span>Plays it safe</span><span>Chases longshots</span></p>
            </Reveal>
          </Scene>
        )}

        <Scene wash1={GREEN} wash2="rgba(8,20,30,0.72)">
          <Head title="Betting profit by week" sub="Running total on a $10 bet each week" />
          <Reveal i={1}>
            <ProfitLines teams={bettors.map((o) => ({ teamId: o.teamId, nick: o.nick, color: o.color, values: o.running }))} />
          </Reveal>
        </Scene>

        <Scene wash1={GREEN} wash2="rgba(8,24,16,0.72)">
          <Head title="Betting superlatives" />
          <Reveal i={1} className="awards">
            {betAwards.map((x) => (
              <div className="aw" key={x.label}>
                <span className="face">
                  <OwnerFace teamId={x.a!.teamId} nick={x.a!.nick} color={x.a!.color} size={66} />
                  <span className="aw-icon" aria-hidden="true">{x.icon}</span>
                </span>
                <div>
                  <p className="aw-top"><b>{x.label}</b><b className="aw-val">{x.a!.value}</b></p>
                  <p className="aw-foot"><b style={{ color: x.a!.color }}>{x.a!.nick}</b> {x.foot ?? x.a!.detail}</p>
                </div>
              </div>
            ))}
          </Reveal>
        </Scene>

        <Scene wash1={ORANGE} wash2={NIGHT}>
          <Head title="Tap a face" sub="Opens that manager's own Wrapped" />
          <TeamGrid leagueId={leagueId} teams={byRecord.map((t) => ({ ...owner(t.team.id), rec: record(t) }))} />
        </Scene>
      </Scenes>
    </>
  );
}

function NotReady() {
  return (
    <Scenes>
      <Scene wash1={ORANGE} wash2={NIGHT}>
        <Head title="Not unwrapped yet" sub="Check back soon." />
      </Scene>
    </Scenes>
  );
}
