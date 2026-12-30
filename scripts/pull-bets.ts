/**
 * Builds the committed weekly-wager snapshot for "The Show" recap.
 *
 * The league runs a weekly bet: every owner posts one wager, whoever ducks is
 * the week's "Ass Clown", and one owner each week is the "Financial Backer".
 * Results are hand-kept in a Google Sheet ("Wager Results" tab of "The Show
 * 2026"), which is not publicly fetchable, so we snapshot it like ESPN: paste
 * the sheet's A:I values into ROWS below and re-run.
 *
 *   node --conditions=react-server scripts/pull-bets.ts
 *
 * Sheet columns (A:I): [blank, Week, Wager, Owner, Line, Win/Loss, Converted
 * Odds (confidence %), Odds Dec, Details]. Owners are keyed to app team ids via
 * the snapshot's `manager` field; the sheet spellings differ slightly
 * (Barone/Baroner, James/Don Sawyer, case), so OWNER_TO_TEAM pins each by hand.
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
  "carson gastineau": 3, // Papa John
  "don sawyer": 5, // Don (James Sawyer)
  "jack auteri": 1, // Daddy6k
  "kyle self": 12, // Karl
  "matt cascioli": 11, // Caswoli
  "matt vetter": 7, // Martavious
  "mike eveland": 10, // Dirty Mig
  "travis ives": 8, // Tringus
};

/**
 * Verbatim "Wager Results" A:I rows, graded weeks only.
 * [_, Week, Wager, Owner, Line, Win/Loss, Confidence, Odds Dec, Details]
 */
