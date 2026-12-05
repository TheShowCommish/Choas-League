/**
 * Builds the committed weekly-wager snapshot for "The Show" recap.
 *
 * The league runs a weekly bet: every owner posts one wager, and whoever
 * ducks is the week's "Ass Clown". The results are hand-kept in a Google
 * Sheet ("Wager Results" tab of "The Show 2026"), which is not publicly
 * fetchable, so we snapshot it the same way we snapshot ESPN: paste the
 * sheet's A:G values into ROWS below and re-run.
 *
 *   node --conditions=react-server scripts/pull-bets.ts
 *
 * Owners are keyed to app team ids via the snapshot's `manager` field; the
 * sheet uses slightly different spellings (Barone/Baroner, James/Don
 * Sawyer, case), so OWNER_TO_TEAM pins each by hand.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "..", "src", "lib", "wrapped", "bets", "the-show-2026-bets.json");

/** Sheet "Owner" text -> app team id. */
const OWNER_TO_TEAM: Record<string, number> = {
  "andrew woodruff": 2, // Prince Andrew
  "anthony bozzelli": 4, // Pointous
  "brandon barone": 13, // Jetpack Joyride (Baroner Baroner)
  "brad walentukonis": 9, // Bingus
  "carson gastineau": 3, // Coos
  "don sawyer": 5, // Don (James Sawyer)
  "jack auteri": 1, // Daddy6k
  "kyle self": 12, // Karl
  "matt cascioli": 11, // Caswoli
  "matt vetter": 7, // Martavious
  "mike eveland": 10, // Dirty Mig
  "travis ives": 8, // Tringus
};

/**
 * Raw export of the "Wager Results" tab, columns A:G
 * [Week, Wager, Owner, Line, Win/Loss, Converted Odds (confidence), Odds Dec].
 * Weeks with no graded results yet are carried as pending.
 */
