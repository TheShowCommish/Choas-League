import type { Metadata } from "next";
import { loadWrapped } from "./data";
import { Scenes } from "./scenes";
import {
  Scene, Reveal, Head, Face, MoveRow, Hero, WeekDuo, Margins, TradeRow, TeamGrid,
  onePerTeam, pts, wins, record, dollars, type Owner,
} from "./ui";
import { FaceBars, OwnerFace } from "./charts";
import { buildBetsRecap } from "@/lib/wrapped/bets/compute";
import { draftBusts, draftSteals, gamesWonBy } from "@/lib/wrapped/espn/impact";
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

/** All-league slots, filled by games won. */
const SLOTS: [string, Pos[]][] = [
  ["QB", ["QB"]], ["RB", ["RB"]], ["RB", ["RB"]], ["WR", ["WR"]], ["WR", ["WR"]],
  ["TE", ["TE"]], ["FLEX", ["RB", "WR", "TE"]],
];

export default async function LeagueWrappedPage({ params }: { params: Promise<{ leagueId: string }> }) {
  const { leagueId } = await params;
  const { recap, impact } = await loadWrapped(leagueId);
  if (!recap || !impact) return <NotReady />;

  const L = recap.league;
  const owner = (id: number): Owner => {
    const t = recap.teamsById[id];
    return { id, nick: t?.nickname ?? "—", color: t?.color ?? "var(--accent)" };
  };
  const face = (id: number) => {
    const o = owner(id);
    return { key: id, teamId: id, nick: o.nick, color: o.color };
  };
  const byRecord = [...recap.teams].sort((a, b) => b.wins - a.wins || b.pointsFor - a.pointsFor);

  const weekLabels = L.weeks.map((w) => `Week ${w}`);
  const race = byRecord.map((t) => {
    const rows = L.standingsByWeek.map((w) => w.rows.find((r) => r.teamId === t.team.id)!);
    return { ...face(t.team.id), values: rows.map((r) => r.wins - r.losses), title: rows.map((r) => `${t.team.nickname} ${record(r)}`) };
  });
  const pointRows = (which: "pointsFor" | "pointsAgainst") =>
    L.scoreboard.map((s) => {
      const t = recap.teams.find((x) => x.team.id === s.team.id)!;
      const values = s[which].map((_, i) => s[which].slice(0, i + 1).reduce((a: number, b) => a + (b ?? 0), 0));
      return { ...face(s.team.id), values, title: [`${s.team.nickname} ${record(t)}`], tip: values.map((v) => Math.round(v).toLocaleString("en-US")) };
    });

  const stars = impact.playerWins.filter((p) => p.wins > 0);
  const mvp = stars[0];
  const used = new Set<string>();
  const lineups = [0, 1].map(() =>
    SLOTS.flatMap(([slot, pos]) => {
      const p = stars.find((x) => pos.includes(x.pos) && !used.has(x.playerId));
      if (!p) return [];
      used.add(p.playerId);
      return [{ slot, p }];
    }),
  );

  const steal = draftSteals(impact.draft)[0];
  const bust = draftBusts(impact.draft)[0];
  const draftBoard = recap.teams
    .map((t) => ({ t, grade: t.draftTeam.postGrade, won: gamesWonBy(impact, t.team.id, "draft") }))
    .sort((a, b) => b.won - a.won || b.t.wins - a.t.wins);

  const isSkill = (pos: Pos) => pos !== "K" && pos !== "DEF";
  const pickups = onePerTeam(stars.filter((p) => p.arrival === "pickup"), 6);
  const cuts = onePerTeam(impact.dropCosts, 6);
  const heroes = onePerTeam(
    impact.winningCalls
      .filter((c) => c.proj > 0 && isSkill(c.player.pos))
      .sort((a, b) => b.points - b.proj - (a.points - a.proj)),
    6,
  );
  const benched = onePerTeam(
    impact.winnable.filter((x) => x.swap).sort((a, b) => a.margin - b.margin),
    6,
  );
  const coaching = byRecord
    .map((t) => ({ t, lost: impact.winnable.filter((x) => x.teamId === t.team.id).length }))
    .sort((a, b) => b.lost - a.lost || b.t.wins - a.t.wins);
  const bigTrades = impact.trades.filter((t) => t.winnerTeamId != null);

  const bets = buildBetsRecap(recap.teams.map((t) => ({ id: t.team.id, nick: t.team.nickname, color: t.team.color })));
  const bettors = [...bets.owners].sort((a, b) => b.profit - a.profit);
  const risk = bets.owners.filter((o) => o.avgDecimal != null && o.graded >= 3);
  const betAwards = [
    { label: "Sharpest", icon: "🎯", a: bets.sharpest, foot: null },
    { label: "Biggest hit", icon: "💰", a: bets.biggestHit, foot: bets.biggestHit && `hit ${bets.biggestHit.wager} in Week ${bets.biggestHit.week} at ${bets.biggestHit.detail}. A $10 bet paid ${bets.biggestHit.value}.` },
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
          <Reveal i={1}><FaceBars mode="split" rows={race} steps={weekLabels} /></Reveal>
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
          <Head title="Schedule luck" sub="Extra wins from an easy schedule, extra losses from a hard one" />
          <Reveal i={1}>
            <FaceBars
              mode="split"
              rows={L.scheduleLuck.map((s) => ({
                ...face(s.teamId),
                values: [s.luckWins],
                title: [`${owner(s.teamId).nick} ${s.actualWins}-${s.actualLosses}`],
                detail: Math.abs(s.luckWins) < 0.05 ? "Dead even" : `${Math.abs(s.luckWins).toFixed(1)} extra ${s.luckWins > 0 ? "wins" : "losses"}`,
              }))}
            />
          </Reveal>
        </Scene>

        {L.topWeek && L.lowWeek && (
          <Scene wash1={GREEN} wash2="rgba(60,16,16,0.6)">
            <Head title="Best and worst week" />
            <WeekDuo best={L.topWeek} worst={L.lowWeek} owner={owner} />
          </Scene>
        )}

        <Scene wash1={RED} wash2={NIGHT}>
          <Margins title="Biggest beatdowns" games={L.blowouts.slice(0, 3)} owner={owner} tone="bad" i={0} />
          <Margins title="Closest calls" games={L.nailbiters.slice(0, 3)} owner={owner} tone="good" i={3} />
        </Scene>

        {mvp && (
          <Scene wash1={GOLD} wash2="rgba(40,30,10,0.6)">
            <Head title="League MVP" />
            <Reveal i={1}>
              <Hero o={owner(mvp.teamId)} player={mvp} value={wins(mvp.wins)} tone="good" size={200} line={<>that become losses without <b>{mvp.name}</b></>} />
            </Reveal>
            <Reveal i={2} className="stack mt-4">
              {stars.slice(1, 3).map((p) => (
                <MoveRow key={`${p.teamId}-${p.playerId}`} o={owner(p.teamId)} player={p} value={p.wins} unit="wins" tone="good">{p.name}</MoveRow>
              ))}
            </Reveal>
          </Scene>
        )}

        {lineups.map((team, n) => (
          <Scene key={n} wash1={GOLD} wash2={NIGHT}>
            <Head title={n === 0 ? "All-league team" : "All-league second team"} sub="Games each player won" />
            <Reveal i={1} className="stack">
              {team.map(({ slot, p }) => (
                <MoveRow key={p.playerId} o={owner(p.teamId)} player={p} value={p.wins} unit={p.wins === 1 ? "win" : "wins"} tone="good">{slot} · {p.name}</MoveRow>
              ))}
            </Reveal>
          </Scene>
        ))}

        {steal && bust && (
          <Scene wash1={GREEN} wash2="rgba(60,16,16,0.6)">
            <Head title="Steal and bust" sub="Games each pick won" />
            <div className="duo">
              <Reveal i={1}><Hero o={owner(steal.teamId)} player={steal} tag="Steal" tone="good" size={160} value={wins(steal.wins)} line={<><b>{steal.name}</b><br />Pick {steal.overall}</>} /></Reveal>
              <Reveal i={2}><Hero o={owner(bust.teamId)} player={bust} tag="Bust" tone="bad" size={160} value={wins(bust.wins)} line={<><b>{bust.name}</b><br />Pick {bust.overall}</>} /></Reveal>
            </div>
          </Scene>
        )}

        <Scene wash1={BLUE} wash2={NIGHT}>
          <Head title="Who drafted best" />
          <Reveal i={1} className="tbl tbl-draft">
            <div className="tbl-row tbl-head"><span /><span /><span>Draft day grade</span><span>Games won by picks</span></div>
            {draftBoard.map(({ t, grade, won }) => (
              <div className="tbl-row" key={t.team.id}>
                <Face o={owner(t.team.id)} size={38} />
                <b className="tbl-name">{t.team.nickname}</b>
                <span className={`grade g-${(grade ?? "x")[0].toLowerCase()}`}>{grade ?? "—"}</span>
                <b>{won}</b>
              </div>
            ))}
          </Reveal>
        </Scene>

        {pickups.length > 0 && (
          <Scene wash1={BLUE} wash2={NIGHT}>
            <Head title="Pickups that won games" />
            <Reveal i={1} className="stack">
              {pickups.map((p) => (
                <MoveRow key={p.teamId} o={owner(p.teamId)} player={p} value={p.wins} unit={p.wins === 1 ? "win" : "wins"} tone="good">{p.name}</MoveRow>
              ))}
            </Reveal>
          </Scene>
        )}

        {cuts.length > 0 && (
          <Scene wash1={RED} wash2={NIGHT}>
            <Head title="Cuts that cost games" />
            <Reveal i={1} className="stack">
              {cuts.map((d) => (
                <MoveRow key={d.teamId} o={owner(d.teamId)} player={d.dropped} value={d.losses} unit={d.losses === 1 ? "loss" : "losses"} tone="bad">
                  Cut {d.dropped.name} for {d.added.name}
                </MoveRow>
              ))}
            </Reveal>
          </Scene>
        )}

        {heroes.length > 0 && (
          <Scene wash1={GOLD} wash2={NIGHT}>
            <Head title="Starts that stole a win" />
            <Reveal i={1} className="stack">
              {heroes.map((h) => (
                <MoveRow key={h.teamId} o={owner(h.teamId)} player={h.player} value={pts(h.points)} unit="points" tone="good">
                  {h.player.name}, projected {pts(h.proj)}. Won by {pts(h.margin)}.
                </MoveRow>
              ))}
            </Reveal>
          </Scene>
        )}

        {benched.length > 0 && (
          <Scene wash1={RED} wash2={NIGHT}>
            <Head title="Benchings that cost a win" />
            <Reveal i={1} className="stack">
              {benched.map((x) => (
                <MoveRow key={x.teamId} o={owner(x.teamId)} player={x.swap!.bench} value={pts(x.margin)} unit="point loss" tone="bad">
                  Sat {x.swap!.bench.name} ({pts(x.swap!.benchPoints)}) for {x.swap!.started.name} ({pts(x.swap!.startedPoints)})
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
          <Head title="Against the spread" />
          <Reveal i={1} className="tbl tbl-bets">
            <div className="tbl-row tbl-head"><span /><span /><span /><span>Record</span><span>If you bet $10 on your leg every week you&apos;d profit</span><span>Did not bet</span><span>Paid for bet</span></div>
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
            <Head title="Who chases longshots" sub="Average payout if their $10 leg hits" />
            <Reveal i={1}>
              <FaceBars
                mode="total"
                tipRoom={50}
                rows={risk.map((o) => ({
                  ...face(o.teamId),
                  values: [o.avgDecimal! * 10],
                  title: [`${o.nick} ${o.w}-${o.l}${o.p ? `-${o.p}` : ""}`],
                  tip: [`$${(o.avgDecimal! * 10).toFixed(2)}`],
                }))}
              />
            </Reveal>
          </Scene>
        )}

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
          <Head title="Get your own" />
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
