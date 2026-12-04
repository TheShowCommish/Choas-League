import { getLeagueContext } from "@/lib/league";
import { createClient } from "@/lib/supabase/server";
import { getUnreadCount } from "@/lib/notifications-server";
import type { League } from "@/lib/types";
import { TeamThemeVars } from "@/app/theme";
import { ThemeSwitch } from "@/app/theme-switch";
import { LeagueMain } from "./main-width";
import { LeagueSwitcher, type LeagueOption } from "./league-switcher";
import { LeagueNav } from "./nav";
import { NotificationBell } from "./notification-bell";
import Link from "next/link";
import { ChaosMark, Wordmark } from "@/app/wordmark";

interface MembershipRow {
  role: "commissioner" | "member";
  leagues: Pick<League, "id" | "name" | "season"> | null;
}

export default async function LeagueLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ leagueId: string }>;
}) {
  const { leagueId } = await params;
  const { league, isCommissioner, myTeam } = await getLeagueContext(leagueId);

  // The draft room is a once-a-year module, so it stays out of the nav
  // except around the draft itself -- nobody wants a dead tab sitting
  // there for eleven months. It shows while a draft is live or paused
  // (go straight to the board), in the week leading up to a scheduled
  // one, and once it is complete (where the page is now a recap, not a
  // live board). A commissioner also sees a scheduled draft early, to
  // set it up; before any draft row exists they reach setup from Admin.
  const supabase = await createClient();
  const [{ data: draft }, { data: memberships }, unread] = await Promise.all([
    supabase
      .from("drafts")
      .select("status, scheduled_at")
      .eq("league_id", leagueId)
      .maybeSingle(),
    // Every league this manager is in, for the header switcher. RLS
    // already limits league_members to their own rows.
    supabase
      .from("league_members")
      .select("role, leagues(id, name, season)")
      .order("joined_at", { ascending: true })
      .overrideTypes<MembershipRow[]>(),
    getUnreadCount(leagueId),
  ]);

  // A scheduled draft counts as "this week" from seven days out until a
  // day after its slot, so the tab appears in the run-up and lingers
  // through draft day itself.
  const draftWeek = (() => {
    if (!draft || draft.status !== "scheduled" || !draft.scheduled_at) {
      return false;
    }
    const at = new Date(draft.scheduled_at).getTime();
    const now = Date.now();
    const day = 86_400_000;
    return at <= now + 7 * day && at >= now - day;
  })();

  const showDraft =
    draft !== null &&
    (draft.status === "live" ||
      draft.status === "paused" ||
      draft.status === "complete" ||
      (draft.status === "scheduled" && (isCommissioner || draftWeek)));

  const leagues: LeagueOption[] = (memberships ?? [])
    .filter((m) => m.leagues !== null)
    .map((m) => ({
      id: m.leagues!.id,
      name: m.leagues!.name,
      season: m.leagues!.season,
      isCommissioner: m.role === "commissioner",
    }));

  return (
    <div className="flex min-h-full flex-col">
      {/*
        The team theme's colours. Inert unless that theme is picked, so
        this renders the same on every page whatever the manager chose.
        A visitor without a team in this league falls back to the site
        accent rather than to nothing.
      */}
      <TeamThemeVars
        color={myTeam?.color ?? "#ff7a2f"}
        secondary={myTeam?.secondary_color ?? "#c2410c"}
      />

      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3">
          {/* The brand lockup: the mark alone keeps the phone header short;
              the full wordmark appears from md, where there is room for the
              league's own identity to sit beside its name. */}
          <Link
            href={`/l/${leagueId}`}
            aria-label="Chaos League home"
            className="shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <ChaosMark size={30} className="md:hidden" />
            <Wordmark markSize={30} className="hidden md:inline-flex" />
          </Link>

          <div className="min-w-0 flex-1 border-l border-border pl-3">
            <LeagueSwitcher
              current={{
                id: league.id,
                name: league.name,
                season: league.season,
                isCommissioner,
              }}
              leagues={leagues}
            />
            <p className="muted text-xs">
              {league.season} &middot; Week {league.current_week}
              {myTeam && <> &middot; {myTeam.name}</>}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* The bell stays on phones -- an alert is a quick-action cue;
                theme and sign-out move to the More sheet there. */}
            <NotificationBell leagueId={leagueId} unread={unread} />
            <div className="hidden items-center gap-2 md:flex">
              <ThemeSwitch />
              <form action="/auth/signout" method="post">
                <button className="btn btn-sm">Sign out</button>
              </form>
            </div>
          </div>
        </div>

        <LeagueNav
          leagueId={leagueId}
          isCommissioner={isCommissioner}
          showDraft={showDraft}
        />
      </header>

      <LeagueMain>{children}</LeagueMain>
    </div>
  );
}