const ROWS: (string | undefined)[][] = [
  ["", "Week 2", "Caleb Williams 1.5+ Passing TDs", "Andrew Woodruff", "-126", "Loss", "99%", "1.793650794", "15/26, 138 yds, 0 TD, 1 INT (left w/ hamstring) | MIN 9, CHI 3"],
  ["", "Week 2", "Jeanty anytime", "Anthony Bozzelli", "-115", "Loss", "97%", "1.869565217", "21 rush 48 yds, 4 rec 15 yds, 0 TD | LV 26, LAC 14"],
  ["", "Week 2", "George Pickens 50+ yads", "Brandon Barone", "-203", "Loss", "95%", "1.492610837", "6 rec, 40 yds | DAL 37, WAS 20"],
  ["", "Week 2", "Bucky Irving Anytime TD", "Brad Walentukonis", "-105", "Loss", "95%", "1.952380952", "17 rush 89 yds, 4 rec 1 yd, 0 TD | CLE 23, TB 19"],
  ["", "Week 2", "Bijan anytime", "Carson Gastineau", "-175", "Loss", "99%", "1.571428571", "No TD (Falcons scored 3) | CAR 34, ATL 3"],
  ["", "Week 2", "Financial Backer", "Don Sawyer", "paid", "Paid", "", "1", ""],
  ["", "Week 2", "Saquon 80+ yards", "Jack Auteri", "-107", "Loss", "97%", "1.934579439", "4 rush 9 yds + 1 rec 11 yds (stinger) | PHI 24, TEN 20"],
  ["", "Week 2", "Deandre Swift Anytimr", "Kyle Self", "-135", "Loss", "99%", "1.740740741", "16 rush 45 yds, 5 rec 54 yds, 0 TD (fumbled at the 1) | MIN 9, CHI 3"],
  ["", "Week 2", "Panthers ML", "Matt Cascioli", "-155", "Win", "99%", "1.64516129", "CAR 34, ATL 3"],
  ["", "Week 2", "Garret Wilson 70+ yards", "Matt Vetter", "-103", "Loss", "95%", "1.970873786", "5 rec, 57 yds, 1 TD | GB 20, NYJ 17 (OT)"],
  ["", "Week 2", "Saquon anytime", "Mike Eveland", "-115", "Loss", "97%", "1.869565217", "No TD (4 rush 9 yds, 1 rec 11 yds) | PHI 24, TEN 20"],
  ["", "Week 2", "Pats spread ", "Travis Ives", "-112", "Win", "90%", "1.892857143", "NE 20, PIT 3 (won by 17)"],

  ["", "Week 3", "Financial backer", "Andrew Woodruff", "paid", "", "", "1", ""],
  ["", "Week 3", "Jeanty Anytime TD", "Anthony Bozzelli", "-115", "Loss", "95%", "1.869565217", "19 rush 56 yds, 3 rec 37 yds, 0 TD | LV 35, NO 27"],
  ["", "Week 3", "Saints -3.5", "Brandon Barone", "-102", "Loss", "99%", "1.980392157", "LV 35, NO 27 (Saints lost by 8)"],
  ["", "Week 3", "Amon Ra anytime TD", "Brad Walentukonis", "-130", "Win", "95%", "1.769230769", "4 rec, 19 yds, 1 TD | DET 31, NYJ 24"],
  ["", "Week 3", "Jadarian Price anytime", "Carson Gastineau", "145", "Loss", "95%", "2.45", "5 rush 15 yds, lost fumble, 0 TD | WAS 33, SEA 31"],
  ["", "Week 3", "Denzel Boston Anytime", "Don Sawyer", "225", "Loss", "95%", "3.25", "No TD (caught 2-pt conversion only) | CLE 21, CAR 18"],
  ["", "Week 3", "Jets cover", "Jack Auteri", "-115", "Push", "70%", "1.869565217", "DET 31, NYJ 24 (Jets lost by 7)"],
  ["", "Week 3", "Gibbs anytime", "Kyle Self", "-295", "Win", "97%", "1.338983051", "3 TD (2 rush, 1 rec) | DET 31, NYJ 24"],
  ["", "Week 3", "bills -2.5", "Matt Cascioli", "-248", "Win", "99%", "1.403225806", "BUF 24, LAC 16 (won by 8)"],
  ["", "Week 3", "Orende Gasden U 37.5 yds", "Matt Vetter", "-112", "Win", "95%", "1.892857143", "0 rec on 3 targets | BUF 24, LAC 16"],
  ["", "Week 3", "Bryce young +220 passing yards", "Mike Eveland", "-114", "Win", "95%", "1.877192982", "26/48, 291 yds | CLE 21, CAR 18"],
  ["", "Week 3", "Ravens ML", "Travis Ives", "-166", "Win", "99%", "1.602409639", "BAL 34, DAL 31"],

  ["", "Week 4", "Financial backer", "Andrew Woodruff", "paid", "", "", "1", ""],
  ["", "Week 4", "Jeanty anytime", "Anthony Bozzelli", "-130", "Loss", "95%", "1.769230769", "15 rush 58 yds, 0 TD | KC 30, LV 27"],
  ["", "Week 4", "Packers -3", "Brandon Barone", "-110", "Push", "90%", "1.909090909", "GB 17, TB 14 (won by exactly 3)"],
  ["", "Week 4", "Bryce young 2+ TDs", "Brad Walentukonis", "-138", "Win", "95%", "1.724637681", "29/41, 329 yds, 2 TD | CAR 32, DET 26"],
  ["", "Week 4", "Broncos +3", "Carson Gastineau", "-115", "Loss", "99%", "1.869565217", "SF 24, DEN 14 (lost by 10)"],
  ["", "Week 4", "Malik 5+ rec", "Don Sawyer", "-147", "Win", "95%", "1.680272109", "6 rec, 112 yds, 1 TD | NYG 36, ARI 24"],
  ["", "Week 4", "Bills -9.5", "Jack Auteri", "115", "Loss", "99%", "2.15", "NE 29, BUF 26 (Bills lost)"],
  ["", "Week 4", "Gibbs 2+", "Kyle Self", "145", "Loss", "95%", "2.45", "1 TD, 15 rush 46 yds | CAR 32, DET 26"],
  ["", "Week 4", "Jags +3.5", "Matt Cascioli", "150", "Win", "99%", "2.5", "JAX 22, CIN 17 (won outright)"],
  ["", "Week 4", "Jets ML", "Matt Vetter", "164", "Loss", "99%", "2.64", "CHI 23, NYJ 12"],
  ["", "Week 4", "Montgomery Anytime TD", "Mike Eveland", "-130", "Loss", "95%", "1.769230769", "10 rush 24 yds, 19 rec yds, 0 TD | DAL 34, HOU 30"],
  ["", "Week 4", "Texans ML", "Travis Ives", "-148", "Loss", "99%", "1.675675676", "DAL 34, HOU 30"],

  ["", "Week 5", "Loveland o3.5 receptions", "Andrew Woodruff", "", "Loss", "95%", "1", "2 rec, 19 yds | GB 31, CHI 7"],
  ["", "Week 5", "Jeanty anytime", "Anthony Bozzelli", "", "Loss", "95%", "1", "10 rush 27 yds, 3 rec 50 yds, 0 TD | NE 45, LV 17"],
  ["", "Week 5", "Raiders +3.5", "Brandon Barone", "", "Loss", "99%", "1", "NE 45, LV 17 (lost by 28)"],
  ["", "Week 5", "Amon ra anytime", "Brad Walentukonis", "", "Loss", "95%", "1", "6 rec, 69 yds, 0 TD | DET 45, ARI 21"],
  ["", "Week 5", "James cook anyone", "Carson Gastineau", "", "Win", "95%", "1", "25 rush 111 yds, 2 TD | BUF 37, LAR 34 (OT)"],
  ["", "Week 5", "Rodgers 2+ passing TDs", "Don Sawyer", "", "Win", "95%", "1", "22/31, 235 yds, 3 TD | PIT 34, IND 22"],
  ["", "Week 5", "Bears ML", "Jack Auteri", "", "Loss", "99%", "1", "GB 31, CHI 7"],
  ["", "Week 5", "Jahmyr anytime", "Kyle Self", "", "Win", "95%", "1", "2 rush TD, 151 rush yds | DET 45, ARI 21"],
  ["", "Week 5", "Financial Backer", "Matt Cascioli", "", "", "", "1", ""],
  ["", "Week 5", "Tee Higgins Td", "Matt Vetter", "", "Loss", "95%", "1", "2 rec, 22 yds, 0 TD | CIN 31, MIA 24"],
  ["", "Week 5", "Omarion Hampton anytime", "Mike Eveland", "", "Loss", "95%", "1", "14 rush 33 yds, 0 TD | DEN 23, LAC 17"],
  ["", "Week 5", "Browns ML", "Travis Ives", "", "Loss", "99%", "1", "NYJ 17, CLE 12"],

  ["", "Week 6", "Swift 15+ receiving yards", "Andrew Woodruff", "-129", "Win", "95%", "1.775193798", "4 rec, 26 yds (plus 2 rush TD) | CHI 31, ATL 23"],
  ["", "Week 6", "Tanner McKee 225+ passing yards", "Anthony Bozzelli", "140", "Loss", "95%", "2.4", "26/45, 215 yds, 1 TD | CAR 25, PHI 14"],
  ["", "Week 6", "CAR -3", "Brandon Barone", "-115", "Win", "99%", "1.869565217", "CAR 25, PHI 14 (won by 11)"],
  ["", "Week 6", "Christian Watson Anytime TD", "Brad Walentukonis", "120", "Loss", "95%", "2.2", "3 rec, 64 yds, 0 TD (dropped a TD) | GB 23, DAL 13"],
  ["", "Week 6", "Bears ML", "Carson Gastineau", "-120", "Win", "99%", "1.833333333", "CHI 31, ATL 23"],
  ["", "Week 6", "Malik Receptions 6+", "Don Sawyer", "-140", "Win", "95%", "1.714285714", "12 rec, 165 yds | NO 34, NYG 27"],
  ["", "Week 6", "Ultimate bumhole", "Jack Auteri", "paid", "", "", "1", ""],
  ["", "Week 6", "Tony pollard anytime", "Kyle Self", "115", "Loss", "95%", "2.15", "19 rush 76 yds, 0 TD | TEN 26, IND 20"],
  ["", "Week 6", "Saints ML", "Matt Cascioli", "-108", "Win", "99%", "1.925925926", "NO 34, NYG 27"],
  ["", "Week 6", "Geno 250+", "Matt Vetter", "207", "Win", "85%", "3.07", "252 gross pass yds (227 net) | NE 26, NYJ 19"],
  ["", "Week 6", "Did not bet", "Mike Eveland", "", "Ass Clown", "", "1", ""],
  ["", "Week 6", "Bills and chiefs ML", "Travis Ives", "-139", "Win", "99%", "1.71942446", "BUF 33, LV 30 / KC 22, LAC 6"],

  ["", "Week 7", "Bijan 25+ rec yards", "Andrew Woodruff", "-171", "Win", "95%", "1.584795322", "59 rec yds | ATL 29, SF 20"],
  ["", "Week 7", "Tanner Mckee 200+", "Anthony Bozzelli", "102", "Win", "90%", "2.02", "211 pass yds | DAL 38, PHI 21"],
  ["", "Week 7", "Cleveland -2.5", "Brandon Barone", "-108", "Win", "99%", "1.925925926", "CLE 27, TEN 24 (won by 3)"],
  ["", "Week 7", "Christian Watson Anytime", "Brad Walentukonis", "125", "Loss", "95%", "2.25", "0 TD | DET 20, GB 17"],
  ["", "Week 7", "Zay anytime ", "Carson Gastineau", "210", "Win", "95%", "3.1", "1 TD (48-yd catch) | CIN 35, BAL 13"],
  ["", "Week 7", "Zay Flowers 80+ yards", "Don Sawyer", "164", "Win", "95%", "2.64", "137 rec yds | CIN 35, BAL 13"],
  ["", "Week 7", "Chase brown anytime", "Jack Auteri", "-105", "Loss", "95%", "1.952380952", "0 TD | CIN 35, BAL 13"],
  ["", "Week 7", "Joe Burrow 2+ TD", "Kyle Self", "-195", "Win", "99%", "1.512820513", "22/30, 292 yds, 4 TD | CIN 35, BAL 13"],
  ["", "Week 7", "Did not bet", "Matt Cascioli", "", "Ass Clown", "", "1", ""],
  ["", "Week 7", "Garret Wilson 100+ yards", "Matt Vetter", "352", "Loss", "99%", "4.52", "26 rec yds | MIA 28, NYJ 25"],
  ["", "Week 7", "Ultimate bumhole", "Mike Eveland", "request out", "", "", "1", ""],
  ["", "Week 7", "Judkins anytime", "Travis Ives", "190", "Win", "95%", "2.9", "2 TD | CLE 27, TEN 24"],

  ["", "Week 8", "Gibbs 25+ Rec Yards", "Andrew Woodruff", "-166", "Loss", "95%", "1.602409639", "2 rec, 15 yds | DET 19, MIN 15"],
  ["", "Week 8", "Tanner over 200", "Anthony Bozzelli", "-137", "Win", "85%", "1.729927007", "212 pass yds (played through cracked rib) | WAS 27, PHI 10"],
  ["", "Week 8", "Jakobi Lane 30+", "Brandon Barone", "-126", "Loss", "95%", "1.793650794", "1 rec, 13 yds | BUF 36, BAL 10"],
  ["", "Week 8", "Cowboys Cardinals U54.5", "Brad Walentukonis", "-110", "Loss", "97%", "1.909090909", "ARI 33, DAL 30 (63 total)"],
  ["", "Week 8", "Bills ML", "Carson Gastineau", "-162", "Win", "99%", "1.617283951", "BUF 36, BAL 10"],
  ["", "Week 8", "Ollie Gordan Anytime", "Don Sawyer", "155", "Loss", "95%", "2.55", "0 TD | NE 24, MIA 19"],
  ["", "Week 8", "Falcons ML", "Jack Auteri", "110", "Loss", "99%", "2.1", "TB 16, ATL 0"],
  ["", "Week 8", "Gibbs 2+ TD", "Kyle Self", "230", "Loss", "90%", "3.3", "1 TD (30-yd rush) | DET 19, MIN 15"],
  ["", "Week 8", "Financial Backer", "Matt Cascioli", "", "", "", "1", ""],
  ["", "Week 8", "Zay 80+", "Matt Vetter", "-161", "Loss", "99%", "1.621118012", "0 catches | BUF 36, BAL 10"],
  ["", "Week 8", "Jordan Mason Anytime TD", "Mike Eveland", "175", "Loss", "97%", "2.75", "8 rush 20 yds, 0 TD | DET 19, MIN 15"],
  ["", "Week 8", "Vikings +3.5", "Travis Ives", "-128", "Loss", "97%", "1.78125", "DET 19, MIN 15 (lost by 4)"],

  ["", "Week 9", "Saints -2.5", "Andrew Woodruff", "-182", "Loss", "97%", "1.549450549", "NO 23, CLE 22 OT (won by 1)"],
  ["", "Week 9", "Joe Milton Over 184 ", "Anthony Bozzelli", "-113", "Loss", "99%", "1.884955752", "18/34, 169 yds | NYG 19, PHI 11"],
  ["", "Week 9", "Did not bet", "Brandon Barone", "", "Ass Clown", "100%", "1", ""],
  ["", "Week 9", "Colts cowboys Under 51.5", "Brad Walentukonis", "-115", "Win", "97%", "1.869565217", "DAL 27, IND 23 (50 total)"],
  ["", "Week 9", "Puka TD", "Carson Gastineau", "-125", "Win", "99%", "1.8", "Scored a TD | LAR 20, WAS 13"],
  ["", "Week 9", "Financial Backer", "Don Sawyer", "paid", "", "", "1", ""],
  ["", "Week 9", "Detroit -6.5", "Jack Auteri", "-112", "Win", "97%", "1.892857143", "DET 19, MIA 9 (won by 10)"],
  ["", "Week 9", "Did not bet", "Kyle Self", "", "Ass Clown", "100%", "1", ""],
  ["", "Week 9", "Did not bet", "Matt Cascioli", "", "Ass Clown", "100%", "1", ""],
  ["", "Week 9", "Did not bet", "Matt Vetter", "", "Ass Clown", "100%", "1", ""],
  ["", "Week 9", "Chuba Hubbard Anytime", "Mike Eveland", "-115", "Loss", "97%", "1.869565217", "0 TD | DEN 26, CAR 21"],
  ["", "Week 9", "Broncos ML", "Travis Ives", "-155", "Win", "99%", "1.64516129", "DEN 26, CAR 21"],

  ["", "Week 10", "Bijan 25+ rec", "Andrew Woodruff", "-175", "Loss", "97%", "1.571428571", "4 rec, 6 yds | KC 35, ATL 13"],
  ["", "Week 10", "Did not bet", "Anthony Bozzelli", "", "Ass Clown", "100%", "1", ""],
  ["", "Week 10", "Did not bet", "Brandon Barone", "", "Ass Clown", "100%", "1", ""],
  ["", "Week 10", "panthers -1.5", "Brad Walentukonis", "-105", "Win", "97%", "1.952380952", "CAR 20, NO 17 (won by 3)"],
  ["", "Week 10", "Financial Backer", "Carson Gastineau", "", "", "", "1", ""],
  ["", "Week 10", "Drake London 80+ Rec", "Don Sawyer", "129", "Win", "97%", "2.29", "109 rec yds | KC 35, ATL 13"],
  ["", "Week 10", "Josh Allen Anytime", "Jack Auteri", "-160", "Win", "99%", "1.625", "2 rush TD | BUF 31, NYJ 12"],
  ["", "Week 10", "Did not bet", "Kyle Self", "", "Ass Clown", "100%", "1", ""],
  ["", "Week 10", "Bengals -2.5", "Matt Cascioli", "-166", "Win", "99%", "1.602409639", "CIN 38, PIT 18 (won by 20)"],
  ["", "Week 10", "Did not bet", "Matt Vetter", "", "Ass Clown", "100%", "1", ""],
  ["", "Week 10", "Did not bet", "Mike Eveland", "", "Ass Clown", "100%", "1", ""],
  ["", "Week 10", "49ers -4.5", "Travis Ives", "-108", "Win", "97%", "1.925925926", "SF 46, DAL 40 (won by 6)"],

  ["", "Week 11", "Gibbs 40+ Rec", "Andrew Woodruff", "122", "Loss", "95%", "2.22", "4 rec, 20 yds (plus 2 rush TD) | DET 31, TB 21"],
  ["", "Week 11", "Joe Milton 200+ ", "Anthony Bozzelli", "125", "Loss", "99%", "2.25", "11/21, 141 yds | PHI 19, PIT 16"],
  ["", "Week 11", "Panthers -2.5", "Brandon Barone", "-110", "Loss", "97%", "1.909090909", "CAR 35, BAL 33 (won by 2)"],
  ["", "Week 11", "Jonah Coleman Anytime", "Brad Walentukonis", "-160", "Win", "99%", "1.625", "24 rush 111 yds, 3 TD | DEN 38, LV 24"],
  ["", "Week 11", "Vikings ML", "Carson Gastineau", "148", "Loss", "99%", "2.48", "SF 35, MIN 10"],
  ["", "Week 11", "Malik 80+", "Don Sawyer", "136", "Loss", "99%", "2.36", "7 rec, 55 yds, 1 TD | NYG 23, JAX 18"],
  ["", "Week 11", "Did not bet", "Jack Auteri", "", "Ass Clown", "100%", "1", ""],
  ["", "Week 11", "Tony Pollard 2+", "Kyle Self", "450", "Loss", "99%", "5.5", "21 rush 110 yds, 0 TD | DAL 51, TEN 30"],
  ["", "Week 11", "Financial Backer", "Matt Cascioli", "paid", "", "", "1", ""],
  ["", "Week 11", "Did not bet", "Matt Vetter", "", "Ass Clown", "100%", "1", ""],
  ["", "Week 11", "Cardinals Chiefs o38.5", "Mike Eveland", "-149", "Win", "97%", "1.67114094", "KC 34, ARI 7 (41 total)"],
  ["", "Week 11", "Pittsburg Spread", "Travis Ives", "-114", "Loss", "97%", "1.877192982", "PHI 19, PIT 16 (Steelers lost outright)"],

  ["", "Week 12", "Financial Backer", "Andrew Woodruff", "", "", "", "1", ""],
  ["", "Week 12", "Chig Okonkwo Rec o40", "Anthony Bozzelli", "101", "Loss", "95%", "2.01", "4 rec, 28 yds | WAS 27, ARI 17"],
  ["", "Week 12", "George Kittle 40+ Rec Yards", "Brandon Barone", "-148", "Win", "99%", "1.675675676", "2 rec, 55 yds, 1 TD | SF 20, SEA 17"],
  ["", "Week 12", "Bucky Irving Anytime TD", "Brad Walentukonis", "-125", "Win", "99%", "1.8", "15 rush 144 yds, 2 TD | CAR 38, TB 20"],
  ["", "Week 12", "Bengals Saints o9.5 1Q Total", "Carson Gastineau", "-125", "Loss", "97%", "1.8", "1Q: CIN 6, NO 0 (6 total) | CIN 19, NO 9"],
  ["", "Week 12", "Jamar anytime", "Don Sawyer", "102", "Loss", "97%", "2.02", "swapped late; 1 rec, 15 yds, 0 TD | CIN 19, NO 9"],
  ["", "Week 12", "Bengals -9.5", "Jack Auteri", "-106", "Win", "97%", "1.943396226", "CIN 19, NO 9 (won by 10)"],
  ["", "Week 12", "Tony Pollard Anytime TD+", "Kyle Self", "135", "Loss", "97%", "2.35", "20 rush 75 yds, 0 TD | JAX 37, TEN 20"],
  ["", "Week 12", "Giants Spread -4.5", "Matt Cascioli", "-104", "Loss", "97%", "1.961538462", "NYG 34, IND 30 (won by 4)"],
  ["", "Week 12", "Commanders ML", "Matt Vetter", "-313", "Win", "99%", "1.319488818", "WAS 27, ARI 17"],
  ["", "Week 12", "Justin Jefferson Anytime TD", "Mike Eveland", "100", "Loss", "97%", "2", "8 rec, 74 yds, 0 TD (2 TDs wiped by penalties) | MIN 28, ATL 14"],
  ["", "Week 12", "Jags Titans o48.5", "Travis Ives", "102", "Win", "97%", "2.02", "JAX 37, TEN 20 (57 total)"],

  ["", "Week 13", "Justin Jefferson Anytime TD", "Andrew Woodruff", "-105", "Win", "99%", "1.952380952", "13 rec, 219 yds, 1 TD (64 yds) | MIN 30, CAR 17"],
  ["", "Week 13", "Joe Milton 220+ Passing Yards", "Anthony Bozzelli", "118", "Loss", "97%", "2.18", "15/28, 155 yds | ARI 39, PHI 38"],
  ["", "Week 13", "Justin Jefferson 80+ Rec yards", "Brandon Barone", "-137", "Win", "99%", "1.729927007", "13 rec, 219 yds | MIN 30, CAR 17"],
  ["", "Week 13", "Panthers +7", "Brad Walentukonis", "-115", "Loss", "99%", "1.869565217", "MIN 30, CAR 17 (lost by 13)"],
  ["", "Week 13", "Financial backer", "Carson Gastineau", "", "", "", "1", ""],
  ["", "Week 13", "Devin Singleterry 20+ rec yards", "Don Sawyer", "146", "Loss", "97%", "2.46", "2 rec, 11 yds, 1 TD | SF 33, NYG 23"],
  ["", "Week 13", "Buccannerrs -6", "Jack Auteri", "-110", "Win", "97%", "1.909090909", "TB 20, LAC 12 (won by 8)"],
  ["", "Week 13", "Jags +3", "Kyle Self", "-105", "Loss", "99%", "1.952380952", "CHI 27, JAX 9 (lost by 18)"],
  ["", "Week 13", "Packers -6.5", "Matt Cascioli", "-109", "Win", "99%", "1.917431193", "GB 33, NO 20 (won by 13)"],
  ["", "Week 13", "Lions -6.5", "Matt Vetter", "-115", "Win", "97%", "1.869565217", "DET 20, ATL 12 (won by 8)"],
  ["", "Week 13", "Jamar Anytime TD", "Mike Eveland", "100", "Loss", "97%", "2", "12 rec, 172 yds, 0 TD | CLE 27, CIN 10"],
  ["", "Week 13", "Commanders ML", "Travis Ives", "-198", "Loss", "99%", "1.505050505", "TEN 27, WAS 20"],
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
  details: string;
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
  const week = num((row[1] ?? "").replace(/week/i, ""));
  const wager = (row[2] ?? "").trim();
  const ownerKey = (row[3] ?? "").trim().toLowerCase();
  const line = (row[4] ?? "").trim();
  const result = (row[5] ?? "").trim();
  const teamId = OWNER_TO_TEAM[ownerKey];
  if (week == null || teamId == null) continue;

  const status = classify(wager, result, line);
  if (status == null) continue;

  const dec = num(row[7]);
  bets.push({
    week,
    teamId,
    wager,
    status,
    american: num(row[4]),
    decimal: dec != null && dec > 1 ? dec : null,
    confidence: row[6] ? num(row[6].replace("%", "")) : null,
    details: (row[8] ?? "").trim(),
  });
  if (status === "win" || status === "loss" || status === "push") maxGraded = Math.max(maxGraded, week);
}

const out = { pulledAt: new Date().toISOString(), throughWeek: maxGraded, bets };
writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");
console.log(`Wrote ${bets.length} bet rows through week ${maxGraded} -> ${OUT}`);
