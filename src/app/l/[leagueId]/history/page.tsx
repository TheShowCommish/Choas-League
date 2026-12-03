import { getLeagueContext } from "@/lib/league";
import { createClient } from "@/lib/supabase/server";
import HistoryExplorer from "./history-explorer";

/**
 * League History — the archive of seasons the app never scored itself
 * (imported from a prior home, e.g. ESPN). Three reads of the same flat
 * table: a champions timeline, an all-time manager leaderboard, and the
 * full final standings of every past season.
 *
 * Everything is derived here from league_history rows; the table has no
 * client write path, and the page is a pure server render (the only
 * interactivity is native <details> on each season).
 */

interface HistRow {
  season: number;
  team_name: string;
  manager: string;
  wins: number;
  losses: number;
  ties: number;
  points_for: number;
  points_against: number;
  playoff_seed: number | null;
  final_rank: number | null;
}

function winPct(w: number, l: number, t: number): number {
  const g = w + l + t;
  return g > 0 ? (w + 0.5 * t) / g : 0;
}

/** 1st → "1st", 2nd → "2nd", 3rd → "3rd", else Nth. */
function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]);
}

interface ManagerStat {
  manager: string;
  titles: number;
  runnerUps: number;
  seasons: number;
  w: number;
  l: number;
  t: number;
  pf: number;
  best: number;
}

interface LeagueRecord {
  icon: string;
  label: string;
  value: string;
  sub: string;
}

/** The "fun stuff" — league superlatives derived from season rows. */
function computeRecords(rows: HistRow[], managers: ManagerStat[]): LeagueRecord[] {
  const out: LeagueRecord[] = [];
  const pf = (r: HistRow) => Number(r.points_for);
  const pa = (r: HistRow) => Number(r.points_against);

  // Dynasty — most titles
  const dyn = [...managers].sort((a, b) => b.titles - a.titles)[0];
  if (dyn && dyn.titles > 0)
    out.push({ icon: "🏆", label: "Dynasty", value: dyn.manager, sub: `${dyn.titles} championship${dyn.titles === 1 ? "" : "s"}` });

  // Points king — most all-time PF
  const king = [...managers].sort((a, b) => b.pf - a.pf)[0];
  if (king)
    out.push({ icon: "💰", label: "All-time points", value: king.manager, sub: `${king.pf.toFixed(0)} PF across ${king.seasons} seasons` });

  // Explosion — highest single-season PF
  const boom = [...rows].sort((a, b) => pf(b) - pf(a))[0];
  if (boom)
    out.push({ icon: "📈", label: "Highest-scoring season", value: `${boom.manager}`, sub: `${pf(boom).toFixed(0)} PF in ${boom.season}` });

  // Deep freeze — lowest single-season PF
  const cold = [...rows].sort((a, b) => pf(a) - pf(b))[0];
  if (cold)
    out.push({ icon: "🧊", label: "Coldest season", value: `${cold.manager}`, sub: `${pf(cold).toFixed(0)} PF in ${cold.season}` });

  // Steady hand — best win% (min 3 seasons)
  const eligible = managers.filter((m) => m.seasons >= 3);
  const steady = [...eligible].sort((a, b) => winPct(b.w, b.l, b.t) - winPct(a.w, a.l, a.t))[0];
  if (steady)
    out.push({ icon: "🎯", label: "Best win %", value: steady.manager, sub: `${winPct(steady.w, steady.l, steady.t).toFixed(3)} over ${steady.seasons} seasons` });

  // Punching bag — most single-season PA
  const bag = [...rows].sort((a, b) => pa(b) - pa(a))[0];
  if (bag)
    out.push({ icon: "🛡️", label: "Most points against", value: `${bag.manager}`, sub: `${pa(bag).toFixed(0)} PA in ${bag.season}` });

  // Hard luck — biggest gap between scoring rank and finish within a season
  let hardLuck: { row: HistRow; gap: number } | null = null;
  const bySeason = new Map<number, HistRow[]>();
  for (const r of rows) (bySeason.get(r.season) ?? bySeason.set(r.season, []).get(r.season)!).push(r);
  for (const [, list] of bySeason) {
    const byPf = [...list].sort((a, b) => pf(b) - pf(a));
    byPf.forEach((r, i) => {
      const pfRank = i + 1;
      const finish = r.final_rank ?? list.length;
      const gap = finish - pfRank; // scored high, finished low
      if (gap > 0 && (!hardLuck || gap > hardLuck.gap || (gap === hardLuck.gap && pf(r) > pf(hardLuck.row))))
        hardLuck = { row: r, gap };
    });
  }
  if (hardLuck)
    out.push({ icon: "💔", label: "Hard-luck season", value: `${(hardLuck as { row: HistRow }).row.manager}`, sub: `${pf((hardLuck as { row: HistRow }).row).toFixed(0)} PF but ${ordinal((hardLuck as { row: HistRow }).row.final_rank ?? 0)} in ${(hardLuck as { row: HistRow }).row.season}` });

  // Backdoor champ — title winner with the most points against
  const champs = rows.filter((r) => r.final_rank === 1).sort((a, b) => pa(b) - pa(a));
  if (champs[0])
    out.push({ icon: "🍀", label: "Won it ugly", value: `${champs[0].manager}`, sub: `champ with ${pa(champs[0]).toFixed(0)} PA in ${champs[0].season}` });

  return out;
}

