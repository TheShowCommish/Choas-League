import Link from "next/link";
import type { ScoringLuck, MarginGame, PlayerRef, ScheduleLuck, WeekPerf } from "@/lib/wrapped/espn/compute";
import type { DraftPick, Performance, PlayerSeason, TradeImpact, WhatIf } from "@/lib/wrapped/espn/impact";
import { Headshot, OwnerFace } from "./charts";

/**
 * The pieces every scene is built from. They render on the server; scenes.tsx
 * adds the scroll and reveal around them.
 *
 * House rules: the manager's face is the biggest thing on the screen, numbers
 * carry a unit, and a scene fits one phone screen without scrolling.
 */

export interface Owner {
  id: number;
  /** For what the person did. */
  nick: string;
  /** For what the team did, or whose roster a player is on. */
  team: string;
  color: string;
}

export const wins = (n: number) => `${n} win${n === 1 ? "" : "s"}`;
export const losses = (n: number) => `${n} loss${n === 1 ? "" : "es"}`;
export const record = (r: { wins: number; losses: number; ties: number }) =>
  `${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ""}`;
export const ordinal = (n: number) =>
  `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
export const dollars = (n: number) => `${n < 0 ? "−" : "+"}$${Math.abs(Math.round(n))}`;

export const signed = (n: number) => `${n < 0 ? "−" : n > 0 ? "+" : ""}${Math.abs(n).toLocaleString("en-US")}`;

/** One decimal, trimmed. */
export function pts(n: number): string {
  return (Math.round(n * 10) / 10).toLocaleString("en-US", { maximumFractionDigits: 1 });
}

/** The surname without its suffix ("James Cook III" is Cook); a defense keeps its name. */
export function surname(name: string) {
  if (/D\/ST$/.test(name)) return name.replace(/ D\/ST$/, "");
  return name.replace(/\s+(Jr\.?|Sr\.?|II|III|IV|V)$/, "").split(/\s+/).slice(1).join(" ") || name;
}

/** Keep the first row for each manager, so one team can't fill a list. */
export function onePerTeam<T extends { teamId: number }>(rows: T[], n: number): T[] {
  const seen = new Set<number>();
  return rows.filter((r) => !seen.has(r.teamId) && seen.add(r.teamId)).slice(0, n);
}

export function Scene({ wash1, wash2, children, cue = false }: {
  wash1?: string; wash2?: string; children: React.ReactNode; cue?: boolean;
}) {
  const style = {
    ...(wash1 ? { ["--wash-1" as string]: wash1 } : {}),
    ...(wash2 ? { ["--wash-2" as string]: wash2 } : {}),
  } as React.CSSProperties;
  return (
    <section className="scene" style={style}>
      <div className="scene-body">{children}</div>
      {cue && (
        <span className="scroll-cue" aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 5v14M19 12l-7 7-7-7" />
          </svg>
        </span>
      )}
    </section>
  );
}

/** A child that slides up as the scene arrives; `i` staggers the order. */
export function Reveal({ i = 0, className, children }: { i?: number; className?: string; children: React.ReactNode }) {
  return (
    <div data-reveal="" className={className} style={{ ["--i" as string]: i } as React.CSSProperties}>
      {children}
    </div>
  );
}

export function Head({ title, sub }: { title: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <Reveal i={0} className="head">
      <h2>{title}</h2>
      {sub && <p>{sub}</p>}
    </Reveal>
  );
}

/** The manager, with the player they rode tucked in the corner. */
export function Face({ o, size, player }: { o: Owner; size: number; player?: PlayerRef }) {
  return (
    <span className="face">
      <OwnerFace teamId={o.id} nick={o.nick} color={o.color} size={size} />
      {player && (
        <span className="face-player">
          <Headshot playerId={player.playerId} pos={player.pos} name={player.name} size={Math.round(size * 0.44)} />
        </span>
      )}
    </span>
  );
}

/** Managers' scoring luck: the breaks that set them apart. */
export function BreakRows({ rows, owner, kind }: { rows: ScoringLuck[]; owner: (id: number) => Owner; kind: "lucky" | "unlucky" }) {
  const games = (weeks: number[]) => `${weeks.length} game${weeks.length === 1 ? "" : "s"}`;
  return (
    <>
      {rows.map((s) => {
        const names = s.missed.slice(0, 2).map((p) => surname(p.name)).join(", ");
        const lines: [string, string, string?][] = kind === "lucky"
          ? [["Opponent cold", games(s.foeCold)], ["Hot themselves", games(s.hot)]]
          : [["Opponent hot", games(s.foeHot)], ["Hurt", games(s.hurt), names], ["Cold while healthy", games(s.cold)]];
        const other = kind === "lucky" ? s.foeHot.length + s.hurt.length + s.cold.length : s.foeCold.length + s.hot.length;
        return (
          <MoveRow key={s.teamId} o={owner(s.teamId)} value={signed(s.net)} unit={Math.abs(s.net) === 1 ? "break" : "breaks"} tone={s.net > 0 ? "good" : s.net < 0 ? "bad" : undefined}>
            {lines.filter(([, n]) => !n.startsWith("0")).map(([label, n, who]) => (
              <span key={label} className="mv-line">{label}: <b className={kind === "lucky" ? "good" : "bad"}>{n}</b>{who && ` (${who})`}</span>
            ))}
            <span className="mv-line">{kind === "lucky" ? "Bad" : "Good"} breaks: <b className={kind === "lucky" ? "bad" : "good"}>{other}</b></span>
          </MoveRow>
        );
      })}
    </>
  );
}

/** One manager, one decision, what it did to their record. */
export function MoveRow({ o, player, foe, title, children, value, unit, tone, size = 68 }: {
  o: Owner; player?: PlayerRef; foe?: Owner; title?: string; children: React.ReactNode;
  value?: React.ReactNode; unit?: string; tone?: "good" | "bad"; size?: number;
}) {
  return (
    <div className="mv">
      {foe ? <Versus a={o} b={foe} size={size} /> : <Face o={o} player={player} size={size} />}
      <div className="mv-body">
        <b style={title ? undefined : { color: o.color }}>{title ?? o.nick}</b>
        <span>{children}</span>
      </div>
      {value != null && (
        <div className={`mv-val ${tone ?? ""}`}>
          <b>{value}</b>
          {unit && <small>{unit}</small>}
        </div>
      )}
    </div>
  );
}

/** A manager and a player, with one giant number. */
export function Hero({ o, player, tag, value, line, tone, size = 168 }: {
  o: Owner; player?: PlayerRef; tag?: string; value: React.ReactNode; line: React.ReactNode;
  tone?: "good" | "bad"; size?: number;
}) {
  return (
    <div className="hero">
      {tag && <p className={`hero-tag ${tone ?? ""}`}>{tag}</p>}
      <Face o={o} player={player} size={size} />
      <p className="hero-name" style={{ color: o.color }}>{o.nick}</p>
      <p className={`hero-val ${tone ?? ""}`}>{value}</p>
      <p className="hero-line">{line}</p>
    </div>
  );
}

/** The team that played big, the one it played tucked in behind. */
function Versus({ a, b, size }: { a: Owner; b: Owner | null; size: number }) {
  return (
    <span className="face vs">
      <OwnerFace teamId={a.id} nick={a.nick} color={a.color} size={size} />
      {b && <OwnerFace teamId={b.id} nick={b.nick} color={b.color} size={Math.round(size * 0.56)} className="vs-opp" />}
    </span>
  );
}

/** Best and worst single weeks, side by side, with who made them that way. */
export function WeekDuo({ best, worst, bestNext, worstNext, owner, performances, solo = false }: {
  best: WeekPerf; worst: WeekPerf; bestNext: WeekPerf[]; worstNext: WeekPerf[]; owner: (id: number) => Owner;
  performances: (teamId: number, week: number, kind: "best" | "worst") => Performance[];
  /** On a manager's own page: only the opponent is pictured. */
  solo?: boolean;
}) {
  return (
    <div className="duo">
      {([["best", best, bestNext, "good"], ["worst", worst, worstNext, "bad"]] as const).map(([kind, w, next, tone], i) => {
        const opp = w.opponentId != null ? owner(w.opponentId) : null;
        return (
          <Reveal i={i + 1} key={kind} className="wk">
            <p className={`wk-tag ${tone}`}>{kind === "best" ? "Best" : "Worst"}: Week {w.week}</p>
            {solo && opp ? <Face o={opp} size={96} /> : <Versus a={owner(w.teamId)} b={opp} size={96} />}
            <p className={`hero-val ${tone}`}>{pts(w.points)}</p>
            {!solo && <p className="wk-line"><b>{owner(w.teamId).team}</b></p>}
            <p className="wk-line is-game">{w.result === "W" ? "beat" : "lost to"} {opp?.team}, {pts(w.opponentPoints)}</p>
            <div className="perf">
              <h3>{kind === "best" ? "Top performances" : "Biggest letdowns"}</h3>
              {performances(w.teamId, w.week, kind).map((p) => (
                <div key={p.playerId}>
                  <Headshot playerId={p.playerId} pos={p.pos} name={p.name} size={38} />
                  <span>{surname(p.name)}{kind === "worst" && <small>projected {pts(p.proj)}</small>}</span>
                  <b className={tone}>{pts(p.points)}</b>
                </div>
              ))}
            </div>
            <div className="wk-next">
              {next.map((n, k) => {
                const foe = n.opponentId != null ? owner(n.opponentId) : null;
                return (
                  <div key={`${n.teamId}-${n.week}`}>
                    <Face o={solo && foe ? foe : owner(n.teamId)} size={40} />
                    <span>
                      <b>{ordinal(k + 2)}: <b className={tone}>{pts(n.points)}</b></b>
                      {!solo && <small className="wk-who">{owner(n.teamId).nick}</small>}
                      <small>Week {n.week} vs {foe?.nick}</small>
                    </span>
                  </div>
                );
              })}
            </div>
          </Reveal>
        );
      })}
    </div>
  );
}

/** Points a week as bars, with the average drawn across them. */
export function WeekBars({ weekly, average, color }: { weekly: (number | null)[]; average: number; color: string }) {
  const max = Math.max(...weekly.map((v) => v ?? 0), 1);
  return (
    <div className="wb">
      <p className="wb-key">{pts(average)} a game</p>
      <div className="wb-plot">
        <span className="wb-avg" style={{ bottom: `${(average / max) * 100}%` }} />
        {weekly.map((v, i) => (
          <span key={i} className="wb-bar" style={{ height: `${(Math.max(0, v ?? 0) / max) * 100}%`, background: color }}>
            <b>{v == null ? "" : Math.round(v)}</b>
          </span>
        ))}
      </div>
      <div className="wb-weeks">{weekly.map((v, i) => <small key={i}>{v == null ? "–" : i + 1}</small>)}</div>
    </div>
  );
}

/** Points a week for two sides, next to each other. `good` colors the one that won out. */
export function WeekPairs({ left, right, good, per = "game" }: {
  left: (number | null)[]; right: (number | null)[]; good: "left" | "right";
  /** Average over games played, or over every week. */
  per?: "game" | "week";
}) {
  const max = Math.max(...left.map((v) => v ?? 0), ...right.map((v) => v ?? 0), 1);
  const average = (xs: (number | null)[]) => {
    const played = xs.filter((x) => x != null);
    return played.reduce((n, x) => n + x, 0) / Math.max(1, per === "week" ? xs.length : played.length);
  };
  const sides = [[good === "left" ? "is-good" : "is-bad", left], [good === "left" ? "is-bad" : "is-good", right]] as const;
  return (
    <div className="wb wb-pairs">
      <div className="wb-keys">{sides.map(([tone, xs]) => <p key={tone} className={`wb-key ${tone}`}>{pts(average(xs))} a {per}</p>)}</div>
      <div className="wb-plot">
        {sides.map(([tone, xs]) => <span key={tone} className={`wb-avg ${tone}`} style={{ bottom: `${(average(xs) / max) * 100}%` }} />)}
        {left.map((_, i) => (
          <div key={i} className="wb-pair">
            {sides.map(([tone, xs]) => (
              <span key={tone} className={`wb-bar ${tone}`} style={{ height: `${(Math.max(0, xs[i] ?? 0) / max) * 100}%` }}>
                <b>{xs[i] == null ? "–" : Math.round(xs[i])}</b>
              </span>
            ))}
          </div>
        ))}
      </div>
      <div className="wb-weeks">{left.map((_, i) => <small key={i}>{i + 1}</small>)}</div>
      <p className="wb-axis">Points by week</p>
    </div>
  );
}

/** Whose roster a player is on: a small face and the team name. */
export function RosterTag({ o, size = 30 }: { o: Owner; size?: number }) {
  return (
    <span className="rtag">
      <OwnerFace teamId={o.id} nick={o.nick} color={o.color} size={size} />
      <span>{o.team}</span>
    </span>
  );
}

/** A player first, his team second: one all-league spot. */
export function PlayerRow({ p, o, slot }: { p: PlayerSeason; o: Owner; slot: string }) {
  return (
    <div className="pr">
      <b className="pr-slot">{slot}</b>
      <Headshot playerId={p.playerId} pos={p.pos} name={p.name} size={54} />
      <div>
        <b>{p.name}</b>
        <RosterTag o={o} />
      </div>
      <p><b>{pts(p.average)}</b><small>a game</small></p>
    </div>
  );
}

/** A pick against its position and spot, and the season with the next man up. */
export function PickHero({ pick, o, tag, tone, alt, actual }: {
  pick: DraftPick; o: Owner; tag: string; tone: "good" | "bad"; alt: WhatIf | null; actual: string;
}) {
  return (
    <div className="hero">
      <p className={`hero-tag ${tone}`}>{tag}</p>
      <Face o={o} player={pick} size={136} />
      <p className="hero-name" style={{ color: o.color }}>{o.nick}</p>
      <p className="ph-name">{pick.name}</p>
      <p className="hero-line"><b>{Math.round(pick.points)} points</b> Pick {pick.overall}</p>
      <p className={`hero-val ${tone}`}>{signed(Math.round(pick.versus))}</p>
      <div className="ph-alt ph-next">
        <p>Next {pick.next.length} {pick.pos}s picked:</p>
        {pick.next.map((n) => (
          <p key={n.playerId}><b>{n.name}</b>Pick {n.overall} · {Math.round(n.points)} points</p>
        ))}
      </div>
      {alt && (
        <p className="ph-if">
          With {surname(alt.next.name)}, {record(alt) === actual ? <>{o.nick} is still <b>{actual}</b>.</> : <>{o.nick} goes <b>{record(alt)}</b> instead of {actual}.</>}
        </p>
      )}
    </div>
  );
}

/** The manager the schedule helped or hurt most, and the games that did it. */
export function LuckHero({ s, owner, tone }: { s: ScheduleLuck; owner: (id: number) => Owner; tone: "good" | "bad" }) {
  const o = owner(s.teamId);
  const games = (tone === "good" ? s.luckyWins : s.unluckyLosses).slice(0, 3);
  return (
    <div className="hero">
      <p className={`hero-tag ${tone}`}>{tone === "good" ? "Luckiest" : "Unluckiest"}</p>
      <OwnerFace teamId={o.id} nick={o.nick} color={o.color} size={112} />
      <p className="hero-name" style={{ color: o.color }}>{o.nick}</p>
      <p className={`hero-val ${tone}`}>{signed(s.luckWins)}</p>
      <p className="hero-line">wins</p>
      <p className="hero-line lk-sum">Won <b>{s.actualWins}</b>, earned <b>{s.expectedWins}</b></p>
      {games.map((g) => (
        <p className="ph-alt lk-game" key={g.week}>
          <b>Week {g.week}: {pts(g.points)} points</b>
          {tone === "good"
            ? <>{g.others - g.beats} of {g.others} teams scored more. {owner(g.opponentId).nick} had {pts(g.opponentPoints)}.</>
            : <>Beats {g.beats} of {g.others} teams. {owner(g.opponentId).nick} had {pts(g.opponentPoints)}.</>}
        </p>
      ))}
    </div>
  );
}

/** Close games as a scoreboard: both scores, and the sliver between them. */
export function CloseCalls({ games, owner, i }: { games: MarginGame[]; owner: (id: number) => Owner; i: number }) {
  return (
    <div className="margins">
      <Head title="Closest calls" />
      {games.map((g, n) => {
        const w = owner(g.winnerTeamId), l = owner(g.loserTeamId);
        return (
          <Reveal i={i + n + 1} key={`${g.week}-${g.winnerTeamId}`} className="cc">
            <OwnerFace teamId={w.id} nick={w.nick} color={w.color} size={70} />
            <p className="cc-side"><b>{pts(g.winnerScore)}</b><small>{w.team}</small>{(g.weeks?.length ?? 0) > 1 && <small>in {g.weeks!.length} weeks</small>}</p>
            <p className="cc-gap"><small>{g.round ?? `Week ${g.week}`}</small><b>{pts(g.margin)}</b><small>{pts(g.margin) === "1" ? "point" : "points"}</small></p>
            <p className="cc-side is-l"><b>{pts(g.loserScore)}</b><small>{l.team}</small></p>
            <OwnerFace teamId={l.id} nick={l.nick} color={l.color} size={50} className="is-loser" />
          </Reveal>
        );
      })}
    </div>
  );
}

/** Three games as bars: the winner big, the bar the margin, the loser small. */
export function Margins({ title, games, owner, tone, i }: {
  title: string; games: MarginGame[]; owner: (id: number) => Owner; tone: "good" | "bad"; i: number;
}) {
  const max = Math.max(...games.map((g) => g.margin));
  return (
    <div className="margins">
      <Head title={title} />
      {games.map((g, n) => {
        const w = owner(g.winnerTeamId), l = owner(g.loserTeamId);
        return (
          <Reveal i={i + n + 1} key={`${g.week}-${g.winnerTeamId}`} className="mg">
            <OwnerFace teamId={w.id} nick={w.nick} color={w.color} size={74} />
            <div className="mg-body">
              <p><b style={{ color: w.color }}>{w.team}</b> beat {l.team}</p>
              <div className="mg-track">
                <span className={`mg-bar ${tone}`} style={{ ["--w" as string]: g.margin / max }} />
                <b>{pts(g.margin)} points</b>
              </div>
              <small>Week {g.week} · {pts(g.winnerScore)}–{pts(g.loserScore)}</small>
            </div>
            <OwnerFace teamId={l.id} nick={l.nick} color={l.color} size={46} className="is-loser" />
          </Reveal>
        );
      })}
    </div>
  );
}

/** A trade in one row: the winner's face over the loser's, and the games it moved. */
export function TradeRow({ t, owner }: { t: TradeImpact; owner: (id: number) => Owner }) {
  const win = owner(t.winnerTeamId!), lose = owner(t.loserTeamId!);
  const got = (id: number) => {
    const s = t.trade.sides.find((x) => x.teamId === id)!;
    const names = s.received.map((p) => p.name);
    if (s.faabReceived) names.push(s.faabAmount ? `$${s.faabAmount} FAB` : "FAB");
    return names.join(", ") || "nothing";
  };
  const swing = (id: number) => {
    const n = t.winSwing[id];
    if (n === 0) return "No change";
    return n > 0 ? `+${wins(n)}` : `+${losses(-n)}`;
  };
  // The games it decided. One game gets the whole story.
  const why = (id: number) => {
    const f = t.flips[id];
    if (f.length === 0) return null;
    if (f.length > 1) return `Changed Weeks ${f.map((x) => x.week).join(" and ")}`;
    const said = (m: number) => `${m > 0 ? "won" : "lost"} by ${pts(Math.abs(m))}`;
    return `Week ${f[0].week}: ${said(f[0].margin)}. Without the trade, ${said(f[0].without)}.`;
  };
  const tone = (id: number) => (t.winSwing[id] > 0 ? "good" : t.winSwing[id] < 0 ? "bad" : "");
  return (
    <div className="tr">
      <span className="tr-faces">
        <OwnerFace teamId={lose.id} nick={lose.nick} color={lose.color} size={56} className="tr-lose is-loser" />
        <OwnerFace teamId={win.id} nick={win.nick} color={win.color} size={96} className="tr-win" />
      </span>
      <div className="tr-body">
        <p className="tr-top"><b style={{ color: win.color }}>{win.nick}</b><b className={tone(win.id)}>{swing(win.id)}</b></p>
        <p className="tr-got">Got {got(win.id)}{why(win.id) && <em>{why(win.id)}</em>}</p>
        <p className="tr-top tr-sub"><b>{lose.nick}</b><b className={tone(lose.id)}>{swing(lose.id)}</b></p>
        <p className="tr-got">Got {got(lose.id)}{why(lose.id) && <em>{why(lose.id)}</em>}</p>
      </div>
    </div>
  );
}

/** Every manager, tappable. */
export function TeamGrid({ leagueId, teams, current }: {
  leagueId: string; teams: (Owner & { rec: string })[]; current?: number;
}) {
  return (
    <Reveal i={1} className="tgrid">
      {teams.map((t) => (
        <Link key={t.id} href={`/wrapped/${leagueId}/${t.id}`} className={t.id === current ? "is-current" : ""}>
          <OwnerFace teamId={t.id} nick={t.nick} color={t.color} size={86} />
          <b>{t.nick}</b>
          <small>{t.rec} <i aria-hidden="true">›</i></small>
        </Link>
      ))}
    </Reveal>
  );
}
