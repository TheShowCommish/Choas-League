import betsData from "./the-show-2026-bets.json" with { type: "json" };

/**
 * The weekly-wager recap. One pure pass over the committed bets snapshot:
 * per-owner records, a risk score (average decimal odds), the superlatives
 * that compare every owner on one slide, and each owner's full graded log
 * (results + details) for their individual wrap.
 */

export type BetStatus = "win" | "loss" | "push" | "ducked" | "backer";

export interface BetRecord {
  week: number;
  teamId: number;
  wager: string;
  status: BetStatus;
  american: number | null;
  decimal: number | null;
  confidence: number | null;
  details: string;
}

export interface BetTeam {
  id: number;
  nick: string;
  color: string;
}

export interface BetHit {
  wager: string;
  week: number;
  american: number | null;
  decimal: number | null;
}

export interface OwnerBets {
  teamId: number;
  nick: string;
  color: string;
  w: number;
  l: number;
  p: number;
  ducked: number; // Did Not Bet / Ass Clown weeks
  backed: number; // Financial Backer weeks
  graded: number; // w + l + p
  pct: number; // w / (w + l), 0..1
  avgDecimal: number | null; // risk score
  profit: number; // dollars up or down staking $10 on every leg
  running: number[]; // that profit after each week, Week 1 first
  bestHit: BetHit | null; // longest-odds win
  rankPct: number; // 1 = best record
  rankRisk: number; // 1 = riskiest
  log: BetRecord[]; // every row (incl. ducked + backer), for the individual wrap
}

export interface BetAward {
  teamId: number;
  nick: string;
  color: string;
  value: string;
  detail?: string;
}

export interface BetsRecap {
  throughWeek: number;
  ownerCount: number;
  owners: OwnerBets[]; // best record first
  sharpest: BetAward | null;
  coldest: BetAward | null;
  riskiest: BetAward | null;
  chalkiest: BetAward | null;
  assClown: BetAward | null;
  deadbeat: BetAward | null; // most ducked + financed (non-participation)
  biggestHit: (BetAward & { wager: string; week: number }) | null;
  maxDecimal: number; // for scaling the risk axis
}

const ALL = betsData.bets as BetRecord[];

export function americanLabel(a: number | null): string {
  if (a == null) return "";
  return a > 0 ? `+${a}` : `−${Math.abs(a)}`;
}

/** Decimal odds as an American price, e.g. 2.1 is +110. */
export function toAmerican(decimal: number): string {
  return americanLabel(Math.round(decimal >= 2 ? (decimal - 1) * 100 : -100 / (decimal - 1)));
}

/**
 * The one real-life number a bet was riding on: receiving yards for a yardage
 * bet, touchdowns for an anytime bet, the final score for a team bet.
 */
export function betStat(b: BetRecord): string {
  const [line, ...games] = b.details.split("|").map((x) => x.trim());
  const w = b.wager.toLowerCase();
  const grab = (re: RegExp) => line.match(re)?.[1];
  const receiving = () => grab(/(\d+) rec yds/) ?? grab(/\d+ rec,? (\d+) yds/);

  // Team bets carry only a score.
  if (games.length === 0) return line.replace(/\s*\(.*?\)/g, "");
  if (/total/.test(w)) return line;

  if (/\btds?\b|anytim|anyone|2\+$/.test(w)) {
    if (/no td|2-pt/i.test(line)) return "0 TDs";
    if (/scored a td/i.test(line)) return "1 TD";
    const n = grab(/(\d+) (?:rush |rec |total )?TD/);
    if (n) return `${n} TD${n === "1" ? "" : "s"}`;
  }
  if (/pass|over|bryce|geno|tanner|milton/.test(w)) {
    const n = grab(/(\d+) (?:gross )?(?:pass )?yds/);
    if (n) return `${n} pass yds`;
  }
  if (/recept|\b\d\+ rec/.test(w)) {
    const n = grab(/(\d+) rec/);
    if (n) return `${n} catches`;
  }
  const rush = grab(/\d+ rush (\d+) yds/);
  if (rush && !/rec/.test(w)) return `${rush} rush yds`;
  if (/0 catches/.test(line)) return "0 rec yds";
  const rec = receiving();
  if (rec) return `${rec} rec yds`;
  if (/0 rec/.test(line)) return "0 rec yds";
  return line;
}

