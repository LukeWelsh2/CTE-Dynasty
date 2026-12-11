# CTE Dynasty design system v4

**One white page · flat lists · grey section bars · one blue.** v4 is the look of the approved phone prototype,
ported into the app's own tokens and kit. It replaces design system v3. The owner approved v4 on Dec 2, 2026: Title
Case, the three self-hosted v4 fonts, frosted material on the top-bar circles, the scrolled top bar and the tab bar
only, and emphasis at 700. The prototype and its working notes live outside the repo; this file is the rule book inside
it. Branding stays original CTE Dynasty: never copy another product's logos, marks, names or assets.

Everything is built from the kit (`@/components/ui/core` server-safe, `@/components/ui/client` client-only,
`@/components/ui/fantasy` server-safe fantasy rows, `@/components/ui/matchup-header` client) and the tokens in
`tailwind.config.ts` (names) + `src/app/globals.css` (values per theme). **If a pattern below exists, use it verbatim
instead of hand-rolling classes.** Reference implementations (their page layouts are rebuilt in Stages 2–5; until then
they wear the v4 look on their older structure): League hub (`src/app/(league)/league/page.tsx`, `src/components/league/**`),
Matchup (`src/components/scoring/matchup-view.tsx`), My Team / Roster (`src/app/(league)/team/page.tsx`,
`src/components/team/roster-header.tsx`, `lineup-editor.tsx`), Standings (`src/app/(league)/standings/page.tsx`,
`src/components/standings/**`).

> **Matchup and Roster are canonical.** Any page that shows a head-to-head or a list of a team's players uses the
> **Matchup** and **Roster** patterns (§6): the opponent's team page, player lists, trade sides, draft boards where it
> fits.

> **Rebuild status.** Every section of this file is v4. Stage 1 moved the tokens, fonts, kit and shell to v4 without
> touching page logic; the page layouts are rebuilt area by area in Stages 2–5. Until an area's pass lands, its pages
> wear the v4 look on their older structure (a card around a list, a summary strip first, a v3 tab row). **New and
> rebuilt code follows this file**, not the page it sits next to. The kit index (§7) matches the code.

> **Decisions taken by default, pending the owner.** v4 itself is approved (Dec 2, 2026). The rebuild uses these
> defaults until the owner decides otherwise; each one changes only the part of the rebuild that implements it.
> - **Theme:** dark mode is kept (dark values in §1). The default theme is **Light**; the theme control offers
>   Light · Dark · Match Phone.
> - **Phone tabs:** Roster · Matchup · Players · Trades · League. League opens Home (`/`) until the League hub replaces
>   it. A later switch to Research and Moves tabs waits for the owner's OK.
> - **Where `/` lands** once Home leaves the tab bar: the Roster page for a manager with a team, the League hub
>   otherwise.
> - **Desktop:** keeps the full `MAIN_NAV` section bar (every section and child), restyled with v4 tokens and fonts.
>   Phone layouts widen into today's desktop layouts; there is no separate desktop design yet.
> - **Score ticker on phones:** on every page until the League hub ships, then only as the hub's This Week strip.
>   Desktop keeps it on every page.
> - **Chat:** leaves the tab bar for the top-bar circle and becomes the Message Board page; every chat feature stays.
> - **Odds:** American format (+250 / −140), marked "just for fun" behind an ⓘ, no sportsbook names, switchable to
>   percentages in one place.
> - **Lineup saving:** on your own team each lineup swap saves at once with an Undo toast; commissioner mode on
>   another team keeps an explicit Save; reserve moves (IR, taxi) are confirmed actions with a plain toast.
> - **Drops:** no Undo (a drop creates waivers and dead money); a confirm step shows the dead-money preview.
> - **Words:** no news-outlet names anywhere visible; a TV network appears only inside an NFL game's expanded
>   details; "Waiver Budget", never "FAB".
> - **`/preview`:** kept until the rebuild's last stage, then retired.
> - **Releases:** midweek windows only; changes to lineup saving and the playoff bracket wait until after the
>   championship week.
> - **AI GM:** a later, optional stage, off by default.
> - **Not built:** a per-viewer switch between the old and the new look.

---

## 0. The rules on one screen

1. **One white page.** Every page, sub-page and sheet is white (`bg-surface`). Grey is never a page background; it
   fills small things: section bars, quick tiles, chips, the segmented track, ⓘ tips and inset boxes.
2. **Flat lists.** Rows of information sit straight on the page, separated by a 1px hairline (`border-line`) that runs
   from margin to margin, with none above the first row or below the last. No card around a list.
3. **Section bars carry the summary.** A grey `SectionBar` heads a group of rows and carries the group's summary value
   on the right ("Proj: **142.6**", "**12** of 16"), or nothing when the value would only repeat what is already on
   screen. A page section (a content block) gets an 18/24 bold section title (`SectionHeader`) with an optional
   "See All" link. A title is never followed by a heading that repeats it.
4. **A bordered card only for boxed content.** One compound block (an alert, a change list, a confirm, a past result)
   gets a 1px ring, radius 16 and **no shadow** (`.card`, `Panel`).
5. **Button cards for navigation.** Destinations, menus and pickers are white raised button cards (radius 12,
   `shadow-bcard`), 8px apart.
6. **Title Case** for page titles, section bars, section titles, buttons, segments, tabs and sheet titles ("Apply 2
   Changes", "Back to Standings"); sentence case inside sentences and row sub-lines. Write it by hand: CSS
   `capitalize` is wrong for this (it capitalises "of", "to" and "vs" and breaks names). See §4.3.
7. **Emphasis is 700.** Weights are 400 / 500 / 700, and 800 for score numerals. There is no semibold step:
   `font-semibold` renders 700. The table header label is the one 600.
8. **Frosted material only on three surfaces:** the top-bar circles (with the bell / ⋯ pill), the top bar once the page
   has scrolled, and the tab bar. No other glass, no gradients, no dark heroes. Shadows only on floating chrome, sheets,
   menus, toasts and button cards; never on content.
9. **Proportional figures**, except where numbers must line up: table and stat columns and live-updating numbers use
   `.numeral` / `tabular-nums`.
10. **Colour has a job.** Ink and one grey for text. One blue (`brand-*`) for anything you can tap or that is selected,
    and for your own team (the YOU tag). The position colour on the slot pill and the position badge only. Green / red
    for results, win chance, matchup difficulty and injuries; amber for warnings; gold for trophy glyphs only. Team
    colours are small identity accents (logo discs, bar segments).
11. **Nothing concealed; explanations behind ⓘ.** Every number stays on screen or one tap away. How a number is made,
    what a colour means and where data comes from sit behind a 16px ⓘ that opens a grey tip in place. Status that
    changes what you can do (injured, locked, IR / taxi) stays on screen. Progressive disclosure, never removal.
12. **Page anatomy.** Top bar → large title (+ subtitle) → segmented control → `SectionBar` with its value → rows →
    "See All". Sub-pages: title → subtitle → segmented → a KPI trio (`SummaryStrip`) → section bars. One job per page.
13. **Lists before tables.** Phones show a list first; a table is for dense comparisons (§5.2).
14. **Phone first, both themes.** 360–430px is the primary product. Light is the default; dark follows the same
    system (§1).
15. **Matchup and Roster are canonical** (§6).

---

## 1. Colour and tokens

Tokens keep their v3 names (`--c-*` RGB triplets in `src/app/globals.css`, Tailwind names in `tailwind.config.ts`) and
take v4 values; v4 adds the tokens v3 lacked. Use the Tailwind names in classes and `rgb(var(--c-…))` in inline styles
and SVG. **Never** raw `bg-white`, `bg-gray-*`, `text-gray-*`, `bg-black/…` or hex colours in classes: dark mode breaks.
Grey fills have role names (`track`, `pressed`, `pressed-fill`, `meter`, …), never `fill-1…4`: Tailwind's `fill-*` is
the SVG fill utility, so `fill-fill-3` would be a trap.

### 1.1 Tokens (Tailwind name → CSS variable, light / dark)

| Token | Use | Light | Dark |
|---|---|---|---|
| `bg-surface` (`--c-surface`) | the page (`body`) | `#FFFFFF` | `#0B0B0C` |
| `bg-panel` (`--c-panel`) | panels = the page; a card is drawn by its ring, not a fill | `#FFFFFF` | `#0B0B0C` |
| `bg-raised` (`--c-raised`) | sheets, menus, popovers, toasts | `#FFFFFF` | `#161719` |
| `bg-chrome` (`--c-chrome`) | top bar at rest, desktop nav | `#FFFFFF` | `#0B0B0C` |
| `bg-sunken` (`--c-sunken`) | grey fills: section bars, tiles, chips, ⓘ tips, fields, skeletons | `#F5F6F6` | `#1C1D20` |
| `bg-track` (`--c-track`) | segmented track, the tab bar's selected capsule, a sheet's close circle | `#EEEEEF` | `#26272B` |
| `bg-pressed` (`--c-pressed`) | white rows, cards and tiles while pressed (`active:bg-pressed`) | `#EEEEEF` | `#1C1D20` |
| `bg-pressed-fill` (`--c-pressed-fill`) | grey fills, outlined pills and glass while pressed | `#E5E5E5` | `#2E3034` |
| `bg-pressed-track` (`--c-pressed-track`) | an unselected segment while pressed | `#D9DADE` | `#3A3C41` |
| `bg-meter` (`--c-meter`) | progress and win-bar tracks | `#D9DADE` | `#3A3C41` |
| `bg-pill` (`--c-pill`) | secondary and destructive capsule buttons | `#FAFAFA` | `#161719` |
| `border-line` (`--c-line`; also `divide-line`, `ring-line`, `text-line`) | hairlines, rings, dividers; the neutral (bench / IR) slot ring; a missing-headshot silhouette | `#D9DADE` | `#2C2E33` |
| `border-rule` (`--c-rule`) | the strong rule under a table header | `#2A2B2B` | `#D9DADE` (check by eye) |
| `text-ink` (`--c-ink`) | content and numbers | `#202121` | `#F2F3F5` |
| `text-muted` (`--c-muted`) | secondary text, labels | `#656667` | `#9BA1AA` |
| `text-faint` (`--c-faint`) | chevrons and decoration only, **never information** | `#A5A6A7` | `#6B7079` |
| `text-article` (`--c-article`) | news and recap paragraphs | `#000000` | `#F2F3F5` |
| `live` / `loss` (`--c-live`, `--c-loss`) | live, losses, injury letters, tough opponent, over cap | `#CC2B1D` | `#F2595E` |
| `win` (`--c-win`) | wins, easy opponent, the leader's win chance | `#357A2C` | `#3CC46B` |
| `text-warn` (`--c-warn`) | warnings; pending / countered trade states | `#A95500` | `#F0A23B` |
| `bg-live-dot` (`--c-live-dot`) | the 6px live dot only | `#EE362F` | `#F2555A` |
| `bg-win-bar` / `bg-win-trail` (`--c-win-bar`, `--c-win-trail`) | the leader's / the other share of the split win bar | `#42934F` / `#9A9B9D` | `#3CC46B` / `#6B7079` |
| `bg-news` (`--c-news`) | the news dot only | `#EAAA3B` | `#EAAA3B` |
| `text-gold` (`--c-gold`) | trophy glyphs only: a graphic, never text and never a fill | `#B07D12` | `#E0B341` |
| `--c-thumb` (CSS only) | the segmented control's selected thumb (`.segmented`, `SegmentedControl`) | `#FFFFFF` | `#46484E` |
| `--c-accent` | the blue for inline styles and SVG (`rgb(var(--c-accent))`) | `#0866D6` | `#5B9BF7` |

**Static colours** (the same in both themes):
- **`brand-*`, the one interactive blue.** `brand-600` `#0866D6` is THE blue: links, primary buttons, the selected tab
  and segment, toggles, the focus ring, the week banner, the YOU tag. `brand-700` `#0050BE` is a pressed blue fill.
  Blue text in dark mode is `dark:text-brand-400` (`#5B9BF7`); blue fills stay `bg-brand-600` in both themes. A blue
  tint (`bg-brand-600/10`, dark `bg-brand-400/15`) is only for tinted buttons and the selected row in a picker.
- **`brand-deep`** `#0A4DAE`: the VS square and other deep-blue fills.
- **`live-fill`** `#CC2B1D`: count badges, the Roster tab's lineup dot, an injury letter on a fill (white text).
- **`posfill-*`**: solid position badges (§1.5).
- **`gold-*`**: the existing scale, kept for trophy moments only. Gold is never body text in v4.

**Team colours are data, not decoration:** the logo disc (its fill darkened until white text passes 4.5:1), a dot, a
thin bar segment (`WinProbBar`, `CompareBar`). Never a card or row background. Anything drawn in a team colour keeps
the hairline (`.wp-seg`) so near-white and near-black colours stay visible. No tinted rows, no coloured row
backgrounds, no colour without a text equivalent.

### 1.2 Materials, rings and shadows (full values in `globals.css`)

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
  ring + a soft 1–3px shadow),
  `shadow-raised` / `shadow-pop` (sheets, menus, popovers, toasts), `shadow-cbtn` (glass circles), `shadow-float`
  (tab bar). `shadow-btn` is none: buttons have no shadow and do not scale on press.
