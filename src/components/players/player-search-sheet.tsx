"use client";
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// PlayerSearchSheet (Stage 4 shared piece, S4-A): "Search Players" (rostered or not) and "Search Free Agents" (this
// week's projection first, with the add / claim lead) — one bottom sheet for Research, Moves and the card. Backed by
// GET /api/players/search (@/lib/players/search searchPlayerSheet); rows are PlayerDataRow (./player-row).
//
// FROZEN PROPS (add optional props only):
//
//   <PlayerSearchSheet
//     open onClose
//     mode={"all" | "fa"}             all: every player, the lead says YOU / the team code / ⊕; fa: free agents and the
//                                    waiver wire, ordered by this week's projection
//     title?                         default "Search Players" / "Search Free Agents"
//     initialQuery? initialPos?      e.g. "DAL", "RB" (a position value from the league's list; "DST" reads as DEF)
//     positions?={{ value, label }[]} the position control (searchPositionOptions(ctx.settings)); omitted = the API's
//     backLabel? onBack?             stacked on another sheet: "‹ Back"
//     onDone?                        after an add / claim from a row (the page also refreshes)
//   />
//
//   <PlayerSearchButton mode variant?="field"|"icon"|"button" label? title? initialPos? positions? className? />
//                                    a trigger that owns the sheet: a grey search field ("Name or NFL team"), a 44px
//                                    magnifier, or a secondary button ("Search Free Agents")
//
// Keyboard: typing searches (200ms debounce), Enter closes the phone keyboard and keeps the search in Recent, ↓ from
// the field moves into the results, ↑ / ↓ move between rows, Escape closes the sheet. Recent searches live in this
// browser only (localStorage, guarded).
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useRef, useState } from "react";
import { Modal, SearchField, SegmentedControl } from "@/components/ui/client";
import { Button, EmptyRow, Skeleton, chipClass } from "@/components/ui/core";
import { BarTotal, SectionBar } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import { positionWord, type PlayerRowData, type PlayerSearchMode } from "@/lib/players/logic";
import { cn } from "@/lib/utils";
import { PlayerDataRow } from "./player-row";

export interface PlayerSearchSheetProps {
  open: boolean;
  onClose: () => void;
  mode: PlayerSearchMode;
  title?: string;
  initialQuery?: string;
  initialPos?: string;
  positions?: { value: string; label: string }[];
  backLabel?: string;
  onBack?: () => void;
  onDone?: () => void;
}

interface SearchResponse {
  rows: PlayerRowData[];
  total: number;
  offset: number;
  limit: number;
  mode: PlayerSearchMode;
  pos: string;
  week: number;
  positions: { value: string; label: string }[];
}

const PAGE = 25;
const RECENT_KEY = "cte.player-search.recent";
const RECENT_MAX = 6;

function readRecent(): string[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

function writeRecent(list: string[]) {
  try {
    if (list.length) window.localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX)));
    else window.localStorage.removeItem(RECENT_KEY);
  } catch {
    // private mode / blocked storage: recent searches just aren't kept
  }
}

const fmtN = (n: number) => n.toLocaleString("en-US");

// The league's position options from the last search answer: a later open (top bar, no `positions` prop) shows the
// control at once instead of a skeleton bar; the next answer still replaces it, so a changed league corrects itself.
let lastPositions: { value: string; label: string }[] | null = null;

