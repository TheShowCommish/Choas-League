-- Only count (and only finalize) weeks a league actually played.
--
-- Bug: every team showed one phantom tie. An imported league's standings
-- counted week 12 as a played game even though no manager had a lineup set
-- that week, so both sides scored 0 and the matchup read as a 0-0 tie.
--
-- Two things let that happen:
--   1. finalize_completed_weeks closes a matchup as soon as the NFL week is
--      over, with no check that the league fielded anyone. A league that has
--      not set lineups for a week (a fresh import, a week still ahead of where
--      the import stopped) therefore gets a 0-0 "final".
--   2. The standings view counted any status = 'final' matchup, 0-0 included.
--
-- A fantasy matchup whose both sides scored exactly 0 was never really played
-- -- a started lineup always scores something once stats land. So:
--   * finalize_completed_weeks now skips a league-week with no lineup entries;
--   * the standings view ignores 0-0 finals;
--   * existing 0-0 finals are reverted to 'scheduled' so they stop counting
--     and can finalize properly later, once lineups exist.

-- 1. Don't finalize a league-week the league never fielded a lineup for.
create or replace function public.finalize_completed_weeks(
  p_grace interval default '36:00:00'::interval,
  p_as_of timestamptz default now()
)
returns table(league_id uuid, season integer, week integer, closed integer)
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_role text;
  v_row  record;
  v_ids  uuid[];
  v_n    int;
begin
  v_role := coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role',
    'service_role'
  );

  if v_role <> 'service_role' then
    raise exception 'Only the scheduled jobs can finalize every league';
  end if;

  for v_row in
    select distinct m.league_id, m.season, m.week + m.week_count - 1 as end_week
    from public.matchups m
    join public.leagues l on l.id = m.league_id
    where m.status <> 'final'
      and l.status in ('in_season', 'playoffs')
    order by m.league_id, end_week
  loop
    select array_agg(m.id) into v_ids
      from public.matchups m
      where m.league_id = v_row.league_id
        and m.season = v_row.season
        and m.status <> 'final'
        and m.week + m.week_count - 1 = v_row.end_week
        and not exists (
          select 1
          from generate_series(m.week, v_row.end_week) as w(n)
          where not public.nfl_week_is_complete(
                  v_row.season, w.n, p_grace, p_as_of)
        )
        -- The league actually fielded a lineup somewhere in this matchup's
        -- week range. Without this a week nobody has set lineups for closes
        -- as 0-0 and shows up as a tie in the standings.
        and exists (
          select 1
          from public.lineup_entries le
          where le.league_id = m.league_id
            and le.season = m.season
            and le.week between m.week and v_row.end_week
        );

    if v_ids is not null then
      v_n := public.close_matchups(
        v_row.league_id, v_row.season, v_row.end_week, v_ids);
      if v_n > 0 then
        league_id := v_row.league_id;
        season    := v_row.season;
        week      := v_row.end_week;
        closed    := v_n;
        return next;
      end if;
    end if;
  end loop;
end;
$function$;

-- 2. Standings never count a 0-0 "final" as a played game.
create or replace view public.standings as
with sides as (
  select
    m.league_id,
    m.season,
    m.week,
    m.home_team_id as team_id,
    m.home_score as pf,
    m.away_score as pa,
    m.status,
    m.is_playoff,
    -- A real result: finalized and not a both-sides-zero placeholder.
    (m.status = 'final' and not (m.home_score = 0 and m.away_score = 0)) as played
  from matchups m
  where m.away_team_id is not null
  union all
  select
    m.league_id,
    m.season,
    m.week,
    m.away_team_id as team_id,
    m.away_score as pf,
    m.home_score as pa,
    m.status,
    m.is_playoff,
    (m.status = 'final' and not (m.home_score = 0 and m.away_score = 0)) as played
  from matchups m
  where m.away_team_id is not null
)
select
  t.league_id,
  t.id as team_id,
  t.name as team_name,
  t.owner_id,
  coalesce(count(*) filter (where s.played), 0::bigint) as games_played,
  coalesce(count(*) filter (where s.played and s.pf > s.pa), 0::bigint) as wins,
  coalesce(count(*) filter (where s.played and s.pf < s.pa), 0::bigint) as losses,
  coalesce(count(*) filter (where s.played and s.pf = s.pa), 0::bigint) as ties,
  coalesce(round(sum(s.pf) filter (where s.played), 2), 0::numeric) as points_for,
  coalesce(round(sum(s.pa) filter (where s.played), 2), 0::numeric) as points_against,
  coalesce(
    round(
      sum(
        case
          when s.played and s.pf > s.pa then 1::numeric
          when s.played and s.pf = s.pa then 0.5
          else 0::numeric
        end
      ) / nullif(count(*) filter (where s.played), 0)::numeric,
      4
    ),
    0::numeric
  ) as win_pct
from teams t
  left join sides s on s.team_id = t.id and s.is_playoff = false
group by t.league_id, t.id, t.name, t.owner_id;

-- 3. Revert existing phantom 0-0 finals so they stop counting now (and can
--    finalize for real once the league has lineups for those weeks).
update public.matchups
   set status = 'scheduled'
 where status = 'final'
   and home_score = 0
   and away_score = 0;
