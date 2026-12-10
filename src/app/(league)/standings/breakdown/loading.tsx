import { StandingsSkeleton } from "@/components/standings/skeleton";

export default function Loading() {
  return <StandingsSkeleton title="Standings Breakdown" segmented={false} rows={6} />;
}
