-- =====================================================================
-- 0046  League history — archived final standings from past seasons
--
-- A league that has run for years elsewhere (e.g. imported from ESPN)
-- carries a history the app never played out: champions, final records,
-- points. This is a flat archive of one row per team per past season,
-- enough to drive a History tab (champions timeline, all-time manager
-- leaderboard, per-season standings) without pretending those seasons
-- were scored here.
--
-- Managers are stored as plain text (`manager`): most are not app
-- accounts, and the history predates the app, so there is nothing to
-- foreign-key to. Reading is open to league members, same as any other
-- league-scoped read (is_league_member, see 0044). There is no client
-- write path — rows are loaded server-side (service role / import tool).
-- =====================================================================

create table if not exists public.league_history (
  id              uuid primary key default gen_random_uuid(),
  league_id       uuid not null references public.leagues(id) on delete cascade,
  season          int  not null,
  team_name       text not null,
  manager         text not null default '',
  wins            int  not null default 0,
  losses          int  not null default 0,
  ties            int  not null default 0,
  points_for      numeric(8,1) not null default 0,
  points_against  numeric(8,1) not null default 0,
  -- Regular-season finish (playoff seed) and final finish including the
  -- bracket. final_rank = 1 is the champion.
  playoff_seed    int,
  final_rank      int,
  unique (league_id, season, team_name)
);

create index if not exists league_history_league_idx
  on public.league_history (league_id, season);

alter table public.league_history enable row level security;

-- Read: any member of the league may see its history. Non-members match
-- nothing. No insert/update/delete policy — the archive is loaded by the
-- import tooling under the service role, never from a browser.
drop policy if exists league_history_read on public.league_history;
create policy league_history_read on public.league_history
  for select to authenticated
  using (public.is_league_member(league_id));