export function buildBetsRecap(teams: BetTeam[]): BetsRecap {
  const owners: OwnerBets[] = teams.map((t) => {
    const log = ALL.filter((b) => b.teamId === t.id).sort((a, b) => a.week - b.week);
    let w = 0,
      l = 0,
      p = 0,
      ducked = 0,
      backed = 0;
    const decs: number[] = [];
    let bestHit: BetHit | null = null;
    for (const b of log) {
      if (b.status === "win") w++;
      else if (b.status === "loss") l++;
      else if (b.status === "push") p++;
      else if (b.status === "ducked") ducked++;
      else if (b.status === "backer") backed++;
      if ((b.status === "win" || b.status === "loss" || b.status === "push") && b.decimal != null) {
        decs.push(b.decimal);
      }
      if (b.status === "win" && b.decimal != null && (bestHit == null || b.decimal > bestHit.decimal!)) {
        bestHit = { wager: b.wager, week: b.week, american: b.american, decimal: b.decimal };
      }
    }
    const graded = w + l + p;
    const profitThrough = (week: number) => log.reduce(
      (sum, b) => sum + (b.week > week ? 0 : b.status === "win" ? 10 * ((b.decimal ?? 2) - 1) : b.status === "loss" ? -10 : 0),
      0,
    );
    const profit = profitThrough(Infinity);
    const running = Array.from({ length: betsData.throughWeek }, (_, i) => profitThrough(i + 1));
    return {
      teamId: t.id,
      nick: t.nick,
      color: t.color,
      w,
      l,
      p,
      ducked,
      backed,
      graded,
      pct: w + l > 0 ? w / (w + l) : 0,
      avgDecimal: decs.length ? decs.reduce((a, c) => a + c, 0) / decs.length : null,
      profit,
      running,
      bestHit,
      rankPct: 0,
      rankRisk: 0,
      log,
    };
  });

  // Best record first: win% desc, then more wins, then fewer losses.
  owners.sort((a, b) => b.pct - a.pct || b.w - a.w || a.l - b.l);
  owners.forEach((o, i) => (o.rankPct = i + 1));
  // Riskiness rank (riskiest = 1); owners with no priced bets rank last.
  [...owners]
    .sort((a, b) => (b.avgDecimal ?? -1) - (a.avgDecimal ?? -1))
    .forEach((o, i) => (o.rankRisk = i + 1));

  const graded = owners.filter((o) => o.graded >= 3);
  const risked = owners.filter((o) => o.avgDecimal != null && o.graded >= 3);

  const award = (o: OwnerBets | undefined, value: string, detail?: string): BetAward | null =>
    o ? { teamId: o.teamId, nick: o.nick, color: o.color, value, detail } : null;

  const pctStr = (n: number) => `${Math.round(n * 100)}%`;
  const weeks = (n: number) => `${n} week${n === 1 ? "" : "s"}`;
  const recStr = (o: OwnerBets) => `${o.w}-${o.l}${o.p ? `-${o.p}` : ""}`;

  const sharpestO = [...graded].sort((a, b) => b.pct - a.pct || b.w - a.w)[0];
  const coldestO = [...graded].sort((a, b) => a.pct - b.pct || b.l - a.l)[0];
  const riskiestO = [...risked].sort((a, b) => b.avgDecimal! - a.avgDecimal!)[0];
  const chalkiestO = [...risked].sort((a, b) => a.avgDecimal! - b.avgDecimal! || b.graded - a.graded)[0];
  const assClownO = [...owners]
    .filter((o) => o.ducked > 0)
    .sort((a, b) => b.ducked - a.ducked || a.pct - b.pct)[0];
  const deadbeatO = [...owners]
    .filter((o) => o.ducked + o.backed > 0)
    .sort((a, b) => b.ducked + b.backed - (a.ducked + a.backed) || b.ducked - a.ducked)[0];

  // Longest-odds winning bet across the whole league.
  let hitO: OwnerBets | null = null;
  for (const o of owners) {
    if (o.bestHit && (hitO == null || o.bestHit.decimal! > hitO.bestHit!.decimal!)) hitO = o;
  }

  const maxDecimal = Math.max(2.5, ...risked.map((o) => o.avgDecimal ?? 0));

  const deadbeatDetail = (o: OwnerBets) => {
    const bits: string[] = [];
    if (o.ducked) bits.push(`did not bet ${o.ducked === 1 ? "once" : `${o.ducked} times`}`);
    if (o.backed) bits.push(`paid for the bet ${o.backed === 1 ? "once" : `${o.backed} times`}`);
    return `${bits.join(" and ")}.`;
  };

  return {
    throughWeek: betsData.throughWeek as number,
    ownerCount: owners.length,
    owners,
    sharpest: award(sharpestO, recStr(sharpestO!), `wins ${pctStr(sharpestO!.pct)} of their bets.`),
    coldest: award(coldestO, recStr(coldestO!), `loses ${pctStr(1 - coldestO!.pct)} of their bets. Fade them.`),
    riskiest: award(riskiestO, riskiestO ? toAmerican(riskiestO.avgDecimal!) : "", "takes the longest odds in the league."),
    chalkiest: award(chalkiestO, chalkiestO ? toAmerican(chalkiestO.avgDecimal!) : "", "takes the safest odds in the league. Never met a favorite they didn't hug."),
    assClown: assClownO
      ? award(assClownO, weeks(assClownO.ducked), "did not bet. Most in the league.")
      : null,
    deadbeat: deadbeatO ? award(deadbeatO, weeks(deadbeatO.ducked + deadbeatO.backed), deadbeatDetail(deadbeatO)) : null,
    biggestHit:
      hitO && hitO.bestHit
        ? {
            teamId: hitO.teamId,
            nick: hitO.nick,
            color: hitO.color,
            value: americanLabel(hitO.bestHit.american),
            wager: hitO.bestHit.wager,
            week: hitO.bestHit.week,
          }
        : null,
    maxDecimal,
  };
}
