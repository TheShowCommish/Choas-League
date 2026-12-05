"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Team } from "@/lib/types";
import {
  adjustValuesForDepth,
  depthWeights,
  findTrades,
  type ValuedPlayer,
} from "@/lib/trade-finder";
import {
  NEED_POSITIONS,
  needsSummary,
  teamPositionNeeds,
} from "@/lib/roster-needs";
import { proposeTrade, setTradingBlock } from "./actions";

/**
 * The trade finder.
 *
 * It opens with what the rest of the league has put on the block, so a
 * deal can start from "I want him" rather than a blank roster: tap a
 * listed player and the finder targets his team and narrows to packages
 * that bring him back. Otherwise, pick who you would part with, say how
 * even you want the deal, and it searches every other roster for a
 * package worth about the same. Position filters cut the search to the
 * spot you are shopping for or shopping from, and a one-line read of
 * each side's needs says where a trade is likely to click.
 *
 * The value model is weak on purpose and the page says so: a player's
 * own average so far, times the weeks left, then discounted for bench
 * depth -- a player past his position's weekly starter count around the
 * league is mostly producing points that sit, so he is worth less than
 * his raw total. It still knows nothing about schedule, injury or age.
 * Anything more elaborate would look authoritative without being any
 * more right, and the point of this screen is to start a conversation,
 * not to settle one.
 */
