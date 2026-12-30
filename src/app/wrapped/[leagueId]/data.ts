import "server-only";

import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isPublicRecap } from "@/lib/wrapped/public-leagues";
import { getShowImpact, getShowInjuries, getShowRecap, hasSnapshot } from "@/lib/wrapped/espn/snapshots";
import type { ShowRecap } from "@/lib/wrapped/espn/compute";
import type { Impact } from "@/lib/wrapped/espn/impact";
import type { InjuryToll } from "@/lib/wrapped/espn/injuries";

/**
 * The recap for "The Show" is built entirely from a frozen ESPN snapshot
 * (src/lib/wrapped/espn/the-show-2026.json) -- ESPN's own scoring, lineups,
 * draft and transactions, never this app's self-scored numbers. A league we
 * have a snapshot for is open to anyone (it's a public recap); any other
 * league is gated to its signed-in members and, for now, has no recap yet.
 */

async function assertAccess(leagueId: string): Promise<void> {
  if (isPublicRecap(leagueId) && hasSnapshot(leagueId)) return;

  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (!userId) notFound();

  const { data: membership } = await supabase
    .from("league_members")
    .select("role")
    .eq("league_id", leagueId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!membership) notFound();
}

export interface WrappedData {
  recap: ShowRecap | null;
  impact: Impact | null;
  injuries: InjuryToll[];
  isPublic: boolean;
}

export async function loadWrapped(leagueId: string): Promise<WrappedData> {
  await assertAccess(leagueId);
  return {
    recap: getShowRecap(leagueId),
    impact: getShowImpact(leagueId),
    injuries: getShowInjuries(leagueId),
    isPublic: isPublicRecap(leagueId) && hasSnapshot(leagueId),
  };
}