- **Scrim** (`.scrim`): `rgba(0,0,0,.20)` light, `.55` dark.
- **Dimmed controls:** `opacity-dim` (.38) with `aria-disabled` and a reason on tap; never a silent disabled button.

### 1.3 Contrast (WCAG AA)

- **Light:** ink, muted, accent, win, loss, warn and the seven position inks clear 4.5:1 on white, on `bg-sunken`
  (`#F5F6F6`) and on `bg-track` (`#EEEEEF`). Win, warn and the QB, WR and DEF inks are a shade darker than the
  prototype's values for exactly that reason. Gold passes 3:1 as a graphic.
- **Dark:** ink, muted, blue text (`brand-400`), live / loss (`#F2595E`), win, warn and the position inks pass 4.5:1 on
  the page, `bg-raised`, `bg-sunken` and `bg-track`; gold passes 3:1 as a graphic.
- **White text on fills:** `brand-600` 5.41, `brand-700` 7.26, `brand-deep` 7.82, `live-fill` 5.34, position fills 5.25–7.34.
- **`text-faint` fails (2.44:1 on white): decoration only** (chevrons, disabled glyphs). Anything that carries
  information, such as a "—" meaning "no value" or small meta text, uses `text-muted`.
- **Pressed states:** information text is ≥ 4.5:1 at rest; while a finger is down it may dip to a momentary floor of
  3.8:1 on the pressed greys, so the press stays visible.
- **To check by eye in dark mode:** the hairline, the table rule, the three materials and the scrim.
- The rebuild checks every text / background pair against the values that ship in `globals.css` (`:root` and `.dark`)
  and `tailwind.config.ts`; re-run that check whenever a colour token changes.

### 1.4 "Mine" (my team / my row / my card)

- **Rows:** the **YOU tag** after the team name (`YouTag`; built into `ListRow mine`): the label face, uppercase, in the
  blue. Never "(you)".
- **Cards and tiles:** `.mine` = `shadow-you` (the 1.5px blue ring).
- **Tables:** `.row-mine` = your row in bold, with no tint.
- No blue leading edge and no blue wash. Names stay `text-ink`; only links are blue.

### 1.5 Position colours (identity data, like team colours)

| | QB | RB | WR | TE | K | DEF | FLEX / SF | BN / IR / Taxi |
|---|---|---|---|---|---|---|---|---|
| Ink and fill, light | `#C43360` | `#34776B` | `#306EAD` | `#822DA4` | `#73564A` | `#C33C1F` | `#656667` | ring `line`, code `muted` |
| Ink, dark | `#E8709A` | `#4FB8A4` | `#6AA6EA` | `#B57BDB` | `#C29C8B` | `#F2775A` | `#9BA1AA` | ring `line`, code `muted` |

- Tailwind: `text-pos-qb`, `ring-pos-qb` … (`--c-pos-qb` … `--c-pos-flex`, theme-aware) for slot pills and position
  text; `posfill-qb` … (static, both themes) for solid badges. Any other slot code (IDP and the like) uses the FLEX ink.
  They replaced v3's Tailwind palette classes (`pink-700`, `emerald-700`, …).
- **Slot pill** (`SlotPill`): 36×32, radius 8, a 2px inset ring and the slot code (Saira 14.5) in the position ink.
  Locked = flat `bg-sunken`, no ring, a lock glyph, the hue kept. The current spot in a move sheet = solid blue, white
  code. Another team's roster = the same ring, not a button.
- **Position badge** (`PosPill` / `PosBadge`): a solid capsule in the position fill, white 10/13 letters, at least
  26×13, before the NFL team on a player row's second line.
- Red is not a position colour (it means live / loss / injury). An injury is a red letter (`InjuryLetter`: Q / D / O /
  IR, `text-loss`, footnote 700) after the NFL team, not a pill.

---

## 2. Type

Three faces, all self-hosted (SIL Open Font License; files and licences in `public/fonts`, `@font-face` in
`globals.css`). Nothing loads from a third-party host. Inter and Barlow Condensed are retired.

| Face | Tailwind | Weights | For |
|---|---|---|---|
| **Figtree** (variable) | `font-sans` (also `font-display`) | 400 / 500 / 700 | all text, buttons, titles, section bars, team monograms |
| **Barlow Semi Condensed** | `font-label` | 500; 600 for the table header only | small UPPERCASE labels: PROJ, OPRK, WIN, TO PLAY, the YOU tag, status words, chip / tile / KPI captions, table headers |
| **Saira Extra Condensed** | `font-score` (alias `font-num`) | 700 slot codes, 800 numerals | team scores, matchup row points, slot codes; nothing else |

### 2.1 Type roles (Tailwind `fontSize` keys)

Use a role. **No hand-typed `text-[Npx]`** (and no `text-sm` / `text-xs`) in new or rebuilt code; Stage 1's codemod
mapped the existing hand-typed 11–17px sizes. What is left is 16px input text (it keeps iOS from zooming), the kit's
display steps that have no role (`ScoreNumber` `lg`/`xl`, the large `Stat` sizes, the matchup header's VS mark, the
12px code on a locked four-letter `SlotPill`), and display sizes of 18px and up in page code (page titles, hero and
countdown numerals), which each page's rebuild replaces with a role. Each key
carries the role's size, line height and weight (and tracking, for `text-body`); a role in the label or score face
also needs its family class, as shown. Because a role sets a weight, `text-footnote` or `text-callout` on a child
resets an inherited bold; add `font-bold` when the child should stay bold. `cn()` (`@/lib/utils`) knows the roles, so
`cn("text-footnote", "text-muted")` keeps both.

