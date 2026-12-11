// The old Trade Center (Stage 4, plan §3.4): it is Moves › Trades now (TradesSegment: offers with the Received / Sent
// / In Review / League chips, League Trades, the trade block, the rules sheet and the live refresh). next.config.ts
// redirects /trades first; this stub catches the rest, keeping `tab` and every other parameter. /trades/[id],
// /trades/new, /trades/calculator, /trades/block and /trades/history are unchanged.
import { redirect } from "next/navigation";
import { tradesRedirectTarget } from "@/lib/players/links";

export default async function TradeCenterPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(tradesRedirectTarget(await searchParams));
}
