// Old address: Inactives moved to Research. A thin redirect that keeps the query string.
import { redirect } from "next/navigation";
import { researchRedirect } from "@/lib/players/research";

export default async function OldResearchPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(researchRedirect("/research/injuries", await searchParams, { view: "inactives" }));
}