| Role | Tailwind | Spec | For |
|---|---|---|---|
| Large title | `text-large-title` | Figtree 700 28/32, tracking 0 | page titles (`PageHeader`) |
| Title 2 | `text-title-2` | 700 18/24 | section titles, sheet titles, `Panel` / `SectionHeader` titles, a team name, KPI and tile values |
| Headline large | `text-headline-lg` | 700 16/22 | the top bar's league name, the filled primary button, empty-state titles, news headlines, chip values |
| Headline | `text-headline` | 700 14/18 | row titles and row values |
| Body | `text-body` | 400 16/24, −0.01em | sheet sentences, article paragraphs (`text-article`) |
| Callout | `text-callout` | 500 14/20 | the app's own sentences, segment labels, small buttons, links, page and sheet subtitles, toast text, projections under scores |
| Subheadline | `text-subhead` | 400 14/18 | two-line titles in button cards, meta at 14 |
| Button | `text-button` | 500 16/22 | 44px outlined buttons, button-card titles, in-content back links |
| Post | `text-post` | 400 14/20 | user-written posts only (Message Board, chat) |
| Tile | `text-tile` | 500 13/16 | quick-tile labels |
| Footnote | `text-footnote` | 400 12/16 | meta and sub-lines, notes, records, team codes, game lines, ⓘ tips |
| Label | `text-label font-label uppercase` | Barlow Semi Condensed 500 12/16 | stat captions, column labels, YOU, status words (`.eyebrow`) |
| Label strong | `.tbl th` (plain CSS) | Barlow Semi Condensed 600 12/16, UPPERCASE | the table header row only: the one 600 (`font-semibold` would give 700) |
| Section bar | `text-sbar` | Figtree 700 12/16, Title Case (not uppercase) | the `SectionBar` label, the week banner |
| Badge | `text-badge` | 500 10/13 | the position badge, `Badge` |
| Tab | `text-tab` | 500 12/14 | tab-bar labels |
| Count | `text-count` | 700 12/18 | count badges (chat, bell, hub cards) |
| Score | `text-score font-score` | Saira 800 29/32 | `MatchupHeader` scores |
| Score row | `text-score-row font-score` | Saira 800 20/22 | matchup row points (`PointsStack`) |
| Slot | `text-slot font-score uppercase` | Saira 700 14.5/1 | `SlotPill` codes |
| Manager | `text-manager` | relative: 0.8em (never under 12px), 400, line height inherited | the first name in front of a team name, inside `TeamName` only; in a 12px regular line the team name steps up to 500 (§4.4) |

Team monograms are Figtree 700 at 18 / 14 / 12 / 10 / 9 in 64 / 48 / 40 / 32 / 24 discs; `TeamLogo` sets them from
`size`.

- **Weights.** 400 / 500 / 700, and 800 only for Saira numerals. `fontWeight.semibold` is mapped to 700, so existing
  `font-semibold` renders at the v4 emphasis; page passes demote secondary text to `font-medium` (500) where the role is
  callout or tile. `.tbl th` sets 600 in plain CSS.
- **Figures.** Proportional by default (no global `tnum`). `.numeral` / `tabular-nums` where numbers must line up:
  table and stat columns, `LiveNumber`, clocks. Scores and money never wrap (`.numeral`).
- **Case.** Title Case as in §0 rule 6 and §4.3. UPPERCASE only through the label face (`text-label`), never on Figtree
  text; never `capitalize`.
- **Sizes.** Nothing meaningful under 12px: 10px only inside the position badge and `Badge`, 9px only in the smallest
  monogram. Paragraphs stay under 70 characters wide (`max-w-[70ch]`).

---

## 3. Space, shape, elevation and the shell

### 3.1 Space and shape

- **Margins.** The page gutter is 16px on every phone width (`<main>` is `px-4`); full-bleed bands use `-mx-4 … px-4`
  (`sm:mx-0` where they become a card). Rows, section bars and table outer cells line up on that 16px line.
- **Rhythm.** 8-pt steps (8 / 16 / 24 / 32). 16px between a section bar and the next block; 24–32px between page
  sections; 8px between button cards.
- **Row heights** (Tailwind spacing keys): `h-row` / `min-h-row` 48 (one-line row, `ListRow` without a subtitle,
  `Collapsible` header), `min-h-row-2` 64 (two-line row), `min-h-row-player` 64 (`RosterRow`), `min-h-row-matchup` 68
  (`H2HPlayerBlock`), `h-row-table` 40 (`.tbl` body rows). Section bars are 32 (`SectionBar`), segmented tracks 32,
  chips 32 (28 small), quick tiles 54, score tiles 88.
- **Tap targets.** At least 44×44: controls drawn smaller (32px segmented items and buttons, 28px chips) get an
  invisible 44px hit area from an `after:` pseudo-element inside their own box, never one that widens the page.
- **Buttons** (`Button`, `ButtonLink`, `buttonClass`): full capsules. `lg` 48 (the filled primary in a sheet or a
  confirm), `md` 44 on phones / 40 from `sm`, `sm` 32, `xs` 28.
- **Radii** (`rounded-*`): `chip` 6 (key chips) · `md` / `control` 8 (section bar, slot pill, VS square) · `bcard` 12
  (button cards, ⓘ tips) · `field` 12 (inputs) · `tile` 14 (quick tiles) · `card` 16 (bordered cards) · `banner` 24
  (the week banner's top corners) · `box` 28 (the grey message box, news box) · `sheet` 37 (bottom-sheet top corners) ·
  `full` (buttons, segmented tracks and thumbs, badges, avatars, logo discs, the tab bar).
- **Breakpoints.** Phone below `sm` (640); the tab bar and the phone top bar give way to the desktop bar and section
  nav from `md` (768); a right rail from `lg` (1024); wide from `xl`.

### 3.2 Elevation and layers

- **Elevation is rare.** Content is flat on the white page. A bordered card is a ring
  (`.card` = `rounded-card bg-panel shadow-card`), never a drop shadow. Shadows belong to floating things only: button cards (`shadow-bcard`), sheets,
  menus, popovers and toasts (`shadow-raised` / `shadow-pop`), the glass circles (`shadow-cbtn`) and the tab bar
  (`shadow-float`).
- **Hierarchy without boxes.** Inside one block, separate groups with a hairline (`border-t border-line`) and a section
  bar or a label (`.eyebrow`), never with nested cards or tinted panels. Never put a card inside a card (an `Alert`
  inside a `Panel` is the common slip).
- **Sticky bars.** `.bar-top` (hairline below) and `.bar-bottom` (hairline above).
- **Layers** (`z-*` keys, lowest to highest): page content uses plain `z-10`…`z-30` (sticky table cells, popovers);
  `z-sticky` 10 (sticky section bars); fixed bottom bars `z-40`; `z-topbar` 40 (the sticky phone top bar, above every
  page layer); `z-tabbar` 45; `z-sheet` 100 (every `Modal`, scrim included; `z-scrim` is the same layer); the
  full-screen search `z-[120]`; toasts keep sonner's own z-index (`z-toast` 110 is a name only).

### 3.3 The shell (phone IA)

**Tab bar (below `md`).** A frosted capsule (`.tabbar-float`), 63 high, 17 in from each side and floating 21 above the
bottom (tucked into the home-indicator area on iPhones). The tabs are `PHONE_TABS` in
`src/components/layout/nav-config.ts`: **Roster** `/team` · **Matchup** `/scoring/my` · **Players** `/players` ·
**Trades** `/trades` · **League** `/` (Home, until the League hub replaces it).
- `tabActive(path, tab)` matches whole path segments (`/team` lights Roster on `/team/picks`, not on an unrelated
  `/teams…` page; `/teams` is listed on purpose). League lights on an exact `/` and on `/league` and every League
  sub-page (standings, schedule, playoffs, draft, rookies, managers, history, transactions, rules, recaps, chat,
  notifications, commissioner); `/settings/**` lights no tab. `activeTabKey(path)` returns the lit key.
- The selected tab sits on an 80×52 `bg-track` capsule with a blue label (`text-tab`) and the filled glyph from
  `@/components/ui/icons`. `MobileTabBar badges={{ roster: node }}` puts a small node at a glyph's top-right (Stage 2:
  the lineup dot); the node carries its own screen-reader text.
- Tapping the current tab on its root scrolls to the top. Each tab remembers its scroll: leaving a tab root saves
  `scrollY` in sessionStorage (`cte-tab-scroll:<key>`, with the root path in `cte-tab-root:<key>`) and a tab tap back
  to that root restores it once the page has rendered.
- **Footprint.** `--tabbar-gap` = `max(21px, safe-area − 13px)` and `--tabbar-h` = 63px + the gap (84px on a phone
  without a home indicator), `0px` from `md`. `<main>` reserves `calc(var(--tabbar-h) + 16px)`; every fixed bottom bar
  sits at `bottom-[calc(var(--tabbar-h)+0.5rem)]`, never a hard-coded offset.

**Top bar (below `md`).** Sticky, 59px under the safe area (`--topbar-h`, set on `<main>`; `0px` from `md`).
Transparent over the white page at rest; `.material-bar` with a hairline once the page scrolls.
- **Left, a 45px `.glass-circle`.** On a tab root (`isTabRoot(path, { myMatchupId })`; the viewer's own
  `/scoring/<id>` counts as the Matchup root) it is the **Message Board** circle: it opens `/chat` and shows the unread
  count from `GET /api/chat/unread` (refreshed on chat live events, focus and leaving `/chat`). On a pushed page it is
  a **back circle**: `router.back()` when the previous page was in the app (a sessionStorage stack), otherwise
  `backRootFor(path)` (the tab root; `BACK_ROOTS` maps each tab to it). Back restores the previous page's scroll.