export default async function HistoryPage({
  params,
}: {
  params: Promise<{ leagueId: string }>;
}) {
  const { leagueId } = await params;
  const { league } = await getLeagueContext(leagueId);
  const supabase = await createClient();

  const { data } = await supabase
    .from("league_history")
    .select("*")
    .eq("league_id", leagueId)
    .order("season", { ascending: false })
    .order("final_rank", { ascending: true, nullsFirst: false });

  const rows = (data ?? []) as HistRow[];

  if (rows.length === 0) {
    return (
      <div className="space-y-4">
        <div>
          <span className="eyebrow mb-2">Hall of records</span>
          <h1 className="h1">League History</h1>
        </div>
        <div className="card">
          <p className="font-medium">No history yet</p>
          <p className="muted mt-0.5">
            Past seasons appear here once a league&rsquo;s history has been
            imported.
          </p>
        </div>
      </div>
    );
  }

  const seasons = [...new Set(rows.map((r) => r.season))].sort((a, b) => b - a);
  const firstYear = seasons[seasons.length - 1];
  const lastYear = seasons[0];
  const bySeason = new Map<number, HistRow[]>();
  for (const r of rows) {
    const list = bySeason.get(r.season) ?? [];
    list.push(r);
    bySeason.set(r.season, list);
  }
  const champions = seasons
    .map((s) => ({
      season: s,
      row: (bySeason.get(s) ?? []).find((r) => r.final_rank === 1) ?? null,
    }))
    .filter((c): c is { season: number; row: HistRow } => c.row !== null);

  // All-time, grouped by manager.
  const mgr = new Map<string, ManagerStat>();
  for (const r of rows) {
    const key = r.manager || "—";
    const m =
      mgr.get(key) ??
      { manager: key, titles: 0, runnerUps: 0, seasons: 0, w: 0, l: 0, t: 0, pf: 0, best: 99 };
    m.seasons += 1;
    m.w += r.wins;
    m.l += r.losses;
    m.t += r.ties;
    m.pf += Number(r.points_for);
    if (r.final_rank === 1) m.titles += 1;
    if (r.final_rank === 2) m.runnerUps += 1;
    if (r.final_rank && r.final_rank < m.best) m.best = r.final_rank;
    mgr.set(key, m);
  }
  const managers = [...mgr.values()].sort(
    (a, b) =>
      b.titles - a.titles ||
      winPct(b.w, b.l, b.t) - winPct(a.w, a.l, a.t) ||
      b.pf - a.pf,
  );
  const mostTitles = managers[0]?.titles ?? 0;
  const records = computeRecords(rows, managers);

  return (
    <div className="space-y-8">
      {/* Hero */}
      <header className="field-grid card-spine relative overflow-hidden rounded-xl border border-border p-5 md:p-7">
        <span className="eyebrow mb-3">Hall of records</span>
        <h1 className="font-display text-3xl font-bold tracking-tight md:text-5xl">
          LEAGUE <span className="text-accent text-glow">HISTORY</span>
        </h1>
        <p className="muted mt-2">
          {league.name} &middot; {firstYear}&ndash;{lastYear}
        </p>
        <dl className="mt-5 grid grid-cols-3 gap-3 sm:max-w-md">
          {[
            { k: "Seasons", v: seasons.length },
            { k: "Managers", v: managers.length },
            { k: "Champions", v: new Set(champions.map((c) => c.row.manager)).size },
          ].map((s) => (
            <div key={s.k} className="rounded-lg border border-border bg-surface-2/60 px-3 py-2">
              <dd className="score text-2xl leading-none md:text-3xl">{s.v}</dd>
              <dt className="mt-1 text-[10px] font-semibold tracking-wider text-muted uppercase">
                {s.k}
              </dt>
            </div>
          ))}
        </dl>
      </header>

      {/* Record book — the fun superlatives */}
      {records.length > 0 ? (
        <section className="space-y-3">
          <h2 className="eyebrow">Record book</h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {records.map((r) => (
              <div key={r.label} className="card-tight card-spine p-3">
                <div className="flex items-start gap-2.5">
                  <span className="text-xl leading-none" aria-hidden>
                    {r.icon}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold tracking-wider text-muted uppercase">
                      {r.label}
                    </div>
                    <div className="mt-0.5 truncate font-display font-semibold">
                      {r.value}
                    </div>
                    <div className="muted mt-0.5 text-xs leading-snug">{r.sub}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Interactive explorer: franchise PF/PA + head-to-head */}
      <HistoryExplorer rows={rows} />

      {/* Champions timeline */}
      <section className="space-y-3">
        <h2 className="eyebrow">Champions</h2>
        <ol className="grid gap-2 sm:grid-cols-2">
          {champions.map(({ season, row }) => (
            <li
              key={season}
              className="card-spine card-tight flex items-center gap-3 p-3"
            >
              <Trophy />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className="score text-lg text-accent">{season}</span>
                  <span className="truncate font-semibold">{row.team_name}</span>
                </div>
                <p className="muted truncate text-xs">
                  {row.manager} &middot; {row.wins}-{row.losses}
                  {row.ties ? `-${row.ties}` : ""} &middot;{" "}
                  {Number(row.points_for).toFixed(0)} PF
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* All-time manager leaderboard */}
      <section className="space-y-3">
        <h2 className="eyebrow">All-time managers</h2>

        {/* Desktop table */}
        <div className="card-tight hidden md:block">
          <table className="table">
            <thead>
              <tr>
                <th className="w-8">#</th>
                <th>Manager</th>
                <th className="text-center">Titles</th>
                <th className="text-right">Seasons</th>
                <th className="text-right">W-L-T</th>
                <th className="text-right">Win%</th>
                <th className="text-right">Total PF</th>
                <th className="text-right">Best</th>
              </tr>
            </thead>
            <tbody>
              {managers.map((m, i) => (
                <tr key={m.manager}>
                  <td className="text-muted tabular-nums">{i + 1}</td>
                  <td className="font-medium">{m.manager}</td>
                  <td className="text-center">
                    {m.titles > 0 ? (
                      <span
                        className={`score ${
                          m.titles === mostTitles ? "text-accent text-glow" : ""
                        }`}
                      >
                        {"🏆".repeat(Math.min(m.titles, 3))}
                        {m.titles > 3 ? ` ${m.titles}` : ""}
                      </span>
                    ) : (
                      <span className="text-muted">&mdash;</span>
                    )}
                  </td>
                  <td className="score text-right text-muted">{m.seasons}</td>
                  <td className="score text-right">
                    {m.w}-{m.l}
                    {m.t ? `-${m.t}` : ""}
                  </td>
                  <td className="score text-right">
                    {winPct(m.w, m.l, m.t).toFixed(3)}
                  </td>
                  <td className="score text-right text-muted">
                    {m.pf.toFixed(0)}
                  </td>
                  <td className="score text-right text-muted">
                    {m.best < 99 ? ordinal(m.best) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile cards */}
        <ul className="space-y-2 md:hidden">
          {managers.map((m, i) => (
            <li key={m.manager} className="card-tight flex items-center gap-3 p-3">
              <span className="score w-6 shrink-0 text-center text-muted">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{m.manager}</p>
                <p className="muted text-xs">
                  {m.seasons} seasons &middot; {m.w}-{m.l}
                  {m.t ? `-${m.t}` : ""} &middot; {winPct(m.w, m.l, m.t).toFixed(3)}
                </p>
              </div>
              <span className="shrink-0 text-right">
                {m.titles > 0 ? (
                  <span
                    className={`score text-base ${
                      m.titles === mostTitles ? "text-accent text-glow" : ""
                    }`}
                  >
                    {m.titles}&times; &#127942;
                  </span>
                ) : (
                  <span className="text-xs text-muted">{ordinal(m.best)}</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* Per-season standings */}
      <section className="space-y-3">
        <h2 className="eyebrow">By season</h2>
        <div className="space-y-2">
          {seasons.map((season, idx) => {
            const standings = [...(bySeason.get(season) ?? [])].sort(
              (a, b) => (a.final_rank ?? 99) - (b.final_rank ?? 99),
            );
            const champ = standings.find((r) => r.final_rank === 1);
            return (
              <details
                key={season}
                open={idx === 0}
                className="card-tight overflow-hidden"
              >
                <summary className="flex cursor-pointer list-none items-center gap-3 p-3 hover:bg-surface-2/50">
                  <span className="score text-xl text-accent">{season}</span>
                  <span className="min-w-0 flex-1 truncate text-sm">
                    <span className="text-muted">Champion: </span>
                    <span className="font-medium">{champ?.team_name ?? "—"}</span>
                    {champ ? (
                      <span className="muted"> ({champ.manager})</span>
                    ) : null}
                  </span>
                  <span className="pill shrink-0">{standings.length} teams</span>
                </summary>
                <div className="table-scroll border-t border-border">
                  <table className="table">
                    <thead>
                      <tr>
                        <th className="w-8">#</th>
                        <th>Team</th>
                        <th>Manager</th>
                        <th className="text-right">W-L-T</th>
                        <th className="text-right">PF</th>
                        <th className="text-right">PA</th>
                      </tr>
                    </thead>
                    <tbody>
                      {standings.map((r) => {
                        const champed = r.final_rank === 1;
                        return (
                          <tr key={r.team_name} className={champed ? "bg-accent/5" : ""}>
                            <td
                              className={
                                champed
                                  ? "score text-accent"
                                  : "text-muted tabular-nums"
                              }
                            >
                              {r.final_rank ?? "—"}
                            </td>
                            <td className="font-medium">
                              {champed ? "🏆 " : ""}
                              {r.team_name}
                            </td>
                            <td className="muted text-xs">{r.manager}</td>
                            <td className="score text-right">
                              {r.wins}-{r.losses}
                              {r.ties ? `-${r.ties}` : ""}
                            </td>
                            <td className="score text-right">
                              {Number(r.points_for).toFixed(0)}
                            </td>
                            <td className="score text-right text-muted">
                              {Number(r.points_against).toFixed(0)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </details>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function Trophy() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--accent)"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="size-6 shrink-0"
    >
      <path d="M8 4h8v4a4 4 0 0 1-8 0Z" />
      <path d="M8 5.5H5.5V7a2.5 2.5 0 0 0 2.5 2.5" />
      <path d="M16 5.5h2.5V7a2.5 2.5 0 0 1-2.5 2.5" />
      <path d="M12 12v4" />
      <path d="M9 20h6" />
      <path d="M10 16h4v4h-4Z" />
    </svg>
  );
}
