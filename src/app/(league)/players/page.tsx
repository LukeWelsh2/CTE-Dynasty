// The old Players page (Stage 4, plan §3.4): every player is Research › Stats now, and the acquire views
// (status=available|fa|waivers) are Moves › Waivers. next.config.ts redirects /players first; this stub catches the
// rest, keeping the whole query (playersRedirectTarget). /players/[id] (the player card page) is unchanged.
import { redirect } from "next/navigation";
import { playersRedirectTarget } from "@/lib/players/links";

export default async function PlayersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(playersRedirectTarget(await searchParams));
}