- **Centre, `ScrollTitle`.** The league name at rest; once the page's large title scrolls away, the title or context the
  page published (`PageHeader`, or `usePublishContext` for a custom header such as Matchup's score). Fit rule: centred
  if it fits, else shifted, else the published `shortTitle`; never an ellipsis on a time or a score.
- **Right, a glass pill with the bell and ⋯.** The bell opens a sheet of notifications grouped by day (unread dots,
  Mark All Read, links to Notifications and alert settings). ⋯ opens the overflow sheet, in this order: Search (the
  one global search; ⌘K / Ctrl+K and `/` also open it) · the my-team card · every `MAIN_NAV` section the viewer may see
  as an accordion with all its children (Commish only for commissioners) · Switch League (with more than one league) ·
  Theme (`ThemeToggle variant="segmented"`: Light · Dark · Match Phone) · Notifications & Phone Alerts · Send Feedback ·
  My Manager Profile · Edit Profile · New Design Preview · Sign Out.
- **Anchors.** Phones add `scroll-padding-top` (the top bar's height) on `html`, so `#anchor` links land below the bar.
  A page element that sticks to the top on phones must stick **below** the bar:
  `top-0 max-md:top-[calc(env(safe-area-inset-top,0px)+var(--topbar-h,0px))]` (`SectionBar` does this itself).

**Desktop (`md+`).** Today's top bar (mark, league and season, Switch League, the search pill with ⌘K, the my-team
chip, `ThemeToggle` (icon variant: a menu with Light / Dark / Match Phone), the bell dropdown, the account menu) and the
`MainNav` section bar: every `MAIN_NAV` section and child with its description, menus on hover and keyboard focus, a
2px blue underline under the current section. Each section and child has a stable `key` (`tests/nav.test.ts` pins the
keys, not the labels). Between 768 and 1024 the section labels tighten and drop their chevrons so ten sections fit.

**Score strip.** `ScoreTicker` renders the week as `ScoreTile`s in a `ScoreStrip`
(`src/components/league/score-strip.tsx`, server-safe): a Week tile linking to the scoreboard, the games (yours first,
with the accent ring) and a Schedule tile. A tile is 148×88 (168 wide from `sm`, where records fit): two team lines
with a team-colour tick, the code and a Saira score, then one state line (kickoff, live clock or Final, and the
favourite's chance in green). Live score updates flash the tile; tapping opens the matchup. It shows on every page.

**Toasts** (`AppToaster`): bottom-centre capsules on `bg-raised` with `shadow-pop` and callout text, 8px above the tab
bar (16px above the screen bottom while a sheet is open); an Undo is sonner's `action`.

---

## 4. The presentation system

### 4.1 Page anatomy (top → bottom)

| Layer | What | Kit |
|---|---|---|
| 1. Top bar | glass circle · league name / scroll title · bell + ⋯ (phones); desktop bar + section nav (`md+`) | the shell (§3.3) |
| 2. Large title | 1–4 words, Title Case, plus at most one grey subtitle line | `PageHeader` (`title`, `subtitle`, `shortTitle`, `context`, `actions`) |
| 3. Segmented | sibling views or pages (up to 4 short labels that fit a 360px phone), or a chip row beyond that | `SegmentedLinks` / `SegmentedControl`, `TabLinks` |
| 4. KPI trio (sub-pages) | the 2–4 numbers that answer the page's question | `SummaryStrip` |
| 5. Section bar | a group's title and its summary value ("Proj: **142.6**", "**12** of 16") | `SectionBar` (`value`, `info`, `id`, `toggle`) |
| 6. Rows | flat rows with hairlines | `ListRow`, `RosterRow`, `RankBar`, `MatchupRow`, `ButtonCard` for destinations |
| 7. See All | the way to the full list | `SeeAll`, `MoreLink` ("See All") |

- **One job per page.** The large title names it; everything below answers it. A page that publishes no title keeps the
  league name in the scrolled top bar, so pages without `PageHeader` call `usePublishContext`.
- **Phone above the fold** (390×844 minus the shell): the title, one control row and the first section's rows. Desktop:
  the same column, widened into a main column plus a right rail where the content calls for it (`lg:grid-cols-3`).
- **Boxed content** (an alert, a confirm, a change list, a past result) is the one place for a bordered card.

### 4.2 Disclosure rules

1. **Explanations behind ⓘ.** How a number is made, a legend, a data source, a rule: `InfoButton`, or the `info` prop
   on `Panel`, `SectionBar` and `SectionHeader`. A tap opens a grey tip **in place**, under the nearest
   `[data-info-anchor]` (Panel, PageHeader, SectionHeader and SectionBar headers set it); a second tap or Escape
   closes it.
2. **Truncate secondary lists** to 3–5 rows with "Show N More" (`ShowMore`) or a See All link (`SeeAll`, `MoreLink`).
   Never cut a list without one of these.
3. **Row tap for detail:** a row expands in place (an `aria-expanded` button; details on `bg-sunken`) or links to a
   detail page (`ListRow href`).
4. **Reference material in collapsed rows:** `Collapsible` (`variant="row"`, a 48px header) or a toggling section bar
   (`variant="bar"` / `SectionBar toggle`). Their totals stay on the bar.
5. **Actions in sheets.** A tap that needs a choice opens a `Modal` (the bottom sheet on phones). Stacked sheets show
   "‹ Back" (`backLabel` / `onBack`); browser Back closes the top sheet only.
6. **Duplicated navigation is removed, not hidden.** If the shell already shows it (the score strip shows every game),
   the page does not repeat it.
7. **Status that changes what you can do stays on screen** (injured, locked, IR / taxi, over the cap); only the
   explanation moves behind ⓘ. A dimmed control (`opacity-dim`, `aria-disabled`) says why on tap.

### 4.3 Writing rules and words list (v4)

**Case.**
- **Title Case** for page titles, section bars, section titles, buttons, segments, tabs and sheet titles: capitalise
  the first word and every major word; keep short articles, conjunctions and prepositions lowercase inside a title
  ("a", "an", "the", "and", "or", "of", "to", "in", "on", "at", "for", "vs"): "Week 12 Matchup", "Apply 2 Changes",
  "Back to Standings", "Read the Full Story". Names keep their own spelling.
- **Sentence case** inside sentences, row sub-lines, notes, ⓘ tips and toast messages.
- Written by hand in the copy. CSS `capitalize` is wrong (it turns "of", "to" and "vs" into "Of", "To", "Vs" and
  re-cases names); `uppercase` belongs only to the label face (`text-label`).

**Style.**
- Write what a manager would say. Titles are 1–4 words with no end punctuation: "My Players", "Rule Votes", "About
  These Standings".
- **Labels over sentences:** "Proj: 142.6", not "Projected to score 142.6 points"; "To Play" counts, not prose.
- Status as pills, dots and letters, not prose: the live dot, "Final", status pills, W / L letters, injury letters.
- One sub-line at most; a middle dot ` · ` separates facts. Don't restate the title, the week or a number already in the
  section bar.
- Empty states: a short Title Case title and at most one line ("No Open Offers").
- **Numbers:** a team's game score at the league's `settings.scoring.decimals`, live or final; projections and season
  totals to one decimal; player points with `fmtPoints`; money with `fmtMoney`; odds and chances with `fmtProb` /
  `pctLabel` ("<1%", ">99%"; 0% and 100% only once decided); records `7-4` / `7-4-1`; ranks with `ordinal` ("4th");
  a true minus sign (−) for negative values on screen, while the data keeps ASCII.
- Kickoffs, locks and deadlines in the league time zone (`settings.general.timezone`); a kickoff with no time yet reads
  "Sun · time TBD", never a made-up midnight.

**Words list.**

| Never show | Say |
|---|---|
| "FAB", "FAAB" | **Waiver Budget** as a label; "waiver budget" in a sentence |
| "(you)" after your team | the **YOU** tag |
| "PMR" | To Play (the label TO PLAY) |
| "(F)" after a game | Final |
| ACTIVE PLAYERS / BENCH in caps as a heading | Starters / Bench (Title Case section bars) |
| SUPERFLEX | Superflex (SF only as a slot code) |
| a feed's slot code such as W/R/T | Flex |
| raw IDs, enum values, "N/A" | words: trade states read Completed · Pending · In Review · Rejected · Vetoed · Reversed · Cancelled · Expired · Countered (caps only inside a status pill) |
| cut line, bubble | Playoff line |
| 0% or 100% before it is decided | <1% · >99% |
| "TBD vs TBD" in a bracket | where each side comes from: "4/5 winner", "Semifinal 1 winner" |
| "week 15" in lower case | Week 15 ("Wk 15" only as a narrow-screen short form) |
| "DEF" on a position control, or "DST" on a player | **DST** on controls that pick a position (segmented, Position picker, the pills); **DEF** on the player himself (badge, slot, card band, line 2): the split is deliberate, as in the prototype |
| a spaced hyphen in data prose ("a - b") | an en dash (–) at display time (the one spaced hyphen on screen is the manager prefix of a team name, §4.4) |
| "1 players" (screen-reader text too) | 1 player |
| news-outlet credits ("via …", "Read on …", "Watch on …") | no source names: "Read the Full Story", "Watch the Video" |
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
  name still reads lighter; a bold line needs nothing.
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
  `teamLabel(name, first)` → "Avery - Gridiron Gang", or `useTeamLabel()` (`@/components/ui/manager-names`) in a client
  component. A `TeamName` whose `title` is just the bare team name shows that full label as its tooltip.
- **Not here:** team **abbreviations** (score tiles, the ticker, narrow table cells and three-up KPI cells on phones)
  stay as they are; places where the manager's name already sits beside the team (a manager profile header, a row
  whose sub-line is the manager: the Standings and Power Rankings rows, Teams, Managers) don't repeat it — a list of
  the same teams without that sub-line (the "If the Season Ended Today" rail, the All-Play table, the hub's Playoff
  Race) shows the prefix; text that is not rendered UI (push and email notifications, stored chat system posts, document titles,
  logs, audit summaries) keeps the team name only; `aria-label`s may keep the team name only. Edit fields (a team name
  input) show exactly what is typed.

---

## 5. Pattern catalogue (data → component)

| Kind of data | Component | Example in the app |
|---|---|---|
| A group of rows and its total | `SectionBar title value? info? id? sticky? toggle?` + flat rows; `Panel variant="bar"` when the group needs a body | Starters "Proj: 153.7", Bench, Transactions by day |
| A list of things | `ListGroup title right footer` + `ListRow leading title subtitle value valueSub trailing chevron mine href` (flat on phones, a card from `sm`; 48 / 64 rows) | players, injuries, transactions |
| Destinations, menus, pickers | `ButtonCard title detail? subtitle? icon? href\|onClick checked? danger?` in a `ButtonStack` | "League Rules", a view picker, the ⋯ sheet's rows |
| Shortcuts with a state | `QuickTiles items cols={3\|4\|5}` (a dot when something waits; a dimmed tile explains itself) | a team's Lineup · Trade · Add · News |
| The page's key numbers | `SummaryStrip items={[{label, value, sub?, tone?, href?, title?}]} header?` (the KPI trio on white) | a sub-page's Rank · Record · Odds |
| Key numbers in a row | `KeyChips items={[{label, shortLabel?, value, tone?}]} fit?` | cap Room · Next Season · Ending |
| One number in a grey tile | `StatTile label value sub? tone?` | a summary tile in a grid |
| Label-above-number | `Stat label value sub? tone? size align` / `StatGrid items cols size` | a row expander's details |
| Key / value lines | `StatRow label value sub? tone? strong?` (stacked, `divide-y`) | cap breakdowns, settings summaries |
| Head-to-head | `CompareBar label left right leftText? rightText? decimals? lowerIsBetter?` (+ `CompareHeader`) — split 4px tracks | Yet to play, Bench points |
| Two-sided probability | `WinProbBar left size label?` (green leader share on a grey track) | every matchup |
| One headline percentage | `Ring value size? stroke? color? label` | playoff odds on a detail page |
| Share of a whole | `Meter value max tone? size? caption? valueText?` | cap used vs cap, roster spots |
| Ranking | `RankList` + `RankBar rank leading title sub value max display? valueSub? mine? href?` | power rankings |
| A matchup in a list | `MatchupRow away home status homeWinProb href mine myTeamId decimals logo label note` | a week's scoreboard |
| A game in a strip | `ScoreTile` / `ScoreStrip` | the score strip; the League hub's This Week |
| Change over time | `Sparkline` (in a row), `TrendChart` (detail, client) | weekly scores, odds history |
| Signed change · result | `Delta value decimals? suffix? invert?` · `ResultPill result="W\|L\|T\|W3"` | odds ▲, last-5 form |
| Status | `Badge variant="status" tone` (a dot pill; `statusTone(state)` picks the tone), `GameStatus`, `LiveDot` | trade, waiver and transaction states; Live / Final |
| Position · injury | `PosPill` / `PosBadge` (solid capsule), `InjuryLetter` / `InjuryTag` (red letter) | player rows |
| Scores | `ScoreNumber` (static), `LiveNumber` (client: tweens and flashes) | matchup header, tiles |
| Your own team | `YouTag` (built into `ListRow mine`, `RankBar mine`, `MatchupRow mine`), `.mine`, `.row-mine` | any list of teams |
| Section title over blocks | `SectionHeader title sub? info? action? id?` (18/24 bold) | groups of cards |
| Explanation | `InfoButton title>…`, or `info` on `Panel` / `SectionBar` / `SectionHeader` | standings legend, win probability |
| Collapsed reference | `Collapsible summary meta? defaultOpen? variant="row"\|"bar"` | "About These Standings" |
| Truncated list | `ShowMore initial={3} as="ul"` (client) / `SeeAll href` | Home modules |
| View switch | `SegmentedLinks options active` (URL) / `SegmentedControl options value onChange` (client) | Overall · Divisions · All-Play |
| Sibling pages | `TabLinks tabs active` (≤ 4 labels that fit 360px: segmented; else a scrolling chip row) | Standings · Breakdown · Power |
| Filters | `Chip` / `chipClass` in a `ScrollRow className="-mx-4 gap-2 px-4"` | position filters |
| Search | `SearchField name placeholder` (client, a 36px capsule with 16px text) | a page's player search |
| Empty | `EmptyState` (centred title + line) or `EmptyRow` / `EmptyState variant="row"` (one row inside a list) | "No Open Offers" |
| A note inside a list · a grey message | `Note` · `GreyBox title? icon?` (r28 `bg-sunken`) | a footnote row; "Nothing to do this week" |
| A message that needs attention | `Alert tone="info\|warn\|error\|success"` (a bordered card with a tone glyph, no tint) | deadline warnings |

### 5.1 Code recipes

```tsx
// A section bar with its summary value, then flat rows
<SectionBar title="Starters" value={<BarTotal label="Proj" value="153.7" />} />
<ul>{rows.map((r) => <ListRow key={r.id} href={r.href} leading={<TeamLogo team={r.team} size={32} />} title={r.team.name} subtitle="7-4 · 4th" value="85%" valueSub="odds" mine={r.mine} />)}</ul>

// A block with a title outside and a ring card (boxed content)
<Panel title="Trade Review" info={<p>How a review works…</p>} actions={<MoreLink href="/trades/history" />}>…</Panel>

// The same block as a section bar over a flat list (no card)
<Panel variant="bar" id="results" title="Results">…rows…</Panel>

// Destinations
<ButtonStack label="More">
  <ButtonCard href="/rules" title="League Rules" detail="Scoring, cap, waivers" icon={<Icon name="book" size={20} />} />
  <ButtonCard href="/history" title="History" />
</ButtonStack>

// KPI trio on a sub-page
<SummaryStrip items={[{ label: "Rank", value: "4th", sub: "of 12" }, { label: "Record", value: "7-4" }, { label: "Odds", value: "85%" }]} />

// Status pill
<Badge variant="status" tone={statusTone(trade.status)}>{statusLabel(trade.status)}</Badge>

// Explanation in place
<SectionHeader title="Win Probability" info={<p>How the chance is worked out…</p>} />

// A page with a custom header publishes its title for the scrolled top bar (client component)
usePublishContext({ title: "Week 12 Matchup", shortTitle: "Wk 12", context: <span>98.4 – 87.2</span> });
```

### 5.2 Tables on phones

A table that is the page's main content becomes a list on phones (`md:hidden` list + `hidden md:block` table): at most
4 visible columns (rank · name + sub-line · 1–2 key numbers), plus **one** of: a row expander showing the other columns
as a `StatGrid`, a column switcher (`SegmentedControl` choosing which numbers show), or a link to a detail page.
Secondary wide tables may scroll sideways: an `overflow-x-auto` wrapper, `.tbl`, `.tbl-sticky` on the first column's
`<th>` and every `<td>`, `row-mine` for your row (never a `bg-*` on sticky cells).

`.tbl`: a label-face header (Barlow Semi Condensed 600, 12/16, UPPERCASE, muted) on white over the strong rule
(`border-rule`); 40px body rows with hairlines; outer cells inset 16px (the page gutter); `.num` right-aligned tabular
cells; `.group-row` a grey band; `.tbl-compact` tighter rows; `tr.row-mine` bold.

---

## 6. Canonical layouts: Matchup and Roster

Both are **one white page** on phones: no card around the rows, one hairline between rows, grey section bars for
groups. Kit: `@/components/ui/fantasy` (server-safe) and `MatchupHeader` (`@/components/ui/matchup-header`, client).
The diagrams use invented teams and players.

### 6.1 Matchup (`/scoring/[id]`; compact version on League Home)

```
[ ‹        Week 12 · Semifinals · Live        › ]       WeekBanner: 24px accent bar, r24 top corners, prev / next
 (4)                                       (5)          rank / seed badge on each 48px logo disc
 (AA)     98.4    [VS]    87.2             (BB)         Saira 29 scores, the deep-blue VS square between
  7-4    proj 121.0      proj 109.5         6-5          records under the logos, projections under the scores
              3      TO PLAY      2                     centred label rows (PLAYING while live)
             64%       WIN       36%                    leader green, trailer red; 50/50 grey
[====grey====|=green=][=grey=====|=====]                split 4px win bar: each half fills from the centre
[ Team A     |   Matchup   |     Team B ]               SegmentedControl: a team view shows that lineup as Roster rows
A. Player          15.2   7.75        B. Player         68px side-by-side rows, no slot column (order = slots)
(QB) BUF Q          proj 18.6   16.2      (QB) MIA      PosPill + NFL team + red injury letter
Sun 1:00 PM vs MIA                    Final 26-9 vs PIT  game line; live lines turn red
[ Bench ▾                            Pts: 12.4 · 3.1 ]  SectionBar, tap to open; IR / Taxi the same
```

- Header: `MatchupHeader left right leftWinProb status decided? winLabel? size="lg"|"md" showNames? showProjected? decimals? toPlayWhenFinal?`.
  Each side: `{ team, href, record, badge, badgeTitle, score, projected, yetToPlay, playing, mine, manager? }`. Under
  the logos, each side's name on one line in the §4.4 format ("Avery - Gridiron Gang"), mirrored: left-aligned on the
  left, right-aligned on the right, each spanning its logo and score columns but never the VS column, the team name
  truncating; the record under it on the side's outer edge. On by default (`showNames={false}` leaves them out).
  The Matchup page's segmented control names the teams the same way. Before kickoff
  both scores are ink and the projections carry the meaning; once games start the trailer's score turns grey.
- Header scores use fixed decimals (`decimals`, the league's `settings.scoring.decimals`, default 2), so a pregame
  header reads "0.00" like a live one. Row points use `fmtPoints` (box-score style: 26 · 7.75 · 63.9). The header's
  win split is a whole percent, 1–99 until decided (its two halves add up to 100); odds written as text (the
  scoreboard's "62% to win", its My Odds KPI, the ticker) use `pctLabel` / `wpLabel` ("<1%", ">99%" until decided).
  The Matchup page keeps the header's TO PLAY row on a final week (`toPlayWhenFinal`: "0 TO PLAY 0").
- Rows: `H2HPlayerBlock` left and right with `PointsStack` ×2 (`text-score-row`, `dim` = muted) in a centre button
  that opens the slot's scoring breakdown.
- Once the header scrolls away, the score belongs in the scrolled top bar (publish it with `usePublishContext`). Where a
  compact score bar remains, it shows only while the header is off screen and sits below the phone top bar (§3.3).
- Everything the page showed stays reachable: bench points and "left on bench", commissioner adjustments, the
  multi-week playoff game line, the win-probability chart and big plays.

### 6.2 Roster (My Team `/team`; any team's player list)

```
 (AA)  Team A ▾                                          64px logo disc; the name switches teams
       Owner Name · 7-4 · 4th                            one grey line
[ Lineup ][ Trade ][ Add ][ News ][ More ]               QuickTiles (54px grey tiles, a dot when something waits)
Week 12 ▾                       ( Overview ▾ ) ( Optimize )
[ Starters                              Proj: 153.7 ]    SectionBar with its value
[QB]  (photo)  A. Player  ▤               PROJ   OPRK    SlotPill = the move button; 64px row; news mark
               (QB) BUF Q                 22.9    12th   PosPill + NFL team + injury letter; RosterStat columns
               vs MIA Sun 1:00 PM                        OppLine: opponent bold, green easy / red hard
[ Bench 14/16                           Proj: 79.0 ]
[ Reserves: IR 0/3 · Taxi 0/4 ]   [ Dead Money  $12 ]
```

- `RosterRow slot player href onOpen opp stats news nameExtra trailing highlight dim after` (`onOpen`, client hosts:
  a plain tap on the name or photo opens the player card sheet in place, the name keeps its `href`) with `SlotPill` (36×32, 2px ring
  and code in the position ink; `active` solid blue; `locked` flat grey with a lock glyph), `HeadshotBadge`
  (`variant="cutout"` uses the player's cut-out photo when `player.espnId` exists, else the round photo with the NFL
  badge, else initials), `PosPill`, `InjuryLetter`, `OppLine` and `RosterStat label value tone` columns (48 wide, 56
  from `sm`).
- Stat columns: two on phones, chosen by the view (Overview = PROJ + OPRK before kickoff, PTS + PROJ once games start;
  Season; Contracts); all of them from `lg`, plus the desktop "Move to" select.
- Lineup moves keep every rule (eligible slots, locks, empty-slot rules from `settings.roster`); only the look changes
  in Stage 1.

### 6.3 Position and slot colours (identity data, like team colours)

Values are in §1.5: `text-pos-*` / `ring-pos-*` (theme-aware ink) for slot pills and position text, `bg-posfill-*`
(static) for solid badges with white letters. BN, IR and Taxi slots use the neutral ring (`line`) and a muted code;
FLEX, SF and any other slot code use the FLEX ink. Red is never a position colour (it means live / loss / injury). The
class names are written out in full in the kit's maps so Tailwind's JIT sees them.

---

## 7. Kit API index

Every export and prop that existed in v3 keeps its name and meaning; v4 changed how they look and added the pieces
marked **new**. Import from `@/components/ui/core` (server-safe; it re-exports `./viz` and `InfoButton`),
`@/components/ui/client` (client only), `@/components/ui/fantasy` (server-safe), `@/components/ui/matchup-header`
(client), `@/components/ui/tiles` (client), `@/components/ui/icons` (server-safe) and `@/components/ui/shell-context`
(client). Page-level pieces that later stages build are added to this index when they land (the Roster and Matchup
pieces of Stage 2 are listed under "Roster and Matchup pieces" below; the news block and the playoff line come later);
nothing here names code that does not exist.

### Server-safe — `@/components/ui/core` (and `./viz`)

| Component | Props |
|---|---|
| `Button` / `ButtonLink` / `buttonClass(variant, size, className)` | `variant` primary · secondary · tinted · ghost · plain · danger (success and gold render as primary); `size` xs 28 · sm 32 · md 44 (40 from `sm`) · lg 48 |
| `IconButton` | `label` (required), `variant` ghost · secondary · tinted, `size` sm · md, `href?` (a 44px hit area) |
| `MoreLink` | `href`, `children?` — reads "See All" when the children are empty or "All" |
| `Panel` | `title?`, `subtitle?`, `info?`, `infoTitle?`, `actions?`, `noPad?`, `className?`, `bodyClassName?`, `id?`, **`variant?`** card (title outside, ring card) · bar (a `SectionBar` over a flat body) |
| `PageHeader` | `title`, `subtitle?`, `kicker?`, `actions?`, `className?`, **`shortTitle?`**, **`context?`** (published to the scrolled top bar) |
| `SectionHeader` | `title`, `sub?`, `info?`, `infoTitle?`, `action?`, `as?` h2 · h3, `id?` |
| **`SectionBar`** | `title`, **`value?`**, `right?`, **`info?`**, `infoTitle?`, **`id?`**, **`sticky?`** (default on, phones), **`toggle?`** `{ open, onToggle }`, `as?`, `children?` |
| **`SectionBarToggle`** / `BarTotal` | a toggling bar: `title`, `value?`, `open`, `onToggle`, `id?`, `controls?` / `label`, `value` ("Proj: 153.7") |
| `SectionLabel` | micro-label heading: `children`, `right?`, `as?` |
| `SummaryStrip` | `items: { label, value, sub?, tone?, href?, title? }[]` (2–4), `header?` — the KPI trio |
| **`KeyChips`** | `items: { label, shortLabel?, value, tone? win · loss · warn }[]`, `fit?` (`equal` default: same-width chips · `content`: each chip sized to its text, wrapping instead of truncating — sheets and narrow asides) |
| **`StatTile`** | `label`, `value`, `sub?`, `tone?` |
| `Stat` / `StatGrid` / `StatRow` | as §5 |
| `CompareBar` / `CompareHeader` | as §5 (`leftColor` / `rightColor` default to the win-bar green) |
| `Ring` · `Meter` · `WinProbBar` | `value` 0–1, `size?`, `stroke?`, `color?`, `label?` · `value`, `max`, `tone?`, `size?` sm · md, `caption?`, `valueText?` · `left` 0–1, `size?` xs · sm · md, `label?` (team-colour props are accepted and ignored) |
| `RankBar` / `RankList` | `rank?`, `leading?`, `title`, `sub?`, `value`, `max`, `display?`, `valueSub?`, `mine?`, `href?`, `titleText?` |
| `Sparkline` · `Delta` · `ResultPill` | as §5 |
| `Collapsible` | `summary`, `meta?`, `defaultOpen?`, `bodyClassName?`, **`variant?`** row · bar |
| `MatchupRow` | `away`, `home` (`{ team, score, projected, record?, manager? }`; the names are `TeamName`s), `status`, `homeWinProb?`, `href?`, `mine?`, `myTeamId?`, `decimals?`, `winnerTeamId?`, `label?`, `note?`, `logo?` (the pregame odds line puts the favourite's abbreviation under the percentage when both don't fit the status column; it is never cut) |
| `SeeAll` | `href`, children — the blue footer link of a list |
| `InfoButton` | `title`, children (the tip), `label?`, `size?` |
| **`YouTag`** | the YOU label after your team's name |
| `ListGroup` / `ListRow` | group: `title?`, `right?`, `footer?`, `listClassName?`; row: `href?`, `leading?`, `title`, `subtitle?`, `value?`, `valueSub?`, `valueTone?`, `trailing?`, `chevron?`, `mine?` (YOU tag), `titleText?`, `as?` |
| **`ButtonCard`** / **`ButtonStack`** | `title`, `detail?`, `subtitle?`, `icon?`, `href?` or `onClick?`, `checked?`, `danger?`, `disabled?`, `type?`, `scroll?` / `children`, `label?` |
| **`GreyBox`** · **`Note`** · **`EmptyRow`** | `children`, `title?`, `icon?` · `children`, `as?` div · p · `title`, `sub?`, `icon?`, `action?`, `children?` |
| `EmptyState` | `title`, `children?`, `icon?`, **`variant?`** block · row |
| `Badge` | `tone` neutral · brand · gold · green · red · amber · purple · live · win · loss · warn · accent · faint, **`variant?`** default · status (a dot pill), `title?` |
| **`statusTone(status)`** | a trade / waiver / transaction state → the status pill's tone |
| `PosBadge` · `InjuryTag` · `LiveDot` · `GameStatus` | `pos` · `status` · — · `status`, `label?` |
| `Chip` / `chipClass(active, size, className)` | `href?`, `active?` (blue fill), `count?`, `icon?`, `size?` sm · md, `title?`, `scroll?` |
| `SegmentedLinks` | `options: { key, label, href }[]`, `active`, `full?`, `ariaLabel?`, `scroll?` |
| `TabLinks` | `tabs: { key, label, href }[]`, `active`, `variant?` (accepted; the labels decide: up to 4 that fit a 360px phone are segmented — `segmentedFits` in `@/lib/ui/segmented` — else a chip row) |
| `ScoreNumber` | `value`, `decimals?`, `size?`, `dim?`, `placeholder?` |
| `TeamLogo` | `team` (`TeamLike`), `size?` — a round monogram disc filled by `teamMonogramFill`; an uploaded logo wins (`round` is accepted, every logo is round) |
| **`TeamName`** | `team` (`{ id?, name }`), `manager?` (a first name; `null` = none; default the league map by `team.id`), `wrap?`, `className?`, `title?` — "Avery - Gridiron Gang" (§4.4); one line with the team name truncating, or inline text with `wrap` |
| **`TeamMentions`** | `text`, `teams` (`{ id?, name, manager? }[]`), `className?`, `nameClassName?` — an app-built sentence with every whole-word mention of a listed team shown as an inline `TeamName wrap` (§4.4) |
| `TeamIdentity` · `Avatar` · `NflLogo` · `PlayerLink` | `team`, **`manager?`**, `size?`, `sub?`, `href?`, `mine?`, `reverse?` (the name is a `TeamName`) · `name`, `src?`, `size?` · `abbr`, `size?` · `player`, `showMeta?`, `showHeadshot?`, `size?` |
| `PlayerHeadshot` / `headshotUrl(player)` | `player`, `size?`, **`variant?`** round · cutout, **`nflTeam?`** |
| `StickyActionBar` | `children`, `desktop?`, `label?`, `innerClassName?` — a raised bar above the tab bar |
| `Skeleton` | `className?`, `circle?` — a pulse, no shimmer |
| `Alert` | `tone?` info · warn · error · success, `icon?` (false hides the glyph) |
| `Field` · `Divider` · **`SheetGrabber`** · `menuItemClass` · `menuLabelClass` | form field with `label`, `hint?` · a hairline · the sheet grabber · menu row classes |

### Client — `@/components/ui/client`

| Component | Props |
|---|---|
| `Modal` | `open`, `onClose`, `title?`, **`subtitle?`**, `footer?` (one action fills the width, two share it, three or more stack), `size?` sm · md · lg · xl, **`backLabel?`** / **`onBack?`** — the bottom sheet on phones (grabber, swipe down, scrim tap, Escape and browser Back close it; focus is trapped and returns to the opener, or to the `Dropdown` trigger when a menu row opened it), a dialog from `sm`. An owner that refuses to close (a save in flight) keeps its sheet: Back puts the history marker back |
| **`useSheetHistory`** | registers a custom overlay with the sheet history (Back closes the top sheet) |
| `ThemeToggle` | **`variant?`** icon (desktop: a menu) · segmented (the ⋯ sheet) — Light · Dark · Match Phone |
| `SegmentedControl` | `options: { value, label, title?, disabled?, fit? }[]`, `value`, `onChange`, `full?`, `ariaLabel?` — a 32px track with a sliding white thumb, 44px hit area; `full` = equal segments whose long labels end in an ellipsis (a `fit` option keeps its label's width and the others share the rest: Matchup's [team · Matchup · team]). Arrow keys / Home / End move the selection (roving tabIndex) |
| `ClientTabs` | `tabs: { key, label, content }[]`, `initial?`, `variant?`, `full?` — segmented when `variant="segmented"` or up to 4 labels fit 360px, else a chip row; arrow keys move between tabs |
| **`SearchField`** | `name`, `placeholder`, `defaultValue?`, `onChange?`, `autoFocus?`, `ariaLabel?` |
| `ShowMore` | children, `initial?` 5, `moreLabel?` ("Show N More"), `lessLabel?` ("Show Less"), `as?`, `buttonClassName?` |
| `Dropdown` | `trigger`, children, `align?`, `menuLabel?` |
| `SubmitButton` · `ActionButton` | `variant?`, `size?`, `pendingText?` · `action`, `confirm?`, `successMessage?`, `onDone?`, `disabled?` |
| `Toggle` · `LiveNumber` · `TrendChart` | unchanged APIs (`TrendChart` reads its colours from the theme tokens) |

### Fantasy rows — `@/components/ui/fantasy` (server-safe) and `@/components/ui/matchup-header` (client)

| Component | Props |
|---|---|
| `MatchupHeader` (client) | `left`, `right` (`MatchupHeaderSide`, with **`manager?`**), `leftWinProb`, `status`, `decided?`, `winLabel?`, `size?` lg · md, `showNames?` (default on: the §4.4 names under the logos), `showProjected?`, **`decimals?`** (2; scores always show them) |
| `WeekBanner` | children, **`prevHref?`** / **`nextHref?`**, `prevLabel?`, `nextLabel?` |
| `VsBadge` · `PointsStack` · `H2HPlayerBlock` | `size?` · `points`, `projected`, `align`, `dim?` · `p: H2HPlayer`, `align`, `empty?` |
| `RosterRow` | `slot`, `player` (with `espnId?`), `href?`, **`onOpen?`** (open the player card sheet in place), `opp?`, `stats?`, **`news?`**, `nameExtra?`, `trailing?`, `highlight?`, `dim?`, `after?` |
| `SlotPill` | `slot`, `label?`, `active?`, **`locked?`** |
| `PosPill` · `InjuryLetter` · `OppLine` · `RosterStat` | `pos` · `status` · `opp`, `when`, `difficulty` · `label`, `value`, `tone?`, `title?` |
| `HeadshotBadge` | `player`, `nflTeam?`, `size?`, **`variant?`** round · cutout |
| `fmtPoints(v)` · `slotKey(slot)` | box-score points · a slot's colour key |
| `SectionBar`, `BarTotal`, `SectionBarToggle`, `YouTag` | re-exported from `./viz` |

### Other kit modules (all **new** in v4)

| Module | Exports |
|---|---|
| `@/components/ui/icons` | `Icon name size? filled? title? strokeWidth?` and named glyphs (`Jersey`, `VsBox`, `Magnifier`, `ResearchBars`, `Moves`, `Trophy`, `Bolt`, `NewsMark`, `ChevronRight`, `ChevronDown`, `ChevronLeft`, `Lock`, `Silhouette`, `ChatBubble`, `Bell`, `More`, `Back`, `Close`, …); `IconName` lists every glyph |
| `@/components/ui/tiles` | `QuickTiles items={[{ label, shortLabel?, href?, onClick?, icon, dot?, disabled?, disabledReason? }]} cols={3\|4\|5}` |
| `@/components/ui/manager-names` (client) | `ManagerNamesProvider names` (mounted once in the app shell: teamId → manager first name), `useManagerFirstName(teamId)`, `useTeamLabel()` → `(team) => "Avery - Gridiron Gang"`, `TeamNameView` (what `TeamName` renders; import `TeamName` from core) |
| `@/components/ui/league-mark` (client) | `LeagueMark logoUrl size? shape? squircle · disc fallback? className?` — the commissioner's league logo (Commissioner › League Settings › General), else the blue CTE squircle (`CteMark`); a missing file shows the fallback. `FallbackImg src alt fallback` — an `<img>` that swaps to its fallback when the file is gone |
| `@/components/ui/shell-context` | `ShellProvider` (mounted once in the app shell), `usePublishContext({ title, shortTitle?, context? })`, `useShellTitle()`, `PublishShellContext` (what `PageHeader` renders). Publishing clears on unmount; everything is a no-op without the provider |
| `@/components/ui/sheet-history` | the sheet history contract: `openSheet`, `installSheetHistory`, the pure `sheetHistoryStep` and `carryHistoryKeys` (unit-tested) |
| `@/components/ui/headshot-img` | `HeadshotImg`, `CutoutHeadshot` (cut-out → round photo with an NFL badge → initials) |
| `@/lib/ui/theme` | `resolveTheme(pref, prefersDark)`, `parseThemePref`, `THEME_OPTIONS`, `THEME_STORAGE_KEY` (`cte-theme`), `THEME_COLOR` — the same answer as the inline script in `src/app/layout.tsx` |
| `@/lib/ui/team-color` | `teamMonogramFill(primaryColor)` — darkens a team colour until white text passes 4.5:1 |
| `@/lib/ui/tw-merge` | `twMergeV4` / `cnV4` and the key lists (`TYPE_ROLES`, radii, shadows, layers) behind `cn` |
| `src/components/layout/nav-config.ts` | `MAIN_NAV` (sections and children with stable `key`s), `visibleNav`, `PHONE_TABS`, `tabActive`, `activeTabKey`, `BACK_ROOTS`, `isTabRoot`, `backRootFor`, `normalizePath` |
| `src/components/layout/scroll-title.tsx` | `ScrollTitle` and the shell's back stack (`useShellBack`) |
| `src/components/league/score-strip.tsx` | `ScoreStrip label? games children?`, `ScoreTile` (`href`, `status`, `home` / `away` `{ team, score?, projected?, mine? }`, `homeWinProb?`, `kickoff?`, `label?`, `footer?`, `flash?`), `scoreTileState` |
| `src/components/layout/mobile-tab-bar.tsx` | `MobileTabBar badges?` (`Partial<Record<TabKey, ReactNode>>`) |

### Roster and Matchup pieces (page level, Stage 2)

Not kit: import them to show a team's roster or a matchup the same way everywhere (§6). Their props are a contract.

| Piece | Use |
|---|---|
| `RosterHeader` (`@/components/team/roster-header`, client) | `data`, `teams`, `myTeamId`, `manageOthers`, `variant?` mine · other, `line3?`, `tiles?`, `commishNote?`, `sheets?`, `onManageAnother?` — the team disc, name ▾ (Teams sheet), manager · record · place, cap room · Waiver Budget (or division), the quick tiles and their sheets |
| `LineupEditor` (`@/components/team/lineup-editor`, client) | `data` (`manage` false = read-only rows; `saveMode` auto · batch), `deadCap?`, `weekNav?`, `chrome?` page · rows, `capChips?` — the week row, the lineup alert, Starters / Bench / Reserves / Dead Money and the lock footnote; slot pills open `MoveSheet` / `FillSheet` (`@/components/team/sheets/move-sheet`) |
| `saveMode({ own })` (`@/lib/team/save-mode`) | `auto` on your own team (each move saves, toast Undo) · `batch` in commissioner mode (staged moves, one Save) |
| `lockFootnote` · `lockGroups` · `lockAtFor` (`@/lib/team/week-sheet`) | the lock rule in words and times, from `settings.lineup.lockType` + `lockOffsetMinutes` |
| `lineupAlert` · `lineupMustFix` (`@/lib/team/lineup-alert`) | the one problem the lineup alert card shows, and the Roster tab dot (`RosterTabDot`, fed by `GET /api/team/lineup-status` and `LINEUP_STATUS_EVENTS`) |
| `WeekResultSheet` · `TopPerformers` · `WinProbChart` (`@/components/scoring/*`, client) | the past-week result sheet, the top five starters of a matchup, the win-chance chart with its scrub readout |
| `matchupScoreTitle` · `weekBannerState` · `kickoffTbd` / `kickoffOrTbd` (`@/lib/live/format`) | the Matchup page's top-bar score, the week banner's state, and a kickoff whose time isn't set ("Sun · time TBD", never a made-up 12:00 AM) |

**Global classes** (`globals.css`): `.card`, `.mine`, `.row-mine`, `.eyebrow`, `.numeral`, `.tbl` (+ `.tbl-sticky`,
`.tbl-compact`, `.group-row`, `.num`), `.segmented` / `.segmented-item`, `.chip` / `.chip-key` / `.chip-value`,
`.input` / `.label`, `.skeleton`, `.scrim`, `.raised`, `.bar-top` / `.bar-bottom`, `.tabbar-float`, `.material-bar`,
`.glass-circle`, `.wp-seg`, `.scroll-thin`, `.scroll-fade`, `.kbd`.

A field with a prefix or a unit (the commissioner `NumberInput`: "$", "Week", "wks") is one `.input`-looking box:
`bg-sunken`, `rounded-field`, no border, an inset brand focus ring, the prefix and unit as plain grey `text-callout`.

---

## 8. Do / don't

| Don't | Do (v4) |
|---|---|
| A card around a list of rows | Flat rows on the white page under a grey `SectionBar` |
| A summary strip as the first thing on every page | The large title, then the segmented control; the totals ride on the section bars. A KPI trio only on sub-pages that answer a "how am I doing" question |
| Sentence-case buttons and bars ("Apply changes") | Title Case written by hand ("Apply Changes"), never CSS `capitalize` |
| `font-semibold` for emphasis and `text-[13px]` for meta | Emphasis is 700 (any bold class renders 700); `text-footnote` for meta, `text-callout` for the app's sentences |
| "(you)" after your team, a blue edge on your row | The YOU tag; `.mine` ring on a card; a bold `.row-mine` in a table |
| A grey page with white cards | One white page; grey only fills small things |
| Glass, gradients or blur on content | Frosted material only on the top-bar circles, the scrolled top bar and the tab bar |
| A paragraph explaining a module | An ⓘ tip in place |
| A destination list made of underlined links | `ButtonCard`s in a `ButtonStack` |
| A tinted alert box inside a card | One bordered `Alert` (tone glyph, no tint), never a card in a card |
| A position shown as a grey badge | The solid position capsule (`PosPill` / `PosBadge`) and the slot pill's position ring |
| An injury tag pill | The red injury letter after the NFL team |
| A hard-coded `bottom-16` above the tab bar | `bottom-[calc(var(--tabbar-h)+0.5rem)]` |
| `sticky top-0` on phones | `top-0 max-md:top-[calc(env(safe-area-inset-top,0px)+var(--topbar-h,0px))]`, below the sticky top bar |
| "FAB" anywhere in UI text | Waiver Budget |

---

## 9. Reference screens

Described in words; any screenshot for review comes from the local demo league only.

### 9.1 Home (`/`)
- **Main question:** "How is my week going, and what do I need to do?" Until the League hub replaces it, Home is what
  the League tab opens.
- Its modules (week header and to-do chips, lineup alert, my team, my matchup, standings snapshot, commissioner notes,
  scoreboard, upcoming, my players, chat, transactions, rule votes, recap, power rankings) keep their v3 structure in
  the v4 look. They move into the League hub (and the Roster and Matchup tabs) in Stage 3, each with a per-module
  Try Again card.

### 9.2 Matchup (`/scoring/[id]`)
- **Main question:** "Am I winning, and who is still to play?"
- The canonical Matchup layout (§6.1): week banner → header → [team · Matchup · team] → side-by-side starters →
  Bench / Reserves bars → win-probability chart and big plays. The scrolled top bar carries the score.

### 9.3 Standings (`/standings`)
- **Main question:** "Where do I stand, and will I make the playoffs?"
- Large title → `TabLinks` for its sibling pages (breakdown, power, bracket and odds) → the Overall / Divisions /
  All-Play segmented control → section bars over the ranked rows (rank · logo · team + record line · odds, YOU tag on
  yours, the playoff line between seeds) → collapsed "About These Standings" rows (tiebreakers, playoff format, odds).
  Desktop adds the full table (sticky team column, `row-mine`).

### 9.4 My Team (`/team`)
- **Main question:** "Is my lineup set, and what can I do with my team?"
- The canonical Roster layout (§6.2): team header → quick tiles → week row with the view picker and Optimize →
  Starters / Bench section bars with their projections → reserves and dead money. The team's other numbers and
  sub-pages are one tap away (a sheet or `ButtonCard`s).

### 9.5 A sub-page (for example `/standings/power`)
- Back circle in the top bar → large title + one subtitle line → segmented → a KPI trio when the page answers "how am
  I doing" → section bars over rows → See All. Explanations behind ⓘ.

---

## 10. Page-pass checklist

Work top to bottom; check 360 / 390 / 430 (light and dark) and 1400.

1. Write down the page's one job, its 2–4 key numbers and what is primary, secondary or behind a tap.
2. `PageHeader` with a 1–4 word Title Case title and at most one subtitle line; pages without it publish a title
   with `usePublishContext`.
3. Lists: `SectionBar` (with its value) over flat rows (`ListRow`, `RosterRow`, `RankBar`, `MatchupRow`);
   `Panel variant="bar"` when the group needs a body. Keep any `id` the page had (`#results`, `#league`,
   `#comments`, …).
4. Destinations → `ButtonCard`s; shortcuts → `QuickTiles`; key numbers in a row → `KeyChips`; a KPI trio only on
   sub-pages.
5. Copy: Title Case for titles, bars, buttons, segments, tabs and sheet titles; the words list (§4.3); YOU tag.
6. Type: `text-*` roles only, no `text-[Npx]`; emphasis `font-bold` (700).
7. Colour: tokens only; `text-faint` only for decoration; status pills with `statusTone`.
8. Tables → a list on phones (§5.2); wide secondary tables scroll inside `overflow-x-auto`.
9. Explanations → ⓘ; reference material → `Collapsible`; actions → sheets.
10. Sticky elements stick below the phone top bar; fixed bottom bars sit above the tab bar.
11. Everything still reachable: compare the page with its old version, item by item.

| Find | Replace with |
|---|---|
| `text-[17px]` / `text-[15px] font-semibold` / `text-[14px]` / `text-[13px]` / `text-[11px]` | `text-title-2` / `text-headline` / `text-callout` / `text-footnote` / `text-badge` |
| a card (`.card`, `Panel`) around a list | `SectionBar` + flat rows, or `Panel variant="bar"` |
| `SummaryStrip` as the first block of a tab page | the section bars' values |
| sentence-case button and bar labels | Title Case |
| "(you)", a blue left edge, a blue row tint | `YouTag`, `.mine`, `.row-mine` |
| an underlined tab row | `TabLinks` (segmented when ≤ 4 labels fit, chips otherwise) |
| `bg-white`, `bg-gray-*`, `text-gray-*`, `zinc-*`, `slate-*` | `bg-panel` / `bg-sunken`, `text-ink` / `text-muted` |
| `text-green-600` / `text-red-600` | `text-win` / `text-loss` / `Delta` |
| a tinted message box | `Alert` (bordered, tone glyph) or `GreyBox` |

Done means: no horizontal scroll at 360, nothing important under 12px, every tap target at least 44px, dark mode
checked, nothing hidden behind the top bar or the tab bar, and every piece of information still reachable.

---

## 11. Traps

- **`tailwind.config.ts` stays CommonJS** (`module.exports`). An `export default` config is cached by Node 22's
  `require(esm)` and a running dev server silently keeps the old tokens.
- **Use `cn` from `@/lib/utils` (or the kit's `cnV4`), never a bare `twMerge`.** Plain tailwind-merge reads a type role
  (`text-footnote`) as a text colour and drops it next to `text-muted`; `cn` registers the roles, radii, shadows and
  layers (`@/lib/ui/tw-merge`). Add any new theme key there too.
- **`fill-*` name clash.** Tailwind's `fill-*` is the SVG fill utility, so grey fills have role names (`track`,
  `pressed`, `meter`, …); never name a colour `fill`.
- **`backdropBlur` is off** in `tailwind.config.ts`: blur lives only in `.material-bar`, `.glass-circle` and
  `.tabbar-float`. Don't add glass anywhere else.
- **`font-semibold` renders 700** (`fontWeight.semibold`). The `.tbl` header's 600 is set in plain CSS.
- **A type role carries a weight**: `text-callout` (500) or `text-footnote` (400) on a child resets an inherited bold.
- **`text-faint` fails contrast** (decoration only). Information uses `text-muted`.
- **Title Case is not CSS `capitalize`.** Write it in the copy.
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
- A title that is also a picker ("Team A ▾", "Week 12 ▾") is a `<label class="relative">` holding the heading, a
  chevron and a native `<select class="absolute inset-0 opacity-0">`: the phone's own picker, no custom menu.
- Position and slot colour classes are written out in full in the kit's maps so Tailwind's JIT sees them; don't build
  them from strings.
- Full-page screenshots on a phone viewport stamp the fixed tab bar mid-page; for captures, resize the viewport to the
  page height first.
