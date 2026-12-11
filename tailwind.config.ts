import type { Config } from "tailwindcss";

// Design tokens: see docs/DESIGN.md (v4: one white page, grey fills, one blue). Surface, text and semantic colors,
// materials, shadows and the tab-bar footprint are CSS variables (src/app/globals.css), so light and dark themes share
// the same class names. Token names are the v3 names (re-valued); v4 adds the ones v3 lacked.
//
// CommonJS on purpose (`module.exports`, types via `satisfies`): Node 22 loads an ESM-syntax .ts config through
// require(esm), whose cache Tailwind cannot clear, so a running `next dev` would never pick up edits to this file.

/** CSS-variable colour (an "R G B" triplet in globals.css), so `/opacity` modifiers keep working. */
const v = (name: string) => `rgb(var(--c-${name}) / <alpha-value>)`;

// The v4 faces, self-hosted in public/fonts (SIL OFL 1.1; @font-face in globals.css).
const figtree = ["Figtree", "-apple-system", "BlinkMacSystemFont", '"Segoe UI"', "Roboto", "Arial", "sans-serif"];
const saira = ['"Saira Extra Condensed"', '"Arial Narrow"', "sans-serif"];

const config = {
  content: ["./src/**/*.{ts,tsx}"],
  darkMode: "class",
  // Frosted glass exists on three surfaces only (top-bar circles, the scrolled top bar, the tab bar). Their blur
  // lives in the globals.css classes `.glass-circle`, `.material-bar` and `.tabbar-float`, so the utilities stay off.
  corePlugins: { backdropBlur: false },
  theme: {
    extend: {
      colors: {
        // CSS-variable driven (light + dark themes in globals.css)
        surface: v("surface"), // the page (white)
        panel: v("panel"), // = the page in v4: a card is drawn by its ring, not a fill
        raised: v("raised"), // sheets, menus, popovers, toasts
        sunken: v("sunken"), // the one fill grey: section bars, tiles, chips, tips, fields, skeletons
        track: v("track"), // segmented track, the tab bar's selected capsule, a sheet's close circle
        pressed: {
          DEFAULT: v("pressed"), // white rows / cards / tiles while pressed (`active:bg-pressed`)
          fill: v("pressed-fill"), // grey fills, outlined pills and glass while pressed
          track: v("pressed-track"), // an unselected segment while pressed
        },
        meter: v("meter"), // progress and win-bar tracks
        pill: v("pill"), // secondary / destructive capsule buttons
        line: v("line"), // hairlines, rings, dividers
        rule: v("rule"), // the strong rule under a table header
        ink: v("ink"),
        muted: v("muted"),
        faint: v("faint"), // chevrons and decoration only, never information
        article: v("article"), // news and recap paragraphs
        chrome: v("chrome"),
        // THE interactive blue (static in both themes; dark-mode blue text is `dark:text-brand-400`)
        brand: {
          50: "#eff5ff",
          100: "#dbe8fe",
          200: "#bed6fd",
          300: "#8fb8fb",
          400: "#5b9bf7", // dark-mode links / selected text
          500: "#2a78ee",
          600: "#0866d6", // v4 accent: links, primary buttons, selected tab / segment, toggles, focus ring
          700: "#0050be", // pressed blue fill
          800: "#0c3d87",
          900: "#0f3369",
          950: "#0b2045",
          deep: "#0a4dae", // the VS square and other deep-blue fills
        },
        // Gold: trophy glyphs only. `text-gold` is the theme-aware graphic; the static scale stays for trophy moments.
        gold: {
          DEFAULT: v("gold"),
          50: "#fffaeb",
          100: "#fff1c7",
          200: "#ffe48f",
          300: "#ffd666",
          400: "#ffc633",
          500: "#f5b301",
          600: "#cc9200",
          700: "#8f6700",
          800: "#6e4f00",
          900: "#4a3500",
        },
        // semantic (theme-aware)
        live: v("live"),
        win: v("win"),
        loss: v("loss"),
        warn: v("warn"),
        "live-dot": v("live-dot"), // the 6px live dot only
        "win-bar": v("win-bar"), // the leader's share of the split win bar
        "win-trail": v("win-trail"), // the other share
        news: v("news"), // the news dot only
        // static fills with white text (both themes)
        "live-fill": "#cc2b1d", // count badges, the lineup dot, an injury letter on a fill
        // Position ink (slot-pill code + ring, position text), theme-aware
        pos: {
          qb: v("pos-qb"),
          rb: v("pos-rb"),
          wr: v("pos-wr"),
          te: v("pos-te"),
          k: v("pos-k"),
          def: v("pos-def"),
          flex: v("pos-flex"),
        },
        // Position fill (solid badges with white 10px letters), static in both themes
        posfill: {
          qb: "#c43360",
          rb: "#34776b",
          wr: "#306ead",
          te: "#822da4",
          k: "#73564a",
          def: "#c33c1f",
          flex: "#656667",
        },
      },
      fontFamily: {
        sans: figtree,
        display: figtree, // legacy name: Figtree too
        label: ['"Barlow Semi Condensed"', '"Arial Narrow"', "sans-serif"], // small UPPERCASE labels, table headers
        score: saira, // scores, row points, slot codes
        num: saira, // alias of `score`
        mono: ["ui-monospace", '"SF Mono"', "SFMono-Regular", "Menlo", "monospace"],
      },
      // v4 type roles (docs/DESIGN.md §2.1). Each carries size / line height / weight (and tracking); a role in the
      // label or numeral face also needs `font-label` / `font-score`. A `font-*` weight class after it still wins.
      fontSize: {
        "large-title": ["1.75rem", { lineHeight: "2rem", fontWeight: "700" }], // 28/32
        "title-2": ["1.125rem", { lineHeight: "1.5rem", fontWeight: "700" }], // 18/24
        "headline-lg": ["1rem", { lineHeight: "1.375rem", fontWeight: "700" }], // 16/22
        headline: ["0.875rem", { lineHeight: "1.125rem", fontWeight: "700" }], // 14/18
        body: ["1rem", { lineHeight: "1.5rem", letterSpacing: "-0.01em", fontWeight: "400" }], // 16/24
        callout: ["0.875rem", { lineHeight: "1.25rem", fontWeight: "500" }], // 14/20
        subhead: ["0.875rem", { lineHeight: "1.125rem", fontWeight: "400" }], // 14/18
        button: ["1rem", { lineHeight: "1.375rem", fontWeight: "500" }], // 16/22
        post: ["0.875rem", { lineHeight: "1.25rem", fontWeight: "400" }], // 14/20, user-written posts
        tile: ["0.8125rem", { lineHeight: "1rem", fontWeight: "500" }], // 13/16
        footnote: ["0.75rem", { lineHeight: "1rem", fontWeight: "400" }], // 12/16
        label: ["0.75rem", { lineHeight: "1rem", fontWeight: "500" }], // 12/16 + font-label uppercase
        sbar: ["0.75rem", { lineHeight: "1rem", fontWeight: "700" }], // 12/16 section bar, Title Case
        badge: ["0.625rem", { lineHeight: "0.8125rem", fontWeight: "500" }], // 10/13
        tab: ["0.75rem", { lineHeight: "0.875rem", fontWeight: "500" }], // 12/14
        count: ["0.75rem", { lineHeight: "1.125rem", fontWeight: "700" }], // 12/18
        score: ["1.8125rem", { lineHeight: "2rem", fontWeight: "800" }], // 29/32 + font-score
        "score-row": ["1.25rem", { lineHeight: "1.375rem", fontWeight: "800" }], // 20/22 + font-score
        slot: ["0.90625rem", { lineHeight: "1", fontWeight: "700" }], // 14.5/1 + font-score uppercase
        // relative: the manager's first name before a team name (<TeamName>, docs/DESIGN.md §4.4) — 0.8 of the team
        // name's size (never under 12px), regular weight, the line height and colour inherited from the name
        manager: ["max(0.8em, 0.75rem)", { fontWeight: "400" }],
      },
      // v4: no semibold step. Every existing `font-semibold` renders at the v4 emphasis weight.
      fontWeight: {
        semibold: "700",
      },
      borderRadius: {
        "2xs": "2px", // win-bar ends, ticks
        sm: "4px",
        DEFAULT: "6px",
        chip: "6px", // grey key / cap chips
        md: "8px", // section bar, slot pill, VS square
        control: "8px",
        lg: "10px",
        bcard: "12px", // button cards, tips
        field: "12px", // inputs
        xl: "14px",
        tile: "14px", // quick tiles
        "2xl": "16px",
        card: "16px", // bordered cards
        "3xl": "24px",
        banner: "24px", // the week banner's top corners
        box: "28px", // news box, grey message box
        sheet: "37px", // bottom-sheet top corners
      },
      boxShadow: {
        // values live in globals.css so dark mode can swap them
        panel: "var(--shadow-panel)", // 1px inset ring of --c-line
        card: "var(--shadow-card)", // 1px inset ring of --c-line (bordered cards, no drop shadow)
        you: "var(--shadow-you)", // 1.5px inset accent ring (your card / tile)
        bcard: "var(--shadow-bcard)", // button cards: inset ring + a soft 1-3px shadow
        raised: "var(--shadow-raised)", // menus, popovers, sheets
        pop: "var(--shadow-pop)", // toasts, popovers
        cbtn: "var(--shadow-cbtn)", // glass circles and the pill group
        float: "var(--shadow-float)", // the floating tab bar
        btn: "var(--shadow-btn)", // none in v4 (kept as a name)
        "bar-top": "var(--shadow-bar-top)",
        "bar-bottom": "var(--shadow-bar-bottom)",
        // no glows — kept as names only (flat hairline rings) so older markup still compiles
        "glow-live": "0 0 0 1px rgb(204 43 29 / 0.25)",
        "glow-gold": "0 0 0 1px rgb(245 179 1 / 0.35)",
      },
      spacing: {
        tabbar: "var(--tabbar-h)",
        // v4 row heights (`h-row`, `min-h-row-2`, …)
        row: "48px", // one-line row
        "row-2": "64px", // two-line row
        "row-player": "64px", // roster / player row
        "row-matchup": "68px", // matchup row
        "row-table": "40px", // table row
      },
      opacity: {
        dim: "0.38", // dimmed controls (with aria-disabled and a reason on tap)
      },
      zIndex: {
        // v4 layers, lowest to highest. Page content uses plain z-10…z-30 (sticky table cells, popovers) and z-40 for
        // fixed bottom bars, so the phone top bar sits above all of it; sheets (and their scrim) above the bars.
        // The full-screen search overlay is z-[120]; sonner toasts keep their own (higher) z-index.
        sticky: "10", // sticky section bars
        topbar: "40", // the sticky phone top bar
        tabbar: "45", // the floating phone tab bar
        scrim: "100", // a sheet's scrim (the Modal's backdrop is the sheet layer)
        sheet: "100", // Modal sheets and dialogs
        toast: "110", // named for completeness: sonner sets its own z-index
      },
      transitionDuration: {
        press: "90ms",
        quick: "180ms",
        base: "260ms",
        sheet: "420ms",
      },
      transitionTimingFunction: {
        "out-expo": "cubic-bezier(0.22, 1, 0.36, 1)",
        spring: "cubic-bezier(0.34, 1.56, 0.64, 1)",
        standard: "cubic-bezier(0.25, 0.1, 0.25, 1)",
        sheet: "cubic-bezier(0.32, 0.72, 0, 1)",
      },
      keyframes: {
        flash: { "0%": { backgroundColor: "rgb(8 102 214 / 0.12)" }, "100%": { backgroundColor: "transparent" } },
        pulseDot: { "0%,100%": { opacity: "1" }, "50%": { opacity: "0.35" } },
        scorePop: { "0%": { transform: "scale(1)" }, "30%": { transform: "scale(1.06)" }, "100%": { transform: "scale(1)" } },
        fadeIn: { from: { opacity: "0" }, to: { opacity: "1" } },
        rise: { from: { opacity: "0", transform: "translateY(6px)" }, to: { opacity: "1", transform: "none" } },
      },
      animation: {
        flash: "flash 1.4s cubic-bezier(0.22, 1, 0.36, 1)",
        pulseDot: "pulseDot 1.4s ease-in-out infinite",
        "score-pop": "scorePop 0.5s cubic-bezier(0.34, 1.56, 0.64, 1)",
        "fade-in": "fadeIn 0.2s ease-out",
        rise: "rise 0.3s cubic-bezier(0.22, 1, 0.36, 1) both",
      },
    },
  },
  plugins: [],
} satisfies Config;

module.exports = config;
