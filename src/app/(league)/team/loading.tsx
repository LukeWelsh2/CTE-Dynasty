// The Roster tab's loading state (REF/00): header disc and lines, quick tiles, week row, Starters bar, rows.
// /team/* pages without their own loading.tsx fall back to the league-wide skeleton.
import LeagueLoading from "@/app/(league)/loading";
import { RosterPageSkeleton } from "@/components/team/skeleton";
import { RosterLoadingSwitch } from "@/components/team/sheets/loading-switch";

export default function Loading() {
  return <RosterLoadingSwitch roster={<RosterPageSkeleton />} other={<LeagueLoading />} />;
}
