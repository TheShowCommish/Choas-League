import betsData from "./the-show-2026-bets.json";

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

function americanLabel(a: number | null): string {
  if (a == null) return "";
  return a > 0 ? `+${a}` : `${a}`;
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
    const profit = log.reduce(
      (sum, b) => sum + (b.status === "win" ? 10 * ((b.decimal ?? 2) - 1) : b.status === "loss" ? -10 : 0),
      0,
    );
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
  const payout = (decimal: number) => `$${(decimal * 10).toFixed(2)}`; // on a $10 bet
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
    riskiest: award(riskiestO, riskiestO ? payout(riskiestO.avgDecimal!) : "", "average payout on a $10 bet. Always chasing longshots."),
    chalkiest: award(chalkiestO, chalkiestO ? payout(chalkiestO.avgDecimal!) : "", "average payout on a $10 bet. Never met a favorite they didn't hug."),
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
            value: hitO.bestHit.decimal ? payout(hitO.bestHit.decimal) : "",
            detail: americanLabel(hitO.bestHit.american),
            wager: hitO.bestHit.wager,
            week: hitO.bestHit.week,
          }
        : null,
    maxDecimal,
  };
}
