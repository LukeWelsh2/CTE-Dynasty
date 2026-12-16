# CTE Dynasty design system v5: Press Box

**One white page · flat lists · ruled heads · one blue · a broadcast voice.** v5 "Press Box" replaces design system
v4. It keeps everything v4 settled (the white page, flat lists with full-bleed hairlines, theme tokens, the kit first,
one job per page, never removing information) and gives the app a voice: Barlow Semi Condensed caps (`font-voice`) for
page names, kickers, section heads, tabs, chips, labels and readout figures; an italic lean on page names; and a 2px
rule under every section head with a 5×15 accent slash. Figtree stays for content (names, sentences, buttons, fields);
Saira Extra Condensed for scores, row points, slot codes and crests. Branding stays original CTE Dynasty: never copy
another product's logos, marks, names or assets.

Everything is built from the kit (`@/components/ui/core` server-safe, `@/components/ui/client` client-only,
`@/components/ui/fantasy` server-safe fantasy rows, `@/components/ui/matchup-header` client) and the tokens in
`tailwind.config.ts` (names) + `src/app/globals.css` (values per theme). **If a pattern below exists, use it verbatim
instead of hand-rolling classes.** Every value in this file is the one those two files ship; a change to a token, a
role or a bundle updates this file in the same commit. Reference implementations: League hub
(`src/app/(league)/league/page.tsx`, `src/components/league/**`), Matchup (`src/components/scoring/matchup-view.tsx`),
Roster (`src/app/(league)/team/page.tsx`, `src/components/team/roster-header.tsx`, `lineup-editor.tsx`), Standings
(`src/app/(league)/standings/page.tsx`, `src/components/standings/**`).

> **Matchup and Roster are canonical.** Any page that shows a head-to-head or a list of a team's players uses the
> **Matchup** and **Roster** patterns (§6): the opponent's team page, player lists, trade sides, draft boards where it
> fits.

> **Guards.** `tests/design-guard.test.ts` fails on "FAB" in UI text, raw Tailwind palette colours, gold off a trophy
> glyph, hand-typed `text-[Npx]` sizes, CSS `capitalize` and "(you)", and checks that every kit name in CLAUDE.md (a
> `` `@/module` (A, B) `` list, `` `name` (`@/module`) `` or `` `name` from `@/module` ``) and in the first column of
> §7's tables is a real export of the module it names. `tests/copy-case.test.ts` fails on a sentence-case page title,
> section bar, section or sheet title, button, tab or segment. Each keeps a short commented allowlist (by file and
> content) of intended exceptions; anything new fails.

### Decisions

> **Owner decisions that still hold from v4.**
> - **Theme:** dark mode is kept (dark values in §1). The default theme is **Light**; the theme control offers
>   Light · Dark · Match Phone.
> - **Chat** is the Message Board page, opened from the top-bar circle on phones; every chat feature stays.
> - **Odds:** American format (+250 / −140), marked "just for fun" behind an ⓘ, no sportsbook names, switchable to
>   percentages in one place.
> - **Lineup saving:** on your own team each lineup swap saves at once with an Undo toast; commissioner mode on
>   another team keeps an explicit Save; reserve moves (IR, taxi) are confirmed actions with a plain toast.
> - **Drops:** no Undo (a drop creates waivers and dead money); a confirm step shows the dead-money preview.
> - **Words:** no news-outlet names anywhere visible; a TV network appears only inside an NFL game's expanded
>   details; "Waiver Budget", never "FAB".
> - **Releases:** midweek windows only; changes to lineup saving and the playoff bracket wait until after the
>   championship week.
> - **AI GM:** a later, optional stage, off by default. **Not built:** a per-viewer switch between old and new looks.
> - **`/preview`** (New Design Preview) is a static page outside the app, linked from the ⋯ sheet and the desktop
>   account menu; it opens in a new tab.