export function TradeFinder({
  leagueId,
  myTeam,
  teams,
  values,
  initialPartner,
}: {
  leagueId: string;
  myTeam: Team;
  teams: Team[];
  values: ValuedPlayer[];
  initialPartner: string | null;
}) {
  const router = useRouter();
  const [giving, setGiving] = useState<string[]>([]);
  const [tolerance, setTolerance] = useState(0.15);
  const [maxIncoming, setMaxIncoming] = useState(2);
  const [partner, setPartner] = useState<string>(initialPartner ?? "");
  // The two position filters: what you want back, what you'll give.
  const [wantPos, setWantPos] = useState<string>("");
  const [givePos, setGivePos] = useState<string>("");
  // A specific player tapped off the block: narrows the hunt to him.
  const [target, setTarget] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // No useMemo anywhere in here: the React Compiler memoizes these
  // itself, and hand-written memos on derived arrays defeat it.
  const teamName = new Map(teams.map((t) => [t.id, t.name]));
  const matchPos = (p: ValuedPlayer, pos: string) =>
    pos === "" || (p.position ?? "").toUpperCase().startsWith(pos);

  // Every value discounted for bench depth, so a starter outweighs a
  // backup everywhere the finder sums or ranks. The raw weights ride
  // alongside so a chip can flag a player whose value is mostly depth.
  const adjusted = adjustValuesForDepth(values, teams.length);
  const weights = depthWeights(values, teams.length);
  const isDepth = (playerId: string) => (weights.get(playerId) ?? 1) < 0.95;

  // What the rest of the league has listed, best first. The owner's name
  // rides along so the strip reads without a second lookup.
  const block = adjusted
    .filter((v) => v.onBlock && v.ownerTeamId !== myTeam.id)
    .sort((a, b) => b.value - a.value);

  const targeted = target ? adjusted.find((v) => v.playerId === target) : null;

  const myPlayers = adjusted
    .filter((v) => v.ownerTeamId === myTeam.id)
    .sort((a, b) => b.value - a.value);
  const givePool = myPlayers.filter((p) => matchPos(p, givePos));

  const give = myPlayers.filter((p) => giving.includes(p.playerId));

  // A tapped target pins the partner to his team; otherwise the dropdown
  // rules. The want-position filter trims the incoming pool.
  const effectivePartner = targeted ? targeted.ownerTeamId : partner;
  const candidates = adjusted.filter(
    (v) =>
      v.ownerTeamId !== myTeam.id &&
      (effectivePartner === "" || v.ownerTeamId === effectivePartner) &&
      matchPos(v, wantPos),
  );

  let suggestions = findTrades(give, candidates, { tolerance, maxIncoming });
  // When a player is targeted, keep only packages that actually bring him.
  if (target) {
    suggestions = suggestions.filter((s) =>
      s.receive.some((p) => p.playerId === target),
    );
  }

  // Needs read: my team always, and whoever is on the other side.
  const teamCount = teams.length;
  const myNeeds = needsSummary(
    teamPositionNeeds(myTeam.id, values, teamCount),
  );
  const partnerNeeds =
    effectivePartner !== ""
      ? needsSummary(teamPositionNeeds(effectivePartner, values, teamCount))
      : null;

  function clearTarget() {
    setTarget(null);
  }

  function propose(receive: ValuedPlayer[], toTeamId: string) {
    setMessage(null);
    startTransition(async () => {
      const result = await proposeTrade(
        leagueId,
        myTeam.id,
        toTeamId,
        give.map((p) => p.playerId),
        receive.map((p) => p.playerId),
        0,
        "Found with the trade finder",
      );

      setMessage(result.error ?? "Proposal sent.");
      if (!result.error) router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {/* The league-wide block, front and centre: start from who you want. */}
      <section className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="h2">On the block around the league</h2>
          {target && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={clearTarget}
            >
              Clear target
            </button>
          )}
        </div>
        {block.length === 0 ? (
          <p className="card muted text-sm">
            Nobody is listed right now. Anyone your rivals put up shows here.
          </p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {block.map((player) => {
              const on = target === player.playerId;
              return (
                <li key={player.playerId}>
                  <button
                    type="button"
                    onClick={() =>
                      setTarget(on ? null : player.playerId)
                    }
                    className={`flex flex-col items-start rounded-lg border px-3 py-1.5 text-left transition-colors ${
                      on
                        ? "border-accent bg-accent/10"
                        : "border-border bg-surface-2 hover:border-accent"
                    }`}
                  >
                    <span className="text-sm font-medium">
                      {player.fullName}
                    </span>
                    <span className="muted text-xs">
                      {player.position} &middot;{" "}
                      {teamName.get(player.ownerTeamId) ?? "?"} &middot;{" "}
                      {player.value.toFixed(0)}
                      {isDepth(player.playerId) && (
                        <span className="text-amber-500/80"> &middot; depth</span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Needs read, so a deal starts where both sides are short. */}
      <section className="card-tight flex flex-wrap gap-x-6 gap-y-1 p-3 text-sm">
        <span>
          <span className="muted">You: </span>
          {myNeeds ?? "balanced across positions"}
        </span>
        {partnerNeeds !== null && (
          <span>
            <span className="muted">
              {teamName.get(effectivePartner) ?? "Them"}:{" "}
            </span>
            {partnerNeeds ?? "balanced across positions"}
          </span>
        )}
      </section>

      <section className="card space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="h2">What would you give up?</h2>
          {give.length > 0 && (
            <span className="muted text-xs">
              {give.length} selected &middot;{" "}
              {give.reduce((n, p) => n + p.value, 0).toFixed(0)} pts
            </span>
          )}
        </div>

        {targeted && (
          <p className="text-sm">
            <span className="muted">Chasing </span>
            <span className="font-medium">{targeted.fullName}</span>
            <span className="muted">
              {" "}
              from {teamName.get(targeted.ownerTeamId) ?? "their team"} — pick
              who you&rsquo;d send.
            </span>
          </p>
        )}

        {givePos !== "" && (
          <p className="muted text-xs">Showing your {givePos}s only.</p>
        )}

        {givePool.length === 0 ? (
          <p className="muted text-sm">
            {myPlayers.length === 0
              ? "Your roster is empty."
              : "No one at that position. Clear the give filter."}
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {givePool.map((player) => {
              const on = giving.includes(player.playerId);
              return (
                <button
                  key={player.playerId}
                  type="button"
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors ${
                    on
                      ? "border-accent bg-accent/10 text-accent"
                      : "border-border bg-surface-2 hover:border-accent"
                  }`}
                  onClick={() =>
                    setGiving((prev) =>
                      on
                        ? prev.filter((id) => id !== player.playerId)
                        : [...prev, player.playerId],
                    )
                  }
                >
                  <span className="font-medium">{player.fullName}</span>
                  <span className="muted tabular-nums">
                    {player.position} &middot; {player.value.toFixed(0)}
                    {isDepth(player.playerId) && (
                      <span className="text-amber-500/80"> &middot; depth</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section className="card space-y-4">
        <div>
          <label className="label" htmlFor="tolerance">
            How even should it be? Within {Math.round(tolerance * 100)}%
          </label>
          <input
            id="tolerance"
            type="range"
            min={0}
            max={50}
            step={1}
            value={Math.round(tolerance * 100)}
            onChange={(e) => setTolerance(Number(e.target.value) / 100)}
            className="w-full"
          />
          <div className="muted flex justify-between text-xs">
            <span>Dead even</span>
            <span>Anything close-ish</span>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="label" htmlFor="partner">
              Trade with
            </label>
            <select
              id="partner"
              className="input"
              value={partner}
              disabled={target !== null}
              onChange={(e) => setPartner(e.target.value)}
            >
              <option value="">Anyone</option>
              {teams
                .filter((t) => t.id !== myTeam.id)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="label" htmlFor="want-pos">
              Position wanted
            </label>
            <select
              id="want-pos"
              className="input"
              value={wantPos}
              onChange={(e) => setWantPos(e.target.value)}
            >
              <option value="">Any</option>
              {NEED_POSITIONS.map((pos) => (
                <option key={pos} value={pos}>
                  {pos}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label" htmlFor="give-pos">
              Position to give
            </label>
            <select
              id="give-pos"
              className="input"
              value={givePos}
              onChange={(e) => setGivePos(e.target.value)}
            >
              <option value="">Any</option>
              {NEED_POSITIONS.map((pos) => (
                <option key={pos} value={pos}>
                  {pos}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label" htmlFor="incoming">
              Players back
            </label>
            <select
              id="incoming"
              className="input"
              value={maxIncoming}
              onChange={(e) => setMaxIncoming(Number(e.target.value))}
            >
              <option value={1}>One only</option>
              <option value={2}>One or two</option>
            </select>
          </div>
        </div>
      </section>

      {message && (
        <p className={message === "Proposal sent." ? "ok-box" : "error-box"}>
          {message}
        </p>
      )}

      {give.length === 0 ? (
        <p className="card muted">
          {target
            ? "Pick who you'd send to land your target."
            : "Choose someone to offer, or tap a player off the block above."}
        </p>
      ) : suggestions.length === 0 ? (
        <p className="card muted">
          {target
            ? "No even package brings him back. Widen the slider, or add to your offer."
            : `Nothing within ${Math.round(
                tolerance * 100,
              )}%. Widen the slider, or offer a different package.`}
        </p>
      ) : (
        <ul className="space-y-2">
          {suggestions.map((suggestion, index) => (
            <li key={index} className="card space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-sm font-medium">
                  {teamName.get(suggestion.teamId) ?? "Another team"}
                </span>
                <span
                  className={`text-xs ${
                    suggestion.difference >= 0
                      ? "text-positive"
                      : "text-negative"
                  }`}
                >
                  {suggestion.difference >= 0 ? "+" : ""}
                  {suggestion.difference} for you &middot;{" "}
                  {Math.round(suggestion.imbalance * 100)}% apart
                </span>
              </div>

              <p className="text-sm">
                <span className="muted">You get </span>
                {suggestion.receive.map((p) => p.fullName).join(" + ")}
                <span className="muted"> for </span>
                {suggestion.give.map((p) => p.fullName).join(" + ")}
              </p>

              <p className="muted text-xs">
                {suggestion.receiveValue} against {suggestion.giveValue}{" "}
                starter-weighted points over the rest of the season
              </p>

              <button
                className="btn btn-sm btn-primary"
                disabled={pending}
                onClick={() => propose(suggestion.receive, suggestion.teamId)}
              >
                Propose this
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The league-wide trading block, plus toggles for your own players. */
export function TradingBlock({
  leagueId,
  myTeam,
  teams,
  values,
}: {
  leagueId: string;
  myTeam: Team | null;
  teams: Team[];
  values: ValuedPlayer[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const teamName = new Map(teams.map((t) => [t.id, t.name]));

  const listed = values
    .filter((v) => v.onBlock)
    .sort((a, b) => b.value - a.value);

  const mine = myTeam
    ? values
        .filter((v) => v.ownerTeamId === myTeam.id)
        .sort((a, b) => b.value - a.value)
    : [];

  function toggle(playerId: string, on: boolean) {
    if (!myTeam) return;
    startTransition(async () => {
      await setTradingBlock(leagueId, myTeam.id, playerId, on);
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <section>
        <h2 className="h2 mb-2">On the block</h2>
        {listed.length === 0 ? (
          <p className="card muted">
            Nobody is listed. Put one of yours up below and the rest of the
            league will see it here.
          </p>
        ) : (
          <ul className="card-tight divide-y divide-border/60">
            {listed.map((player) => (
              <li
                key={player.playerId}
                className="flex items-center gap-3 p-3"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {player.fullName}
                  </span>
                  <span className="muted block text-xs">
                    {player.position} &middot; {player.teamAbbr ?? "FA"}{" "}
                    &middot; {teamName.get(player.ownerTeamId) ?? "?"}
                  </span>
                </span>
                <span className="shrink-0 text-sm tabular-nums">
                  {player.value.toFixed(0)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {myTeam && mine.length > 0 && (
        <section>
          <h2 className="h2 mb-2">Your roster</h2>
          <p className="muted mb-2 text-sm">
            Listing a player is a signal, not a commitment. Nothing moves
            without a proposal you accept.
          </p>
          <ul className="card-tight divide-y divide-border/60">
            {mine.map((player) => (
              <li
                key={player.playerId}
                className="flex items-center gap-3 p-3"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {player.fullName}
                  </span>
                  <span className="muted block text-xs">
                    {player.position} &middot; {player.teamAbbr ?? "FA"}
                  </span>
                </span>
                <button
                  type="button"
                  className={`btn btn-sm shrink-0 ${
                    player.onBlock ? "btn-primary" : ""
                  }`}
                  disabled={pending}
                  onClick={() => toggle(player.playerId, !player.onBlock)}
                >
                  {player.onBlock ? "Listed" : "List"}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
