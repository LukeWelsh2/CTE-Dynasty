// The news item shapes that @/lib/players/news loads (a news row and its linked players). The old NewsCard row that
// rendered them is gone (S22: nothing rendered it, and it carried the v4 blue "mine" edge and tint); the News and
// Injuries pages draw their own Press Box rows from these types.
import type { OwnerTagTeam } from "@/components/players/tags";

export interface NewsCardItem {
  id: string;
  headline: string;
  summary: string | null;
  analysis: string | null;
  url: string | null;
  imageUrl: string | null;
  source: string;
  category: string;
  publishedAt: Date | string;
}

export interface NewsCardPlayer {
  id: string;
  fullName: string;
  position: string;
  team: string | null;
  injuryStatus: string | null;
  owner: OwnerTagTeam | null;
}
