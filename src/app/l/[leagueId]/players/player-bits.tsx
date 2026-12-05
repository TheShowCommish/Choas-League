import type { PositionRank } from "@/lib/position-ranks";
import type { Team } from "@/lib/types";
import { TeamCrest } from "../team-theme";

/**
 * The player's rank at his position, the way ESPN and Sleeper show it:
 * "WR8", "QB3", a single chip that says production and position at once.
 * Accent-filled so it carries down a long list -- this is the one number
 * a manager scans a player page for. The top line at a position is bold;
 * everyone else keeps the same chip in a quieter weight.
 *
 * Nothing shows for a player with no rank (he has not scored), which is
 * also how ESPN leaves an unplayed man.
 */
export function PosRankBadge({
  rank,
  size = "sm",
}: {
  rank: PositionRank | undefined;
  size?: "sm" | "lg";
}) {
  if (!rank) return null;

  // Top ~12 at a position is roughly the weekly starter line, so it is
  // the threshold worth filling in rather than outlining.
  const starter = rank.rank <= 12;
  const dims =
    size === "lg" ? "px-2.5 py-1 text-sm" : "px-1.5 py-0.5 text-xs";

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-md font-bold tabular-nums ${dims} ${
        starter
          ? "bg-accent text-black"
          : "border border-accent/40 bg-accent/10 text-accent"
      }`}
      title={`${rank.code}${rank.rank} of ${rank.total} at ${rank.code} · ${rank.points.toFixed(1)} pts`}
    >
      {rank.code}
      {rank.rank}
    </span>
  );
}

/**
 * A player's headshot, sized for a row or a card.
 *
 * Plain <img>, never next/image: the file is served from ESPN's CDN (the
 * same reasoning as the club crests) and a page of fifty would otherwise
 * put fifty optimisation requests through the server for artwork that
 * never changes. Fixed width/height so a missing or slow image cannot
 * shift the layout, and a graceful initials fallback when the feed gave
 * us no portrait. Decorative: the name sits beside it as real text, so
 * the image is aria-hidden rather than repeating it.
 */
export function Headshot({
  url,
  name,
  size = 28,
}: {
  url: string | null;
  name: string;
  size?: number;
}) {
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt=""
        aria-hidden
        width={size}
        height={size}
        loading="lazy"
        className="shrink-0 rounded-full border border-border bg-surface-2 object-cover"
        style={{ width: size, height: size }}
      />
    );
  }

  const initials =
    name
      .split(/\s+/)
      .map((part) => part[0])
      .filter(Boolean)
      .slice(0, 2)
      .join("")
      .toUpperCase() || "?";

  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full border border-border bg-surface-2 font-semibold text-muted"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {initials}
    </span>
  );
}

/**
 * Who, if anyone, has this player: the owning club's crest and name, or a
 * coloured chip that says he is there for the taking.
 *
 * Colour carries the state at a glance down a long list -- green for a
 * free agent, accent for the waiver window, a neutral crest for taken --
 * and the word repeats it for anyone who can't tell the three apart.
 */
export function AvailabilityChip({
  team,
  ownerName,
  onWaivers,
}: {
  team: Team | null;
  ownerName: string | null;
  onWaivers: boolean;
}) {
  if (team) {
    return (
      <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-border bg-surface-2 px-2 py-0.5 text-xs text-muted">
        <TeamCrest
          logoUrl={team.logo_url}
          abbreviation={team.abbreviation}
          name={team.name}
          color={team.color}
          secondary={team.secondary_color}
          size={16}
        />
        <span className="truncate">{team.name}</span>
      </span>
    );
  }

  // A team the league context could not resolve -- removed mid-season, say
  // -- or, on the watchlist, the "Rostered by X" line, where the owner is
  // known by name only. max-w-full + truncate keep a long franchise name
  // from pushing a narrow card sideways.
  if (ownerName) {
    return (
      <span className="inline-flex max-w-full items-center rounded-full border border-border bg-surface-2 px-2 py-0.5 text-xs text-muted">
        <span className="truncate">{ownerName}</span>
      </span>
    );
  }

  if (onWaivers) {
    return (
      <span className="inline-flex shrink-0 items-center rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-accent">
        Waivers
      </span>
    );
  }

  return (
    <span className="inline-flex shrink-0 items-center rounded-full border border-positive/40 bg-positive/10 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-positive">
      Free agent
    </span>
  );
}
