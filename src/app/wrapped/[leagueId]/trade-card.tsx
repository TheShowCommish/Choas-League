import { PlayerLine, pts, OwnerFace } from "./ui";
import type { Trade } from "@/lib/wrapped/espn/compute";
import type { SnapTeam } from "@/lib/wrapped/espn/types";

/**
 * One trade, fully reviewed: what each side got, the optimal-lineup swing
 * since the deal (how they'd have scored had they never made it), and the
 * verdict. Works from either the league story or a single team's POV
 * (`focusTeamId` colours the verdict for that team).
 */
export function TradeCard({
  trade,
  teamsById,
  focusTeamId,
}: {
  trade: Trade;
  teamsById: Record<number, SnapTeam>;
  focusTeamId?: number;
}) {
  const name = (id: number) => teamsById[id]?.nickname ?? "—";
  const color = (id: number) => teamsById[id]?.color ?? "var(--accent)";

  const verdict = (() => {
    if (trade.tooFresh) return { text: "Too fresh to grade — the ink's barely dry. Points since: zero.", tone: "neutral" as const };
    if (trade.winnerTeamId == null) return { text: "A dead-even swap. Nobody wins, nobody has to buy a beer.", tone: "neutral" as const };
    const won = name(trade.winnerTeamId);
    const lost = name(trade.loserTeamId!);
    if (focusTeamId != null) {
      if (focusTeamId === trade.winnerTeamId) return { text: `You won this one — ${pts(trade.margin)} points better off than if you'd never made the call.`, tone: "good" as const };
      if (focusTeamId === trade.loserTeamId) return { text: `This one stung. ${pts(trade.margin)} points worse off than standing pat.`, tone: "bad" as const };
    }
    return { text: `${won} won it — ${pts(trade.margin)} points ahead of where ${lost} would be if the deal never happened.`, tone: "good" as const };
  })();

  const graded = !trade.tooFresh && trade.winnerTeamId != null;
  return (
    <div className={`trade-card${graded ? " is-graded" : ""}`}>
      <div className="trade-card-head">
        {trade.sides.map((s, i) => (
          <span key={s.teamId} className="trade-head-wrap">
            {i > 0 && <span className="trade-head-x" aria-hidden="true">⇄</span>}
            <OwnerFace teamId={s.teamId} nick={name(s.teamId)} color={color(s.teamId)} size={52} className="trade-head-face" />
            <span className="trade-head-name" style={{ color: color(s.teamId) }}>{name(s.teamId)}</span>
          </span>
        ))}
      </div>
      <div className="trade-sides">
        {trade.sides.map((s) => {
          const isWinner = trade.winnerTeamId === s.teamId;
          const isLoser = graded && trade.loserTeamId === s.teamId;
          return (
            <div key={s.teamId} className={`trade-side${isWinner ? " is-winner" : ""}${isLoser ? " is-loser" : ""}`} style={{ ["--tc" as string]: color(s.teamId) }}>
              <div className="trade-side-head">
                <span className="trade-team">{name(s.teamId)}</span>
                {isWinner && <span className="trade-win">WON</span>}
              </div>
              <p className="trade-got">received</p>
              {s.received.map((p) => (
                <div className="mt-2" key={p.playerId}>
                  <PlayerLine player={p} face trailing={pts(p.seasonPoints)} sub={`${pts(p.sinceSeasonPoints)} since`} />
                </div>
              ))}
              {s.faabReceived && <p className="trade-faab">+ FAAB budget</p>}
              {s.received.length === 0 && !s.faabReceived && <p className="trade-got" style={{ marginTop: "0.4rem" }}>cash considerations</p>}
              {!trade.tooFresh && (
                <p className="trade-swing" style={{ color: s.swing >= 0 ? "#2fc478" : "#f04646" }}>
                  {s.swing >= 0 ? "+" : ""}{pts(s.swing)} lineup swing
                </p>
              )}
            </div>
          );
        })}
      </div>
      <div className={`trade-verdict tone-${verdict.tone}`}>{verdict.text}</div>
    </div>
  );
}
