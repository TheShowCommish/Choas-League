import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { loadWrapped } from "../data";
import { Scenes } from "../scenes";
import {
  Scene, Reveal, Head, MoveRow, Hero, WeekDuo, TradeRow, TeamGrid,
  pts, wins, losses, record, ordinal, dollars, surname, type Owner,
} from "../ui";
import { FaceBars, Headshot, OwnerFace } from "../charts";
import { buildBetsRecap, type BetStatus } from "@/lib/wrapped/bets/compute";
import { draftBusts, draftSteals, gamesWonBy, type DraftWin } from "@/lib/wrapped/espn/impact";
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
    return { id, nick: x?.nickname ?? "—", color: x?.color ?? "var(--accent)" };
  };
  const me = owner(t.id);
  const mine = <T extends { teamId: number }>(rows: T[]) => rows.filter((r) => r.teamId === t.id);
  const byRecord = [...recap.teams].sort((a, b) => b.wins - a.wins || b.pointsFor - a.pointsFor);

  const bets = buildBetsRecap(recap.teams.map((x) => ({ id: x.team.id, nick: x.team.nickname, color: x.team.color })));
  const myBets = bets.owners.find((o) => o.teamId === t.id);

  // ---- the ledger: every stat with its league rank, 1st always best --------
  const thrown = (x: TeamRecap) => impact.winnable.filter((g) => g.teamId === x.team.id).length;
  const profit = (x: TeamRecap) => bets.owners.find((o) => o.teamId === x.team.id)?.profit ?? 0;
  const luck = (x: TeamRecap) => x.scheduleLuck?.luckWins ?? 0;
  const line = (label: string, get: (x: TeamRecap) => number, show: string, lowIsBest = false) => {
    const v = get(tr);
    const ahead = recap.teams.filter((x) => (lowIsBest ? get(x) < v : get(x) > v)).length;
    return { label, show, rank: ahead + 1 };
  };
  const ledger = [
    { label: "Record", show: record(tr), rank: byRecord.findIndex((x) => x.team.id === t.id) + 1 },
    line("Points for", (x) => x.pointsFor, `${Math.round(tr.pointsFor).toLocaleString("en-US")} points`),
    line("Points against", (x) => x.pointsAgainst, `${Math.round(tr.pointsAgainst).toLocaleString("en-US")} points`, true),
    line("Best week", (x) => x.bestWeek?.points ?? 0, `${pts(tr.bestWeek?.points ?? 0)} points`),
    line("Worst week", (x) => x.worstWeek?.points ?? 0, `${pts(tr.worstWeek?.points ?? 0)} points`),
    line("Won by draft picks", (x) => gamesWonBy(impact, x.team.id, "draft"), wins(gamesWonBy(impact, t.id, "draft"))),
    line("Won by pickups", (x) => gamesWonBy(impact, x.team.id, "pickup"), wins(gamesWonBy(impact, t.id, "pickup"))),
    line("Lost on the bench", thrown, losses(thrown(tr)), true),
    line("Schedule luck", luck, `${Math.abs(luck(tr)).toFixed(1)} extra ${luck(tr) < 0 ? "losses" : "wins"}`),
    line("Betting $10 a week", profit, dollars(profit(tr))),
  ];

  const stars = mine(impact.playerWins).filter((p) => p.wins > 0);
  const pickups = stars.filter((p) => p.arrival === "pickup");
  const cuts = mine(impact.dropCosts);
  const calls = mine(impact.winningCalls)
    .filter((c) => c.proj > 0 && c.player.pos !== "K" && c.player.pos !== "DEF")
    .sort((a, b) => b.points - b.proj - (a.points - a.proj))
    .filter((c, i, all) => all.findIndex((x) => x.week === c.week) === i)
    .slice(0, 5);
  const lost = mine(impact.winnable);
  const trades = impact.trades.filter((x) => x.winnerTeamId != null && x.trade.sides.some((s) => s.teamId === t.id));

  const draft = mine(impact.draft);
  const steals = draftSteals(draft).slice(0, 3);
  const busts = draftBusts(draft).slice(0, 3);
  const grade = tr.draftTeam.postGrade;

  // ---- the verdict, in games -----------------------------------------------
  const l = luck(tr);
  const verdict =
    lost.length >= 3 ? `You had the players to go ${record({ wins: tr.wins + lost.length, losses: tr.losses - lost.length, ties: tr.ties }).replaceAll("-", "\u2060-\u2060")}. You started the wrong ones.`
    : l <= -1 ? `The schedule robbed you. Same scores, average luck, and you're a ${Math.round(tr.wins - l)}-win team.`
    : l >= 1.5 && tr.pointsRank > 3 ? `The schedule loved you. Average luck makes you a ${Math.round(tr.wins - l)}-win team.`
    : tr.wins >= 8 ? "You earned every one of these."
    : tr.wins <= 4 ? "Nobody robbed you. This was all you."
    : "Never bad enough to quit on. Never good enough to scare anyone.";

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
                  title: [`Week ${g.week} · ${o.nick}`],
                  detail: `${g.result === "W" ? "Won" : g.result === "L" ? "Lost" : "Tied"} ${pts(g.pointsFor)}–${pts(g.pointsAgainst)}`,
                };
              })}
            />
          </Reveal>
        </Scene>

        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0} className="ledger-top">
            <OwnerFace teamId={t.id} nick={t.nickname} color={t.color} size={104} />
            <div className="head"><h2>Your ledger</h2><p>League rank, 1st is best</p></div>
          </Reveal>
          <Reveal i={1} className="ledger">
            {ledger.map((r) => (
              <div key={r.label}>
                <span>{r.label}</span>
                <b>{r.show}</b>
                <b className={r.rank <= 3 ? "good" : r.rank >= 10 ? "bad" : ""}>{ordinal(r.rank)}</b>
              </div>
            ))}
          </Reveal>
        </Scene>

        {tr.bestWeek && tr.worstWeek && (
          <Scene wash1={w1} wash2={w2}>
            <Head title="Best and worst week" />
            <WeekDuo best={tr.bestWeek} worst={tr.worstWeek} owner={owner} />
          </Scene>
        )}

        {stars[0] && (
          <Scene wash1={w1} wash2={w2}>
            <Head title="Your MVP" />
            <Reveal i={1}>
              <Hero o={me} player={stars[0]} value={wins(stars[0].wins)} tone="good" size={200} line={<>{stars[0].wins === 1 ? "that becomes a loss" : "that become losses"} without <b>{stars[0].name}</b></>} />
            </Reveal>
            {stars.length > 1 && (
              <Reveal i={2} className="chips">
                {stars.slice(1, 5).map((p) => (
                  <div key={`${p.playerId}-${p.arrival}`}>
                    <Headshot playerId={p.playerId} pos={p.pos} name={p.name} size={46} />
                    <b>{surname(p.name)}</b>
                    <small className="good">{wins(p.wins)}</small>
                  </div>
                ))}
              </Reveal>
            )}
          </Scene>
        )}

        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0} className="ledger-top">
            <OwnerFace teamId={t.id} nick={t.nickname} color={t.color} size={104} />
            <div className="head">
              <h2>Your draft</h2>
              <p>{grade ? `${grade} on draft day. ` : ""}Your picks won you {gamesWonBy(impact, t.id, "draft")} of your {wins(tr.wins)}.</p>
            </div>
          </Reveal>
          <Picks title="Steals" rows={steals} tone="good" none="No steals." i={1} />
          <Picks title="Busts" rows={busts} tone="bad" none="No busts." i={2} />
        </Scene>

        <Scene wash1={w1} wash2={w2}>
          <Head title="Every pick" sub="Games each one won you" />
          <Reveal i={1} className="board">
            {draft.map((d) => (
              <div key={d.overall} className={steals.includes(d) ? "is-good" : busts.includes(d) ? "is-bad" : ""}>
                <small>{d.round}</small>
                <Headshot playerId={d.playerId} pos={d.pos} name={d.name} size={34} />
                <span>{surname(d.name)}</span>
                <b className={d.wins ? "good" : ""}>{d.wins}</b>
              </div>
            ))}
          </Reveal>
        </Scene>

        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0} className="ledger-top">
            <OwnerFace teamId={t.id} nick={t.nickname} color={t.color} size={104} />
            <div className="head">
              <h2>Your waiver wire</h2>
              <p>You spent ${tr.faab.faabSpent} of FAAB. It won you {gamesWonBy(impact, t.id, "pickup")} of your {wins(tr.wins)}.</p>
            </div>
          </Reveal>
          <Reveal i={1} className="list">
            <h3 className="good">Pickups that won a game</h3>
            {pickups.length === 0 && <p>None.</p>}
            {pickups.slice(0, 4).map((p) => (
              <div key={p.playerId}>
                <Headshot playerId={p.playerId} pos={p.pos} name={p.name} size={42} />
                <span>{p.name}</span>
                <b className="good">{wins(p.wins)}</b>
              </div>
            ))}
          </Reveal>
          <Reveal i={2} className="list">
            <h3 className="bad">Cuts that cost a game</h3>
            {cuts.length === 0 && <p>None.</p>}
            {cuts.slice(0, 3).map((d) => (
              <div key={`${d.week}-${d.dropped.playerId}`}>
                <Headshot playerId={d.dropped.playerId} pos={d.dropped.pos} name={d.dropped.name} size={42} />
                <span>{d.dropped.name}<small>for {d.added.name}, Week {d.week}</small></span>
                <b className="bad">{losses(d.losses)}</b>
              </div>
            ))}
          </Reveal>
        </Scene>

        {calls.length > 0 && (
          <Scene wash1={w1} wash2={w2}>
            <Reveal i={0} className="ledger-top">
              <OwnerFace teamId={t.id} nick={t.nickname} color={t.color} size={104} />
              <div className="head"><h2>Starts that won you a game</h2></div>
            </Reveal>
            <Reveal i={1} className="stack">
              {calls.map((c) => (
                <MoveRow key={c.week} o={owner(c.opponentId)} title={c.player.name} value={pts(c.points)} unit="points" tone="good">
                  Beat {owner(c.opponentId).nick} by {pts(c.margin)} in Week {c.week}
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
                <MoveRow key={g.week} o={owner(g.opponentId)} size={60} title={`Week ${g.week} · ${owner(g.opponentId).nick}`} value={pts(g.margin)} unit="point loss" tone="bad">
                  {g.swap
                    ? <>Sat {surname(g.swap.bench.name)} ({pts(g.swap.benchPoints)}) for {surname(g.swap.started.name)} ({pts(g.swap.startedPoints)})</>
                    : "More than one wrong start"}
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
              <div className="head">
                <h2>{myBets.w}-{myBets.l}{myBets.p ? `-${myBets.p}` : ""} betting</h2>
                <p>$10 on every leg: <b className={myBets.profit < 0 ? "bad" : "good"}>{dollars(myBets.profit)}</b></p>
              </div>
            </Reveal>
            <Reveal i={1} className="bets">
              {myBets.log.map((b, i) => (
                <div key={i}>
                  <small>Week {b.week}</small>
                  <span>{b.status === "ducked" ? "Did not bet" : b.status === "backer" ? "Paid for the bet" : b.wager}</span>
                  <b className={BET_RESULT[b.status].tone}>{BET_RESULT[b.status].label}</b>
                </div>
              ))}
            </Reveal>
          </Scene>
        )}

        <Scene wash1={w1} wash2={w2}>
          <Reveal i={0} className="verdict">
            <OwnerFace teamId={t.id} nick={t.nickname} color={t.color} size={240} />
            <p>{verdict}</p>
          </Reveal>
        </Scene>

        <Scene wash1={w1} wash2={w2}>
          <Head title="See everyone's" />
          <TeamGrid leagueId={leagueId} current={t.id} teams={byRecord.map((x) => ({ ...owner(x.team.id), rec: record(x) }))} />
        </Scene>
      </Scenes>
    </>
  );
}

function Picks({ title, rows, tone, none, i }: {
  title: string; rows: DraftWin[]; tone: "good" | "bad"; none: string; i: number;
}) {
  return (
    <Reveal i={i} className="list">
      <h3 className={tone}>{title}</h3>
      {rows.length === 0 && <p>{none}</p>}
      {rows.map((d) => (
        <div key={d.overall}>
          <Headshot playerId={d.playerId} pos={d.pos} name={d.name} size={46} />
          <span>{d.name}<small>Round {d.round}</small></span>
          <b className={tone}>{wins(d.wins)}</b>
        </div>
      ))}
    </Reveal>
  );
}
