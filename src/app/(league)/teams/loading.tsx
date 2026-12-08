// v4 loading state: the sub-page anatomy (title, chip row, KPIs, section bars over rows).
import { TeamSubPageSkeleton } from "@/components/team/team-tabs";

export default function Loading() {
  return <TeamSubPageSkeleton title="All Teams" kpis={0} sections={1} rows={8} />;
}
