"use client";
// The View sheet ("Overview ▾"): which number columns the roster shows. Raised option cards with a description; the
// choice is remembered per viewer (RosterViewProvider, localStorage).
import { ButtonCard, ButtonStack } from "@/components/ui/core";
import { Modal } from "@/components/ui/client";
import type { RosterView } from "@/lib/team/format";

export const VIEW_LABEL: Record<RosterView, string> = { overview: "Overview", stats: "Stats", contracts: "Contracts" };
const VIEW_DETAIL: Record<RosterView, string> = {
  overview: "Projections and matchups before kickoff, points once games start",
  stats: "Season average and the last three games",
  contracts: "Salary and years left on each contract",
};

export function ViewSheet({ open, onClose, view, views, onPick }: { open: boolean; onClose: () => void; view: RosterView; views: RosterView[]; onPick: (v: RosterView) => void }) {
  if (!open) return null;
  return (
    <Modal open onClose={onClose} title="Show" subtitle="What the roster's number columns show">
      <ButtonStack label="Roster columns">
        {views.map((v) => (
          <ButtonCard
            key={v}
            title={VIEW_LABEL[v]}
            subtitle={VIEW_DETAIL[v]}
            checked={v === view}
            onClick={() => {
              onPick(v);
              onClose();
            }}
          />
        ))}
      </ButtonStack>
    </Modal>
  );
}
