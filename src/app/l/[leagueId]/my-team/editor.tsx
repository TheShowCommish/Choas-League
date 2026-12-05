"use client";

import Link from "next/link";
import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import type { RosterEntry } from "@/lib/roster";
import type { RosterSlot } from "@/lib/types";
import { expandSlots, positionLabel, slotAccepts } from "@/lib/roster-slots";
import {
  autoFill,
  healthyFill,
  isReserveSlot,
  type LineupSpot,
} from "@/lib/lineup";
import { describeInjury, INJURY_CLASS, type InjuryTone } from "@/lib/injury";
import { STAT_BY_KEY } from "@/lib/stats/catalog";
import { useWideScreen } from "@/lib/use-wide-screen";
import {
  DroppedBadge,
  DroppedNote,
  GameStatusText,
  LockBadge,
  LockIcon,
  gameStatus,
  lockReason,
  lockRuleText,
  type LockMode,
} from "../lineup-lock";
import { MatchupChip, type StarterRating } from "./matchup-ratings";
import { saveLineupSlots, dropPlayerById } from "./actions";

/**
 * The lineup, as a board of slots rather than a list of players.
 *
 * Forward-looking and self-saving: every slot the league defines is
 * drawn whether or not anyone is in it, moving a player is a swap, and
 * every swap persists the moment it is made (saveLineupSlots) -- there
 * is no Save button and nothing to forget. A failed save (a move that
 * straddles a kickoff, say) rolls the board back and says why.
 *
 * The matchup rating lives on each row rather than in a separate card:
 * how the defense a starter faces this week fares against his position,
 * so the start/sit call and the evidence for it are one list, not two.
 *
 * Nobody sits outside the board. A player with no saved slot is dealt
 * into one on arrival -- the best available into each empty starting
 * spot, everyone else onto the bench -- and that seating is saved too,
 * so "on the roster but nowhere" is never a state anybody discovers on
 * a Sunday morning. The only players left over are the ones a full
 * roster genuinely has no room for, and they are named as exactly that.
 *
 * Two views over the one board: a table on desktop, a list on phones.
 * A locked player keeps a full-strength row in both -- his controls
 * give way to a padlock chip, not a greyed-out button.
 */
