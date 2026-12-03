import type { PowerRankingWeek } from "@/lib/power-rankings";

/**
 * Power rankings over the season: one line per team, rank on the vertical
 * axis (1 at the top), week along the bottom. The whole field is drawn in a
 * muted stroke so it reads as "the pack"; the viewer's own team is pulled out
 * in the accent colour, thicker and with a dot at every week, so the one
 * question a manager actually has -- "am I climbing or sliding?" -- answers
 * itself at a glance. Each line ends in a label at its latest rank, which is
 * why the right margin is wide.
 *
 * Pure SVG, server-rendered: no client JS, and native <title> tooltips give
 * the exact rank on hover. The chart keeps a fixed internal size and is wrapped
 * in a horizontal scroller by the caller, so the labels stay legible on a phone
 * instead of being crushed to nothing.
 */
export function PowerGraph({
  history,
  teamName,
  myTeamId,
}: {
  history: PowerRankingWeek[];
  teamName: Map<string, string>;
  myTeamId: string | null;
}) {
  if (history.length === 0) return null;

  // Every team that holds a rank (the full field is identical each week).
  const teamIds = history[history.length - 1].ranking.map((e) => e.teamId);
  const n = teamIds.length;
  if (n === 0) return null;

  const weeks = history.map((h) => h.week);
  const cols = weeks.length;

  // Internal coordinate space. Width grows with the number of weeks so the
  // line never gets so flat that a move is invisible.
  const padL = 26;
  const padR = 156;
  const padT = 16;
  const padB = 28;
  const innerW = Math.max(320, (cols - 1) * 52 || 260);
  const innerH = Math.max(200, (n - 1) * 26);
  const width = padL + innerW + padR;
  const height = padT + innerH + padB;

  const x = (i: number) =>
    cols === 1 ? padL + innerW / 2 : padL + (i / (cols - 1)) * innerW;
  const y = (rank: number) =>
    n === 1 ? padT + innerH / 2 : padT + ((rank - 1) / (n - 1)) * innerH;

  // rank[teamId][weekIndex] -- the team's rank that week.
  const rankOf = new Map<string, number[]>();
  for (const id of teamIds) rankOf.set(id, []);
  history.forEach((h) => {
    for (const e of h.ranking) rankOf.get(e.teamId)?.push(e.rank);
  });

  const line = (ranks: number[]) =>
    ranks
      .map((r, i) => `${i === 0 ? "M" : "L"} ${x(i).toFixed(1)} ${y(r).toFixed(1)}`)
      .join(" ");

  const label = (id: string) => {
    const name = teamName.get(id) ?? "Team";
    return name.length > 18 ? `${name.slice(0, 17)}…` : name;
  };

  // Draw the pack first, then the viewer's team on top.
  const others = teamIds.filter((id) => id !== myTeamId);
  const mine = myTeamId && rankOf.has(myTeamId) ? myTeamId : null;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      style={{ width: "100%", minWidth: width }}
      role="img"
      aria-label="Power ranking of every team over the season, your team highlighted"
      className="block"
    >
      {/* Rank gridlines + left-edge rank numbers. */}
      {Array.from({ length: n }, (_, i) => i + 1).map((rank) => (
        <g key={`grid-${rank}`}>
          <line
            x1={padL}
            x2={padL + innerW}
            y1={y(rank)}
            y2={y(rank)}
            stroke="var(--border)"
            strokeOpacity={0.35}
            strokeWidth={1}
          />
          <text
            x={padL - 8}
            y={y(rank)}
            textAnchor="end"
            dominantBaseline="middle"
            fill="var(--muted)"
            fontSize={11}
          >
            {rank}
          </text>
        </g>
      ))}

      {/* Week numbers along the bottom. */}
      {weeks.map((w, i) => (
        <text
          key={`wk-${w}`}
          x={x(i)}
          y={height - 8}
          textAnchor="middle"
          fill="var(--muted)"
          fontSize={11}
        >
          {w}
        </text>
      ))}

      {/* The pack. */}
      {others.map((id) => {
        const ranks = rankOf.get(id) ?? [];
        if (ranks.length === 0) return null;
        const last = ranks[ranks.length - 1];
        return (
          <g key={id}>
            <path
              d={line(ranks)}
              fill="none"
              stroke="var(--muted)"
              strokeOpacity={0.3}
              strokeWidth={1.5}
              strokeLinejoin="round"
              strokeLinecap="round"
            >
              <title>{teamName.get(id) ?? "Team"}</title>
            </path>
            <circle cx={x(ranks.length - 1)} cy={y(last)} r={2.5} fill="var(--muted)" fillOpacity={0.5} />
            <text
              x={padL + innerW + 8}
              y={y(last)}
              dominantBaseline="middle"
              fill="var(--muted)"
              fontSize={11}
            >
              {last}. {label(id)}
            </text>
          </g>
        );
      })}

      {/* The viewer's own team, on top. */}
      {mine &&
        (() => {
          const ranks = rankOf.get(mine) ?? [];
          if (ranks.length === 0) return null;
          const last = ranks[ranks.length - 1];
          return (
            <g>
              <path
                d={line(ranks)}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={2.75}
                strokeLinejoin="round"
                strokeLinecap="round"
              >
                <title>{teamName.get(mine) ?? "Your team"}</title>
              </path>
              {ranks.map((r, i) => (
                <circle
                  key={i}
                  cx={x(i)}
                  cy={y(r)}
                  r={3.25}
                  fill="var(--accent)"
                  stroke="var(--background)"
                  strokeWidth={1.5}
                />
              ))}
              <text
                x={padL + innerW + 8}
                y={y(last)}
                dominantBaseline="middle"
                fill="var(--accent)"
                fontSize={11.5}
                fontWeight={700}
              >
                {last}. {label(mine)}
              </text>
            </g>
          );
        })()}
    </svg>
  );
}