export function PlayerSearchSheet({ open, onClose, mode, title, initialQuery = "", initialPos = "ALL", positions: posProp, backLabel, onBack, onDone }: PlayerSearchSheetProps) {
  const fa = mode === "fa";
  const [q, setQ] = useState(initialQuery);
  const [dq, setDq] = useState(initialQuery);
  const [pos, setPos] = useState(() => (initialPos.toUpperCase() === "DST" ? "DEF" : initialPos.toUpperCase()));
  const [positions, setPositions] = useState(posProp ?? lastPositions);
  const [data, setData] = useState<{ rows: PlayerRowData[]; total: number; week: number } | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [more, setMore] = useState(false);
  const [fieldKey, setFieldKey] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const [nonce, setNonce] = useState(0);
  // "soft focus": the field is focused on open without its ring; the ring shows once a key or a tap is used
  const [soft, setSoft] = useState(true);
  const abortRef = useRef<AbortController | null>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => setPositions(posProp ?? lastPositions), [posProp]);
  useEffect(() => {
    if (open) setRecent(readRecent());
  }, [open]);
  // the field takes focus once the sheet is up (Modal focuses the dialog first)
  useEffect(() => {
    if (!open) return;
    setSoft(true);
    const t = setTimeout(() => fieldRef.current?.querySelector("input")?.focus({ preventScroll: true }), 80);
    return () => clearTimeout(t);
  }, [open]);
  // typing settles for 200ms before a search goes out
  useEffect(() => {
    const t = setTimeout(() => setDq(q), q.trim() ? 200 : 0);
    return () => clearTimeout(t);
  }, [q]);

  const browsing = !fa && !dq.trim(); // "Search Players" with nothing typed: the count only

  const fetchPage = useCallback(
    async (offset: number) => {
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      const sp = new URLSearchParams({ mode, pos, q: dq.trim(), limit: String(browsing ? 0 : PAGE), offset: String(offset) });
      const r = await fetch(`/api/players/search?${sp}`, { cache: "no-store", signal: ac.signal });
      const j = (await r.json().catch(() => ({}))) as Partial<SearchResponse> & { error?: string };
      if (!r.ok || !Array.isArray(j.rows)) throw new Error(j.error ?? "Couldn't load players.");
      return j as SearchResponse;
    },
    [mode, pos, dq, browsing],
  );

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setStatus("loading");
    fetchPage(0)
      .then((j) => {
        if (!alive) return;
        setData({ rows: j.rows, total: j.total, week: j.week });
        if (!posProp) {
          lastPositions = j.positions;
          setPositions(j.positions);
        }
        setStatus("ready");
      })
      .catch((e) => {
        if (alive && (e as Error).name !== "AbortError") setStatus("error");
      });
    return () => {
      alive = false;
    };
  }, [open, fetchPage, posProp, nonce]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const loadMore = () => {
    if (!data || more) return;
    setMore(true);
    fetchPage(data.rows.length)
      .then((j) => setData((d) => (d ? { ...d, rows: [...d.rows, ...j.rows.filter((r) => !d.rows.some((x) => x.id === r.id))], total: j.total } : d)))
      .catch((e) => {
        if ((e as Error).name !== "AbortError") setStatus("error");
      })
      .finally(() => setMore(false));
  };

  const remember = (text: string) => {
    const t = text.trim();
    if (t.length < 2) return;
    const next = [t, ...readRecent().filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, RECENT_MAX);
    writeRecent(next);
    setRecent(next);
  };
  const pickRecent = (t: string) => {
    setQ(t);
    setDq(t);
    setFieldKey((k) => k + 1);
  };
  const clearRecent = () => {
    writeRecent([]);
    setRecent([]);
  };

  const rowButtons = () => Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>("[data-row] > button:first-child") ?? []);
  const onFieldKey = (e: React.KeyboardEvent) => {
    setSoft(false);
    if (!(e.target instanceof HTMLInputElement)) return;
    if (e.key === "Enter") {
      e.preventDefault();
      remember(e.target.value);
      e.target.blur();
    } else if (e.key === "ArrowDown") {
      const first = rowButtons()[0];
      if (first) {
        e.preventDefault();
        remember(e.target.value);
        first.focus();
      }
    }
  };
  const onListKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const list = rowButtons();
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    if (e.key === "ArrowDown") list[Math.min(list.length - 1, i + 1)]?.focus();
    else if (i === 0) fieldRef.current?.querySelector("input")?.focus();
    else list[i - 1]?.focus();
  };

  const onAcquired = () => {
    setNonce((n) => n + 1);
    onDone?.();
  };

  const sheetTitle = title ?? (fa ? "Search Free Agents" : "Search Players");
  const subtitle = fa ? (data ? `By Week ${data.week} projection` : "By this week's projection") : "Rostered or not";
  const label = fa ? "Free Agents" : "Players";
  const typed = dq.trim();
  const who = pos === "ALL" ? "Nobody" : `No ${positionWord(pos)}`;
  const rows = data?.rows ?? [];
  const shown = rows.length;
  const total = data?.total ?? 0;
  const left = total - shown;

  let body: React.ReactNode;
  if (status === "error")
    body = (
      <EmptyRow
        icon={<Icon name="warn" size={20} />}
        title="Couldn't Load Players"
        sub="Check your connection and try again."
        action={
          <Button variant="secondary" size="sm" onClick={() => setNonce((n) => n + 1)}>
            Try Again
          </Button>
        }
      />
    );
  else if (browsing)
    body = (
      <EmptyRow
        icon={<Icon name="magnifier" size={20} />}
        title="Find Any Player"
        sub={`Search ${status === "ready" && data ? `${fmtN(data.total)} players` : "players"} by name, or type a team code like DAL.`}
      />
    );
  else if (status === "loading" && !data) body = <RowsSkeleton />;
  else if (!shown)
    body = (
      <EmptyRow
        icon={<Icon name="magnifier" size={20} />}
        title={fa ? "No Free Agents Found" : "No Players Found"}
        sub={`${who} ${fa ? "in free agency " : ""}matches${typed ? ` “${typed}”` : ""}.`}
      />
    );
  else
    body = (
      <SectionBar
        sticky={false}
        as="h3"
        title={label}
        value={
          left > 0 ? (
            <span>
              <b className="numeral font-bold text-ink">{fmtN(shown)}</b> <span className="font-label text-label uppercase">of {fmtN(total)}</span>
            </span>
          ) : (
            <BarTotal label={label} value={fmtN(total)} />
          )
        }
      >
        <div
          ref={listRef}
          onKeyDown={onListKey}
          onPointerDownCapture={() => remember(q)}
          aria-busy={status === "loading"}
          className={cn("mt-1 transition-opacity", status === "loading" && "opacity-60")}
        >
          {rows.map((r) => (
            <PlayerDataRow key={r.id} row={r} lead="acquire" bleed className="sm:-mx-5 sm:px-5" rowKey={`${fa ? "fa" : "sr"}-${r.id}`} onDone={onAcquired} />
          ))}
        </div>
        {left > 0 && (
          <Button variant="secondary" className="mt-3 w-full" disabled={more} onClick={loadMore}>
            {more ? "Loading…" : `Show ${Math.min(PAGE, left)} More`}
          </Button>
        )}
      </SectionBar>
    );

  return (
    <Modal open={open} onClose={onClose} title={sheetTitle} subtitle={subtitle} backLabel={backLabel} onBack={onBack}>
      <div ref={fieldRef} onKeyDown={onFieldKey} onPointerDown={() => setSoft(false)}>
        <SearchField
          key={fieldKey}
          name="player-search"
          placeholder="Name or NFL team"
          ariaLabel={fa ? "Search free agents" : "Search players"}
          defaultValue={q}
          onChange={setQ}
          className={cn("h-11", soft && "focus-within:shadow-none")}
        />
      </div>
      <div className="mt-3">
        {positions ? (
          <SegmentedControl options={positions} value={positions.some((p) => p.value === pos) ? pos : "ALL"} onChange={setPos} full ariaLabel="Position" />
        ) : (
          <Skeleton className="h-8 w-full rounded-full" />
        )}
      </div>
      {!q.trim() && recent.length > 0 && (
        <div className="mt-3 flex min-w-0 items-center gap-2">
          <span className="shrink-0 font-label text-label uppercase text-muted">Recent</span>
          <div className="scroll-thin -my-1 flex min-w-0 flex-1 gap-2 overflow-x-auto py-1">
            {recent.map((t) => (
              <button key={t} type="button" onClick={() => pickRecent(t)} className={chipClass(false, "sm")}>
                {t}
              </button>
            ))}
          </div>
          <button type="button" onClick={clearRecent} className="relative shrink-0 text-footnote text-brand-600 after:absolute after:-inset-3 after:content-[''] dark:text-brand-400">
            Clear
          </button>
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {status === "ready" && !browsing ? (shown ? `${fmtN(total)} ${total === 1 ? "match" : "matches"}` : "No matches") : ""}
      </p>
      <div className="mt-4">{body}</div>
    </Modal>
  );
}

function RowsSkeleton() {
  return (
    <div aria-hidden className="mt-1">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex min-h-16 items-center gap-2 border-b border-line py-1.5 last:border-b-0">
          <Skeleton className="h-6 w-9 rounded-full" />
          <Skeleton className="h-[46px] w-14 rounded-md" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-2.5 w-14" />
            <Skeleton className="h-2.5 w-28" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** A trigger that owns a PlayerSearchSheet: a grey search field, a 44px magnifier, or a secondary button. */
export function PlayerSearchButton({
  mode,
  variant = "field",
  label,
  title,
  initialPos,
  positions,
  className,
  onDone,
}: {
  mode: PlayerSearchMode;
  variant?: "field" | "icon" | "button";
  label?: string;
  title?: string;
  initialPos?: string;
  positions?: { value: string; label: string }[];
  className?: string;
  onDone?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const text = label ?? (mode === "fa" ? "Search Free Agents" : "Search Players");
  // stable hooks for page tests: [data-player-search] (every player) / [data-search-fa] (free agents)
  const hook = mode === "fa" ? { "data-search-fa": "" } : { "data-player-search": "" };
  return (
    <>
      {variant === "icon" ? (
        <button
          type="button"
          {...hook}
          aria-label={text}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink transition-colors duration-press active:bg-pressed-fill active:duration-0", className)}
        >
          <Icon name="magnifier" size={20} />
        </button>
      ) : variant === "button" ? (
        <Button variant="secondary" {...hook} aria-haspopup="dialog" onClick={() => setOpen(true)} className={className}>
          <Icon name="magnifier" size={16} /> {text}
        </Button>
      ) : (
        <button
          type="button"
          {...hook}
          aria-haspopup="dialog"
          aria-label={text}
          onClick={() => setOpen(true)}
          className={cn(
            "flex h-9 w-full min-w-0 items-center gap-2 rounded-full bg-sunken pl-3 pr-2 text-left text-muted transition-colors duration-press active:bg-pressed-fill active:duration-0",
            className,
          )}
        >
          <Icon name="magnifier" size={16} />
          <span className="truncate text-body">Name or NFL team</span>
        </button>
      )}
      {open && <PlayerSearchSheet open onClose={() => setOpen(false)} mode={mode} title={title} initialPos={initialPos} positions={positions} onDone={onDone} />}
    </>
  );
}