export function LineupEditor({
  leagueId,
  teamId,
  season,
  week,
  slots,
  roster,
  ratings,
  lockMode,
  timeZone,
  editable,
  persistSeed,
}: {
  leagueId: string;
  teamId: string;
  season: number;
  week: number;
  slots: RosterSlot[];
  roster: RosterEntry[];
  /** player id -> opponent matchup rating for the week (T-089). */
  ratings: Record<string, StarterRating>;
  lockMode: LockMode;
  /** The league's timezone, for kickoff times. */
  timeZone: string;
  /**
   * Whether this week can still be changed. The current week and any week
   * ahead of it are editable; a week already in the past is view-only --
   * no swaps, no drops, no auto-save. You cannot rewrite a week that has
   * been played.
   */
  editable: boolean;
  /**
   * Whether to persist the auto-filled seed on mount. True only for the
   * current week, where a just-added waiver pickup must really land in the
   * lineup. A future week is seeded from the current lineup for display
   * and left unsaved until the manager edits it, so an untouched future
   * week keeps mirroring "now" rather than freezing a snapshot.
   */
  persistSeed: boolean;
}) {
  const wide = useWideScreen();

  const byPlayer = useMemo(
    () => new Map(roster.map((r) => [r.playerId, r])),
    [roster],
  );

  // Each player's availability this week, worked out once: on a bye (his
  // NFL team isn't playing) or ruled out (an "out"-tone injury -- OUT,
  // IR, PUP, NFI, suspended). This drives the automatic start-the-healthy
  // -guy fill, the IR gating, and the injury badges on the rows.
  const health = useMemo(
    () =>
      new Map(
        roster.map((r) => {
          const injury = describeInjury(r.player);
          return [
            r.playerId,
            {
              onBye: r.game === null,
              isOut: injury?.tone === "out",
              injuryLabel: injury?.label ?? null,
              injuryTone: injury?.tone ?? null,
            },
          ] as const;
        }),
      ),
    [roster],
  );

  // The roster as the pure lineup helpers want it: every player plus the
  // two availability flags, so autoFill keeps healthy players off IR and
  // healthyFill can bench anyone who can't play.
  const fillRoster = useMemo(
    () =>
      roster.map((r) => ({
        ...r,
        onBye: health.get(r.playerId)?.onBye ?? false,
        isOut: health.get(r.playerId)?.isOut ?? false,
      })),
    [roster, health],
  );

  /** Every individual spot in the league's roster, in order. */
  const spots = useMemo(() => expandSlots(slots), [slots]);

  /**
   * spot key -> player id. Seeded from the saved lineup: players are
   * dealt into the spots matching the slot they were saved into.
   */
  const [placed, setPlaced] = useState<Record<string, string | null>>(() => {
    const next: Record<string, string | null> = {};
    const remaining = new Map<string, string[]>();

    for (const entry of roster) {
      if (!entry.slotKey) continue;
      const list = remaining.get(entry.slotKey) ?? [];
      list.push(entry.playerId);
      remaining.set(entry.slotKey, list);
    }

    for (const spot of spots) {
      next[spot.key] = remaining.get(spot.slotKey)?.shift() ?? null;
    }

    // Anybody the saved lineup did not account for gets a seat now,
    // rather than sitting in a limbo the scoring engine ignores.
    const filled = autoFill(next, spots, fillRoster);
    // Then start the healthy guy: on an editable week, a starter on a
    // bye or ruled out is swapped for the best healthy bench player.
    return editable ? healthyFill(filled, spots, fillRoster) : filled;
  });

  const [openSpot, setOpenSpot] = useState<string | null>(null);
  // Which player's detail card is open. Clicking a name, his opponent or
  // his points opens it; it is a modal over My Team, so closing it (or a
  // browser Back) leaves you exactly where you were rather than on a
  // different page you then have to navigate back from.
  const [modalPlayer, setModalPlayer] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const [error, setError] = useState<string | null>(null);

  /** The player -> slot map a `placed` state saves as ("" = benched/out). */
  function toSlots(p: Record<string, string | null>): Record<string, string> {
    const out: Record<string, string> = {};
    for (const entry of roster) {
      out[entry.playerId] =
        spots.find((s) => p[s.key] === entry.playerId)?.slotKey ?? "";
    }
    return out;
  }

  /**
   * Persists `next`. On refusal the board snaps back to `prev` and the
   * reason is shown -- the only time a swap does not stick is when the
   * server (or the kickoff lock) says no.
   */
  function commit(
    next: Record<string, string | null>,
    prev: Record<string, string | null>,
  ) {
    setError(null);
    startSaving(async () => {
      const result = await saveLineupSlots(
        leagueId,
        teamId,
        season,
        week,
        toSlots(next),
      );
      if (result.error) {
        setError(result.error);
        setPlaced(prev);
      }
    });
  }

  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current) return;
    seeded.current = true;
    // Persist the seed only where it is this week's real lineup. A future
    // week is shown seeded from "now" but not saved until it is edited.
    if (!persistSeed) return;
    // Write when the seed changed the saved lineup -- a waiver pickup
    // that had no slot, or a bye/out starter the healthy-fill just
    // benched. One deliberate write on mount, guarded by the ref so it
    // runs once; the transition keeps it off the render path.
    const now = toSlots(placed);
    const changed = roster.some(
      (entry) => (entry.slotKey ?? "") !== (now[entry.playerId] ?? ""),
    );
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (changed) commit(placed, placed);
    // Once, on mount: persist the seed if it changed anything.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const placedIds = new Set(
    Object.values(placed).filter((id): id is string => id !== null),
  );
  const unassigned = roster.filter((r) => !placedIds.has(r.playerId));

  /** Where a player is sitting right now, if anywhere. */
  function spotOf(playerId: string): string | null {
    return (
      Object.entries(placed).find(([, id]) => id === playerId)?.[0] ?? null
    );
  }

  /**
   * Puts `playerId` in `spotKey`, moving whoever was there to wherever
   * the incoming player came from, and saves. If he came from the
   * unassigned pool, the outgoing player joins it.
   */
  function put(spotKey: string, playerId: string | null) {
    const prev = placed;
    const next = { ...prev };
    const displaced = next[spotKey] ?? null;

    if (playerId === null) {
      next[spotKey] = null;
    } else {
      const from = Object.entries(prev).find(([, id]) => id === playerId)?.[0];
      next[spotKey] = playerId;
      if (from && from !== spotKey) next[from] = displaced;
    }

    setPlaced(next);
    setOpenSpot(null);
    commit(next, prev);
  }

  /** Seats everyone the board can still take, and saves. */
  function fillGaps() {
    const prev = placed;
    const next = autoFill(prev, spots, fillRoster);
    setPlaced(next);
    setOpenSpot(null);
    commit(next, prev);
  }

  const starterSpots = spots.filter((s) => s.isStarter);

  const projectedTotal = starterSpots.reduce((sum, spot) => {
    const id = placed[spot.key];
    return sum + (id ? (byPlayer.get(id)?.points ?? 0) : 0);
  }, 0);

  const emptyStarters = starterSpots.filter((s) => !placed[s.key]).length;

  // "Fill the gaps" only when it would fill something: once the only
  // players who could take an empty starting spot are locked, the
  // button would do nothing, which reads as broken.
  const canFill =
    emptyStarters > 0 &&
    (() => {
      const filled = autoFill(placed, spots, fillRoster);
      return starterSpots.some((s) => !placed[s.key] && filled[s.key]);
    })();

  const lockedCount = roster.filter((entry) => entry.locked).length;
  const allLocked = roster.length > 0 && lockedCount === roster.length;

  // Players the board still has to draw although they are off the
  // roster: dropped after kickoff, locked into this week's lineup.
  const droppedCount = roster.filter((entry) => !entry.onRoster).length;

  const listProps = {
    placed,
    byPlayer,
    openSpot,
    setOpenSpot,
    openPlayer: setModalPlayer,
    roster,
    ratings,
    health,
    spotOf,
    put,
    leagueId,
    teamId,
    lockMode,
    timeZone,
    wide,
    editable,
  };

  const modalEntry = modalPlayer ? byPlayer.get(modalPlayer) : undefined;

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center gap-2 md:gap-3">
        {editable && emptyStarters > 0 && (
          <span className="pill border-negative text-negative">
            {emptyStarters} empty
          </span>
        )}
        {editable && lockedCount > 0 && (
          <span className="badge-locked">
            <LockIcon />
            {allLocked ? "Lineup locked" : `${lockedCount} locked`}
          </span>
        )}
        <span className="muted text-xs">
          {!editable
            ? "View only — this week has been played"
            : saving
              ? "Saving…"
              : "Changes save automatically"}
        </span>
        <span className="pill ml-auto">
          <span className="score">{projectedTotal.toFixed(1)}</span> pts
        </span>
        {editable && canFill && (
          <button
            type="button"
            className={`btn ${wide ? "btn-sm" : "w-full"}`}
            onClick={fillGaps}
          >
            Fill the gaps
          </button>
        )}
      </div>

      {error && <p className="error-box">{error}</p>}

      {editable && (
        <LockRule
          mode={lockMode}
          lockedCount={lockedCount}
          allLocked={allLocked}
          week={week}
          wide={wide}
        />
      )}

      {/* Once, under the lock rule it follows from -- not on every row. */}
      {editable && <DroppedNote count={droppedCount} mine />}

      <SpotList title="Starters" spots={starterSpots} {...listProps} />

      <SpotList
        title="Bench and reserve"
        spots={spots.filter((s) => !s.isStarter)}
        {...listProps}
      />

      {unassigned.length > 0 && (
        <section>
          <h2 className="h2 mb-2">No room on the roster</h2>
          <p className="muted mb-2 text-sm">
            More players than the roster has places for, so there is nowhere
            left to seat these. They score nothing. Drop one, or ask the
            commissioner for a bigger bench.
          </p>
          <ul className="card-tight divide-y divide-border/60">
            {unassigned.map((entry) => (
              <li key={entry.playerId} className="flex items-center gap-3 p-3">
                <PlayerLine
                  entry={entry}
                  timeZone={timeZone}
                  leagueId={leagueId}
                  injury={injuryOf(health, entry.playerId)}
                  onOpen={() => setModalPlayer(entry.playerId)}
                />
                {!editable ? null : entry.locked ? (
                  <LockBadge mode={lockMode} />
                ) : (
                  <DropButton
                    leagueId={leagueId}
                    teamId={teamId}
                    playerId={entry.playerId}
                    playerName={entry.player.full_name}
                    className={wide ? "btn-sm" : ""}
                  />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {modalEntry && (
        <PlayerCardModal
          entry={modalEntry}
          rating={ratings[modalEntry.playerId]}
          injury={injuryOf(health, modalEntry.playerId)}
          timeZone={timeZone}
          leagueId={leagueId}
          onClose={() => setModalPlayer(null)}
        />
      )}
    </div>
  );
}

/**
 * The league's lock rule, next to the lineup it applies to.
 *
 * Desktop always shows it: that is where a lineup is planned, and the
 * rule is part of the plan. A phone only needs it once it bites, so it
 * appears there when somebody is locked, cut to one line.
 */
function LockRule({
  mode,
  lockedCount,
  allLocked,
  week,
  wide,
}: {
  mode: LockMode;
  lockedCount: number;
  allLocked: boolean;
  week: number;
  wide: boolean;
}) {
  if (!wide && lockedCount === 0) return null;

  const now =
    lockedCount === 0
      ? null
      : allLocked
        ? `Week ${week} is locked.`
        : `${lockedCount} ${lockedCount === 1 ? "player is" : "players are"} locked now.`;

  if (!wide) {
    return (
      <p className="note-neutral">
        <LockIcon className="mt-0.5 size-3.5" />
        <span>
          {mode === "weekly_kickoff"
            ? `Lineup locked: week ${week}'s first game has kicked off.`
            : `${lockedCount} locked: ${lockedCount === 1 ? "his game has" : "their games have"} kicked off. Everyone else can still move.`}
        </span>
      </p>
    );
  }

  return (
    <p className="note-neutral">
      <LockIcon className="mt-0.5 size-3.5" />
      <span>
        <span className="font-semibold text-foreground">
          {mode === "weekly_kickoff"
            ? "Lineup lock: first kickoff of the week."
            : "Lineup lock: each player's kickoff."}
        </span>{" "}
        {lockRuleText(mode)}
        {now && <span className="text-foreground"> {now}</span>}
      </span>
    </p>
  );
}

/** A player's week-availability, for gating and the injury badge. */
interface Health {
  onBye: boolean;
  isOut: boolean;
  injuryLabel: string | null;
  injuryTone: InjuryTone | null;
}

interface ListProps {
  placed: Record<string, string | null>;
  byPlayer: Map<string, RosterEntry>;
  openSpot: string | null;
  setOpenSpot: (key: string | null) => void;
  /** Opens a player's detail card (name / opponent / points all call it). */
  openPlayer: (playerId: string | null) => void;
  roster: RosterEntry[];
  ratings: Record<string, StarterRating>;
  /** player id -> this week's availability (bye / out / injury badge). */
  health: Map<string, Health>;
  spotOf: (playerId: string) => string | null;
  put: (spotKey: string, playerId: string | null) => void;
  leagueId: string;
  teamId: string;
  lockMode: LockMode;
  timeZone: string;
  wide: boolean;
  /** View-only (a past week): no swap, fill, drop or auto-save. */
  editable: boolean;
}

/** Everything one spot's row needs, worked out once for both views. */
function spotRow(spot: LineupSpot, props: ListProps) {
  const { placed, byPlayer, openSpot, roster, health } = props;
  const playerId = placed[spot.key];
  const entry = playerId ? byPlayer.get(playerId) : undefined;
  const locked = entry?.locked ?? false;
  const dropped = entry ? !entry.onRoster : false;
  const isOpen = openSpot === spot.key;
  // An injured-reserve slot only accepts a player who is actually out
  // (OUT/IR/PUP/NFI/suspended), never a healthy one.
  const reserve = isReserveSlot(spot);

  const eligible = (r: RosterEntry) =>
    r.playerId !== playerId &&
    (!reserve || health.get(r.playerId)?.isOut === true) &&
    slotAccepts({ eligible_positions: spot.eligiblePositions }, r.player.position);

  // Anyone eligible for this spot who is not locked in place.
  const candidates = roster.filter((r) => !r.locked && eligible(r));
  const lockedOut = roster.filter((r) => r.locked && eligible(r)).length;

  return { entry, locked, dropped, isOpen, candidates, lockedOut, reserve };
}

function SpotList({
  title,
  spots,
  ...props
}: ListProps & { title: string; spots: LineupSpot[] }) {
  if (spots.length === 0) return null;

  return (
    <section>
      <h2 className="h2 mb-2">{title}</h2>
      {props.wide ? (
        <SpotTable spots={spots} {...props} />
      ) : (
        <SpotCards spots={spots} {...props} />
      )}
    </section>
  );
}

/** The injury badge props for a player, or null if he carries none. */
function injuryOf(
  health: Map<string, Health>,
  playerId: string,
): { label: string; tone: InjuryTone } | null {
  const h = health.get(playerId);
  return h?.injuryLabel ? { label: h.injuryLabel, tone: h.injuryTone! } : null;
}

/** A compact injury / bye chip for a lineup row. */
function InjuryBadge({ label, tone }: { label: string; tone: InjuryTone }) {
  return (
    <span
      className={`inline-flex items-center rounded border px-1 text-[10px] font-semibold leading-tight ${INJURY_CLASS[tone]}`}
    >
      {label}
    </span>
  );
}

/** Desktop: a table, one column per thing worth comparing. */
function SpotTable({ spots, ...props }: ListProps & { spots: LineupSpot[] }) {
  const {
    setOpenSpot,
    openPlayer,
    lockMode,
    timeZone,
    leagueId,
    teamId,
    ratings,
    health,
    editable,
  } = props;

  return (
    <div className="card-tight">
      {/* Fixed widths so the starters and bench tables line up
          column for column. */}
      <table className="table table-fixed">
        <thead>
          <tr>
            <th className="w-20 pl-3">Slot</th>
            <th>Player</th>
            <th className="w-44">Matchup</th>
            <th className="w-20 text-right">Pts</th>
            <th className="w-44 pr-3">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {spots.map((spot) => {
            const { entry, locked, dropped, isOpen, candidates, lockedOut } =
              spotRow(spot, props);
            const status = entry
              ? gameStatus(entry.game, entry.player.team_abbr, timeZone)
              : null;
            const rating = entry ? ratings[entry.playerId] : undefined;

            return (
              <Fragment key={spot.key}>
                <tr className={locked ? "bg-surface-2/50" : undefined}>
                  <td className="pl-3 text-xs font-semibold tracking-wide text-muted uppercase">
                    {spot.label}
                  </td>
                  <td>
                    {entry ? (
                      <>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openPlayer(entry.playerId)}
                            className="truncate text-left font-medium hover:text-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                          >
                            {entry.player.full_name}
                          </button>
                          {health.get(entry.playerId)?.injuryLabel && (
                            <InjuryBadge
                              label={health.get(entry.playerId)!.injuryLabel!}
                              tone={health.get(entry.playerId)!.injuryTone!}
                            />
                          )}
                        </div>
                        <span className="muted block truncate text-xs">
                          {positionLabel(entry.player.position)} &middot;{" "}
                          {entry.player.team_abbr ?? "FA"}
                        </span>
                      </>
                    ) : (
                      <span className="muted italic">Empty</span>
                    )}
                  </td>
                  <td className="text-xs">
                    {entry &&
                      (entry.game === null ? (
                        <span className="text-negative">BYE</span>
                      ) : (
                        <div className="flex flex-col items-start gap-1">
                          <button
                            type="button"
                            onClick={() => openPlayer(entry.playerId)}
                            className="tabular-nums hover:text-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                          >
                            <span className="underline decoration-dotted underline-offset-2">
                              {entry.opponent}
                            </span>
                            <span className="muted">
                              {" · "}
                              <GameStatusText status={status} />
                            </span>
                          </button>
                          <MatchupChip leagueId={leagueId} rating={rating} />
                        </div>
                      ))}
                  </td>
                  <td className="text-right">
                    {entry && (
                      <PointsButton
                        entry={entry}
                        onOpen={() => openPlayer(entry.playerId)}
                      />
                    )}
                  </td>
                  <td className="pr-3">
                    <div className="flex flex-wrap items-center justify-end gap-1.5 whitespace-nowrap">
                      {dropped && <DroppedBadge />}
                      {!editable ? null : locked ? (
                        <span title={`Locked: ${lockReason(lockMode)}`}>
                          <LockBadge mode={lockMode} />
                        </span>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="btn btn-sm"
                            aria-expanded={isOpen}
                            onClick={() => setOpenSpot(isOpen ? null : spot.key)}
                          >
                            {entry ? "Swap" : "Fill"}
                            <span className="sr-only"> {spot.label}</span>
                          </button>
                          {entry && (
                            <DropButton
                              leagueId={leagueId}
                              teamId={teamId}
                              playerId={entry.playerId}
                              playerName={entry.player.full_name}
                              className="btn-sm"
                            />
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
                {isOpen && (
                  <tr>
                    <td colSpan={5} className="bg-surface-2/40 p-3">
                      <SwapPanel
                        spot={spot}
                        entry={entry}
                        candidates={candidates}
                        lockedOut={lockedOut}
                        {...props}
                      />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Phone: one row per spot, one thumb-sized action per row. A locked
 * player's row keeps its name and score at full strength; the padlock
 * takes the Swap button's place and the game status sits under his name.
 */
function SpotCards({ spots, ...props }: ListProps & { spots: LineupSpot[] }) {
  const {
    setOpenSpot,
    openPlayer,
    lockMode,
    timeZone,
    leagueId,
    ratings,
    health,
    editable,
  } = props;

  return (
    <ul className="card-tight divide-y divide-border/60 overflow-hidden">
      {spots.map((spot) => {
        const { entry, locked, isOpen, candidates, lockedOut } = spotRow(
          spot,
          props,
        );

        return (
          <li
            key={spot.key}
            className={`px-3 py-2.5 ${locked ? "bg-surface-2/50" : ""}`}
          >
            <div className="flex min-h-11 items-center gap-3">
              <span className="w-11 shrink-0 text-xs font-semibold tracking-wide break-words text-muted uppercase">
                {spot.label}
              </span>

              {entry ? (
                <PlayerLine
                  entry={entry}
                  timeZone={timeZone}
                  stacked
                  leagueId={leagueId}
                  showPoints={false}
                  injury={injuryOf(health, entry.playerId)}
                  onOpen={() => openPlayer(entry.playerId)}
                />
              ) : (
                <span className="muted flex-1 text-sm italic">Empty</span>
              )}

              {entry && (
                <PointsButton
                  entry={entry}
                  onOpen={() => openPlayer(entry.playerId)}
                />
              )}

              {!editable ? null : locked ? (
                <LockBadge mode={lockMode} />
              ) : (
                <button
                  type="button"
                  className="btn min-w-16 shrink-0 px-3"
                  aria-expanded={isOpen}
                  onClick={() => setOpenSpot(isOpen ? null : spot.key)}
                >
                  {entry ? "Swap" : "Fill"}
                  <span className="sr-only"> {spot.label}</span>
                </button>
              )}
            </div>

            {entry && entry.game !== null && ratings[entry.playerId] && (
              <div className="mt-1.5 pl-14">
                <MatchupChip leagueId={leagueId} rating={ratings[entry.playerId]} />
              </div>
            )}

            {isOpen && (
              <div className="mt-2.5 rounded-lg border border-border bg-surface-2/60 p-2">
                <SwapPanel
                  spot={spot}
                  entry={entry}
                  candidates={candidates}
                  lockedOut={lockedOut}
                  {...props}
                />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Who can go into a spot, plus the spot's other moves. */
function SwapPanel({
  spot,
  entry,
  candidates,
  lockedOut,
  spotOf,
  put,
  leagueId,
  teamId,
  timeZone,
  wide,
}: ListProps & {
  spot: LineupSpot;
  entry: RosterEntry | undefined;
  candidates: RosterEntry[];
  /** Eligible players left out of the list because they are locked. */
  lockedOut: number;
}) {
  return (
    <div className="space-y-2">
      {entry && (
        <button
          type="button"
          className={`btn w-full ${wide ? "btn-sm" : ""}`}
          onClick={() => put(spot.key, null)}
        >
          Leave {spot.label} empty
        </button>
      )}

      {candidates.length === 0 ? (
        <p className="muted flex items-start gap-1.5 p-2 text-sm">
          {lockedOut > 0 ? (
            <>
              <LockIcon className="mt-0.5 size-3.5" />
              Everyone else who can play {spot.label} is locked.
            </>
          ) : isReserveSlot(spot) ? (
            "Only a player who is ruled out — OUT, or on IR — can go here."
          ) : (
            "Nobody else on your roster can play here."
          )}
        </p>
      ) : (
        <ul className="max-h-72 divide-y divide-border/60 overflow-y-auto rounded-md border border-border bg-surface">
          {candidates.map((candidate) => {
            const from = spotOf(candidate.playerId);
            return (
              <li key={candidate.playerId}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                  onClick={() => put(spot.key, candidate.playerId)}
                >
                  <PlayerLine entry={candidate} timeZone={timeZone} />
                  <span className="muted shrink-0 text-xs">
                    {from ? "swap" : "add"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {candidates.length > 0 && lockedOut > 0 && (
        <p className="muted flex items-center gap-1.5 px-1 text-xs">
          <LockIcon />
          {lockedOut} locked {lockedOut === 1 ? "player isn't" : "players aren't"}{" "}
          listed.
        </p>
      )}

      {/* On a phone Drop lives here rather than in the row, so each row
          has one action and it can be a full-size target. */}
      {!wide && entry && (
        <DropButton
          leagueId={leagueId}
          teamId={teamId}
          playerId={entry.playerId}
          playerName={entry.player.full_name}
          className="w-full"
          quiet
          label={`Drop ${entry.player.full_name}`}
        />
      )}
    </div>
  );
}

/** The abbreviation of the NFL team a rostered player faces this week. */
function opponentAbbr(entry: RosterEntry): string | null {
  if (!entry.game || !entry.player.team_abbr) return null;
  return entry.game.home_team === entry.player.team_abbr
    ? entry.game.away_team
    : entry.game.home_team;
}

/**
 * The player's NFL opponent for the week, linked to that defense's page
 * (how it has handled his position all year) -- so "who does he play"
 * and "is that a good matchup" are one tap apart. Plain text when there
 * is nowhere useful to point (no league, no opponent).
 */
function OpponentLink({
  leagueId,
  opponent,
  oppAbbr,
  position,
}: {
  leagueId: string;
  opponent: string | null;
  oppAbbr: string | null;
  position: string | null;
}) {
  if (!opponent) return null;
  if (!oppAbbr) return <>{opponent}</>;
  const query = position ? `?team=${oppAbbr}&pos=${position}` : `?team=${oppAbbr}`;
  return (
    <Link
      href={`/l/${leagueId}/defense${query}`}
      className="underline decoration-dotted underline-offset-2 hover:text-accent"
    >
      {opponent}
    </Link>
  );
}

/**
 * A player's fantasy points for the week, as a button that opens his
 * detail card -- the scoring breakdown lives there, alongside the rest.
 * A live score keeps its asterisk. With no breakdown to show (a week not
 * yet played) it is plain text.
 */
function PointsButton({
  entry,
  onOpen,
}: {
  entry: RosterEntry;
  onOpen: () => void;
}) {
  const hasBreakdown = Object.keys(entry.breakdown).length > 0;
  const label = (
    <span className="score">
      {entry.points.toFixed(1)}
      {!entry.isFinal && entry.points !== 0 && " *"}
    </span>
  );

  if (!hasBreakdown) {
    return <span className="shrink-0 text-right tabular-nums">{label}</span>;
  }

  return (
    <button
      type="button"
      onClick={onOpen}
      title="Scoring breakdown"
      className="shrink-0 rounded-md px-1.5 py-0.5 text-right tabular-nums hover:bg-surface-2 hover:text-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
    >
      {label}
    </button>
  );
}

/**
 * How a week's score was earned: each scored stat, the amount, and the
 * points it was worth -- positive in green, negative in red. The same
 * breakdown the player page shows, read in place off the lineup.
 */
function ScoreBreakdown({ entry }: { entry: RosterEntry }) {
  const rows = Object.entries(entry.breakdown).sort(
    (a, b) => Math.abs(b[1].points) - Math.abs(a[1].points),
  );

  if (rows.length === 0) {
    return (
      <p className="muted text-sm">
        Nothing scored {entry.isFinal ? "this week" : "yet"}.
      </p>
    );
  }

  return (
    <div className="overflow-hidden rounded-md border border-border bg-surface">
      <table className="table">
        <tbody>
          {rows.map(([key, item]) => (
            <tr key={key}>
              <td className="py-1.5">{STAT_BY_KEY[key]?.label ?? key}</td>
              <td className="py-1.5 text-right tabular-nums">
                {Number.isInteger(item.value)
                  ? item.value
                  : item.value.toFixed(2)}
              </td>
              <td
                className={`py-1.5 text-right tabular-nums ${
                  item.points < 0 ? "text-negative" : "text-positive"
                }`}
              >
                {item.points > 0 ? "+" : ""}
                {item.points.toFixed(2)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * A player's detail card, over My Team rather than a page away.
 *
 * Opened by tapping his name, his opponent or his points -- so all three
 * answer in place, and closing the card (the X, the backdrop, or Escape)
 * leaves you exactly where you were on the lineup. It gathers everything
 * the row only hints at: who he is and what's wrong with him, the week's
 * matchup and how that defense rates against his position, and the full
 * scoring breakdown. Links to the full profile and defense pages are
 * there for anyone who wants the deep dive, but nobody is forced onto
 * another page to read one number.
 */
function PlayerCardModal({
  entry,
  rating,
  injury,
  timeZone,
  leagueId,
  onClose,
}: {
  entry: RosterEntry;
  rating: StarterRating | undefined;
  injury: { label: string; tone: InjuryTone } | null;
  timeZone: string;
  leagueId: string;
  onClose: () => void;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const p = entry.player;
  const onBye = entry.game === null;
  const status = gameStatus(entry.game, p.team_abbr, timeZone);
  const outlook = describeInjury(p)?.outlook ?? null;
  const oppAbbr = opponentAbbr(entry);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`${p.full_name} detail`}
      onClick={onClose}
    >
      <div
        className="card max-h-[85vh] w-full max-w-md overflow-y-auto rounded-b-none sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start gap-3">
          {/* A plain img: a headshot is an arbitrary remote URL, not a
              next/image-optimised asset. */}
          {p.headshot_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={p.headshot_url}
              alt=""
              aria-hidden
              className="size-14 shrink-0 rounded-full border border-border bg-surface-2 object-cover"
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="h2 truncate">{p.full_name}</h2>
              {injury && <InjuryBadge label={injury.label} tone={injury.tone} />}
            </div>
            <p className="muted text-sm">
              {positionLabel(p.position)} &middot; {p.team_abbr ?? "FA"}
              {p.jersey_number != null && <> &middot; #{p.jersey_number}</>}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="shrink-0 rounded-md px-2 py-1 text-lg text-muted hover:bg-surface-2 hover:text-foreground"
          >
            &times;
          </button>
        </div>

        {injury && outlook && (
          <p
            className={`mb-3 rounded-md border px-2.5 py-1.5 text-sm ${INJURY_CLASS[injury.tone]}`}
          >
            {outlook}
          </p>
        )}

        {/* This week: opponent, status, matchup rating, points. */}
        <div className="mb-3 rounded-lg border border-border bg-surface-2/40 p-3">
          <p className="muted mb-1 text-xs tracking-wide uppercase">
            This week
          </p>
          {onBye ? (
            <p className="text-negative text-sm font-medium">
              On a bye — scores nothing this week.
            </p>
          ) : (
            <>
              <p className="text-sm">
                <span className="font-medium">{entry.opponent}</span>
                {status && (
                  <span className="muted">
                    {" · "}
                    <GameStatusText status={status} />
                  </span>
                )}
              </p>
              {rating && (
                <div className="mt-1.5">
                  <MatchupChip leagueId={leagueId} rating={rating} />
                </div>
              )}
            </>
          )}
          <p className="mt-2 text-sm">
            <span className="score text-lg">{entry.points.toFixed(1)}</span> pts
            {!entry.isFinal && entry.points !== 0 && (
              <span className="muted text-xs"> (live)</span>
            )}
          </p>
        </div>

        {/* Scoring breakdown, the same table the points button used to
            expand inline. */}
        <div className="mb-3">
          <p className="muted mb-1.5 text-xs tracking-wide uppercase">
            Scoring
          </p>
          <ScoreBreakdown entry={entry} />
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href={`/l/${leagueId}/players/${entry.playerId}`}
            className="btn btn-sm btn-primary"
          >
            Full profile
          </Link>
          {!onBye && oppAbbr && (
            <Link
              href={`/l/${leagueId}/defense?team=${oppAbbr}${
                p.position ? `&pos=${p.position}` : ""
              }`}
              className="btn btn-sm"
            >
              How {oppAbbr} defends {positionLabel(p.position)}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Name over a line of detail. `stacked` (the phone row) splits the
 * detail in two -- who he plays, then how it is going -- so neither is
 * truncated away on a narrow screen. With `leagueId` the name links to
 * the player's page and the opponent to that defense; without it (inside
 * a candidate button, where an anchor would be invalid) both are plain.
 */
function PlayerLine({
  entry,
  timeZone,
  stacked = false,
  leagueId,
  showPoints = true,
  injury,
  onOpen,
}: {
  entry: RosterEntry;
  timeZone: string;
  stacked?: boolean;
  /** When set (and no onOpen), the name and opponent become links. */
  leagueId?: string;
  /** Hide the points here when a separate control shows them. */
  showPoints?: boolean;
  /** His injury designation, shown as a badge beside the name. */
  injury?: { label: string; tone: InjuryTone } | null;
  /**
   * Opens his detail card. When set, the name and opponent are buttons
   * that open it in place rather than links that navigate away -- the
   * whole point of the card on My Team.
   */
  onOpen?: () => void;
}) {
  const onBye = entry.game === null;
  const status = gameStatus(entry.game, entry.player.team_abbr, timeZone);

  const opponent = onBye ? (
    entry.opponent
  ) : onOpen ? (
    <button
      type="button"
      onClick={onOpen}
      className="underline decoration-dotted underline-offset-2 hover:text-accent"
    >
      {entry.opponent}
    </button>
  ) : leagueId ? (
    <OpponentLink
      leagueId={leagueId}
      opponent={entry.opponent}
      oppAbbr={opponentAbbr(entry)}
      position={entry.player.position}
    />
  ) : (
    entry.opponent
  );

  const who = (
    <>
      {positionLabel(entry.player.position)} &middot;{" "}
      {entry.player.team_abbr ?? "FA"}
      {onBye ? (
        <span className="text-negative"> &middot; BYE</span>
      ) : (
        <> {opponent}</>
      )}
    </>
  );

  const points = (
    <>
      <span className="score">{entry.points.toFixed(1)}</span> pts
      {!entry.isFinal && entry.points !== 0 && " *"}
    </>
  );

  const name = onOpen ? (
    <button
      type="button"
      onClick={onOpen}
      className="block truncate text-left text-sm font-medium hover:text-accent"
    >
      {entry.player.full_name}
    </button>
  ) : leagueId ? (
    <Link
      href={`/l/${leagueId}/players/${entry.playerId}`}
      className="block truncate text-sm font-medium hover:text-accent"
    >
      {entry.player.full_name}
    </Link>
  ) : (
    <span className="block truncate text-sm font-medium">
      {entry.player.full_name}
    </span>
  );

  return (
    <span className="min-w-0 flex-1">
      {injury ? (
        <span className="flex items-center gap-1.5">
          {name}
          <InjuryBadge label={injury.label} tone={injury.tone} />
        </span>
      ) : (
        name
      )}
      {stacked ? (
        <>
          <span className="muted block truncate text-xs">{who}</span>
          <span className="muted block truncate text-xs tabular-nums">
            {status && (
              <>
                <GameStatusText status={status} />
                {showPoints && <> &middot; </>}
              </>
            )}
            {showPoints && points}
          </span>
        </>
      ) : (
        <span className="muted block truncate text-xs tabular-nums">
          {who}
          {status && (
            <>
              {" · "}
              <GameStatusText status={status} />
            </>
          )}
          {showPoints && (
            <>
              {" · "}
              {points}
            </>
          )}
        </span>
      )}
    </span>
  );
}

/**
 * Calls the drop action directly: a drop takes the player off the
 * roster right away, the same instant-save gesture as a swap.
 *
 * Never drawn for a locked player: a disabled red button reads as an
 * error, and the padlock already says why nothing can be done.
 */
function DropButton({
  leagueId,
  teamId,
  playerId,
  playerName,
  className = "",
  label = "Drop",
  quiet = false,
}: {
  leagueId: string;
  teamId: string;
  playerId: string;
  playerName: string;
  className?: string;
  label?: string;
  /** Outlined rather than filled, for a Drop that is not the main action. */
  quiet?: boolean;
}) {
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      className={`btn shrink-0 ${
        quiet ? "border-negative/50 text-negative" : "btn-danger"
      } ${className}`}
      disabled={pending}
      aria-label={label === "Drop" ? `Drop ${playerName}` : undefined}
      onClick={() => {
        if (!confirm(`Drop ${playerName}? He goes on waivers.`)) return;
        startTransition(async () => {
          const result = await dropPlayerById(leagueId, teamId, playerId);
          if (result.error) alert(result.error);
        });
      }}
    >
      {label}
    </button>
  );
}
