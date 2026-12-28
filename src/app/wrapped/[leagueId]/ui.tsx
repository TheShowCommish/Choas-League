import Link from "next/link";
import type { MarginGame, PlayerRef, WeekPerf } from "@/lib/wrapped/espn/compute";
import type { TradeImpact } from "@/lib/wrapped/espn/impact";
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
  nick: string;
  color: string;
}

export const wins = (n: number) => `${n} win${n === 1 ? "" : "s"}`;
export const losses = (n: number) => `${n} loss${n === 1 ? "" : "es"}`;
export const record = (r: { wins: number; losses: number; ties: number }) =>
  `${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ""}`;
export const ordinal = (n: number) =>
  `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
export const dollars = (n: number) => `${n < 0 ? "−" : "+"}$${Math.abs(Math.round(n))}`;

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

/** One manager, one decision, what it did to their record. */
export function MoveRow({ o, player, title, children, value, unit, tone, size = 68 }: {
  o: Owner; player?: PlayerRef; title?: string; children: React.ReactNode;
  value?: React.ReactNode; unit?: string; tone?: "good" | "bad"; size?: number;
}) {
  return (
    <div className="mv">
      <Face o={o} player={player} size={size} />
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

/** Best and worst single weeks, side by side. */
export function WeekDuo({ best, worst, owner }: { best: WeekPerf; worst: WeekPerf; owner: (id: number) => Owner }) {
  return (
    <div className="duo">
      {([["Best", best, "good"], ["Worst", worst, "bad"]] as const).map(([tag, w, tone], i) => (
        <Reveal i={i + 1} key={tag}>
          <Hero
            o={owner(w.teamId)}
            tag={`${tag} · Week ${w.week}`}
            tone={tone}
            size={160}
            value={pts(w.points)}
            line={
              <>
                points
                <br />
                {w.result === "W" ? "Beat" : "Lost to"} {w.opponentId != null ? owner(w.opponentId).nick : ""}
                <br />
                {pts(w.points)}–{pts(w.opponentPoints)}
              </>
            }
          />
        </Reveal>
      ))}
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
              <p><b style={{ color: w.color }}>{w.nick}</b> beat {l.nick}</p>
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
    if (s.faabReceived) names.push(s.faabAmount ? `$${s.faabAmount} FAAB` : "FAAB");
    return names.join(", ") || "nothing";
  };
  const swing = (id: number) => {
    const n = t.winSwing[id];
    if (n === 0) return "No change";
    return n > 0 ? `+${wins(n)}` : `+${losses(-n)}`;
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
        <p className="tr-got">Got {got(win.id)}</p>
        <p className="tr-top tr-sub"><b>{lose.nick}</b><b className={tone(lose.id)}>{swing(lose.id)}</b></p>
        <p className="tr-got">Got {got(lose.id)}</p>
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
          <small>{t.rec}</small>
        </Link>
      ))}
    </Reveal>
  );
}