const ROWS: (string | undefined)[][] = [
  ["Week 2", "Caleb Williams 1.5+ Passing TDs", "Andrew Woodruff", "-126", "Loss", "99%", "1.793650794"],
  ["Week 2", "Jeanty anytime", "Anthony Bozzelli", "-115", "Loss", "97%", "1.869565217"],
  ["Week 2", "George Pickens 50+ yads", "Brandon Barone", "-203", "Loss", "95%", "1.492610837"],
  ["Week 2", "Bucky Irving Anytime TD", "Brad Walentukonis", "-105", "Loss", "95%", "1.952380952"],
  ["Week 2", "Bijan anytime", "Carson Gastineau", "-175", "Loss", "99%", "1.571428571"],
  ["Week 2", "Financial Backer", "Don Sawyer", "paid", "Paid", "", "1"],
  ["Week 2", "Saquon 80+ yards", "Jack Auteri", "-107", "Loss", "97%", "1.934579439"],
  ["Week 2", "Deandre Swift Anytimr", "Kyle Self", "-135", "Loss", "99%", "1.740740741"],
  ["Week 2", "Panthers ML", "Matt Cascioli", "-155", "Win", "99%", "1.64516129"],
  ["Week 2", "Garret Wilson 70+ yards", "Matt Vetter", "-103", "Loss", "95%", "1.970873786"],
  ["Week 2", "Saquon anytime", "Mike Eveland", "-115", "Loss", "97%", "1.869565217"],
  ["Week 2", "Pats spread ", "Travis Ives", "-112", "Win", "90%", "1.892857143"],

  ["Week 3", "Financial backer", "Andrew Woodruff", "paid", "", "", "1"],
  ["Week 3", "Jeanty Anytime TD", "Anthony Bozzelli", "-115", "Loss", "95%", "1.869565217"],
  ["Week 3", "Saints -3.5", "Brandon Barone", "-102", "Loss", "99%", "1.980392157"],
  ["Week 3", "Amon Ra anytime TD", "Brad Walentukonis", "-130", "Win", "95%", "1.769230769"],
  ["Week 3", "Jadarian Price anytime", "Carson Gastineau", "145", "Loss", "95%", "2.45"],
  ["Week 3", "Denzel Boston Anytime", "Don Sawyer", "225", "Loss", "95%", "3.25"],
  ["Week 3", "Jets cover", "Jack Auteri", "-115", "Push", "70%", "1.869565217"],
  ["Week 3", "Gibbs anytime", "Kyle Self", "-295", "Win", "97%", "1.338983051"],
  ["Week 3", "bills -2.5", "Matt Cascioli", "-248", "Win", "99%", "1.403225806"],
  ["Week 3", "Orende Gasden U 37.5 yds", "Matt Vetter", "-112", "Win", "95%", "1.892857143"],
  ["Week 3", "Bryce young +220 passing yards", "Mike Eveland", "-114", "Win", "95%", "1.877192982"],
  ["Week 3", "Ravens ML", "Travis Ives", "-166", "Win", "99%", "1.602409639"],

  ["Week 4", "Financial backer", "Andrew Woodruff", "paid", "", "", "1"],
  ["Week 4", "Jeanty anytime", "Anthony Bozzelli", "-130", "Loss", "95%", "1.769230769"],
  ["Week 4", "Packers -3", "Brandon Barone", "-110", "Push", "90%", "1.909090909"],
  ["Week 4", "Bryce young 2+ TDs", "Brad Walentukonis", "-138", "Win", "95%", "1.724637681"],
  ["Week 4", "Broncos +3", "Carson Gastineau", "-115", "Loss", "99%", "1.869565217"],
  ["Week 4", "Malik 5+ rec", "Don Sawyer", "-147", "Win", "95%", "1.680272109"],
  ["Week 4", "Bills -9.5", "Jack Auteri", "115", "Loss", "99%", "2.15"],
  ["Week 4", "Gibbs 2+", "Kyle Self", "145", "Loss", "95%", "2.45"],
  ["Week 4", "Jags +3.5", "Matt Cascioli", "150", "Win", "99%", "2.5"],
  ["Week 4", "Jets ML", "Matt Vetter", "164", "Loss", "99%", "2.64"],
  ["Week 4", "Montgomery Anytime TD", "Mike Eveland", "-130", "Loss", "95%", "1.769230769"],
  ["Week 4", "Texans ML", "Travis Ives", "-148", "Loss", "99%", "1.675675676"],

  ["Week 5", "Loveland o3.5 receptions", "Andrew Woodruff", "", "Loss", "95%", "1"],
  ["Week 5", "Jeanty anytime", "Anthony Bozzelli", "", "Loss", "95%", "1"],
  ["Week 5", "Raiders +3.5", "Brandon Barone", "", "Loss", "99%", "1"],
  ["Week 5", "Amon ra anytime", "Brad Walentukonis", "", "Loss", "95%", "1"],
  ["Week 5", "James cook anyone", "Carson Gastineau", "", "Win", "95%", "1"],
  ["Week 5", "Rodgers 2+ passing TDs", "Don Sawyer", "", "Win", "95%", "1"],
  ["Week 5", "Bears ML", "Jack Auteri", "", "Loss", "99%", "1"],
  ["Week 5", "Jahmyr anytime", "Kyle Self", "", "Win", "95%", "1"],
  ["Week 5", "Ultimate cuck", "Matt Cascioli", "", "", "", "1"],
  ["Week 5", "Tee Higgins Td", "Matt Vetter", "", "Loss", "95%", "1"],
  ["Week 5", "Omarion Hampton anytime", "Mike Eveland", "", "Loss", "95%", "1"],
  ["Week 5", "Browns ML", "Travis Ives", "", "Loss", "99%", "1"],

  ["Week 6", "Swift 15+ receiving yards", "Andrew Woodruff", "-129", "Win", "95%", "1.775193798"],
  ["Week 6", "Tanner McKee 225+ passing yards", "Anthony Bozzelli", "140", "Loss", "95%", "2.4"],
  ["Week 6", "CAR -3", "Brandon Barone", "-115", "Win", "99%", "1.869565217"],
  ["Week 6", "Christian Watson Anytime TD", "Brad Walentukonis", "120", "Loss", "95%", "2.2"],
  ["Week 6", "Bears ML", "Carson Gastineau", "-120", "Win", "99%", "1.833333333"],
  ["Week 6", "Malik Receptions 6+", "Don Sawyer", "-140", "Win", "95%", "1.714285714"],
  ["Week 6", "Ultimate bumhole", "Jack Auteri", "paid", "", "", "1"],
  ["Week 6", "Tony pollard anytime", "Kyle Self", "115", "Loss", "95%", "2.15"],
  ["Week 6", "Saints ML", "Matt Cascioli", "-108", "Win", "99%", "1.925925926"],
  ["Week 6", "Geno 250+", "Matt Vetter", "207", "Win", "85%", "3.07"],
  ["Week 6", "Did not bet", "Mike Eveland", "", "Ass Clown", "", "1"],
  ["Week 6", "Bills and chiefs ML", "Travis Ives", "-139", "Win", "99%", "1.71942446"],

  ["Week 7", "Bijan 25+ rec yards", "Andrew Woodruff", "-171", "Win", "95%", "1.584795322"],
  ["Week 7", "Tanner Mckee 200+", "Anthony Bozzelli", "102", "Win", "90%", "2.02"],
  ["Week 7", "Cleveland -2.5", "Brandon Barone", "-108", "Win", "99%", "1.925925926"],
  ["Week 7", "Christian Watson Anytime", "Brad Walentukonis", "125", "Loss", "95%", "2.25"],
  ["Week 7", "Zay anytime ", "Carson Gastineau", "210", "Win", "95%", "3.1"],
  ["Week 7", "Zay Flowers 80+ yards", "Don Sawyer", "164", "Win", "95%", "2.64"],
  ["Week 7", "Chase brown anytime", "Jack Auteri", "-105", "Loss", "95%", "1.952380952"],
  ["Week 7", "Joe Burrow 2+ TD", "Kyle Self", "-195", "Win", "99%", "1.512820513"],
  ["Week 7", "Did not bet", "Matt Cascioli", "", "Ass Clown", "", "1"],
  ["Week 7", "Garret Wilson 100+ yards", "Matt Vetter", "352", "Loss", "99%", "4.52"],
  ["Week 7", "Ultimate bumhole", "Mike Eveland", "request out", "", "", "1"],
  ["Week 7", "Judkins anytime", "Travis Ives", "190", "Win", "95%", "2.9"],
];

