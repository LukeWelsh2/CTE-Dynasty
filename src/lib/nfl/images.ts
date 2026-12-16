// ESPN pictures at the size the site draws them. ESPN's team logos are 500 × 500 (the Jets' file is 4096 × 4096) and
// its cut-out headshots 600 × 436, but rows draw them at 12–52 CSS px. A browser keeps every picture decoded at its full
// size (4 bytes a pixel), so one Roster page held about 100 MB of decoded images for about 1 MB of shown pixels.
// ESPN's own resizer on the same host (a.espncdn.com/combiner/i) serves the same file scaled down — transparency kept,
// and a 404 for a missing photo exactly like the original, so the photo fallbacks still work. Each size bucket stays
// sharp on a 3x screen. Sleeper photos have no resizer and are already small (350 × 254).

const ESPN = "https://a.espncdn.com";

/** ESPN's resizer for a path on a.espncdn.com ("/i/teamlogos/nfl/500/dal.png"), scaled to `w` × `h` px. */
export function espnImg(path: string, w: number, h: number): string {
  return `${ESPN}/combiner/i?img=${encodeURIComponent(path)}&w=${Math.round(w)}&h=${Math.round(h)}`;
}

/** ESPN's logo code for an NFL abbreviation (Sleeper's WAS is ESPN's wsh). */
export function espnTeamCode(abbr: string): string {
  return abbr === "WAS" ? "wsh" : abbr.toLowerCase();
}

/** The logo bucket for a logo drawn `drawn` CSS px wide: 96 px up to 32 (1:1 at 3x), else 160 (1:1 at 3x up to 53). */
export function nflLogoPx(drawn: number): number {
  return drawn <= 32 ? 96 : 160;
}

/** An NFL team's logo (by abbreviation) sized for drawing at `drawn` CSS px. */
export function nflLogoUrl(abbr: string, drawn = 32): string {
  const px = nflLogoPx(drawn);
  return espnImg(`/i/teamlogos/nfl/500/${espnTeamCode(abbr)}.png`, px, px);
}

/**
 * A player's ESPN cut-out (the transparent full headshot, 600 × 436 at the source) at `w` px wide, keeping its shape.
 * Roster rows draw it in a 48 × 46 box (object-cover, so the height decides): 4 × the block size, 192 × 140 at size 48,
 * covers a 3x screen.
 */
export function nflCutoutUrl(espnId: string, w: number): string {
  return espnImg(`/i/headshots/nfl/players/full/${encodeURIComponent(espnId)}.png`, w, Math.round((w * 436) / 600));
}
