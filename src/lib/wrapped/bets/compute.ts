import betsData from "./the-show-2026-bets.json";

/**
 * The weekly-wager recap. One pure pass over the committed bets snapshot:
 * per-owner records, a risk score (average decimal odds), and the
 * superlatives that let every owner be compared on the same slide.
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
  ducked: number;
  graded: number; // w + l + p
  pct: number; // w / (w + l), 0..1
  avgDecimal: number | null; // risk score
  bestHit: BetHit | null; // longest-odds win
  log: BetRecord[]; // graded + ducked rows, for the individual wrap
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
  owners: OwnerBets[]; // best record first
  sharpest: BetAward | null;
  coldest: BetAward | null;
  riskiest: BetAward | null;
  chalkiest: BetAward | null;
  assClown: BetAward | null;
  biggestHit: (BetAward & { wager: string; week: number }) | null;
  maxDecimal: number; // for scaling the risk axis
}

const ALL = betsData.bets as BetRecord[];

function americanLabel(a: number | null): string {
  if (a == null) return "";
  return a > 0 ? `+${a}` : `${a}`;
}

export function buildBetsRecap(teams: BetTeam[]): BetsRecap {
  const byId = new Map(teams.map((t) => [t.id, t]));

  const owners: OwnerBets[] = teams.map((t) => {
    const log = ALL.filter((b) => b.teamId === t.id).sort((a, b) => a.week - b.week);
    let w = 0,
      l = 0,
      p = 0,
      ducked = 0;
    const decs: number[] = [];
    let bestHit: BetHit | null = null;
    for (const b of log) {
      if (b.status === "win") w++;
      else if (b.status === "loss") l++;
      else if (b.status === "push") p++;
      else if (b.status === "ducked") ducked++;
      if ((b.status === "win" || b.status === "loss" || b.status === "push") && b.decimal != null) {
        decs.push(b.decimal);
      }
      if (b.status === "win" && b.decimal != null && (bestHit == null || b.decimal > bestHit.decimal!)) {
        bestHit = { wager: b.wager, week: b.week, american: b.american, decimal: b.decimal };
      }
    }
    const graded = w + l + p;
    return {
      teamId: t.id,
      nick: t.nick,
      color: t.color,
      w,
      l,
      p,
      ducked,
      graded,
      pct: w + l > 0 ? w / (w + l) : 0,
      avgDecimal: decs.length ? decs.reduce((a, c) => a + c, 0) / decs.length : null,
      bestHit,
      log: log.filter((b) => b.status !== "backer"),
    };
  });

  // Best record first: win% desc, then more wins, then fewer losses.
  owners.sort((a, b) => b.pct - a.pct || b.w - a.w || a.l - b.l);

  const graded = owners.filter((o) => o.graded >= 3);
  const risked = owners.filter((o) => o.avgDecimal != null && o.graded >= 3);

  const award = (o: OwnerBets | undefined, value: string, detail?: string): BetAward | null =>
    o ? { teamId: o.teamId, nick: o.nick, color: o.color, value, detail } : null;

  const pctStr = (o: OwnerBets) => `${Math.round(o.pct * 100)}%`;
  const recStr = (o: OwnerBets) => `${o.w}-${o.l}${o.p ? `-${o.p}` : ""}`;

  const sharpestO = [...graded].sort((a, b) => b.pct - a.pct || b.w - a.w)[0];
  const coldestO = [...graded].sort((a, b) => a.pct - b.pct || b.l - a.l)[0];
  const riskiestO = [...risked].sort((a, b) => b.avgDecimal! - a.avgDecimal!)[0];
  const chalkiestO = [...risked].sort((a, b) => a.avgDecimal! - b.avgDecimal! || b.graded - a.graded)[0];
  const assClownO = [...owners]
    .filter((o) => o.ducked > 0)
    .sort((a, b) => b.ducked - a.ducked || a.pct - b.pct)[0];

  // Longest-odds winning bet across the whole league.
  let hitO: OwnerBets | null = null;
  for (const o of owners) {
    if (o.bestHit && (hitO == null || o.bestHit.decimal! > hitO.bestHit!.decimal!)) hitO = o;
  }

  const maxDecimal = Math.max(2.5, ...risked.map((o) => o.avgDecimal ?? 0));

  return {
    throughWeek: betsData.throughWeek as number,
    owners,
    sharpest: award(sharpestO, pctStr(sharpestO!), `${recStr(sharpestO!)} straight up`),
    coldest: award(coldestO, pctStr(coldestO!), `${recStr(coldestO!)} — ice cold`),
    riskiest: award(riskiestO, riskiestO ? `${riskiestO.avgDecimal!.toFixed(2)}x` : "", "avg payout — chasing longshots"),
    chalkiest: award(chalkiestO, chalkiestO ? `${chalkiestO.avgDecimal!.toFixed(2)}x` : "", "avg payout — hugging the chalk"),
    assClown: assClownO
      ? award(assClownO, `${assClownO.ducked}×`, assClownO.ducked > 1 ? "ducked the bet" : "ducked a week")
      : null,
    biggestHit:
      hitO && hitO.bestHit
        ? {
            teamId: hitO.teamId,
            nick: hitO.nick,
            color: hitO.color,
            value: hitO.bestHit.decimal ? `${hitO.bestHit.decimal.toFixed(2)}x` : "",
            detail: americanLabel(hitO.bestHit.american),
            wager: hitO.bestHit.wager,
            week: hitO.bestHit.week,
          }
        : null,
    maxDecimal,
  };
}