function num(s: string | undefined): number | null {
  if (s == null) return null;
  const t = s.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

type Status = "win" | "loss" | "push" | "ducked" | "backer";

type BetRow = {
  week: number;
  teamId: number;
  wager: string;
  status: Status;
  american: number | null;
  decimal: number | null;
  confidence: number | null;
};

const BACKER = /financial backer|ultimate (cuck|bumhole)/i;

function classify(wager: string, result: string, line: string): Status | null {
  const r = result.trim().toLowerCase();
  const w = wager.trim().toLowerCase();
  const l = line.trim().toLowerCase();
  if (r === "win") return "win";
  if (r === "loss") return "loss";
  if (r === "push") return "push";
  if (w.includes("did not bet") || r.startsWith("ass cl")) return "ducked";
  if (BACKER.test(w) || l === "paid" || l === "request out" || r === "paid") return "backer";
  return null; // pending / ungraded
}

const bets: BetRow[] = [];
let maxGraded = 0;

for (const row of ROWS) {
  const week = num((row[0] ?? "").replace(/week/i, ""));
  const wager = (row[1] ?? "").trim();
  const ownerKey = (row[2] ?? "").trim().toLowerCase();
  const line = (row[3] ?? "").trim();
  const result = (row[4] ?? "").trim();
  const teamId = OWNER_TO_TEAM[ownerKey];
  if (week == null || teamId == null) continue;

  const status = classify(wager, result, line);
  if (status == null) continue;

  const dec = num(row[6]);
  bets.push({
    week,
    teamId,
    wager,
    status,
    american: num(row[3]),
    decimal: dec != null && dec > 1 ? dec : null,
    confidence: row[5] ? num(row[5].replace("%", "")) : null,
  });
  if (status === "win" || status === "loss" || status === "push") maxGraded = Math.max(maxGraded, week);
}

const out = { pulledAt: new Date().toISOString(), throughWeek: maxGraded, bets };
writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");
console.log(`Wrote ${bets.length} bet rows through week ${maxGraded} -> ${OUT}`);
