import { requireCommissioner } from "@/lib/league";

// Every commissioner page passes <CommishNav active=… /> to its PageHeader `nav` slot, so the strip sits under the
// page name (I-055); the layout only guards the section.
export default async function CommissionerLayout({ children }: { children: React.ReactNode }) {
  await requireCommissioner();
  return <div>{children}</div>;
}