> **Shipped and decided (Stage 4 and this pass).**
> - **Phone tabs:** Roster `/team` · Matchup `/scoring/my` · Research `/research` · Moves `/moves` · League `/league`
>   (`PHONE_TABS`, §3.3).
> - **Where `/` lands** (`landingFor`, `@/lib/hub/landing`; `LANDING` = `/team`): an unread commissioner announcement
>   from the last 7 days opens the hub's notes (`/league#notes`); a viewer without a team gets the League hub; everyone
>   else the Roster page.
> - **Desktop** keeps the `MAIN_NAV` section bar with every section and child: Roster · Research (the old Players
>   section; its key `players` is kept) · Scoring · Standings · Trades · Transactions · Draft · League · Commish. There
>   is no desktop Home (the League hub is the League section's first page); Free Agents sits under Transactions,
>   Rookie Rankings under Draft; the League section names the Message Board and Weekly Recaps.
> - **Score ticker:** desktop only (`md+`), hidden where the page already shows the week's games (`TICKER_HIDDEN`);
>   phones see the games in the League hub's This Week module (§3.3).
> - **Matchup header** (§6.1, signed off by the owner): names wrap to two lines below `sm` across the full width, the
>   rank moves into the record line, a PROJ label under each score, no WIN row once decided, PLAYING only while live.

> **Press Box open questions, decided.** OQ0 keep the lean (`--lean: -18deg`, italic page names; veto = 0 and no
> italic) · OQ1 the voice bundles are `.t-*` classes in `globals.css` · OQ2 the old `text-tab` is `text-tabbar`;
> `text-tab` is the strip · OQ3 `title-2` stays the Figtree content heading, voice headings use `.t-head`, no
> `title-3` · OQ4 the player band name is the voice inside FitText · OQ5 the chat channel header is `display-xs` ·
> OQ6 "Rule Suggestion" is the title, the proposal the first block · OQ7 chips are voice caps, names opt out with
> `.chip-name` · OQ8 crests under 24px follow the crest ladder (§2.4) · OQ9 SummaryStrip words and durations step down
> on their own · OQ10 `Stat` sizes collapse to `sm` = figure, `md` = figure-lg · OQ11 one 16px figure role,
> `figure-md` · OQ12 draft-room clocks are upright voice figures, the urgent colour kept · OQ13 the scrolled title is
> upright · OQ14 a second control under a tab strip is a switch capsule · OQ15 KeyTiles values are `figure` · OQ16
> `/waivers/fab` is titled "Waiver Budget", the team in the kicker · OQ17 emails keep their look and words · OQ18 no
> data migration: stored text is converted at display time (`dashRecords`, `budgetWords`) · OQ19 the trade sheet's
> Salary In is `figure-lg` · OQ20 the desktop wordmark keeps its sub-line ("2026 Season · Dynasty") · OQ21 v5 lands
> with CLAUDE.md · OQ22 the Matchup Starters bar has no value, its Bench bar keeps one; the Roster Starters bar shows
> the BarTotal pair · OQ23 a dev warning for kickers over 45 characters · OQ24 "Commissioner Mode" is a status badge
> · OQ25 the desktop nav is `nav-sm` below `lg`.

> **Still the owner's call.** The lean is the owner's dial (`--lean`, §1.2). Reading pages sit centred in the
> 1400px column (`READING_ALIGN = "mx-auto"` in `core.tsx`, I-019) until the owner picks left-aligned. Deferred:
> 12px Badge text (I-005: Badge and PosPill stay 10px), wider gutters 16/24/32 by breakpoint (I-006: the gutter stays
> 16px), the ticker from `lg` only (I-031: it stays on every desktop page except `TICKER_HIDDEN`).

---

## 0. The rules on one screen

1. **One white page.** Every page, sub-page and sheet is white (`bg-surface`). Grey is never a page background; it
   fills small things: quick tiles, chips, the switch track, ⓘ tips, fields and inset boxes. Section heads are ruled,
   not grey (rule 3).
2. **Flat lists.** Rows of information sit straight on the page, separated by a 1px hairline (`border-line`) that runs
   from margin to margin, with none above the first row or below the last. No card around a list.
3. **Ruled heads carry the summary.** A `SectionBar` heads a group of rows: the accent slash, a 15/18 caps title and
   the group's summary value on the right ("PROJ: 142.6", "14 OF 16") over a 2px rule, or no value when it would only
   repeat what is already on screen (the Matchup Starters bar). A content block gets a voice heading (`SectionHeader`,
   20/24 caps) with an optional "See All". A title is never followed by a heading that repeats it.
4. **A bordered card only for boxed content.** One compound block (an alert, a change list, a confirm, a past result)
   gets a 1px ring, radius 16 and **no shadow** (`.card`, `Panel`).
5. **Button cards for navigation.** Destinations, menus and pickers are white raised button cards (radius 12,
   `shadow-bcard`), 8px apart.
6. **Title Case, written by hand** for page titles, section bars, section titles, buttons, segments, tabs and sheet
   titles ("Apply 2 Changes", "Back to Standings"); sentence case inside sentences and row sub-lines. Caps come only
   from the voice roles and the `.t-*` bundles, over source text that stays Title Case; CSS `capitalize` is never
   used (it capitalises "of", "to" and "vs" and breaks names). See §4.3.
7. **Weights.** Figtree 400 / 500 / 700; emphasis is 700 (`font-semibold` renders 700). 600 only in the voice roles
   (kicker, chips, tabs, tab bar, switch, nav, tiles, figures) and the `.tbl` header. 800 only in Saira: scores, row
   points, slot codes and crests.
8. **Frosted material only on three surfaces:** the top-bar circles (with the bell / ⋯ pill), the top bar once the page
   has scrolled, and the tab bar. No other glass, no gradients, no dark heroes. The one coloured band is the player
   card's team-colour band (§1.1). Shadows only on floating chrome, sheets, menus, toasts and button cards; never on
   content.
9. **Figures.** A number under its own caps label is a readout figure in the voice (`.t-figure` + a figure role:
   tabular lining numerals that never wrap). Scores, row points and slot codes stay Saira. Other numbers are
   proportional; columns that must line up use `.numeral` / `tabular-nums`.
10. **Colour has a job.** Ink and one grey for text. One blue, `accent`, for anything you can tap or that is selected,
    the slash, the selected tab's underline and your own team (the YOU tag). The position colour on the slot pill and
    the position badge only. Green / red for results, win chance, matchup difficulty and injuries; amber for
    warnings; gold for trophy glyphs only. Team colours are small identity accents (crests, bar segments).
11. **Nothing concealed; explanations behind ⓘ.** Every number stays on screen or one tap away. How a number is made,
    what a colour means and where data comes from sit behind a 16px ⓘ that opens a grey tip in place. Status that
    changes what you can do (injured, locked, IR / taxi) stays on screen. Progressive disclosure, never removal.
12. **Page anatomy.** Top bar → kicker → page name → tabs → ruled head with its value → rows → "See All". Sub-pages add
    a KPI trio (`SummaryStrip`) under the tabs. One job per page (§4.1).
13. **Lists before tables.** Phones show a list first; a table is for dense comparisons (§5.2).
14. **Phone first, both themes.** 360–430px is the primary product. Light is the default; dark and forced colours
    follow the same system (§1).
15. **Matchup and Roster are canonical** (§6).
16. **The voice.** Barlow Semi Condensed (`font-voice`) speaks for the app: page names, kickers, heads, tabs, labels,
    tiles, chips, nav and figures. Figtree carries content: names, sentences, buttons and fields. Saira draws scores,
    row points, slot codes and crests. Italic only for page names (the display roles, crest titles, the wordmark) and
    the VS mark.
17. **En dash** in records, score pairs and ranges: 9–2, 5–5–1, 27–24, Weeks 15–17. `record()`, `scoreline()` and
    `dashRecords()` (`@/lib/utils`) write them; never type a hyphen there.
18. **Tabs change the view, switches filter inside it, chips stay chips.** One underline strip per screen; a second
    control under it is a switch (§5.3).

---

## 1. Colour and tokens

Tokens are `--c-*` RGB triplets in `src/app/globals.css` (`:root` and `.dark`) with Tailwind names in
`tailwind.config.ts`. Use the Tailwind names in classes and `rgb(var(--c-…))` in inline styles and SVG. **Never** raw
`bg-white`, `bg-gray-*`, `text-gray-*`, `text-red-500`, `bg-black/…` or hex colours in classes: dark mode breaks (the
design guard fails on raw palette hues). Grey fills have role names (`track`, `pressed`, `pressed-fill`, `meter`, …),
never `fill-1…4`: Tailwind's `fill-*` is the SVG fill utility, so `fill-fill-3` would be a trap.

### 1.1 Tokens (Tailwind name → CSS variable, light / dark)

| Token | Use | Light | Dark |
|---|---|---|---|
| `bg-surface` (`--c-surface`) | the page (`body`) | `#FFFFFF` | `#0B0B0C` |
| `bg-panel` (`--c-panel`) | panels = the page; a card is drawn by its ring, not a fill; sticky heads' opaque fill | `#FFFFFF` | `#0B0B0C` |
| `bg-raised` (`--c-raised`) | sheets, menus, popovers, toasts | `#FFFFFF` | `#161719` |
| `bg-chrome` (`--c-chrome`) | top bar at rest, desktop nav | `#FFFFFF` | `#0B0B0C` |
| `bg-sunken` (`--c-sunken`) | grey fills: quick tiles, chips, ⓘ tips, fields, `.kbd`, skeletons | `#F5F6F6` | `#1C1D20` |
| `bg-track` (`--c-track`) | the switch track, the tab bar's selected capsule, the ticker's open game, a sheet's close circle | `#EEEEEF` | `#26272B` |
| `bg-pressed` (`--c-pressed`) | white rows, cards, tabs and tiles while pressed (`active:bg-pressed`) | `#EEEEEF` | `#1C1D20` |
| `bg-pressed-fill` (`--c-pressed-fill`) | grey fills, outlined pills and glass while pressed | `#E5E5E5` | `#2E3034` |
| `bg-pressed-track` (`--c-pressed-track`) | an unselected switch item while pressed | `#D9DADE` | `#3A3C41` |
| `bg-meter` (`--c-meter`) | progress and win-bar tracks | `#D9DADE` | `#3A3C41` |
| `bg-pill` (`--c-pill`) | secondary and destructive capsule buttons | `#FAFAFA` | `#161719` |
| `border-line` (`--c-line`; also `divide-line`, `ring-line`, `text-line`) | hairlines, rings, dividers, the tab strip's base line; the neutral (bench / IR) slot ring; a missing-headshot silhouette | `#D9DADE` | `#2C2E33` |
| `border-rule` (`--c-rule`) | the 2px rule under ruled heads and `.tbl` group rows; the strong rule under a table header | `#2A2B2B` | `#D9DADE` |
| `text-ink` (`--c-ink`) | content and numbers | `#202121` | `#F2F3F5` |
| `text-muted` (`--c-muted`) | secondary text, labels, kickers, unselected tabs | `#656667` | `#9BA1AA` |
| `text-faint` (`--c-faint`) | chevrons and decoration only, **never information** | `#A5A6A7` | `#6B7079` |
| `text-article` (`--c-article`) | news and recap paragraphs | `#000000` | `#F2F3F5` |
| `text-accent` / `bg-accent` / `ring-accent` (`--c-accent`) | THE interactive blue: links, selected states, the focus ring, the YOU tag; the slash and the selected-tab underline; `rgb(var(--c-accent))` in inline styles and SVG | `#0866D6` | `#5B9BF7` |
| `live` / `loss` (`--c-live`, `--c-loss`) | live, losses, injury letters, tough opponent, over cap | `#CC2B1D` | `#F2595E` |
| `win` (`--c-win`) | wins, easy opponent, the leader's win chance | `#357A2C` | `#3CC46B` |
| `text-warn` (`--c-warn`) | warnings; pending / countered trade states | `#A95500` | `#F0A23B` |
| `bg-live-dot` (`--c-live-dot`) | the 6px live dot only | `#EE362F` | `#F2555A` |
| `bg-win-bar` / `bg-win-trail` (`--c-win-bar`, `--c-win-trail`) | the leader's / the other share of the split win bar | `#42934F` / `#9A9B9D` | `#3CC46B` / `#6B7079` |
| `bg-news` (`--c-news`) | the news dot only | `#EAAA3B` | `#EAAA3B` |
| `text-gold` (`--c-gold`) | trophy glyphs only: a graphic, never text and never a fill | `#B07D12` | `#E0B341` |
| `--c-thumb` (CSS only) | the switch's selected thumb (`.segmented-switch`, `SegmentedControl variant="switch"`) | `#FFFFFF` | `#46484E` |
| `--lean` (CSS only, not themed) | the lean of page names, the slash and the KPI dividers (§1.2) | `-18deg` | `-18deg` |

**Static colours** (the same in both themes):
- **`brand-*`, the static blue scale.** `brand-600` `#0866D6` is the light accent and `brand-400` `#5B9BF7` the dark
  one; **new code uses `accent`**, which switches by theme (`dark:text-brand-400` in older code is the same thing).
  Blue fills that stay the same blue in both themes use `bg-brand-600`: the week banner, the filled primary button.
  `brand-700` `#0050BE` is a pressed blue fill. A blue tint (`bg-brand-600/10`, dark `bg-brand-400/15`) is only for
  tinted buttons and the selected row in a picker.
- **`brand-deep`** `#0A4DAE`: the VS square and other deep-blue fills.
- **`live-fill`** `#CC2B1D`: count badges, the Roster tab's lineup dot, an injury letter on a fill (white text).
- **`posfill-*`**: solid position badges (§1.6).
- **`gold-*`**: the static scale, for trophy glyphs only (the schedule's trophy disc, the recap's top-score award).
  Gold is never body text, a fill behind text, a status tone or a meter: a `gold` status Badge draws the neutral dot
  and a `gold` Meter the accent bar.

**Team colours are data, not decoration:** the crest disc (its fill darkened until white text passes 4.5:1,
`teamMonogramFill`), a dot, a thin bar segment (`WinProbBar`, `CompareBar`). Never a card or row background. Anything
drawn in a team colour keeps the hairline (`.wp-seg`) so near-white and near-black colours stay visible. No tinted rows,
no coloured row backgrounds, no colour without a text equivalent. **The one exception** is the player card's band: the
player's NFL team colour behind the name (on `/players/[id]` and in the player sheet), with its text colour chosen for
contrast.

### 1.2 Press Box marks: the lean, the slash and the rule

- **The lean.** `--lean: -18deg` on `:root`, not themed. Page names are italic (the `.t-display*` bundles); the slash
  and the SummaryStrip dividers lean by `--lean`. It is the owner's dial. **Veto:** set `--lean: 0` and drop `italic`
  from `.t-display`, `.t-display-sm` and `.t-display-xs`; nothing else changes.
- **The slash** (`.slash`): a `::before` bar 5×15 in the accent, `transform: skewX(var(--lean))`, margins
  `0 -3px 0 2px` (in a flex row with `gap-3` it sits about 8px before the text; the margins keep the lean inside the
  head's left edge). It marks section heads (`SectionBar`), the phone wordmark and the desktop wordmark; a league logo
  replaces it in the phone wordmark. `.tbl` group rows have no slash.
- **The rule** (`.ruled`): `box-shadow: inset 0 -2px 0 rgb(var(--c-rule))`. An inset shadow, so a sticky head stays
  opaque (`bg-panel`) and keeps its rule. In dark mode the rule is light (`#D9DADE`): on long pages check the density
  of heads by eye.
- **Forced colours** (Windows High Contrast drops shadows and author backgrounds): `.ruled` and `.tbl .group-row td`
  draw `border-bottom: 2px solid CanvasText`; the slash is `CanvasText`; the tab strip gets a 1px `CanvasText` base
  line and a `Highlight` underline under the selected tab; the switch gets a 1px `CanvasText` border and its selected
  item a 2px `Highlight` outline.
- **Print:** the rules print as 2px borders in `--c-rule` and the strip's hairline as a 1px border; the slash and the
  selected underline keep their colour (`print-color-adjust: exact`).

### 1.3 Materials, rings and shadows (full values in `globals.css`)

| Name | What | Light | Dark |
|---|---|---|---|
| `.material-bar` (`--material-bar`) | the top bar once the page has scrolled, with a hairline under it | `rgba(250,250,250,.92)` + blur | `rgba(11,11,12,.92)` + blur |
| `.tabbar-float` (`--material-tabbar`) | the floating capsule tab bar, with `shadow-float` | `rgba(255,255,255,.72)` + blur | `rgba(22,23,25,.78)` + blur |
| `.glass-circle` (`--material-glass`) | the 45px top-bar circles and the bell / ⋯ pill, with `shadow-cbtn` | `rgba(249,249,249,.94)` + blur | `rgba(40,41,45,.90)` + blur |
| `--blur-bar` | the blur used by those three, and nothing else | `saturate(180%) blur(20px)` | same |
| no `backdrop-filter` | an `@supports not` fallback | solid `#FFFFFF` (bars), `#F9F9F9` (circles) | `#0B0B0C`, `#28292D` |

- **Blur lives only in those three classes.** `corePlugins.backdropBlur` stays off in `tailwind.config.ts`, so
  `backdrop-blur-*` utilities do not exist; never add glass anywhere else.
- **Rings:** `shadow-card` and `shadow-panel` are a 1px **outer** ring of `--c-line` (bordered cards, no drop shadow;
  an inset ring would hide under sticky table cells and filled tiles inside the card). `shadow-you` is a 1.5px inset
  ring in the accent (your own card or tile, `.mine`; `.card.mine` draws it).
- **Shadows** (floating chrome, overlays and button cards only; never content): `shadow-bcard` (button cards: inset
  ring + a soft 1–3px shadow), `shadow-raised` / `shadow-pop` (sheets, menus, popovers, toasts), `shadow-cbtn` (glass
  circles), `shadow-float` (tab bar). `shadow-btn` is none: buttons have no shadow and do not scale on press.
- **Scrim** (`.scrim`): `rgba(0,0,0,.20)` light, `.55` dark.
- **Dimmed controls:** `opacity-dim` (.38) with `aria-disabled` and a reason on tap; never a silent disabled button.

### 1.4 Contrast (WCAG AA)

- **Light:** ink, muted, accent, win, loss, warn and the seven position inks clear 4.5:1 on white, on `bg-sunken`
  (`#F5F6F6`) and on `bg-track` (`#EEEEEF`): accent 5.41:1 on white; muted 5.75 on white, 5.31 on sunken and 4.96 on
  track. Win, warn and the QB, WR and DEF inks are a shade darker than the prototype's values for exactly that reason.
  The rule is 14.2:1 on white. Gold (3.63:1) passes 3:1 as a graphic.
- **Dark:** ink, muted (7.56:1 on the page), the accent (7.00:1 on the page), live / loss (`#F2595E`), win, warn and
  the position inks pass 4.5:1 on the page, `bg-raised`, `bg-sunken` and `bg-track`; the rule is 14.1:1; gold passes
  3:1 as a graphic.
- **White text on fills:** `brand-600` 5.41, `brand-700` 7.26, `brand-deep` 7.82, `live-fill` 5.34, position fills
  5.25–7.34.
- **`text-faint` fails (2.44:1 on white): decoration only** (chevrons, disabled glyphs). Anything that carries
  information, such as a "—" meaning "no value" or small meta text, uses `text-muted`.
- **Pressed states:** information text is ≥ 4.5:1 at rest; while a finger is down it may dip to a momentary floor of
  3.8:1 on the pressed greys, so the press stays visible.
- **To check by eye in dark mode:** the hairline, the rule's density on long pages, the three materials and the scrim.
- Every text / background pair is checked against the values that ship in `globals.css` and `tailwind.config.ts`;
  re-run that check whenever a colour token changes.

### 1.5 "Mine" (my team / my row / my card)

- **Rows:** the **YOU tag** after the team name (`YouTag`; built into `ListRow mine`): the voice, 12px caps,
  untracked, in the accent. Never "(you)" (the design guard fails on it).
- **Cards and tiles:** `.mine` = `shadow-you` (the 1.5px blue ring).
- **Tables:** `.row-mine` = your row in bold, with no tint.
- No blue leading edge and no blue wash. Names stay `text-ink`; only links are blue.

### 1.6 Position colours (identity data, like team colours)

| | QB | RB | WR | TE | K | DEF | FLEX / SF | BN / IR / Taxi |
|---|---|---|---|---|---|---|---|---|
| Ink and fill, light | `#C43360` | `#34776B` | `#306EAD` | `#822DA4` | `#73564A` | `#C33C1F` | `#656667` | ring `line`, code `muted` |
| Ink, dark | `#E8709A` | `#4FB8A4` | `#6AA6EA` | `#B57BDB` | `#C29C8B` | `#F2775A` | `#9BA1AA` | ring `line`, code `muted` |

- Tailwind: `text-pos-qb`, `ring-pos-qb` … (`--c-pos-qb` … `--c-pos-flex`, theme-aware) for slot pills and position
  text; `posfill-qb` … (static, both themes) for solid badges. Any other slot code (IDP and the like) uses the FLEX ink.
- **Slot pill** (`SlotPill`): 36×32, radius 8, a 2px inset ring and the slot code (Saira 700, 14.5) in the position
  ink; its tooltip is the slot's word (`slotWord`: "Superflex", "Injured Reserve"). Locked = flat `bg-sunken`, no
  ring, a lock glyph, the hue kept. The current spot in a move sheet = solid blue, white code. Another team's roster =
  the same ring, not a button.
- **Position badge** (`PosPill` / `PosBadge`): a solid capsule in the position fill, white 10/13 letters, at least
  26×13, before the NFL team on a player row's second line.
- Red is not a position colour (it means live / loss / injury). An injury is a red letter (`InjuryLetter`: Q / D / O /
  IR, `text-loss`, footnote 700) after the NFL team, not a pill.

---

## 2. Type

Three faces, all self-hosted (SIL Open Font License; files and licences in `public/fonts`, `@font-face` in
`globals.css`; `src/app/layout.tsx` preloads Figtree, Saira 800 and Barlow Semi Condensed 600, 700 and 700 italic).
Nothing loads from a third-party host.

| Face | Tailwind | Weights | For |
|---|---|---|---|
| **Figtree** (variable 300–900) | `font-sans` | 400 / 500 / 700 | content: names, sentences, buttons, fields, row titles and values, the content heading (`title-2`) |
| **Barlow Semi Condensed** | `font-voice` (`font-label` is an alias) | 500 / 600 / 700, 700 italic | the voice: page names (italic), kickers, section heads, tabs, the tab bar, the desktop nav, chips, tiles, labels, status lines, readout figures, the wordmark, the VS mark, `.kbd` |
| **Saira Extra Condensed** | `font-score` (alias `font-num`) | 700 slot codes · 800 numerals | team scores, row points, slot codes, crests; nothing else |
| system monospace | `font-mono` | — | only strings people type or copy: invite and league codes, links, JSON, hex, code in chat. Never a label or a key hint |

### 2.1 Type roles (Tailwind `fontSize` keys)

Use a role. **No hand-typed `text-[Npx]`** (and no `text-sm` / `text-xs`): the design guard fails on `text-[Npx]` and
`text-[N rem]`. Two raw sizes stay on purpose: the Modal footer's phone button labels (`!text-base !leading-[22px]`, so
a filled primary keeps its 700) and rich text's relative inline code (`text-[0.85em]`). Each key carries the role's
size, line height, weight and tracking; a voice or Saira role also needs its face, which the bundles in §2.2 add.
Because a role sets a weight, `text-footnote` or `text-callout` on a child resets an inherited bold; add `font-bold`
when the child should stay bold. `cn()` (`@/lib/utils`) knows every role, `font-demi`, `tracking-label/head/tab` and
`font-voice/label/score/num`, so `cn("text-footnote", "text-muted")` keeps both.

**Figtree content roles** (`font-sans`, sentence or Title Case as written, never caps):

| Role | Tailwind | Size / line | Weight | For |
|---|---|---|---|---|
| Large title | `text-large-title` | 28/32 | 700 | a FitText base (the player band before it fits); a long proposal's lead block. Page names use `.t-display` |
| Title 2 | `text-title-2` | 18/24 | 700 | content headings inside content: an article's or a form's own heading, a team name in a card (OQ3). Not a page, section or sheet title |
| Headline large | `text-headline-lg` | 16/22 | 700 | the filled primary button, empty-state titles, news headlines |
| Headline | `text-headline` | 14/18 | 700 | row titles and row values |
| Body | `text-body` | 16/24, −0.01em | 400 | sheet sentences, article paragraphs (`text-article`), field text |
| Callout | `text-callout` | 14/20 | 500 | the app's own sentences, small buttons, links, the sub-line under a page name or sheet title, toast text, `.chip-name` |
| Subheadline | `text-subhead` | 14/18 | 400 | two-line titles in button cards, meta at 14 |
| Button | `text-button` | 16/22 | 500 | 44px outlined buttons, button-card titles, in-content back links |
| Post | `text-post` | 14/20 | 400 | user-written posts only (Message Board, chat) |
| Footnote | `text-footnote` | 12/16 | 400 | meta and sub-lines, notes, game lines, ⓘ tips |
| Badge | `text-badge` | 10/13 | 500 | the position badge, the default `Badge` |
| Count | `text-count` | 12/18 | 700 | count badges (chat, bell, hub cards) |
| Manager | `text-manager` | max(0.8em, 12px), line height inherited | 400 | the first name in front of a team name, inside `TeamName` only (§4.4) |

**Voice roles** (`font-voice`, Barlow Semi Condensed; caps through the bundles, never typed):

| Role | Tailwind (bundle) | Size / line | Weight | Tracking | For |
|---|---|---|---|---|---|
| Display | `text-display` (`.t-display`) | 38/40 | 700 | 0 | page names, italic caps (`PageHeader`) |
| Display large | `text-display-lg` (`.t-display` from `md`) | 48/50 | 700 | 0 | page names from `md` |
| Display small | `text-display-sm` (`.t-display-sm`) | 28/30 | 700 | 0 | crest titles: the Roster team switcher, the hub's league name, the player band name |
| Display x-small | `text-display-xs` (`.t-display-xs`) | 22/26 | 700 | +0.01em | the Moves header, the chat channel |
| Kicker | `text-kicker` (`.t-kicker`) | 13/16 | 600 | +0.07em | the muted caps line above a page name |
| Head | `text-head` (`.t-head`) | 20/24 | 700 | +0.03em | `SectionHeader`, `Panel` and sheet (`Modal`) titles |
| Section bar | `text-sbar` (`.t-sbar`) | 15/18 | 700 | +0.07em | ruled section heads (`SectionBar`) |
| Section bar small | `text-sbar-sm` (`.t-sbar-sm`) | 14/16 | 700 | +0.07em | compact ruled heads: `.tbl` group rows, sheet sub-heads |
| Banner | `text-banner` | 13/16 | 700 | +0.08em | the week banner's state line (caps, white) |
| Chip | `text-chip` (`.chip`) | 15/20 | 600 | +0.04em | chips (caps) |
| Chip small | `text-chip-sm` (`.chip-sm`) | 13/16 | 600 | +0.04em | 28px chips |
| Tab | `text-tab` (`.t-tab`, `.segmented-item`) | 14/16 | 600 | +0.02em | tab strip items (caps) |
| Tab bar | `text-tabbar` | 12/14 | 600 | +0.04em | phone tab bar labels (caps; "RESEARCH" is 55px of the ~66px each tab gets at 360) |
| Switch | `text-switch` (`.segmented-switch` items) | 13/16 | 600 | +0.02em | switch capsule items (caps) |
| Nav | `text-nav` | 15/20 | 600 | +0.04em | the desktop section nav from `lg` (caps) |
| Nav small | `text-nav-sm` | 14/20 | 600 | +0.04em | the desktop section nav from `md` to `lg` |
| Bar | `text-bar` | 17/22 | 700 | +0.04em | the scrolled top-bar title (upright caps); the phone wordmark (italic caps) |
| Wordmark | `text-wordmark` | 20/22 | 700 | +0.06em | the desktop wordmark (italic caps) |
| Status | `text-status` (`.t-status`) | 15/20 | 500 | +0.01em | the status line under a crest title (sentence case, no caps) |
| Week | `text-week` | 22/24 | 700 | +0.02em | the week picker's title (caps) |
| Abbreviation | `text-abbr` | 16/20 | 700 | +0.03em | team abbreviations beside crests (caps) |
| Tile | `text-tile` (`.t-tile`) | 13/16 | 600 | +0.05em | `QuickTiles` labels |
| Label | `text-label` (`.t-label`, `.eyebrow`) | 12/16 | 500 | +0.05em stand-alone, 0 inline | stat captions, column labels, legends; inline caps such as the YOU tag and BarTotal's "PROJ:" stay untracked |
| Label strong | `.tbl` header | 12/16 | 600 (`font-demi`) | +0.05em | the table header row |
| Figure large | `text-figure-lg` (+ `.t-figure`) | 28/30 | 600 | 0 | SummaryStrip and large StatTile values, the trade sheet's Salary In |
| Figure | `text-figure` | 17/20 | 600 | 0 | `RosterStat`, `NumCol`, KeyTiles, stat columns, `Stat` `sm`, a stepped-down SummaryStrip |
| Figure medium | `text-figure-md` | 16/20 | 600 | 0 | the PROJ value under header scores (a step under `figure` on purpose), the TO PLAY / PLAYING / WIN figures, `BarTotal` values, `.chip-value`, a `StatTile` value too wide for `figure-lg` |
| Figure small | `text-figure-sm` | 14/16 | 500 | 0 | the projection under row points, scoreboard lines |
| Rank | `text-rank` | 20/22 | 700 | 0 | rank numerals (ink) |
| Watermark | `text-watermark` | 74/74 | 700 | 0 | the VS watermark behind the Matchup header (italic, muted) |

**Saira roles** (`font-score`, Saira Extra Condensed; `ScoreNumber` sizes in brackets):

| Role | Tailwind | Size / line | Weight | For |
|---|---|---|---|---|
| Score | `text-score` | 29/32 | 800 | `ScoreNumber` `md` |
| Score row | `text-score-row` | 22/24 | 800 | row points (`PointsStack`); `ScoreNumber` `sm` |
| Score large | `text-score-lg` | 40/42 | 800 | the Matchup header's scores at every phone width (`ScoreNumber` `lg`) |
| Score XL | `text-score-xl` | 48/50 | 800 | the Matchup header's scores from `md` |
| Score medium | `text-score-md` | 24/28 | 800 | the compact header (`MatchupHeader size="md"`, the hub / Home card); never a step-down on the Matchup page |
| Score tile | `text-score-tile` | 20/22 | 800 | ticker and score-strip tiles |
| Slot | `text-slot font-score uppercase` | 14.5/1 | 700 | `SlotPill` codes |

### 2.2 Bundles and component classes (`globals.css`, `@layer components`)

| Class | Definition |
|---|---|
| `.t-display` | `font-voice uppercase italic text-display md:text-display-lg`; `text-wrap: balance` |
| `.t-display-sm` · `.t-display-xs` | `font-voice uppercase italic text-display-sm` · `text-display-xs` |
| `.t-italic-pad` | `padding-right: 0.08em`: a truncating italic title keeps room for its last glyph's overhang |
| `.t-kicker` | `font-voice uppercase text-kicker text-muted` |
| `.t-head` | `font-voice uppercase text-head` |
| `.t-sbar` · `.t-sbar-sm` | `font-voice uppercase text-sbar` · `text-sbar-sm` |
| `.t-label` · `.eyebrow` | `font-voice uppercase text-label tracking-label` (`.eyebrow` adds `text-muted`) |
| `.t-tab` · `.t-tile` | `font-voice uppercase text-tab` · `text-tile` |
| `.t-status` | `font-voice text-status` (no caps) |
| `.t-figure` | `font-voice`; `font-variant-numeric: tabular-nums lining-nums`; `white-space: nowrap` (the size comes from a figure role) |
| `.numeral` | tabular figures in the current face, never wrapping: scores, money, stat columns, `LiveNumber`, clocks |
| `.slash` · `.ruled` | §1.2 |
| `.segmented` · `.segmented-item` | the tab strip: `min-height: 40px`, transparent, `inset 0 -1px 0` line; items `.t-tab` muted, the selected one ink over a 3px accent underline (radius 3px 3px 0 0); a sliding underline when the control animates its own thumb |
| `.segmented-switch` | the switch: `min-height: 32px`, `padding: 2px`, `rounded-full`, `bg-track`; items `text-switch`, `min-height: 28px`, the selected one on the white `--c-thumb` |
| `.chip` · `.chip-sm` · `.chip-name` | `min-h-8 rounded-chip bg-sunken px-2.5 font-voice uppercase text-chip text-ink` · `min-h-7 px-2 text-chip-sm` · `font-sans normal-case tracking-normal text-callout` (a chip that carries a person, a team or a search term) |
| `.chip-key` · `.chip-value` | a stand-alone caps key (`.t-label` muted) · a `figure-md` tabular value in ink |
| `.kbd` | a key hint (Esc, ⌘K): `rounded-chip bg-sunken px-1.5 py-0.5 font-voice text-label text-muted`; not caps, not monospace |
| `.tbl` | §5.2 |
| `.input` · `.input-sm` · `.label` | a grey field (`bg-sunken`, `rounded-field`, no border, an inset 2px accent focus ring, `text-body`) · a 36px field (`h-9 py-0`, `lg:text-callout`) · its label |

### 2.3 Weights, case, tracking, figures and sizes

- **Weights.** Figtree 400 / 500 / 700. `fontWeight.semibold` is 700, so `font-semibold` renders the emphasis weight.
  `font-demi` (600) is for the voice only: the roles carry it, and the `.tbl` header sets it. Never put `font-semibold`
  or `font-bold` beside a 600 role: Tailwind emits the weight after the size, so the weight class wins and the role
  renders at 700 (§11). 800 only in Saira (scores, row points, slot codes, crests).
- **Case.** UPPERCASE comes from the voice bundles and roles (CSS `uppercase` over Title Case source), never from
  typed capitals, never on Figtree text, and never from `capitalize`. Buttons reset `text-transform`: a button inside a
  caps strip needs `uppercase` again (the week banner adds `[&_button]:uppercase`).
- **Tracking.** The roles carry their tracking. Stand-alone caps labels (`.t-label`, `.eyebrow`, `.tbl` headers,
  `.chip-key`, SummaryStrip and StatTile captions, `RosterStat` labels, the IR / Taxi sub-heads) take `tracking-label`
  (+0.05em); inline caps inside a sentence (`font-voice text-label uppercase`: the YOU tag, BarTotal's "PROJ:") stay
  untracked. A team name is content: `TeamName` sets `tracking-normal` and `data-team-name`, and
  `.segmented-item [data-team-name]` resets the strip's tracking.
- **Figures.** `.t-figure` + a figure role for readouts; `.numeral` where numbers must line up in the current face.
  Proportional everywhere else (no global `tnum`). Scores and money never wrap.
- **Sizes.** Nothing meaningful under 12px: 10px only inside the position badge and `Badge`. Paragraphs stay under 70
  characters wide (`max-w-[70ch]`). Fields show 16px text on phones and touch screens (the field floor in
  `globals.css`, `@media (max-width: 767px), (pointer: coarse)`), so iOS never zooms.

### 2.4 Crests (team monograms)

`TeamLogo` (24 / 32 / 40 / 48 / 64, round) draws an uploaded logo when there is one, else the team's letters on the
team-colour disc (`teamMonogramFill`):
- **Saira Extra Condensed 800** at `crestStep(size)`, about 0.4 × the disc (24 → 12, 40 → 16, 64 → 25), tracked
  0.02em above 30px (`monogramFont`).
- **Letters may fill 0.82 × the disc.** Wide letters ("MMWW", "WWW") shrink to fit but never under 12px
  (`CREST_MIN_FONT`); before that a letter is dropped from the end, down to two.
- **Under 24px (`CREST_MIN_DISC`) the disc has no letters**: the team's code or name sits beside it, or the disc
  grows.
- The League Office avatar is the league's mark (`LeagueMark`); `CteMark` draws its letters in the voice at 700. Pick
  and budget icons stay voice glyphs.

---

## 3. Space, shape, elevation and the shell

### 3.1 Space and shape

- **Margins.** The page gutter is 16px on every width (`<main>` is `px-4`; wider gutters are deferred, I-006);
  full-bleed bands use `-mx-4 … px-4` (`sm:mx-0` where they become a card). Rows, section heads and table outer cells
  line up on that 16px line. `ScrollRow gutter` bleeds a sideways row to the screen edge and brings it back inside the
  column from `sm` (`"sm"`) or `md` (`"md"`).
- **Frame.** `PageFrame width="full"` (default: the shell's 1400px column, for boards, tables and two-column pages) or
  `width="reading"` (768px, `max-w-3xl`, for a list, a form or an article: settings, notifications, rules, recaps).
  Wrap the whole page in it, `PageHeader` included, so the frame never jumps between pages. Reading pages are centred
  (`READING_ALIGN`, the owner's call).
- **Rhythm.** 8-pt steps (8 / 16 / 24 / 32). 16px between a section head and the next block; 24–32px between page
  sections; 8px between button cards.
- **Heights.** Rows (Tailwind spacing keys): `h-row` / `min-h-row` 48 (one-line row, `ListRow` without a subtitle,
  `Collapsible` header), `min-h-row-2` 64 (two-line row), `min-h-row-player` 64 (`RosterRow`), `min-h-row-matchup` 68
  (`H2HPlayerBlock`), `h-row-table` 40 (`.tbl` body rows). Controls: ruled section heads 36 (`SectionBar`,
  `min-h-9`), the tab strip 40, the switch 32 (items 28), chips 32 (28 small), quick tiles 54 (40 compact), the week
  banner 24, score tiles 148×88 (168 wide from `sm`), the desktop ticker a 64px strip of 48px tiles.
- **Tap targets.** At least 44×44: controls drawn smaller (28px switch items, 40px tabs, 32px buttons, 28px chips)
  get an invisible 44px hit area from an `after:` pseudo-element inside their own box, never one that widens the page.
- **Buttons** (`Button`, `ButtonLink`, `buttonClass`): full capsules. `lg` 48 (the filled primary in a sheet or a
  confirm), `md` 44 on phones / 40 from `sm`, `sm` 32, `xs` 28.
- **Radii** (`rounded-*`): `chip` 6 (chips, `.kbd`) · `md` / `control` 8 (slot pill, VS square) · `bcard` 12 (button
  cards, ⓘ tips) · `field` 12 (inputs) · `tile` 14 (quick tiles) · `card` 16 (bordered cards) · `banner` 24 (the week
  banner's top corners) · `box` 28 (the grey message box, news box) · `sheet` 37 (bottom-sheet top corners) · `full`
  (buttons, the switch and its thumb, badges, avatars, crest discs, the tab bar).
- **Breakpoints.** Phone below `sm` (640); the tab bar and the phone top bar give way to the desktop bar and section
  nav from `md` (768); two columns or a right rail from `lg` (1024) where a page has one (the Roster has none); the
  Matchup page's right rail and the Bracket page's 340px odds rail from `xl` (1280).

### 3.2 Elevation and layers

- **Elevation is rare.** Content is flat on the white page. A bordered card is a ring (`.card` = `rounded-card
  bg-panel shadow-card`), never a drop shadow. Shadows belong to floating things only: button cards (`shadow-bcard`),
  sheets, menus, popovers and toasts (`shadow-raised` / `shadow-pop`), the glass circles (`shadow-cbtn`) and the tab
  bar (`shadow-float`). A ruled head's rule is an inset shadow, not elevation.
- **Hierarchy without boxes.** Inside one block, separate groups with a hairline (`border-t border-line`) and a ruled
  head or a label (`.eyebrow`), never with nested cards or tinted panels. Never put a card inside a card (an `Alert`
  inside a `Panel` is the common slip).
- **Sticky bars.** `.bar-top` (hairline below) and `.bar-bottom` (hairline above). Sticky section heads and strips are
  opaque (`max-md:bg-panel`), never transparent.
- **Layers** (`z-*` keys, lowest to highest): page content uses plain `z-10`…`z-30` (sticky table cells, popovers);
  `z-sticky` 10 (sticky section heads and strips); fixed bottom bars `z-40`; `z-topbar` 40 (the sticky phone top bar,
  above every page layer); `z-tabbar` 45; `z-sheet` 100 (every `Modal`, scrim included; `z-scrim` is the same layer);
  the full-screen search `z-[120]`; toasts keep sonner's own z-index (`z-toast` 110 is a name only).

### 3.3 The shell

**Tab bar (below `md`).** A frosted capsule (`.tabbar-float`), 63 high, 17 in from each side and floating 21 above the
bottom (tucked into the home-indicator area on iPhones). The tabs are `PHONE_TABS` in
`src/components/layout/nav-config.ts`:

| Tab | Opens | Owns (whole path segments) |
|---|---|---|
| **Roster** | `/team` | `/team`, `/teams` |
| **Matchup** | `/scoring/my` (your game, else the scoreboard) | `/scoring`, `/schedule` |
| **Research** | `/research` (News; seven sub-tabs) | `/research`, `/players`, `/news`, `/injuries` |
| **Moves** | `/moves` (Waivers · Trades) | `/moves`, `/trades`, `/waivers` |
| **League** | `/league` (the League hub) | `/league` and the League pages: standings, playoffs, draft, rookies, managers, history, transactions, rules, recaps, chat, notifications, commissioner |

- `tabActive(path, tab)` matches whole segments (`/team` lights Roster on `/team/picks`, `/trades` never lights
  through `/teams`); `activeTabKey(path)` takes the longest matching prefix. `/` only redirects (`landingFor`) and
  lights no tab; `/settings/**` sits outside every tab and every desktop section.
- The selected tab sits on an 80×52 `bg-track` capsule with an accent label and the filled glyph from
  `@/components/ui/icons`; labels are `text-tabbar` caps. `MobileTabBar badges={{ roster: node }}` puts a small node at
  a glyph's top-right (the lineup dot, `RosterTabDot`); the node carries its own screen-reader text.
- Tapping the current tab on its root scrolls to the top. Each tab remembers its root's scroll: leaving a tab root
  saves `scrollY` in sessionStorage (`cte-tab-scroll:<key>`) and a tab tap back to that root restores it once the page
  is tall enough (given up after 1.5s without growth, 10s at most, or as soon as the user touches the page).
- **Footprint.** `--tabbar-gap` = `max(21px, safe-area − 13px)` and `--tabbar-h` = 63px + the gap, `0px` from `md`.
  `<main>` reserves `calc(var(--tabbar-h) + 16px)`; every fixed bottom bar sits at
  `bottom-[calc(var(--tabbar-h)+0.5rem)]`, never a hard-coded offset.

**Top bar (below `md`).** Sticky, 59px under the safe area (`--topbar-h`, set on `<main>`; `0px` from `md`).
Transparent over the white page at rest; `.material-bar` with a hairline once the page scrolls.
- **Left, a 45px `.glass-circle`.** On a tab root (`isTabRoot(path, { myMatchupId })`: the five tab pages, Research's
  sub-tabs and the viewer's own `/scoring/<id>`) it is the **Message Board** circle: it opens `/chat` and shows the
  unread count (`GET /api/chat/unread`, refreshed on chat live events, focus and leaving `/chat`). On a pushed page it
  is a **back circle**: `router.back()` when the previous page was in the app (a sessionStorage stack), otherwise
  `backRootFor(path)` (the tab's root, `BACK_ROOTS`). Back restores the previous page's scroll.
- **Centre, `ScrollTitle`.** At rest on a tab root: the league wordmark, `font-voice italic uppercase text-bar` after
  the slash (the league's own logo replaces the slash once the commissioner sets one; about 110 of the 114px slot at
  360). At rest on a pushed page: nothing (one rule for every pushed page, I-033). Once the page's title scrolls away:
  the title or context the page published (`PageHeader`, or `usePublishContext` for a custom header such as the
  Matchup score), in upright caps (`font-voice uppercase text-bar`, slot `max-w-[calc(100%-246px)]`). Fit rule:
  centred if it fits, else shifted, else the published `shortTitle` (long names publish one; a team publishes its
  abbreviation); never an ellipsis on a time or a score. A page's title button (`usePublishContext({ button })`, the
  Message Board's channel picker) shows at rest and scrolled.
- **Right, a glass pill with the bell and ⋯.** On Research (the root and every sub-tab) a player search sits between
  them and opens the Search Players sheet. The bell opens a sheet of notifications grouped by day (unread dots, Mark
  All Read, links to Notifications and alert settings). ⋯ opens the overflow sheet, in this order: Search (the one
  global search; ⌘K / Ctrl+K and `/` also open it) · the my-team card · every `MAIN_NAV` section the viewer may see as
  an accordion with all its children (Commish only for commissioners) · Switch League (with more than one league) ·
  Theme (`ThemeToggle variant="segmented"`: Light · Dark · Match Phone) · Account: Alert Settings, Send Feedback, My
  Manager Profile, Profile & Team, New Design Preview, Sign Out.
- **Anchors.** Phones add `scroll-padding-top` on `html` (the top bar, a sticky strip's `--subnav-h` and 8px), so
  `#anchor` links land below the bar. A page element that sticks to the top on phones must stick **below** the bar:
  `top-0 max-md:top-[calc(env(safe-area-inset-top,0px)+var(--topbar-h,0px))]` (`SectionBar` and `TabLinks sticky` do
  this themselves; with a sticky strip on the page, `--subnav-h` = 2.5rem moves the sticky heads below it).

**Desktop (`md+`).** A 56px bar (`h-14`): the league mark and the wordmark (`slash`, `font-voice italic uppercase
text-wordmark`) over the season line (`t-label`: "2026 Season · Dynasty"), Switch League, the search pill with ⌘K, the
my-team chip (from `lg`, not on your own pages), `ThemeToggle` (icon variant: a menu with Light / Dark / Match Phone),
the bell dropdown and the account menu. Under it the `MainNav` section band: every `MAIN_NAV` section in the voice
(`text-nav-sm` from `md`, `text-nav` from `lg`, so the commissioner's nine sections keep one row at 768) with a 3px
accent underline under the current section (`activeSectionKey`, which reads the query too) and a raised menu of its
children with their descriptions on hover and keyboard focus. Each section and child has a stable `key`
(`tests/nav.test.ts` pins the keys, not the labels). Tablets keep this bar, never the phone bar.

**Page names.** `PAGE_TITLES` (nav-config) is the one route → name map: `PageHeader` titles, metadata titles, every menu,
`CommishNav` and `ResearchTabs` read it, so a destination has one name everywhere (`"/trades/block"` → "Trade Block",
short "Block"). `short` is the scrolled top bar's title when the full one does not fit, and the label in a tab row of
sibling pages. Pages named by their data (a team, a player, a manager, a trade, a draft room, the League hub) are not
listed. `/schedule` belongs to the Matchup tab and the Scoring section.

**Score ticker (desktop).** `ScoreTicker` (`src/components/layout/score-ticker.tsx`, `hidden md:block`) shows the week
as a 64px strip of 48px tiles under the nav: a Week tile linking to the scoreboard, the games (yours first, ringed)
and a Schedule tile, live through score updates. It hides where the page already shows the week's games
(`TICKER_HIDDEN`: `/scoring`, `/schedule?view=all`, `/schedule?view=league`, `/league`; `tickerHidden(path, search)`).
On a matchup page it is the game switcher: the open game's tile sits on the `bg-track` fill with `aria-current`.
Phones have no ticker: the League hub's This Week module shows the games as 148×88 `ScoreTile`s in a `ScoreStrip`
(`src/components/league/score-strip.tsx`, 168 wide from `sm`): two team lines with a team-colour tick, the code and a
Saira score, then one state line (kickoff, live clock or Final, and the favourite's chance in green).

**Toasts** (`AppToaster`): bottom-centre capsules on `bg-raised` with `shadow-pop` and callout text, 8px above the tab
bar (16px above the screen bottom while a sheet is open); an Undo is sonner's `action`.

### 3.4 Ruled heads, tab strips and switches (geometry)

- **Ruled head** (`SectionBar`): `slash ruled flex min-h-9 items-center gap-3`: 36px, the slash, the `.t-sbar` title
  (15/18 caps), an optional ⓘ, the value on the right; sticky under the top bar on phones (`sticky`, default on) with
  an opaque `bg-panel`. A head flush inside a `px-0` card needs `px-4`.
- **Compact ruled head** (`.t-sbar-sm`, 14/16): `.tbl` group rows (no slash, the 2px rule) and sheet sub-heads.
- **Tab strip** (`.segmented`, `TabLinks` / `SegmentedLinks` / `SegmentedControl variant="tabs"`): 40px, a 1px base
  line, caps 14/16 items, the selected one ink over a 3px accent underline. Up to four tabs whose labels fit a 360px
  phone (`segmentedFits`, `@/lib/ui/segmented`) share the phone's width; more, or longer labels, keep their own widths
  and scroll sideways with a 24px edge fade, the active tab scrolled into view.
- **Switch** (`.segmented-switch`, `variant="switch"`): a 32px capsule on the track, 28px caps 13/16 items, the
  selected one on the white thumb.

---

## 4. The presentation system

### 4.1 Page anatomy (top → bottom)

| Layer | What | Kit |
|---|---|---|
| 1. Top bar | glass circle · wordmark / scrolled title · bell + ⋯ (phones); desktop bar + section nav (`md+`) | the shell (§3.3) |
| 2. Kicker | one short caps status line: the season line, a team or a context ("Through Week 12 · Playoffs start Week 15") | `PageHeader kicker` (`.t-kicker`) |
| 3. Page name | 1–4 words, Title Case, in the leaning voice (38/40, 48/50 from `md`); at most one sentence-case sub-line under it | `PageHeader` (`title`, `kicker`, `subtitle`, `shortTitle`, `context`, `info`, `actions`) |
| 4. Tabs | sibling views or pages, directly under the name (`PageHeader nav`) | `TabLinks` / `SegmentedLinks` / `SegmentedControl variant="tabs"`; a switch under them (§5.3) |
| 5. KPI trio (sub-pages) | the 2–4 numbers that answer the page's question | `SummaryStrip` |
| 6. Ruled head | a group's title and its summary value ("PROJ: 142.6", "14 OF 16") | `SectionBar` (`value`, `info`, `id`, `toggle`) |
| 7. Rows | flat rows with hairlines | `ListRow`, `RosterRow`, `RankBar`, `MatchupRow`, `ButtonCard` for destinations |
| 8. See All | the way to the full list | `SeeAll`, `MoreLink` ("See All") |

- **One job per page.** The page name names it; everything below answers it. A page that publishes no title keeps the
  wordmark in the scrolled top bar, so pages without `PageHeader` call `usePublishContext`.
- **The kicker is a status, not a sentence**: at most 45 characters (it wraps at 360 beyond that; `PageHeader` warns
  in development over `KICKER_MAX` = 45). With no `kicker`, the `subtitle` renders as the kicker; with both, the
  subtitle becomes the sentence-case sub-line (`text-callout text-muted`, ≤ 70ch). Explanations go behind the title's
  ⓘ (`info`), never into the kicker. Relative times ("3 days ago") render on the server only, or the kicker risks a
  hydration mismatch.
- **Sub-navigation sits directly under the page name**: pass it as `PageHeader nav` (16px under the name). A
  `<TabLinks sticky>` is rendered as the head's sibling so it can stick under the phone top bar. Never above the title.
- **Phone above the fold** (390×844 minus the shell): the kicker and name, one control row and the first section's
  rows. Desktop: the same column, widened into a main column plus a rail where the content calls for it.
- **Boxed content** (an alert, a confirm, a change list, a past result) is the one place for a bordered card.
- **Crest titles** (a team or a league in front of its crest: the Roster switcher, the hub, the player band) use
  `.t-display-sm` with a `.t-status` line under it instead of `PageHeader`; they publish their title with
  `usePublishContext` and a short form.

### 4.2 Disclosure rules

1. **Explanations behind ⓘ.** How a number is made, a legend, a data source, a rule: `InfoButton`, or the `info` prop
   on `PageHeader`, `Panel`, `SectionBar` and `SectionHeader`. A tap opens a grey tip **in place**, under the nearest
   `[data-info-anchor]` (PageHeader, Panel, SectionHeader and SectionBar heads set it); a second tap or Escape closes
   it.
2. **Truncate secondary lists** to 3–5 rows with "Show N More" (`ShowMore`) or a See All link (`SeeAll`, `MoreLink`).
   Never cut a list without one of these.
3. **Row tap for detail:** a row expands in place (an `aria-expanded` button; details on `bg-sunken`) or links to a
   detail page (`ListRow href`).
4. **Reference material in collapsed rows:** `Collapsible` (`variant="row"`, a 48px header) or a toggling ruled head
   (`variant="bar"` / `SectionBar toggle`). Their totals stay on the head.
5. **Actions in sheets.** A tap that needs a choice opens a `Modal` (the bottom sheet on phones). Stacked sheets show
   "‹ Back" (`backLabel` / `onBack`); browser Back closes the top sheet only.
6. **Duplicated navigation is removed, not hidden.** If the shell already shows it (the ticker shows every game), the
   page does not repeat it, and the ticker hides where the page shows the games (`TICKER_HIDDEN`).
7. **Status that changes what you can do stays on screen** (injured, locked, IR / taxi, over the cap); only the
   explanation moves behind ⓘ. A dimmed control (`opacity-dim`, `aria-disabled`) says why on tap.

### 4.3 Writing rules and words list

**Case.**
- **Title Case** for page titles, section bars, section titles, buttons, segments, tabs and sheet titles: capitalise
  the first word and every major word; keep these short words lowercase inside a title: a, an, the, and, but, or, nor,
  as, at, by, for, from, in, into, of, on, onto, per, to, via, vs, with ("Week 12 Matchup", "Apply 2 Changes", "Back
  to Standings", "Removed from the Rankings"). Names keep their own spelling. `tests/copy-case.test.ts` reads the
  same list.
- **Sentence case** inside sentences, sub-lines under titles, row sub-lines, notes, ⓘ tips, toast messages and the
  season line (a kicker sets it in caps).
- Written by hand in the copy. CSS `capitalize` is wrong (it turns "of", "to" and "vs" into "Of", "To", "Vs" and
  re-cases names); `uppercase` belongs only to the voice roles and bundles. Spell out caps abbreviations a manager
  would not say.

**Style.**
- Write what a manager would say. Titles are 1–4 words with no end punctuation: "My Players", "Rule Votes", "About
  These Standings".
- **Labels over sentences:** "PROJ: 142.6", not "Projected to score 142.6 points"; "To Play" counts, not prose.
- Status as pills, dots and letters, not prose: the live dot, "Final", status pills, W / L letters, injury letters.
- One sub-line at most; a middle dot ` · ` separates facts. Don't restate the title, the week or a number already on
  the section head.
- Empty states: a short Title Case title and at most one line ("No Open Offers").
- **Numbers:** a team's game score at the league's `settings.scoring.decimals`, live or final; projections and season
  totals to one decimal; player points with `fmtPoints`; money with `fmtMoney`; odds and chances with `fmtProb` /
  `pctLabel` / `wpLabel` ("<1%", ">99%"; 0% and 100% only once decided); ranks with `ordinal` ("4th"); a true minus
  sign (−) for negative values on screen, while the data keeps ASCII.
- **Records, score pairs and ranges take an en dash:** `record(w, l, t)` → "7–4" / "7–4–1"; `scoreline(a, b,
  decimals)` → "27–24"; ranges "Weeks 15–17". Stored text (recaps, season snapshots, transaction notes) keeps its
  hyphens and goes through `dashRecords(text)` at display time (no data migration, OQ18). The one spaced hyphen on
  screen is the manager prefix of a team name ("Avery - Gridiron Gang", §4.4), which is not a record.
- **The season line** has one builder, `seasonLine(input, form, size?)` (`@/lib/ui/words`), in sentence case: the
  standings family says "Through Week 12 · Playoffs start Week 15"; the League hub's kicker uses the `hub` form without
  the week ("Playoffs start Week 15", "Playoffs · Semifinals"; short "Quarterfinals" on phones), because its This Week
  module says the week. A status-only `WeekBanner` shows only the state ("Live · 6 Games", "Final", "Kickoff Thu 8:15
  PM"); the week's state words come from `weekState` (`@/lib/live/format`) everywhere.
- **Budget words:** an amount shown as a label or an asset is `fmtBudget(n)` → "$10 Waiver Budget"; inside a sentence
  write "waiver budget"; stored text goes through `budgetWords` (`@/lib/waivers/tx-logic`) and transaction types
  through `txTypeLabel`. Enum values ("FAB", "FAAB", "FAB_ONLY") never reach the screen; the recap email keeps its
  words (OQ17).
- **Slot words:** `slotWord(keyOrLabel)` (`@/lib/ui/words`) writes a slot as a word in sentences, options and sheet
  titles: FLEX or W/R/T → "Flex", "RB/WR Flex", "WR/TE Flex", "Superflex", OP → "Offensive Player", DST → "DEF", IR
  → "Injured Reserve", TAXI → "Taxi Squad", BN → "Bench". Slot pills show the codes (`slotKey`).
- Kickoffs, locks and deadlines in the league time zone (`settings.general.timezone`; `timeAgo(date, timeZone)`); a
  kickoff with no time yet reads "Sun · time TBD" (`kickoffTbd` / `kickoffOrTbd`), never a made-up midnight.
- Commissioner jobs are named by their titles: toasts read "<Job Title> finished in 1.4s: …", and a schedule reads as
  words (`describeCron`: "Tuesdays at 9:00 AM ET").

**Words list.**

| Never show | Say |
|---|---|
| "FAB", "FAAB" | **Waiver Budget** as a label (`fmtBudget`); "waiver budget" in a sentence |
| "(you)" after your team | the **YOU** tag |
| "PMR" | To Play (the label TO PLAY) |
| "(F)" after a game | Final |
| a hyphen in a record or score ("9-2", "27-24") | an en dash: 9–2, 27–24 (`record`, `scoreline`, `dashRecords`) |
| ACTIVE PLAYERS / BENCH typed in caps | Starters / Bench, typed in Title Case (the head sets the caps) |
| SUPERFLEX, a feed's slot code such as W/R/T | Superflex, Flex (`slotWord`; SF only as a slot code) |
| raw IDs, enum values, "N/A" | words: trade states read Completed · Pending · In Review · Rejected · Vetoed · Reversed · Cancelled · Expired · Countered (caps only inside a status pill) |
| cut line, bubble | Playoff Line |
| 0% or 100% before it is decided | <1% · >99% |
| "TBD vs TBD" in a bracket | where each side comes from: "4/5 winner", "Semifinal 1 winner" |
| "week 15" in lower case | Week 15 ("Wk 15" only as a narrow-screen short form) |
| "DEF" on a position control, or "DST" on a player | **DST** on controls that pick a position (tabs, switches, the Position picker, the pills); **DEF** on the player himself (badge, slot, card band, line 2): the split is deliberate |
| a spaced hyphen in data prose ("a - b") | an en dash (–) at display time |
| "1 players" (screen-reader text too) | 1 player |
| news-outlet credits ("via …", "Read on …", "Watch on …") | no source names: "Read the Full Story", "Watch the Video" (`stripOutletCredit`) |
| a TV network | only inside an NFL game's expanded details |
| a sportsbook's name; "bet", "wager", "parlay", "bet now", "place a bet" | Championship Odds, title odds, "Just for fun." behind an ⓘ; no calls to action |
| CBS, ESPN or NCAA anywhere in UI text | neutral words. This covers `.tsx` copy **and** `.ts` strings that reach the screen (label maps, job descriptions, toasts, notification text); data codes such as an import source id stay data |

### 4.4 Team names: the manager's first name in front

Every team name the app shows a person carries its manager's first name in front, smaller: **"Avery - Gridiron
Gang"**. The owner asked for it so a team is never just a name.

- **Whose name.** The first word of the team owner's name (`Team.owner` → `User.name`); else the imported league's
  placeholder (`Team.placeholderManager`, the first name of the manager still to be invited); else none, and the team
  name shows alone with no dash. Never invented. Pure helpers in `@/lib/manager-label`: `managerFirstName(team)`,
  `firstNameOf(fullName)`, `teamLabel(name, firstName)`; the Prisma fragments `TEAM_MANAGER_SELECT` (spread into a
  team `select`) / `TEAM_MANAGER_INCLUDE` (into an `include`) load what they read in the same query.
- **How it looks.** One line: first name, a spaced hyphen, the team name. The "Avery - " part is the `text-manager`
  role (0.8 of the team name's size, never under 12px), regular weight (400), the team name's colour. The first name
  never wraps onto a line of its own and is never cut: where the line is short, the **team name** ends in "…". The team
  name keeps its own size, weight and colour, its YOU tag, logo and link. **12px lines:** there the two sizes meet, so
  in a regular-weight 12px line (a `text-footnote` sub-line, a "Final · … won by" line) the team name steps up to 500
  (`className="font-medium"` on `TeamName`, `nameClassName="font-medium"` on `TeamMentions`) and the regular first
  name still reads lighter; a bold line needs nothing. In a caps context the name stays untracked (`TeamName` sets
  `tracking-normal` and `data-team-name`).
- **One component.** `TeamName` (`@/components/ui/core`): `team` (`{ id, name }`), `manager?`, `wrap?`, `className?`,
  `title?`. With `team.id` it finds the first name in the league map the app shell provides (`ManagerNamesProvider`,
  loaded once per request by `loadManagerFirstNames`, `@/lib/manager-names`), so pages pass nothing extra. Pass
  `manager` for a stored snapshot (a recap, a past season: that season's manager) or `manager={null}` where the manager
  already shows beside the name. Default: one line whose team name truncates (a `min-w-0` flex child or a block);
  `wrap` for sentences and two-line clamps. Never hand-build "First - Team" markup.
- **Sentences the app builds as strings** (a trade rule problem, a tiebreak note, a settings value "A vs B", a pairing
  error) keep plain team names and are rendered with `TeamMentions` (`@/components/ui/core`: `text`, `teams`,
  `nameClassName?`), which shows every whole-word mention of a listed team as an inline `TeamName wrap`.
- **Plain strings.** Text that cannot be styled (an `<option>`, a `title`, a toast) uses the plain form
  `teamLabel(name, first)` → "Avery - Gridiron Gang", `teamLabelOf` (`@/lib/manager-names`) on the server, or
  `useTeamLabel()` (`@/components/ui/manager-names`) in a client component. A `TeamName` whose `title` is just the
  bare team name shows that full label as its tooltip.
- **Not here:** team **abbreviations** (score tiles, the ticker, narrow table cells and three-up KPI cells on phones)
  stay as they are; places where the manager's name already sits beside the team (a manager profile header, the
  Roster header, a row whose sub-line is the manager: the Standings and Power Rankings rows, Teams, Managers) don't
  repeat it — a list of the same teams without that sub-line (the All-Play table, the hub's Playoff Race) shows the
  prefix; the Matchup tabs use the first name alone (§6.1); text that is not rendered UI (push and email
  notifications, stored chat system posts, document titles, logs, audit summaries) keeps the team name only;
  `aria-label`s may keep the team name only. Edit fields (a team name input) show exactly what is typed.

---

## 5. Pattern catalogue (data → component)

| Kind of data | Component | Example in the app |
|---|---|---|
| A group of rows and its total | `SectionBar title value? info? id? sticky? toggle?` + flat rows; `Panel variant="bar"` when the group needs a body | Starters "PROJ: 153.7", Bench "14 OF 16", Transactions by day |
| A list of things | `ListGroup title right footer` + `ListRow leading title subtitle value valueSub trailing chevron mine href` (flat on phones, a card from `sm`; 48 / 64 rows) | players, injuries, transactions |
| Destinations, menus, pickers | `ButtonCard title detail? subtitle? icon? href\|onClick checked? danger?` in a `ButtonStack` | "League Rules", a view picker, the ⋯ sheet's rows, draft-room destinations |
| Shortcuts with a state | `QuickTiles items cols={3\|4\|5} compact?` (a dot when something waits; a dimmed tile explains itself; `shortLabel` below `md`) | the Roster's Cap · Trades · Waivers · News · More |
| The page's key numbers | `SummaryStrip items={[{label, shortLabel?, value, sub?, tone?, href?, title?, size?}]} header?` (the KPI trio on white: caps labels over 28/30 figures, leaning dividers) | a sub-page's Rank · Record · Odds |
| Key numbers in a row | `KeyChips items={[{label, shortLabel?, value, tone?}]} fit?` | cap Room · Next Season · Ending |
| One number in a grey tile | `StatTile label value sub? tone? size?` (`lg` figure-lg, `md` figure-md; by default `md` when the value is too wide for three tiles at 360) | a summary tile in a grid |
| Label-above-number | `Stat label value sub? tone? size align` / `StatGrid items cols size` (`sm` = figure 17, `md` = figure-lg 28) | a row expander's details |
| Key / value lines | `StatRow label value sub? tone? strong?` (stacked, `divide-y`) | cap breakdowns, settings summaries |
| A number column in a row | `NumCol label value none? wide? title?` / `NumHead` (`numColWidth(wide)`: 48, or wider) | standings and stat rows |
| Head-to-head | `CompareBar label left right leftText? rightText? decimals? lowerIsBetter?` (+ `CompareHeader`): split 4px tracks | Yet to play, Bench points |
| Two-sided probability | `WinProbBar left size label?` (green leader share on a grey track) | every matchup |
| One headline percentage | `Ring value size? stroke? color? label` | playoff odds on a detail page |
| Share of a whole | `Meter value max tone? size? caption? valueText?` | cap used vs cap, roster spots |
| Ranking | `RankList` + `RankBar rank leading title sub value max display? valueSub? mine? href?` | power rankings |
| A matchup in a list | `MatchupRow away home status homeWinProb href mine myTeamId decimals logo label note` | a week's scoreboard |
| A game in a strip | `ScoreTile` / `ScoreStrip` | the League hub's This Week |
| Change over time | `Sparkline` (in a row), `TrendChart` (detail, client) | weekly scores, odds history |
| Signed change · result | `Delta value decimals? suffix? invert?` · `ResultPill result="W\|L\|T\|W3"` | odds ▲, last-5 form |
| Status | `Badge variant="status" tone icon?` (a dot pill; `statusTone(state)` picks the tone; `icon` draws a glyph in place of the dot), `GameStatus`, `LiveDot` | trade, waiver and transaction states; Live / Final; the Champion pill's trophy |
| Position · injury | `PosPill` / `PosBadge` (solid capsule), `InjuryLetter` / `InjuryTag` (red letter) | player rows |
| Scores | `ScoreNumber` (static), `LiveNumber` (client: tweens and flashes) | matchup header, tiles |
| Your own team | `YouTag` (built into `ListRow mine`, `RankBar mine`, `MatchupRow mine`), `.mine`, `.row-mine` | any list of teams |
| Section title over blocks | `SectionHeader title sub? info? action? id?` (`.t-head` 20/24 caps) | groups of cards |
| Explanation | `InfoButton title>…`, or `info` on `PageHeader` / `Panel` / `SectionBar` / `SectionHeader` | standings legend, win probability |
| Collapsed reference | `Collapsible summary meta? defaultOpen? variant="row"\|"bar"` | "About These Standings" |
| Truncated list | `ShowMore initial={3} as="ul"` (client) / `SeeAll href` | hub modules |
| Views of one page | `TabLinks tabs active sticky?` (links) / `SegmentedControl variant="tabs"` (in place, with `tabPanelProps`) | Standings · Breakdown · Power; a Matchup's three tabs |
| A filter or value inside a view | `SegmentedLinks variant="switch"` (links) / `SegmentedControl` (switch is its default) | Overall · Divisions · All-Play |
| Filters with many values | `Chip` / `chipClass` in a `ScrollRow gutter` | position filters |
| Search | `SearchField name placeholder` (client, a 36px capsule with 16px text) | a page's player search |
| Empty | `EmptyState` (centred title + line) or `EmptyRow` / `EmptyState variant="row"` (one row inside a list) | "No Open Offers" |
| Loading | `SectionBarSkeleton title` · `TabStripSkeleton tabs` · `Skeleton` (a pulse, no shimmer); a loading page draws the kicker, a display-size title bar and 36px ruled heads | every `loading.tsx` |
| A note inside a list · a grey message | `Note` · `GreyBox title? icon?` (r28 `bg-sunken`) | a footnote row; "Nothing to do this week" |
| A message that needs attention | `Alert tone="info\|warn\|error\|success"` (a bordered card with a tone glyph, no tint) | deadline warnings |

### 5.1 Code recipes

```tsx
// A page: frame, kicker, page name, tabs directly under it (sticky on phones)
<PageFrame>
  <PageHeader kicker="Through Week 12 · Playoffs start Week 15" title="Standings" info={<p>How the standings work…</p>}
    nav={<TabLinks sticky active="overall" tabs={tabs} />} />
  …
</PageFrame>

// A ruled head with its summary value, then flat rows
<SectionBar title="Starters" value={<BarTotal label="Proj" value="153.7" />} />
<ul>{rows.map((r) => <ListRow key={r.id} href={r.href} leading={<TeamLogo team={r.team} size={32} />} title={<TeamName team={r.team} />} subtitle={`${record(r.w, r.l)} · ${ordinal(r.rank)}`} value="85%" valueSub="odds" mine={r.mine} />)}</ul>

// "14 OF 16" on a head, and the live Roster pair "PTS: 15.30 · PROJ: 134.0"
<SectionBar title="Bench" value={<BarCount shown={14} total={16} />} />
<SectionBar title="Starters" value={<BarTotal label="Pts" value="15.30" second={{ label: "Proj", value: "134.0" }} />} />

// A block with a voice title outside and a ring card (boxed content)
<Panel title="Trade Review" info={<p>How a review works…</p>} actions={<MoreLink href="/trades/history" />}>…</Panel>

// The same block as a ruled head over a flat list (no card)
<Panel variant="bar" id="results" title="Results">…rows…</Panel>

// Destinations
<ButtonStack label="More">
  <ButtonCard href="/rules" title="League Rules" detail="Scoring, cap, waivers" icon={<Icon name="book" size={20} />} />
  <ButtonCard href="/history" title="History" />
</ButtonStack>

// KPI trio on a sub-page (figures; words step down on their own)
<SummaryStrip items={[{ label: "Rank", value: "4th", sub: "of 12" }, { label: "Record", value: record(7, 4) }, { label: "Odds", value: "85%" }]} />

// Status pill: words, never the enum
<Badge variant="status" tone={statusTone(trade.status)}>Pending</Badge>

// Tabs that switch in place (client): the strip and its panels share an idBase
<SegmentedControl variant="tabs" idBase={id} value={view} onChange={setView} options={[{ value: "left", label: "Marcus" }, { value: "matchup", label: "Matchup", fit: true }, { value: "right", label: "Ryan" }]} full />
<div {...tabPanelProps(id, "matchup")} hidden={view !== "matchup"}>…</div>

// Explanation in place
<SectionHeader title="Win Probability" info={<p>How the chance is worked out…</p>} />

// A page with a custom header publishes its title for the scrolled top bar (client component)
usePublishContext({ title: "Week 12 Matchup", shortTitle: "Wk 12", context: <span>{scoreline(98.4, 87.2, 1)}</span> });
```

### 5.2 Tables on phones

A table that is the page's main content becomes a list on phones (`md:hidden` list + `hidden md:block` table): at most
4 visible columns (rank · name + sub-line · 1–2 key numbers), plus **one** of: a row expander showing the other columns
as a `StatGrid`, a column switcher (a switch choosing which numbers show), or a link to a detail page. Secondary wide
tables may scroll sideways: an `overflow-x-auto` wrapper, `.tbl`, `.tbl-sticky` on the first column's `<th>` and every
`<td>`, `row-mine` for your row (never a `bg-*` on sticky cells).

`.tbl`: a voice header (`font-voice font-demi uppercase text-label tracking-label text-muted`, 12/16 600 +0.05em) on
white over the strong rule (`border-rule`); 40px body rows with hairlines and none under the last row; outer cells
inset 16px (the page gutter); `.num` right-aligned tabular cells; `.group-row` a compact ruled head (14/16 caps over
the 2px rule, no slash); `.tbl-compact` tighter rows; `tr.row-mine` bold; hover tints are background images so sticky
cells stay opaque.

### 5.3 Tabs, switches and chips

- **Tabs change the view or the page**: the 40px underline strip (`TabLinks`, `SegmentedLinks` and
  `SegmentedControl variant="tabs"`; `tabs` is the default for the link components). In-place tabs are a `tablist`
  whose panels take `tabPanelProps(idBase, value)`.
- **Switches filter or set a value inside a view**: the 32px capsule (`variant="switch"`; the default for
  `SegmentedControl`, a `radiogroup`). A second control under a strip is always a switch (OQ14).
- **Chips** are for many values or free choices (positions, teams, seasons): `.chip` / `Chip` in a `ScrollRow`, caps,
  names opt out with `.chip-name` / `Chip name`.
- **One underline strip per screen.** Sub-navigation sits directly under the page name (§4.1); `TabLinks sticky`
  sticks under the phone top bar and moves the sticky heads below it.
- **Five or more sub-tabs: the strip pattern** (Research's seven pages, `ResearchTabs`): one strip with its own
  widths, a 24px edge fade, the active tab scrolled into view; a filter pill row under it gets the same fade.
  `TabLinks variant="switch"` falls back to chips when its labels don't fit a phone.
- `TabLinks` accepts the older variant names `underline` (= `tabs`) and `segmented` (= `switch`).

---

## 6. Canonical layouts: Matchup and Roster

Both are **one white page** on phones: no card around the rows, one hairline between rows, ruled heads for groups.
Kit: `@/components/ui/fantasy` (server-safe) and `MatchupHeader` (`@/components/ui/matchup-header`, client). The
diagrams use invented teams and players.

### 6.1 Matchup (`/scoring/[id]`; compact version on the League hub)

```
[ ‹        WEEK 12 · SEMIFINALS · LIVE        › ]      WeekBanner: 24px blue, r24 top corners, 13/16 caps; the label
                                                       opens the week sheet, the arrows the same pairing a week away
(AA)        98.40  [VS]  87.57         (BB)            48px crests; Saira 800 40/42 (48/50 from md) at every width,
          PROJ 121.0      PROJ 109.5                   the VS square on a big italic VS watermark; PROJ + figure-md
Avery - Gridiron      Blake - Helmet to                names share the full width (under VS too), two lines below sm
Gang                           Helmet
9–2 · 1st                       6–5 · 4th              record + rank on the outer edges ("9–2 · Seed 1" in playoffs)
             3      TO PLAY      2                     centred caps rows, figure-md figures
             2      PLAYING      1                     only while someone is playing
            64%       WIN       36%                    leader green, trailer red; gone once decided
[====grey====|=green=][=grey=====|=====]               split 4px win bar: each half fills from the centre
[  AVERY  |   MATCHUP   |  BLAKE  ]                    tabs by first name (abbreviation without one)
[/ STARTERS                                     ⓘ ]    ruled head, no value: the header holds both scores
A. Player          15.2   7.75        B. Player        68px mirrored rows; row points Saira 22/24
(QB) BUF Q          18.6   16.2      (QB) MIA          PosPill + NFL team + injury letter; projections figure-sm
Sun 1:00 PM vs MIA                Final 26–9 vs PIT    game line; live lines turn red
[/ BENCH ▾                          PTS: 12.4 · 3.1 ]  toggle head keeps its value; IR / Taxi the same
```

- **Header:** `MatchupHeader left right leftWinProb status decided? winLabel? size="lg"|"md" showNames?
  showProjected? decimals? toPlayWhenFinal?`. Each side (`MatchupHeaderSide`): `{ team, href, record, badge,
  badgeKind?: "rank" | "seed", badgeTitle, score, projected, yetToPlay, playing, mine, manager? }`. The scores are
  `text-score-lg` (40/42), `md:text-score-xl` (48/50) at every phone width; under 375px the grid tightens, it never
  steps down to `score-md` (that is the compact `size="md"` hub card). Under each score its projection, labelled
  ("PROJ 134.0", the value `figure-md`). The VS square (`VsBadge`: deep blue, the voice 700 italic) sits on the
  `text-watermark` VS (the voice 700 italic, 74px, top 9px).
- **Names:** under the crests each side's name in the §4.4 format, mirrored (left-aligned on the left, right-aligned
  on the right); the two names share the full width, the space under the VS column too; below `sm` each wraps to two
  lines, from `sm` one line with the team name truncating. `showNames={false}` leaves them out. Under the names, at
  each outer edge, the record with the rank (`badge` + `badgeKind`): "9–2 · 1st", or "9–2 · Seed 1" in the playoffs.
  There is no corner rank circle.
- **Rows:** TO PLAY always (and on a final week when `toPlayWhenFinal`: "0 TO PLAY 0"); PLAYING only while a game is
  live and someone is playing; WIN (leader green, trailer red) until the result is decided, then gone: the caller's
  final line gives the margin ("Final · won by 10.83"). Before kickoff both scores are ink and the projections carry
  the meaning; once games start the trailer's score turns grey.
- **Numbers:** header scores use fixed decimals (`decimals`, the league's `settings.scoring.decimals`, default 2), so
  a pregame header reads "0.00" like a live one. Row points use `fmtPoints` (box-score style: 26 · 7.75 · 63.9). The
  header's win split is a whole percent, 1–99 until decided (its two halves add up to 100); odds written as text use
  `pctLabel` / `wpLabel` ("<1%", ">99%" until decided).
- **Tabs:** `SegmentedControl variant="tabs" full` [my first name · Matchup · the opponent's first name] (the team
  abbreviation when there is no usable first name, or both are the same), switched in place with `tabPanelProps`; the
  full team name is each tab's `title` and accessible name. A team tab shows that lineup as Roster rows
  (`LineupEditor chrome="rows"`): editable on your own team, read-only otherwise.
- **Starters:** a ruled head with **no value** (the header holds both scores, I-065; a bye week's one team shows its
  total) and an ⓘ for the opponent colours. Rows: `H2HPlayerBlock` left and right with `PointsStack` ×2
  (`text-score-row`, `dim` = muted) in a centre button that opens the slot's scoring breakdown; a half opens that
  player's card.
- **Then toggle heads** (open state remembered per viewer): Bench (keeps its value, "PTS: a · b", plus left on bench
  and IR / Taxi), Win Chance (the chart), Top Performers / Top Projections, Big Plays. From `xl` they sit in a right
  rail.
- **The week:** `WeekBanner weekSheet` puts the week label in a button that opens the week sheet (the week chips, this
  game, the week's other games; Escape closes it and focus returns to the label). Without arrows the banner is
  status-only.
- Once the header scrolls away, the score belongs in the scrolled top bar (`usePublishContext`: "AAA 112.50 · 87.57
  BBB", short "112.50 · 87.57").
- Everything the page showed stays reachable: bench points and "left on bench", commissioner adjustments, the
  multi-week playoff game line, the imported-result note, the win-probability chart and big plays.

### 6.2 Roster (`/team`; any team's player list)

```
(AA)  GRIDIRON GANG ▾      [Cap][Trades][Waivers][News][More]   56px disc; the name (display-sm, italic caps) opens
      Avery · 9–2 · 1st place   [COMMISSIONER MODE]             the Teams sheet; status line (.t-status) + badge;
      $12 cap room · $85 waiver budget                          tiles in the header row from lg
[ Cap ][ Trades ][ Waivers ][ News ][ More ]                    below md their own row of 54px tiles; md one row
Week 12 ▾                        ( Overview ▾ ) ( Optimize )     of 40px tiles (compact)
[/ STARTERS                     PTS: 15.30 · PROJ: 134.0 ]      ruled head; the pair while live, PROJ alone before
[QB]  (photo)  A. Player  ▤               OPRK    PROJ          kickoff, PTS alone when final
               (QB) BUF Q                 12th    22.9          SlotPill = the move button; 64px row; news mark
               vs MIA Sun 1:00 PM                               OppLine: opponent bold, green easy / red hard
[/ BENCH                                           14 OF 16 ]
[/ RESERVES ]   Injured Reserve 0/3 · Taxi Squad 0/4 · Dead Money $12
```

- **Header** (`RosterHeader`): the team's crest, the name in `.t-display-sm` as a button with ▾ (the Teams sheet),
  the status line "manager · W–L · Nth place" with the **Commissioner Mode** status badge in commissioner mode, line 3
  "$X cap room · $Y waiver budget", then `QuickTiles`: Contracts (short label "Cap", "Salary" without a cap) · Trades ·
  Waivers · News · More. Below `md` the tiles are their own row; from `md` one row of 40px tiles (`compact`); from `lg`
  they sit in the header row beside the name. The team name has no first name in front (line 2 is the manager); its
  abbreviation is the scrolled top bar's short title.
- **The week row** shares one line with Overview ▾ and Optimize, so the Starters head starts within about 360px of
  the nav.
- **Section heads:** Starters shows "PTS: 15.30 · PROJ: 134.0" while games are live (`BarTotal` with `second`),
  "PROJ" alone before kickoff, "PTS" alone once final; Bench the same from `sm` (its count `BarCount` below); Reserves
  holds Injured Reserve, Taxi Squad and Dead Money disclosure rows. Only a list's last row drops its divider.
- `RosterRow slot player href onOpen opp stats news nameExtra trailing statsAfterName dim after` (`onOpen`,
  client hosts: a plain tap on the name or photo opens the player card sheet in place, the name keeps its `href`) with
  `SlotPill` (36×32, 2px ring and code in the position ink; `active` solid blue; `locked` flat grey with a lock glyph),
  `HeadshotBadge` (`variant="cutout"` uses the player's cut-out photo when `player.espnId` exists, else the round
  photo with the NFL badge, else initials), `PosPill`, `InjuryLetter`, `OppLine` (`compact` drops the time) and
  `RosterStat label value tone caption` columns (`text-figure` values; `caption` row · phone · none).
- **Stat columns by width** (`viewColumns`, `@/lib/team/format`): below `md` each row labels its own two columns, PROJ
  fixed on the right and the other following the row's own game (OPRK before its kickoff, PTS after). From `md` one
  `RosterCaptionRow` per section labels the columns (`statsAfterName`): at `md` that column, PROJ, AVG and SEASON,
  following a 240px name column (200 at least); at `lg` PTS, PROJ, OPRK, AVG, LAST 3, SEASON; at `xl` every column plus
  BYE, Salary / Yrs and the "Move to" select. From `lg`, where the rows end in their controls (the ⋯ menu), the name
  takes the free width (220 at least) and the columns sit against the controls, so no row has a hole before its menu;
  the empty-spot rows share these classes (`STATS_AFTER_NAME`). The View sheet still picks Stats or Contracts at `md`
  and `lg`, so every column stays reachable. No right rail.
- Lineup moves keep every rule (eligible slots, locks, empty-slot rules from `settings.roster`); saving follows
  `saveMode` (auto on your own team with Undo, batch with one Save in commissioner mode).

### 6.3 Position and slot colours (identity data, like team colours)

Values are in §1.6: `text-pos-*` / `ring-pos-*` (theme-aware ink) for slot pills and position text, `bg-posfill-*`
(static) for solid badges with white letters. BN, IR and Taxi slots use the neutral ring (`line`) and a muted code;
FLEX, SF and any other slot code use the FLEX ink. Red is never a position colour (it means live / loss / injury). The
class names are written out in full in the kit's maps so Tailwind's JIT sees them.

---

## 7. Kit API index

Import from `@/components/ui/core` (server-safe; it re-exports `./viz` and `InfoButton`), `@/components/ui/client`
(client only), `@/components/ui/fantasy` (server-safe), `@/components/ui/matchup-header` (client),
`@/components/ui/tiles` (client), `@/components/ui/icons` (server-safe) and `@/components/ui/shell-context` (client).
Every backticked name in the first column of these tables is a real export of the module named in that cell (in
parentheses) or, when the cell names none, of the module in the table's heading; `tests/design-guard.test.ts` checks
it, and checks CLAUDE.md's kit lists the same way. Props marked **v5** are new in this pass.

### Server-safe: `@/components/ui/core` (and `./viz`)

| Component | Props |
|---|---|
| `Button` / `ButtonLink` / `buttonClass(variant, size, className)` | `variant` primary · secondary · tinted · ghost · plain · danger (success and gold render as primary); `size` xs 28 · sm 32 · md 44 (40 from `sm`) · lg 48 |
| `IconButton` | `label` (required), `variant` ghost · secondary · tinted, `size` sm · md, `href?` (a 44px hit area) |
| `MoreLink` | `href`, `children?`: reads "See All" when the children are empty or "All" |
| `PageFrame` | **v5** `width?` full (1400, default) · reading (768, centred: `READING_ALIGN`), `className?` |
| `PageHeader` | `title`, `kicker?` (`.t-kicker`, ≤ 45 characters), `subtitle?` (the kicker when there is none, else the sub-line), `shortTitle?`, `context?` (published to the scrolled top bar), **v5** `info?` / `infoTitle?` (an ⓘ beside the title), **v5** `nav?` (the sub-navigation, 16px under the name; a `TabLinks sticky` renders as a sibling), `actions?`, `className?` |
| `Panel` | `title?` (`.t-head`), `subtitle?`, `info?`, `infoTitle?`, `actions?`, `noPad?`, `className?`, `bodyClassName?`, `id?`, `variant?` card (title outside, ring card) · bar (a ruled head over a flat body) |
| `SectionHeader` | `title` (`.t-head`), `sub?`, `info?`, `infoTitle?`, `action?`, `as?` h2 · h3, `id?` |
| `SectionBar` | `title`, `value?` (`BarTotal` / `BarCount`), `right?` (the older name of `value`), `info?`, `infoTitle?`, `id?`, `sticky?` (default on, phones), `toggle?` `{ open, onToggle }`, `as?`, `children?`: the 36px ruled head |
| `SectionBarToggle` / `BarTotal` / `BarCount` | a toggling head: `title`, `value?`, `open`, `onToggle`, `id?`, `controls?` / `label`, `value`, **v5** `second?` `{ label, value, className? }` ("PROJ: 153.7", "PTS: 15.30 · PROJ: 134.0") / **v5** `shown`, `total` ("14 OF 16") |
| `SectionBarSkeleton` / `TabStripSkeleton` | **v5** `title?` / `tabs?` (2): loading placeholders in the shipped geometry |
| `SectionLabel` | a small caps heading: `children`, `right?`, `as?` |
| `SummaryStrip` / `SummaryItem` / `summaryValueIsWide` | `items: { label, shortLabel?, value, sub?, tone?, href?, title?, size? lg · fit }[]` (1–4), `header?`: caps labels over `figure-lg` values; with four items, or a value too wide for 28px at 360, the strip steps to `figure` below `sm` (`size` overrides); **v5** `shortLabel` shows below `sm` |
| `KeyChips` / `KeyChipItem` | `items: { label, shortLabel?, value, tone? win · loss · warn }[]`, `fit?` (`equal` default: same-width chips · `content`: each chip sized to its text, wrapping instead of truncating) |
| `StatTile` | `label`, `value`, `sub?`, `tone?` good · bad · neutral, **v5** `size?` lg (figure-lg) · md (figure-md); by default `md` when `summaryValueIsWide(value, 3)` |
| `Stat` / `StatGrid` / `StatRow` | `label`, `value`, `sub?`, `tone?`, `size?` sm (figure) · md (figure-lg), `align?` / `items`, `cols?`, `size?` / `label`, `value`, `sub?`, `tone?`, `strong?` |
| `NumCol` / `NumHead` / `numColWidth(wide)` | **v5** a label-over-value number column: `label`, `value`, `none?`, `wide?`, `title?` / its header cell / its width |
| `CompareBar` / `CompareHeader` | as §5 (`leftColor` / `rightColor` default to the win-bar green) |
| `Ring` · `Meter` · `WinProbBar` | `value` 0–1, `size?`, `stroke?`, `color?`, `label?` · `value`, `max`, `tone?` brand · good · warn · bad · neutral (gold renders the accent), `size?` sm · md, `caption?`, `valueText?` · `left` 0–1, `size?` xs · sm · md, `label?` (team-colour props are accepted and ignored) |
| `RankBar` / `RankList` | `rank?`, `leading?`, `title`, `sub?`, `value`, `max`, `display?`, `valueSub?`, `mine?`, `href?`, `titleText?` |
| `Sparkline` · `Delta` · `ResultPill` | as §5 |
| `Collapsible` | `summary`, `meta?`, `defaultOpen?`, `bodyClassName?`, `variant?` row · bar |
| `MatchupRow` / `MatchupRowSide` | `away`, `home` (`{ team, score, projected, record?, manager? }`; the names are `TeamName`s), `status`, `homeWinProb?`, `href?`, `mine?`, `myTeamId?`, `decimals?`, `winnerTeamId?`, `label?`, `note?`, `logo?` |
| `SeeAll` | `href`, children: the blue footer link of a list |
| `InfoButton` | `title`, children (the tip), `label?`, `size?` (16) |
| `YouTag` | the YOU label after your team's name (voice caps, accent, untracked) |
| `ListGroup` / `ListRow` | group: `title?`, `right?`, `footer?`, `listClassName?`; row: `href?`, `leading?`, `title`, `subtitle?`, `value?`, `valueSub?`, `valueTone?`, `trailing?`, `chevron?`, `mine?` (YOU tag), `titleText?`, `as?` |
| `ButtonCard` / `ButtonStack` | `title`, `detail?`, `subtitle?`, `icon?`, `href?` or `onClick?`, `checked?`, `danger?`, `disabled?`, `type?`, `scroll?` / `children`, `label?` |
| `GreyBox` · `Note` · `EmptyRow` | `children`, `title?`, `icon?` · `children`, `as?` div · p · `title`, `sub?`, `icon?`, `action?`, `children?` |
| `EmptyState` | `title`, `children?`, `icon?`, `variant?` block · row |
| `Badge` / `BadgeTone` | `tone` neutral · brand · gold · green · red · amber · live · win · loss · warn · accent · faint (no purple: that is the TE ink, position colour only), `variant?` default (a 10/13 grey capsule) · status (a 20px capsule: a 6px dot and a voice caps label; `live` pulses; `gold` draws the neutral dot), **v5** `icon?` (a glyph in place of the dot), `title?` |
| `statusTone(status)` | a trade / waiver / transaction state → the status pill's tone |
| `PosBadge` · `InjuryTag` · `LiveDot` · `GameStatus` | `pos` · `status` · — · `status`, `label?` |
| `Chip` / `chipClass(active, size, className, opts)` | `href?`, `active?` (blue fill), `count?`, `icon?`, `size?` sm · md, **v5** `name?` (Figtree as written, `.chip-name`), `title?`, `scroll?` |
| `SegmentedLinks` / `SegVariant` | `options: { key, label, href, title? }[]`, `active`, `full?`, **v5** `variant?` tabs (default) · switch, `ariaLabel?`, `scroll?` |
| `TabLinks` | `tabs: { key, label, href }[]`, `active`, **v5** `variant?` tabs (default) · switch (older names underline · segmented), **v5** `sticky?`, `ariaLabel?`, `className?` |
| `ScoreNumber` | `value`, `decimals?` (2), `size?` sm (score-row) · md (score) · lg (score-lg, score-xl from `md`), `dim?`, `placeholder?` |
| `TeamLogo` / `TeamLike` | `team`, `size?` (24 · 32 · 40 · 48 · 64): a round crest (§2.4); an uploaded logo wins |
| `monogramFont(size, label)` · `crestStep(size)` · `CREST_MIN_FONT` · `CREST_MIN_DISC` | **v5** the crest ladder (§2.4) |
| `Avatar` · `avatarFont(size, initials)` | `name`, `src?`, `size?` · the initials' size |
| `TeamName` | `team` (`{ id?, name }`), `manager?` (a first name; `null` = none; default the league map by `team.id`), `wrap?`, `className?`, `title?`: "Avery - Gridiron Gang" (§4.4) |
| `TeamMentions` | `text`, `teams` (`{ id?, name, manager? }[]`), `className?`, `nameClassName?` |
| `TeamIdentity` · `NflLogo` · `PlayerLink` | `team`, `manager?`, `size?`, `sub?`, `href?`, `mine?`, `reverse?` · `abbr`, `size?` · `player`, `showMeta?`, `showHeadshot?`, `size?` |
| `PlayerHeadshot` / `headshotUrl(player)` | `player`, `size?`, `variant?` round · cutout, `nflTeam?` |
| `StickyActionBar` | `children`, `desktop?`, `label?`, `innerClassName?`: a raised bar above the tab bar |
| `Skeleton` | `className?`, `circle?`: a pulse, no shimmer |
| `Alert` | `tone?` info · warn · error · success, `icon?` (false hides the glyph) |
| `Field` · `Divider` · `SheetGrabber` · `menuItemClass` · `menuLabelClass` | form field with `label`, `hint?` · a hairline · the sheet grabber · menu row classes |

### Client: `@/components/ui/client`

| Component | Props |
|---|---|
| `Modal` | `open`, `onClose`, `title?` (`.t-head`), `subtitle?`, `footer?` (one action fills the width, two share it, three or more stack), `size?` sm · md · lg · xl, `backLabel?` / `onBack?`: the bottom sheet on phones (grabber, swipe down, scrim tap, Escape and browser Back close it; focus is trapped and returns to the opener, or to the `Dropdown` trigger when a menu row opened it), a dialog from `sm`. An owner that refuses to close (a save in flight) keeps its sheet: Back puts the history marker back |
| `useSheetHistory` | registers a custom overlay with the sheet history (Back closes the top sheet) |
| `ThemeToggle` | `variant?` icon (desktop: a menu) · segmented (the ⋯ sheet): Light · Dark · Match Phone |
| `SegmentedControl` | `options: { value, label, title?, disabled?, fit? }[]`, `value`, `onChange`, `full?`, `ariaLabel?`, **v5** `variant?` switch (default: the 32px capsule, a `radiogroup`) · tabs (the 40px strip, a `tablist`), **v5** `idBase?` (ties the tabs to their panels): a sliding thumb or underline, 44px hit areas; `full` = equal items whose long labels end in an ellipsis (a `fit` option keeps its label's width). Arrow keys / Home / End move the selection |
| `tabPanelProps(idBase, value)` | **v5** the `id`, `role="tabpanel"` and `aria-labelledby` of an in-place tab's panel |
| `SearchField` | `name`, `placeholder`, `defaultValue?`, `onChange?`, `autoFocus?`, `ariaLabel?` |
| `ShowMore` | children, `initial?` 5, `moreLabel?` ("Show N More"), `lessLabel?` ("Show Less"), `as?`, `buttonClassName?` |
| `Dropdown` | `trigger`, children, `align?`, `menuLabel?` |
| `SubmitButton` · `ActionButton` | `variant?`, `size?`, `pendingText?` (Title Case) · `action`, `confirm?`, `successMessage?`, `onDone?`, `disabled?`, `title?` |
| `Toggle` · `LiveNumber` · `TrendChart` / `TrendSeries` | unchanged APIs (`TrendChart` reads its colours from the theme tokens) |
| `InfoButton` | re-exported from `./info-button` (as core) |

### Fantasy rows: `@/components/ui/fantasy` and `@/components/ui/matchup-header`

| Component | Props |
|---|---|
| `MatchupHeader` / `MatchupHeaderSide` (client) | `left`, `right` (sides with `badgeKind?` rank · seed and `manager?`), `leftWinProb`, `status`, `decided?`, `winLabel?`, `size?` lg · md, `showNames?` (default on), `showProjected?`, `decimals?` (2), `toPlayWhenFinal?` (§6.1) |
| `WeekBanner` | children, **v5** `weekSheet?` (a week-sheet trigger in place of the label), `prevHref?` / `nextHref?` (both left out = a status-only banner), `prevLabel?`, `nextLabel?` |
| `VsBadge` · `PointsStack` · `H2HPlayerBlock` / `H2HPlayer` | `size?` · `points`, `projected`, `align`, `dim?` · `p`, `align`, `empty?` |
| `RosterRow` | `slot`, `player` (with `espnId?`), `href?`, `onOpen?`, `opp?`, `stats?`, `news?`, `nameExtra?`, `trailing?`, **v5** `statsAfterName?` (from `md`), `dim?`, `after?` |
| `RosterStat` · `RosterCaption` · `RosterCaptionRow` | `label`, `value`, `tone?`, `title?`, **v5** `caption?` row · phone · none · **v5** `label`, `title?` · **v5** children (the captions), `trailing?`, `statsAfterName?`, `photo?`: one caption row per section from `md` |
| `SlotPill` | `slot`, `label?` (its tooltip is the slot's word), `active?`, `locked?` |
| `PosPill` · `InjuryLetter` · `OppLine` | `pos` · `status` · `opp`, `when`, `difficulty`, **v5** `compact?` |
| `HeadshotBadge` | `player`, `nflTeam?`, `size?`, `variant?` round · cutout |
| `fmtPoints(v)` · `slotKey(slot)` · `slotWord(keyOrLabel)` | box-score points · a slot's colour key · **v5** a slot as a word (re-exported from `@/lib/ui/words`) |
| `SectionBar` · `BarTotal` · `SectionBarToggle` · `YouTag` | re-exported from `./viz` |

### Other kit modules

Each first cell names its module in parentheses.

| Exports (module) | Use |
|---|---|
| `Icon` / `IconName` and the glyphs `Jersey` · `VsBox` · `Magnifier` · `ResearchBars` · `Moves` · `Trophy` · `Bolt` · `NewsMark` · `ChevronRight` · `ChevronDown` · `ChevronLeft` · `ChevronSide` · `Lock` · `Silhouette` · `ChatBubble` · `Bell` · `More` · `Back` · `Close` (`@/components/ui/icons`) | `Icon name size? filled? title? strokeWidth?`; `IconName` lists every glyph |
| `QuickTiles` / `QuickTile` (`@/components/ui/tiles`, client) | `items`, `cols` (3 · 4 · 5), `compact?`, `className?`; a tile is `{ label, shortLabel?, href?, onClick?, icon, dot?, disabled?, disabledReason? }`; **v5** `compact`: from `md` one row of 40px tiles |
| `ScrollRow` (`@/components/ui/scroll-row`) | `as?` div · nav · ul, `snap?` (default on), **v5** `gutter?` (true · "sm" · "md": bleeds to the screen edge, back inside the column from `sm` / `md`); a sideways row with edge fades; its own module so server components can render it |
| `InfoButton` / `infoLabel(title)` (`@/components/ui/info-button`) | `title`, children (the tip), `label?`, `size?`; self-contained (no imports from `./core` / `./client`) |
| `ManagerNamesProvider` · `useManagerFirstName` · `useTeamLabel` · `TeamNameView` (`@/components/ui/manager-names`, client) | the provider (`names`: teamId → manager first name) is mounted once in the app shell; `useManagerFirstName(teamId)`; `useTeamLabel()` → `(team) => "Avery - Gridiron Gang"`; `TeamNameView` is what core's `TeamName` renders (import `TeamName` from core) |
| `LeagueMark` · `CteMark` · `FallbackImg` (`@/components/ui/league-mark`, client) | `LeagueMark logoUrl size? shape? fallback? className?`: the commissioner's league logo (Commissioner › League Settings › General), else the blue CTE squircle (`CteMark`, voice letters at 700); a missing file shows the fallback. `FallbackImg src alt fallback`: an `<img>` that swaps to its fallback when the file is gone |
| `ShellProvider` · `usePublishContext` · `useShellTitle` · `PublishShellContext` · `ShellTitle` · `ShellTitleButton` · `ShellTitleInput` (`@/components/ui/shell-context`, client) | the provider is mounted once in the app shell; `usePublishContext({ title, shortTitle?, context?, button? })` publishes a page's title to the scrolled top bar (`PublishShellContext` is what `PageHeader` renders); `useShellTitle()` reads it. Publishing clears on unmount; everything is a no-op without the provider |
| `openSheet` · `installSheetHistory` · `sheetHistoryStep` · `carryHistoryKeys` (`@/components/ui/sheet-history`) | the sheet history contract (Back closes the top sheet); the pure steps are unit-tested |
| `HeadshotImg` · `CutoutHeadshot` (`@/components/ui/headshot-img`) | cut-out → round photo with an NFL badge → initials |
| `slotWord` · `fmtBudget` · `seasonLine` · `SeasonLineInput` · `SeasonLineForm` (`@/lib/ui/words`) | `slotWord(keyOrLabel)`, `fmtBudget(n)`, `seasonLine(input, form, size?)` (forms standings · hub, sizes full · short) (§4.3) |
| `cn` · `record` · `scoreline` · `dashRecords` · `timeAgo` · `ordinal` · `fmtMoney` · `fmtPts` · `fmtPct` (`@/lib/utils`) | `cn(...)`, `record(w, l, t?)`, `scoreline(a, b, decimals?)`, `dashRecords(text)`, `timeAgo(date, timeZone?, now?)`, `ordinal(n)`, `fmtMoney(n)`, `fmtPts(n)`, `fmtPct(n)` |
| `resolveTheme` · `parseThemePref` · `THEME_OPTIONS` · `THEME_STORAGE_KEY` · `THEME_COLOR` (`@/lib/ui/theme`) | `resolveTheme(pref, prefersDark)`, `parseThemePref(value)`; the storage key is `cte-theme`: the same answer as the inline script in `src/app/layout.tsx` |
| `teamMonogramFill` (`@/lib/ui/team-color`) | darkens a team colour until white text passes 4.5:1 |
| `segmentedFits` (`@/lib/ui/segmented`) | `segmentedFits(labels, kind?)`: whether up to four labels share a 360px phone |
| `twMergeV4` · `cnV4` · `TYPE_ROLES` · `FONT_KEYS` · `WEIGHT_KEYS` · `TRACKING_KEYS` · `RADIUS_KEYS` · `SHADOW_KEYS` · `Z_KEYS` (`@/lib/ui/tw-merge`) | the merge behind `cn` and the key lists it registers |
| `PAGE_TITLES` · `pageName` · `MAIN_NAV` · `visibleNav` · `activeSectionKey` · `PHONE_TABS` · `tabActive` · `activeTabKey` · `BACK_ROOTS` · `isTabRoot` · `backRootFor` · `normalizePath` · `TICKER_HIDDEN` · `tickerHidden` · `LANDING` · `LEAGUE_HUB` · `RESEARCH_PAGES` · `COMMISH_PAGES` (`@/components/layout/nav-config`) | `pageName(path)`, `visibleNav(isCommish)`, `activeSectionKey(path, search)`, `tabActive(path, tab)`, `activeTabKey(path)`, `isTabRoot(path)`, `backRootFor(path)`, `normalizePath(path)`, `tickerHidden(path, search)` (§3.3) |
| `HydrationSlot` · `ShellMain` (`@/components/layout/hydration-slot`, client) | the shell's React 19.2 hydration workaround: shell code only (`docs/ARCHITECTURE.md`, "Hydration") |
| `ScrollTitle` · `useShellBack` (`@/components/layout/scroll-title`, client) | the scrolled top bar's title, and the shell's back stack (`useShellBack(path)`) |
| `ScoreStrip` · `ScoreTile` · `ScoreTileProps` · `scoreTileState` (`@/components/league/score-strip`) | `ScoreStrip label games? children?` (`label` names the group: "Week 12 scores"); `ScoreTile` 148×88 (168 wide from `sm`) |
| `MobileTabBar` (`@/components/layout/mobile-tab-bar`, client) | `badges?` (a node per tab key) |

### Page-level pieces

Not kit: import them to show a team's roster or a matchup the same way everywhere (§6). Their props are a contract.
Each first cell names the module that exports it.

| Piece | Use |
|---|---|
| `RosterHeader` (`@/components/team/roster-header`, client) | `data`, `teams`, `myTeamId`, `manageOthers`, `variant?` mine · other, `line3?`, `tiles?`, `commishNote?`, `sheets?`, `onManageAnother?`: the crest, name ▾ (Teams sheet), status line, cap room · waiver budget (or division), the quick tiles and their sheets |
| `LineupEditor` (`@/components/team/lineup-editor`, client) | `data` (`manage` false = read-only rows; `saveMode` auto · batch), `deadCap?`, `weekNav?`, `chrome?` page · rows, `capChips?`: the week row, the lineup alert, Starters / Bench / Reserves and the lock footnote; slot pills open the Move and Fill sheets |
| `saveMode({ own })` (`@/lib/team/save-mode`) | `auto` on your own team (each move saves, toast Undo) · `batch` in commissioner mode (staged moves, one Save) |
| `lockFootnote` · `lockGroups` · `lockAtFor` (`@/lib/team/week-sheet`) | the lock rule in words and times, from `settings.lineup.lockType` + `lockOffsetMinutes` |
| `lineupAlert` · `lineupMustFix` (`@/lib/team/lineup-alert`) | the one problem the lineup alert card shows, and the Roster tab dot |
| `RosterTabDot` (`@/components/team/roster-tab-dot`, client) | the Roster tab's lineup dot, fed by `GET /api/team/lineup-status` and the live events in `LINEUP_STATUS_EVENTS` (`@/lib/realtime/events`) |
| `MatchupWeekSheet` (`@/components/scoring/week-result-sheet`, client) | the week sheet behind the Matchup banner's label: the week chips, this game, the week's other games |
| `TopPerformers` (`@/components/scoring/top-performers`, client) | the top five starters of a matchup (Top Projections before kickoff) |
| `WinProbChart` (`@/components/scoring/wp-chart`, client) | the win-chance chart with its scrub readout |
| `matchupScoreTitle` · `weekState` · `kickoffTbd` / `kickoffOrTbd` · `wpLabel` (`@/lib/live/format`) | the Matchup page's top-bar score; where a week stands (every week banner and the hub's This Week); a kickoff whose time isn't set ("Sun · time TBD"); odds as text |
| `ResearchTabs` (`@/components/research/research-tabs`, client) | Research's seven-tab strip (§5.3) |
| `landingFor` (`@/lib/hub/landing`) | where `/` sends a signed-in member |
| `budgetWords` · `txTypeLabel` (`@/lib/waivers/tx-logic`) | stored text and transaction types in screen words (no "FAB") |
| `fmtProb` (`src/components/standings/bits.tsx`) · `pctLabel` (`src/components/home/logic.ts`) | odds and chances as text ("<1%", ">99%") |
| `contrastPair` (`@/components/home/bits`) | two team colours that meet, kept apart |
| `stripOutletCredit` · `notificationBodyText` (`@/lib/players/news-text`) | news and injury notes without outlet credits |
| `RunJobButton` (`@/components/commissioner/system-tools`, client) | runs a job from Commissioner › System; `title` is the job's title (the server page passes it; the job registry is server-only) |
| `describeCron` (`@/lib/commissioner/cron`) | a job's schedule in words ("Tuesdays at 9:00 AM ET") |

### Removed in v5

`ClientTabs` (in-place tabs are `SegmentedControl variant="tabs"` + `tabPanelProps`), `LeagueTabs`, `SegmentLinks`,
`Stat` / `StatGrid` size `lg` (`STAT_SIZES` is `sm` and `md`), `ScoreNumber`'s hand-typed `lg` / `xl` display steps
(`lg` is now the `score-lg` / `score-xl` role), `src/components/team/team-header.tsx`, `WeekTitle`,
`fontFamily.display` (`font-display`), the old 12px `text-sbar` and `text-tab` (now the 15/18 head and the 14/16
strip; the tab bar is `text-tabbar`), `weekBannerState` (now `weekState`) and `WeekResultSheet` (now
`MatchupWeekSheet`).

**Global classes** (`globals.css`): `.card`, `.mine`, `.row-mine`, `.t-display`, `.t-display-sm`, `.t-display-xs`,
`.t-italic-pad`, `.t-kicker`, `.t-head`, `.t-sbar`, `.t-sbar-sm`, `.t-label`, `.eyebrow`, `.t-tab`, `.t-tile`,
`.t-status`, `.t-figure`, `.numeral`, `.slash`, `.ruled`, `.tbl` (+ `.tbl-sticky`, `.tbl-compact`, `.group-row`, `.num`),
`.segmented` / `.segmented-item` / `.segmented-switch` / `.segmented-full`, `.chip` / `.chip-sm` / `.chip-name` /
`.chip-key` / `.chip-value`, `.kbd`, `.input` / `.input-sm` / `.label`, `.skeleton`, `.scrim`, `.raised`, `.bar-top` /
`.bar-bottom`, `.tabbar-float`, `.material-bar`, `.glass-circle`, `.wp-seg`, `.scroll-thin`, `.scroll-fade`.

A field with a prefix or a unit (the commissioner `NumberInput`: "$", "Week", "wks") is one `.input`-looking box:
`bg-sunken`, `rounded-field`, no border, an inset accent focus ring, the prefix and unit as plain grey `text-callout`.

---

## 8. Do / don't

| Don't | Do (v5) |
|---|---|
| A card around a list of rows | Flat rows on the white page under a ruled `SectionBar` |
| A grey section bar | The ruled head: slash, 15/18 caps title, value, 2px rule |
| A summary strip as the first thing on every page | The kicker, the page name, the tabs; the totals ride on the section heads. A KPI trio only on sub-pages that answer a "how am I doing" question |
| Sentence-case buttons and bars ("Apply changes") | Title Case written by hand ("Apply Changes"), never CSS `capitalize` |
| Typed capitals ("STARTERS", "PROJ") | Title Case source ("Starters", "Proj") in a voice role or bundle that sets the caps |
| `font-semibold` for emphasis and `text-[13px]` for meta | Emphasis is 700 (any bold class renders 700); `text-footnote` for meta, `text-callout` for the app's sentences |
| `font-semibold` / `font-bold` on a tab, chip, kicker or figure | Nothing: the 600 role carries its weight |
| A number under a caps label in Figtree or Saira | `.t-figure` + a figure role; Saira only for scores, row points, slot codes and crests |
| "9-2", "27-24" | `record(9, 2)`, `scoreline(27, 24)`: 9–2, 27–24 |
| Two underline strips on one screen | Tabs once; a switch capsule for the second control |
| Tabs above the page name | `PageHeader nav`: directly under the name |
| A sentence in the kicker | A short status (≤ 45 characters); the explanation behind ⓘ or in the sub-line |
| `font-mono` for a key hint or a label | `.kbd` (the voice); mono only for strings people type or copy |
| "(you)" after your team, a blue edge on your row | The YOU tag; `.mine` ring on a card; a bold `.row-mine` in a table |
| A grey page with white cards | One white page; grey only fills small things |
| Glass, gradients or blur on content | Frosted material only on the top-bar circles, the scrolled top bar and the tab bar |
| A paragraph explaining a module | An ⓘ tip in place |
| A destination list made of underlined links | `ButtonCard`s in a `ButtonStack` |
| A tinted alert box inside a card | One bordered `Alert` (tone glyph, no tint), never a card in a card |
| A position shown as a grey badge | The solid position capsule (`PosPill` / `PosBadge`) and the slot pill's position ring |
| An injury tag pill | The red injury letter after the NFL team |
| Gold text, a gold fill, a gold status | Gold only on trophy glyphs |
| `text-red-500`, `bg-gray-100`, `text-emerald-600` | Tokens: `text-loss`, `bg-sunken`, `text-win` |
| A hard-coded `bottom-16` above the tab bar | `bottom-[calc(var(--tabbar-h)+0.5rem)]` |
| `sticky top-0` on phones | `top-0 max-md:top-[calc(env(safe-area-inset-top,0px)+var(--topbar-h,0px))]`, below the sticky top bar |
| "FAB" anywhere in UI text | Waiver Budget (`fmtBudget`, `budgetWords`) |

---

## 9. Reference screens

Described in words; any screenshot for review comes from the local demo league only.

### 9.1 League hub (`/league`)
- **Main question:** "What's going on in the league, and where do I find it?" The League tab's root; desktop's first
  League page.
- Phones, one column: the header (league mark, the season kicker in the `hub` form, the league name in
  `.t-display-sm`) with the To Do chips → This Week (status banner, the score strip with my game first, the lineup
  pointer) → the Playoff Race (with title odds) before the playoffs, the bracket preview once they start → Latest Recap
  → League Notes (`#notes`) → League Pages (one deduped directory of button cards, two columns from `md`) → Coming Up →
  My Players' News → Recent Trades → League Champions → Draft Results. From `lg` two columns: the main column and a
  rail that starts with Coming Up. No ticker here; one entry per destination.
- Every module loads on its own: a failure shows that module's "Couldn't Load · Try Again" card and nothing else.

### 9.2 Matchup (`/scoring/[id]`)
- **Main question:** "Am I winning, and who is still to play?"
- The canonical Matchup layout (§6.1): week banner → header → [first name · Matchup · first name] tabs → the Starters
  head without a value → side-by-side starters → Bench / Win Chance / Top Performers / Big Plays toggle heads (a right
  rail from `xl`). The scrolled top bar carries the score; on desktop the ticker is the game switcher.

### 9.3 Standings (`/standings`) and the Bracket (`/playoffs`)
- **Main question:** "Where does every team stand: seed, record, games back and the playoff line?"
- Kicker (the season line, "Through Week 11 · Playoffs start Week 15") → "Standings" with the Season menu → the
  Standings tabs (Standings · Breakdown · Power · Bracket) → the KPI trio of facts the rows don't show (Playoff Odds ·
  Playoff Line · PF Rank) → the Overall / Divisions / All-Play switch → "Full Standings" (ⓘ for how standings and
  tiebreakers work, "All Odds"): one list of every team with its seed, clinch tag and the bye / playoff lines (phones:
  a list with a column switcher; `md+`: the table, sticky team column, `row-mine`) → a pointer to the bracket → Prize
  Race → About These Standings → the commissioner's Recompute Odds.
- **Bracket:** fits the screen from 360px and scrolls sideways only below 360; the odds rail is 340px from `xl` (under
  the bracket below `xl`). `/playoffs?view=odds` is the one odds page, "Playoff Odds" (short "Odds");
  `/standings?view=odds` redirects there.

### 9.4 Roster (`/team`)
- **Main question:** "Is my lineup set, and what can I do with my team?"
- The canonical Roster layout (§6.2): crest title and status line → quick tiles → week row with the view picker and
  Optimize → Starters / Bench ruled heads with their values → Reserves (Injured Reserve, Taxi Squad, Dead Money). The
  team's other numbers and sub-pages are one tap away (a sheet or `ButtonCard`s).

### 9.5 A sub-page (for example `/standings/power`)
- Back circle in the top bar → kicker → page name (+ one sub-line) → tabs → a KPI trio when the page answers "how am I
  doing" → ruled heads over rows → See All. Explanations behind ⓘ. Reading pages (settings, notifications, rules,
  recaps) sit in `PageFrame width="reading"`.

---

## 10. Page-pass checklist

Work top to bottom; check 360 / 390 / 430 / 768 / 1024 / 1440, light and dark, and once in forced colours.

1. Write down the page's one job, its 2–4 key numbers and what is primary, secondary or behind a tap.
2. `PageFrame` (full or reading) around a `PageHeader`: a short kicker (≤ 45 characters, a status), a 1–4 word Title
   Case page name, at most one sub-line; pages without it publish a title with `usePublishContext`.
3. Sub-navigation directly under the name (`PageHeader nav`); tabs for views, a switch inside a view, chips for many
   values; one strip per screen. **Five or more sub-tabs use the strip pattern** (one scrolling strip, a 24px edge
   fade, the active tab scrolled into view: `ResearchTabs`).
4. Lists: `SectionBar` (with its value, or none when it would repeat) over flat rows (`ListRow`, `RosterRow`,
   `RankBar`, `MatchupRow`); `Panel variant="bar"` when the group needs a body. Keep any `id` the page had
   (`#results`, `#league`, `#comments`, …).
5. Destinations → `ButtonCard`s; shortcuts → `QuickTiles`; key numbers in a row → `KeyChips`; a KPI trio only on
   sub-pages.
6. Copy: Title Case for titles, heads, buttons, segments, tabs and sheet titles; the words list (§4.3); en dashes in
   records; the YOU tag.
7. Type: `text-*` roles and `.t-*` bundles only, no `text-[Npx]`; caps only through the voice; no weight class on a
   600 role; figures in `.t-figure`.
8. Colour: tokens only; `text-faint` only for decoration; status pills with `statusTone`; gold only on trophies.
9. Tables → a list on phones (§5.2); wide secondary tables scroll inside `overflow-x-auto`.
10. Explanations → ⓘ; reference material → `Collapsible`; actions → sheets.
11. Sticky elements stick below the phone top bar (and below a sticky strip); fixed bottom bars sit above the tab bar.
12. Long names at 360: italic titles truncate with `.t-italic-pad`, publish a `shortTitle`, or use `display-sm` /
    `display-xs`.
13. Everything still reachable: compare the page with its old version, item by item.
14. Run `npm test` (the design guard and copy-case tests among them) and `npm run typecheck`.

| Find | Replace with |
|---|---|
| a hand-typed pixel size (`text-[Npx]`) | the role for its job: `text-footnote` / `text-callout` / `text-headline` / `text-title-2`, or a voice role through its bundle |
| a grey section bar or an uppercase hand-made heading | `SectionBar` (ruled head) or `SectionHeader` (`.t-head`) |
| a card (`.card`, `Panel`) around a list | `SectionBar` + flat rows, or `Panel variant="bar"` |
| `SummaryStrip` as the first block of a tab page | the section heads' values |
| sentence-case button and bar labels, or typed capitals | Title Case source text |
| "(you)", a blue left edge, a blue row tint | `YouTag`, `.mine`, `.row-mine` |
| a capsule used as page tabs | `TabLinks` (the underline strip) |
| a palette class (`bg-white`, `bg-gray-*`, `text-gray-*`, `zinc-*`, `slate-*`, a red / green / amber shade) | `bg-panel` / `bg-sunken`, `text-ink` / `text-muted`, `text-win` / `text-loss` / `text-warn` / `Delta` |
| a tinted message box | `Alert` (bordered, tone glyph) or `GreyBox` |
| a hyphenated record or score | `record()`, `scoreline()`, `dashRecords()` |

Done means: no horizontal scroll at 360, nothing important under 12px, every tap target at least 44px, dark mode and
forced colours checked, nothing hidden behind the top bar or the tab bar, no hydration error in the console, and every
piece of information still reachable.

---

## 11. Traps

- **`tailwind.config.ts` stays CommonJS** (`module.exports`). An `export default` config is cached by Node 22's
  `require(esm)` and a running dev server silently keeps the old tokens.
- **Use `cn` from `@/lib/utils` (or the kit's `cnV4`), never a bare `twMerge`.** Plain tailwind-merge reads a type role
  (`text-footnote`) as a text colour and drops it next to `text-muted`; `cn` registers the roles, `font-voice` /
  `font-label` / `font-score` / `font-num`, `font-demi`, `tracking-label` / `-head` / `-tab`, radii, shadows and layers
  (`@/lib/ui/tw-merge`). Add any new theme key there too, or classes drop silently.
- **`font-demi` or a 600 role beside a weight class.** Tailwind emits `font-weight` after `font-size`, so a
  `font-semibold` or `font-bold` next to a 600 role (a tab, a chip, a figure) wins and renders 700. Leave the weight to
  the role.
- **Italic overhang.** A truncating italic title clips its last glyph: add `.t-italic-pad`.
- **`SBAR_STICKY` is never transparent.** A sticky ruled head carries `max-md:bg-panel`; rows scrolling under a
  transparent head show through the rule.
- **Flush heads in `px-0` cards** need their own `px-4` to line up with the rows.
- **`chip-sm` caps** sit 1px high in a 28px chip at some sizes: check centring by eye after changing a chip.
- **Team names in caps contexts** are content: `data-team-name` (set by `TeamName`) keeps them untracked inside a
  strip; don't add tracking to a name.
- **Saira scores in fixed boxes** are right-aligned so a wider score grows to the left; a 40/42 score needs its box
  measured at 360 (`max-[374px]` tightens the Matchup grid).
- **The field floor.** Fields show 16px text below `md` and on touch screens (`!important` in `globals.css`); a
  `text-callout` on an `.input` applies only from `lg` on a pointer device.
- **`--lean` is the owner's dial.** Don't hard-code `-18deg` or `skew-x-*`; use `var(--lean)` so the veto stays one
  line.
- **Label tracking only on stand-alone labels.** `.t-label` in the middle of a sentence spreads the words: inline caps
  use `font-voice text-label uppercase`.
- **Buttons reset `text-transform`.** A `<button>` inside a caps strip needs `uppercase` again.
- **`text-tab` is the strip now.** The phone tab bar is `text-tabbar`; the old 12px `text-tab` meaning is gone.
- **`fill-*` name clash.** Tailwind's `fill-*` is the SVG fill utility, so grey fills have role names (`track`,
  `pressed`, `meter`, …); never name a colour `fill`.
- **`backdropBlur` is off** in `tailwind.config.ts`: blur lives only in `.material-bar`, `.glass-circle` and
  `.tabbar-float`. Don't add glass anywhere else.
- **A type role carries a weight**: `text-callout` (500) or `text-footnote` (400) on a child resets an inherited bold.
- **`text-faint` fails contrast** (decoration only). Information uses `text-muted`.
- **Title Case is not CSS `capitalize`.** Write it in the copy.
- **Hydration.** Server-made elements placed straight inside a host element above the first Suspense boundary (the
  root layout, the app shell, a layout whose folder also has an `error.tsx`) break hydration under React 19.2 (#418,
  "Cannot read properties of null (reading 'parentNode')"): route them through `HydrationSlot` / `ShellMain` (the
  rule and its exit, the Next 16.5.x upgrade, are in `docs/ARCHITECTURE.md`, "Hydration"). Relative times and other
  per-request strings render on the server only.
- **Sticky phone top bar.** Page elements that stick to the top must use the top-bar offset (§3.3); plain `#anchor`
  links are covered by `html { scroll-padding-top }`, so don't add the bar's height to a `scroll-mt-*` as well.
- **Layers.** The phone top bar is `z-topbar` (40), above page content up to `z-30`; sheets are `z-sheet` (100).
  A page popover that must cover the top bar belongs in a sheet instead.
- **Toasts sit above the tab bar** through sonner's offset (`var(--tabbar-h)` + 8px), and 16px above the bottom while
  a sheet is open; a new fixed bottom element must not sit in that lane.
- **Sheets and history.** A sheet pushes one history entry with no URL; closing it from the UI marks the entry dead
  instead of calling `history.back()`. Never call `history.back()` to close a sheet, and never push your own entries
  around a `Modal`.
- **Cut-out photos need `Player.espnId`.** Without it `HeadshotBadge variant="cutout"` falls back to the round photo
  with an NFL badge, then initials; images only from sleepercdn.com, a.espncdn.com or `/public`.
- **Panel titles sit outside the card**, and `className` goes on the outer section, so Panels in a grid row are not
  equal-height cards; stretch the card with `bodyClassName` if a row must line up.
- **Exported class strings** (`buttonClass`, `chipClass`, `menuItemClass`) use stock Tailwind sizes, so any merge keeps
  them; a hit area drawn with `after:` must stay inside the control's own box (`after:inset-x-0`), or a control at the
  right edge widens the page.
- **A menu that unmounts in its click handler drops a form submit.** `Dropdown` closes a tick after the click, so a
  `<form action={…}>` row (Sign Out, Switch League) is still connected when the browser submits it; keep that order in
  any new menu or popover that holds a form.
- Tailwind's `order-*` utilities stop at `order-12`; use `order-[13]` beyond.
- **Measure an animated popover by its layout box.** `.animate-menu` starts at `scale(0.98)`, so
  `getBoundingClientRect()` in the opening layout effect reads it narrower than it is; `MainNav` uses
  `offsetParent` + `offsetLeft` / `offsetWidth` to keep a section menu 8px inside the window.
- **Synced news text credits outlets and reporters.** Show injury / news notes through `stripOutletCredit` /
  `notificationBodyText` (`@/lib/players/news-text`), never the raw feed comment.
- In a flex row (`TabLinks`, chips) a label like `Power<span> Rankings</span>` loses its space: wrap the whole label in
  one `<span>`.
- `line-clamp-*` needs `display: -webkit-box`; adding `block` after it cancels the clamp.
- `InfoButton` is self-contained (no imports from `./core` / `./client`) so server components can render it without a
  cycle; keep it that way. `ScrollRow` is its own module for the same reason.
- Don't name a component class after a Tailwind utility (`.eyebrow`, not `.overline`).
- `overflow-x-auto` wrappers are `position: relative` globally (zero specificity) so `sr-only` labels can't widen the
  page on phones.
- `.tbl thead .tbl-sticky` sets `z-index: 2`; in a table that also has sticky headers use `!z-20` on that `<th>`.
- Row tints (hover) are background *images* so sticky cells stay opaque: never put a `bg-*/NN` on a sticky cell.
- Team colours need the `.wp-seg` hairline; use `contrastPair(a, b)` (`@/components/home/bits`) when two team colours
  meet.
- A title that is also a picker ("Gridiron Gang ▾", "Week 12 ▾") is a `<label class="relative">` holding the heading,
  a chevron and a native `<select class="absolute inset-0 opacity-0">`, or a button that opens a sheet: the phone's own
  picker, no custom menu.
- Position and slot colour classes are written out in full in the kit's maps so Tailwind's JIT sees them; don't build
  them from strings.
- Full-page screenshots on a phone viewport stamp the fixed tab bar mid-page; for captures, resize the viewport to the
  page height first.
