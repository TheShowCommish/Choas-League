import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { loadWrapped } from "../data";
import { Cartoon } from "../cartoons";
import { OwnerFace } from "../charts";
import { SEASON_TITLES } from "@/lib/wrapped/espn/notes";

export const metadata: Metadata = { title: "Every season title · Wrapped" };

/** Every owner's season title and cartoon in one scroll, best record first. */
export default async function AnimationsPage({ params }: { params: Promise<{ leagueId: string }> }) {
  const { leagueId } = await params;
  const { recap } = await loadWrapped(leagueId);
  if (!recap) notFound();

  const owners = recap.teams
    .filter((t) => SEASON_TITLES[t.team.id])
    .sort((a, b) => b.wins - a.wins || a.pointsRank - b.pointsRank);

  return (
    <>
      <div className="wrap-top">
        <Link href={`/wrapped/${leagueId}`} className="kicker" style={{ textDecoration: "none" }}>← {recap.league.name} Wrapped</Link>
      </div>
      <main className="toons">
        <h1>Every season title</h1>
        <div className="toons-grid">
          {owners.map(({ team: t }) => (
            <Link key={t.id} href={`/wrapped/${leagueId}/${t.id}`}>
              <span className="toons-who">
                <OwnerFace teamId={t.id} nick={t.nickname} color={t.color} size={76} />
                <span><small>{t.nickname}</small><h2>{SEASON_TITLES[t.id].title}</h2></span>
              </span>
              <Cartoon teamId={t.id} />
              <p>{SEASON_TITLES[t.id].why}</p>
            </Link>
          ))}
        </div>
      </main>
    </>
  );
}
