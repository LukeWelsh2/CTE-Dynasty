// "Your Claims" (Moves › Waivers; /waivers has one pointer to it, I-079): the ruled bar, the warnings that will void claims at the next run (my
// team can't add, or a claimed player is held for the auction pool), then ClaimList (re-rank, edit bid, change drop,
// cancel) or the one-row empty state. Server component; data from loadClaimsPanel (@/lib/waivers/data).
import { Alert, BarTotal, EmptyRow, SectionBar } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { ClaimList } from "@/components/waivers/claim-list";
import { AUCTION_POOL_REASON } from "@/lib/players/logic";
import type { ClaimsPanelData } from "@/lib/waivers/data";

export function ClaimsSection({ data, season, id = "claims", className }: { data: ClaimsPanelData; season: number; id?: string; className?: string }) {
  const n = data.claims.length;
  const info = (
    <p>
      Your #1 claim is decided first. Each claim is re-checked when it runs: {data.fab ? "your waiver budget, " : ""}roster room after the drop, cap space and the acquisition limits. Bids stay
      hidden until the run.
    </p>
  );
  return (
    <SectionBar id={id} title="Your Claims" value={n ? <BarTotal label="Pending" value={n} /> : null} info={info} infoTitle="Your Claims" className={className}>
      {data.addBlock && (
        <Alert tone="warn" className="mt-2">
          {data.addBlock}
          {n ? ` Your pending claim${n === 1 ? "" : "s"} will be ruled invalid when waivers run.` : ""}
        </Alert>
      )}
      {!data.addBlock && data.heldNames.length > 0 && (
        <Alert tone="warn" className="mt-2">
          {AUCTION_POOL_REASON}: {data.heldNames.join(", ")} can only be signed in the {season} auction, so {data.heldNames.length === 1 ? "this claim" : "these claims"} will be ruled invalid until that
          auction is complete.
        </Alert>
      )}
      {n ? (
        <ClaimList
          claims={data.claims}
          fab={data.fab}
          minBid={data.minBid}
          bidStep={data.bidStep}
          balance={data.balance}
          dropOptions={data.dropOptions}
          salaryRule={data.salaryRule}
          contractYears={data.contractYears}
        />
      ) : (
        <EmptyRow icon={<Icon name="clock" size={20} />} title="No Pending Claims" sub="Your bids show here until claims run." />
      )}
    </SectionBar>
  );
}
