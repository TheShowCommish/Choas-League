/**
 * Imports an ESPN fantasy-football league into Chaos League.
 *
 *   node scripts/import-espn-league.ts --data <dir>            # dry run
 *   node scripts/import-espn-league.ts --data <dir> --commit   # write it
 *
 * <dir> holds the JSON pulled from ESPN's read API:
 *   season_<SEASON>.json         mSettings+mTeam+mRoster+mStandings+mMatchup
 *                                +mDraftDetail+mTransactions2
 *   box_<SEASON>_wk<N>.json      mBoxscore per scoring period (weekly lineups)
 *
 * The app computes every fantasy point itself from its own ingested stats;
 * nothing ESPN scored is written into player_week_scores. ESPN's own
 * weekly totals are kept only for the side-by-side comparison report.
 *
 * Idempotent: re-running deletes the previous "<name>" <season> league and
 * rebuilds it. It touches no other league.
 *
 * Connection: builds SUPABASE_DB_URL from SUPABASE_DB_URL2 (pooler) +
 * SUPABASE_PW, so it works without a hand-set SUPABASE_DB_URL. Needs the
 * direct connection, not the service role, because the scoring functions
 * check is_commissioner() against request.jwt.claims.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { loadEnv, PG_OPTIONS } from "./lib/db-connect.ts";

loadEnv();

// ---- config -------------------------------------------------------------
const args = process.argv.slice(2);
const COMMIT = args.includes("--commit");
const DATA_DIR = readFlag("--data") ?? ".";
const LEAGUE_NAME = readFlag("--name") ?? "The Show";
const SEASON = Number(readFlag("--season") ?? "2026");
const COMMISSIONER = "32859cb9-ab83-414b-8b97-2dafb236f4e7"; // CommishDburg / j.don.sawyer
const COMMISH_ESPN_TEAM = Number(readFlag("--my-espn-team") ?? "5"); // "Ep 9: Rise of NoodleKnee"
const MAX_WEEK = Number(readFlag("--max-week") ?? "10"); // weeks with boxscores

function readFlag(name: string): string | null {
  const i = args.indexOf(name);
  if (i === -1 || i + 1 >= args.length) return null;
  const v = args[i + 1];
  return v.startsWith("--") ? null : v;
}

// ---- ESPN constant maps -------------------------------------------------
// ESPN proTeamId -> ESPN abbr, then aliased to this app's nfl_teams.abbr.
const PRO_TEAM: Record<number, string> = {
  1: "ATL", 2: "BUF", 3: "CHI", 4: "CIN", 5: "CLE", 6: "DAL", 7: "DEN",
  8: "DET", 9: "GB", 10: "TEN", 11: "IND", 12: "KC", 13: "LV", 14: "LAR",
  15: "MIA", 16: "MIN", 17: "NE", 18: "NO", 19: "NYG", 20: "NYJ", 21: "PHI",
  22: "ARI", 23: "PIT", 24: "LAC", 25: "SF", 26: "SEA", 27: "TB", 28: "WSH",
  29: "CAR", 30: "JAX", 33: "BAL", 34: "HOU",
};
const ABBR_ALIAS: Record<string, string> = { LAR: "LA", WSH: "WAS", OAK: "LV", SD: "LAC", JAC: "JAX" };
const appAbbr = (espnAbbr: string) => ABBR_ALIAS[espnAbbr] ?? espnAbbr;

// ESPN lineupSlotId -> this app's roster_slots.slot_key
const SLOT: Record<number, string> = {
  0: "QB", 2: "RB", 3: "FLEX", 4: "WR", 5: "FLEX", 6: "TE", 7: "FLEX",
  16: "DEF", 17: "K", 20: "BN", 21: "IR", 23: "FLEX",
};

// Twelve distinct team colours (primary/secondary), assigned by slot order.
const PALETTE: [string, string][] = [
  ["#e03131", "#7a1010"], ["#1971c2", "#0b3d69"], ["#2f9e44", "#14532d"],
  ["#f08c00", "#7a4600"], ["#7048e8", "#33228a"], ["#e64980", "#7b1f45"],
  ["#0ca678", "#0a5c45"], ["#f59f00", "#7a5500"], ["#4263eb", "#243b8a"],
  ["#ae3ec9", "#5f2470"], ["#15aabf", "#0b525b"], ["#495057", "#212529"],
];

// ---- load ESPN data -----------------------------------------------------
const core = JSON.parse(readFileSync(join(DATA_DIR, `season_${SEASON}.json`), "utf8"));
const boxes = new Map<number, any>();
for (let w = 1; w <= MAX_WEEK; w++) {
  try {
    boxes.set(w, JSON.parse(readFileSync(join(DATA_DIR, `box_${SEASON}_wk${w}.json`), "utf8")));
  } catch {
    console.warn(`  (no boxscore for week ${w})`);
  }
}

const memberName = new Map<string, string>();
for (const m of core.members ?? []) {
  const nm = `${m.firstName ?? ""} ${m.lastName ?? ""}`.trim() || m.displayName || "Manager";
  memberName.set(m.id, nm);
}

// ESPN teams in id order -> app slot_number 1..N
const espnTeams = [...core.teams].sort((a, b) => a.id - b.id);
const teamName = (t: any) => (t.name || `${t.location ?? ""} ${t.nickname ?? ""}`.trim() || `Team ${t.id}`);
const slotOf = new Map<number, number>(); // espn teamId -> slot_number
espnTeams.forEach((t, i) => slotOf.set(t.id, i + 1));

const client = new pg.Client({
  connectionString: poolerUrl(),
  ...PG_OPTIONS,
});

function poolerUrl(): string {
  const raw = process.env.SUPABASE_DB_URL2;
  const pw = process.env.SUPABASE_PW;
  if (!raw || !pw) throw new Error("Need SUPABASE_DB_URL2 and SUPABASE_PW in .env.local");
  const scheme = raw.indexOf("://"), at = raw.lastIndexOf("@");
  const user = raw.slice(scheme + 3, at).split(":")[0];
  return `${raw.slice(0, scheme + 3)}${user}:${encodeURIComponent(pw)}@${raw.slice(at + 1)}`;
}

await client.connect();
try {
  await asCommissioner();
  const playerMap = await buildPlayerMap();

  // ---- resolve every ESPN player we reference --------------------------
  const unmatched = new Map<number, string>();
  const resolve = (pl: any): string | null => {
    if (!pl) return null;
    if (pl.defaultPositionId === 16) {
      const abbr = appAbbr(PRO_TEAM[pl.proTeamId] ?? "");
      const id = `DST_${abbr}`;
      return abbr ? id : null;
    }
    const id = playerMap.get(String(pl.id));
    if (!id) unmatched.set(pl.id, pl.fullName ?? String(pl.id));
    return id ?? null;
  };

  // ---- gather rosters, draft, txns, matchups, lineups ------------------
  const rosterRows: { espnTeam: number; playerId: string; drafted: boolean }[] = [];
  const draftedBy = new Map<string, number>(); // playerId -> espn team that drafted
  for (const p of core.draftDetail?.picks ?? []) {
    const pid = playerMap.get(String(p.playerId));
    if (pid) draftedBy.set(pid, p.teamId);
  }
  for (const t of core.teams) {
    for (const e of t.roster?.entries ?? []) {
      const pid = resolve(e.playerPoolEntry?.player);
      if (pid) rosterRows.push({ espnTeam: t.id, playerId: pid, drafted: draftedBy.get(pid) === t.id });
    }
  }

  const lineupRows: { espnTeam: number; week: number; playerId: string; slot: string }[] = [];
  const espnTeamTotals = new Map<string, number>(); // `${espnTeam}:${week}` -> ESPN points
  for (const [w, box] of boxes) {
    for (const g of box.schedule ?? []) {
      if ((g.matchupPeriodId ?? g.id) == null) continue;
      for (const side of ["home", "away"] as const) {
        const s = g[side];
        if (!s || s.teamId == null) continue;
        espnTeamTotals.set(`${s.teamId}:${w}`, s.totalPoints ?? 0);
        const entries = s.rosterForCurrentScoringPeriod?.entries ?? [];
        for (const e of entries) {
          const pid = resolve(e.playerPoolEntry?.player);
          if (!pid) continue;
          lineupRows.push({ espnTeam: s.teamId, week: w, playerId: pid, slot: SLOT[e.lineupSlotId] ?? "BN" });
        }
      }
    }
  }

  const matchupRows: any[] = [];
  for (const g of core.schedule ?? []) {
    const mp = g.matchupPeriodId;
    if (mp == null || mp > 13) continue; // regular season only for v1
    matchupRows.push({
      week: mp,
      home: g.home?.teamId, away: g.away?.teamId ?? null,
      homePts: g.home?.totalPoints ?? 0, awayPts: g.away?.totalPoints ?? 0,
      winner: g.winner,
    });
  }

  const txnRows: any[] = [];
  for (const tx of core.transactions ?? []) {
    if (tx.status && tx.status !== "EXECUTED") continue;
    for (const it of tx.items ?? []) {
      let type: string | null = null;
      let team: number | null = null;
      const pid = playerMap.get(String(it.playerId));
      if (it.type === "ADD") { type = tx.type === "WAIVER" ? "waiver_add" : "add"; team = it.toTeamId; }
      else if (it.type === "DROP") { type = "drop"; team = it.fromTeamId; }
      else if (it.type === "TRADE") { type = "trade"; team = it.toTeamId; }
      if (!type || !team || !pid) continue;
      txnRows.push({
        type, espnTeam: team, playerId: pid,
        week: tx.scoringPeriodId || MAX_WEEK, bid: tx.bidAmount || null,
        note: memberName.get(tx.memberId) ?? "",
      });
    }
  }

  // ---- report ----------------------------------------------------------
  console.log(`\n=== ${LEAGUE_NAME} ${SEASON} — import plan ===`);
  console.log(`teams:            ${espnTeams.length}`);
  console.log(`roster players:   ${rosterRows.length}`);
  console.log(`draft picks:      ${(core.draftDetail?.picks ?? []).length}`);
  console.log(`transactions:     ${txnRows.length} (from ${(core.transactions ?? []).length} ESPN rows)`);
  console.log(`matchups (reg):   ${matchupRows.length}`);
  console.log(`lineup entries:   ${lineupRows.length} across weeks ${[...boxes.keys()].join(",")}`);
  console.log(`unmatched players:${unmatched.size}`);
  if (unmatched.size) for (const [id, nm] of unmatched) console.log(`   ! ${id}  ${nm}`);

  if (!COMMIT) {
    console.log(`\nDry run only. Re-run with --commit to write.`);
    process.exit(0);
  }

  // ---- WRITE -----------------------------------------------------------
  console.log(`\nWriting…`);
  await client.query("delete from public.leagues where name = $1 and season = $2", [LEAGUE_NAME, SEASON]);

  const { rows: lrow } = await client.query(
    `insert into public.leagues
       (name, season, commissioner_id, team_count, current_week,
        regular_season_weeks, playoff_start_week, playoff_teams,
        status, draft_type, waiver_type)
     values ($1,$2,$3,$4,$5,13,14,4,'in_season','snake','priority')
     returning id`,
    [LEAGUE_NAME, SEASON, COMMISSIONER, espnTeams.length, MAX_WEEK],
  );
  const leagueId = lrow[0].id;
  console.log(`  league ${leagueId}`);

  // teams (placeholders already seeded by slot_number) -------------------
  const teamIdBySlot = new Map<number, string>();
  {
    const { rows } = await client.query<{ id: string; slot_number: number }>(
      "select id, slot_number from public.teams where league_id = $1", [leagueId]);
    for (const r of rows) teamIdBySlot.set(r.slot_number, r.id);
  }
  const teamIdByEspn = new Map<number, string>();
  for (const t of espnTeams) {
    const slot = slotOf.get(t.id)!;
    const appId = teamIdBySlot.get(slot)!;
    teamIdByEspn.set(t.id, appId);
    const [color, secondary] = PALETTE[(slot - 1) % PALETTE.length];
    const abbr = (t.abbrev ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5) || `T${slot}`;
    await client.query(
      `update public.teams
         set name = $2, abbreviation = $3, color = $4, secondary_color = $5,
             logo_url = $6, owner_id = case when $7 then $8::uuid else null end
       where id = $1`,
      [appId, teamName(t), abbr, color, secondary, t.logo ?? null,
       t.id === COMMISH_ESPN_TEAM, COMMISSIONER],
    );
  }

  // rosters --------------------------------------------------------------
  for (const r of rosterRows) {
    await client.query(
      `insert into public.roster_players (league_id, team_id, player_id, acquired_via)
       values ($1,$2,$3,$4) on conflict do nothing`,
      [leagueId, teamIdByEspn.get(r.espnTeam), r.playerId, r.drafted ? "draft" : "free_agent"],
    );
  }
  console.log(`  rosters: ${rosterRows.length}`);

  // draft ----------------------------------------------------------------
  const { rows: drow } = await client.query(
    `insert into public.drafts (league_id, type, status, rounds, completed_at)
     values ($1,'snake','complete',16, now()) returning id`, [leagueId]);
  const draftId = drow[0].id;
  for (const p of core.draftDetail?.picks ?? []) {
    const pid = playerMap.get(String(p.playerId)) ?? null;
    await client.query(
      `insert into public.draft_picks
         (draft_id, league_id, pick_number, round, round_pick, team_id, player_id, picked_at)
       values ($1,$2,$3,$4,$5,$6,$7, now())`,
      [draftId, leagueId, p.overallPickNumber, p.roundId, p.roundPickNumber,
       teamIdByEspn.get(p.teamId), pid],
    );
  }
  console.log(`  draft picks: ${(core.draftDetail?.picks ?? []).length}`);

  // transactions ---------------------------------------------------------
  for (const t of txnRows) {
    await client.query(
      `insert into public.transactions
         (league_id, team_id, type, player_id, bid_amount, season, week, note, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [leagueId, teamIdByEspn.get(t.espnTeam), t.type, t.playerId, t.bid, SEASON, t.week, t.note, COMMISSIONER],
    );
  }
  console.log(`  transactions: ${txnRows.length}`);

  // matchups -------------------------------------------------------------
  // Insert every matchup as 'scheduled' for now, even the decided ones:
  // recompute_matchup_scores refuses to touch a 'final' row (it freezes a
  // finished game's score), so a matchup marked final here with its 0
  // placeholder would keep that 0 forever. We finalize the decided ones
  // *after* the score roll-up below instead.
  for (const m of matchupRows) {
    await client.query(
      `insert into public.matchups
         (league_id, season, week, home_team_id, away_team_id, home_score, away_score, status)
       values ($1,$2,$3,$4,$5,0,0,'scheduled')`,
      [leagueId, SEASON, m.week, teamIdByEspn.get(m.home), m.away ? teamIdByEspn.get(m.away) : null],
    );
  }
  console.log(`  matchups: ${matchupRows.length}`);

  // lineups (as system, so the lineup lock accepts past weeks) -----------
  await client.query("select set_config('request.jwt.claims','',true)");
  let lu = 0;
  for (const r of lineupRows) {
    await client.query(
      `insert into public.lineup_entries (league_id, team_id, season, week, player_id, slot_key)
       values ($1,$2,$3,$4,$5,$6)
       on conflict (team_id, season, week, player_id) do nothing`,
      [leagueId, teamIdByEspn.get(r.espnTeam), SEASON, r.week, r.playerId, r.slot],
    );
    lu++;
  }
  await asCommissioner();
  console.log(`  lineup entries: ${lu}`);

  // self-compute scoring + matchup totals from the app's own feeds -------
  await client.query("select public.recompute_season_scores($1)", [leagueId]);
  for (let w = 1; w <= MAX_WEEK; w++) {
    await client.query("select public.recompute_matchup_scores($1,$2,$3)", [leagueId, SEASON, w]);
  }
  console.log(`  scores computed for weeks 1-${MAX_WEEK}`);

  // Now that the real totals are in, freeze the decided games as 'final'
  // (the score roll-up above only runs on non-final rows).
  for (const m of matchupRows) {
    if (!m.winner || m.winner === "UNDECIDED") continue;
    await client.query(
      `update public.matchups set status = 'final'
         where league_id = $1 and season = $2 and week = $3 and home_team_id = $4`,
      [leagueId, SEASON, m.week, teamIdByEspn.get(m.home)],
    );
  }

  console.log(`\nDone. League ${leagueId} — /l/${leagueId}`);
} finally {
  await client.end();
}

async function asCommissioner() {
  await client.query(
    `select set_config('request.jwt.claims',
       json_build_object('sub',$1::text,'role','authenticated')::text, false)`,
    [COMMISSIONER],
  );
}

async function buildPlayerMap(): Promise<Map<string, string>> {
  const { rows } = await client.query<{ id: string; espn_id: string }>(
    "select id, espn_id from public.nfl_players where espn_id is not null");
  const m = new Map<string, string>();
  for (const r of rows) m.set(String(r.espn_id), r.id);
  return m;
}
