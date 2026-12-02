# New design preview (`/preview`)

Signed-in members can open the new-design prototype at **`/preview`** (account menu or phone menu → **New design
preview**). The app serves the prototype bundle from this folder. Until the files are here, `/preview` shows
"Preview not installed yet".

## Install a bundle

Copy the five bundle files into this folder (same names, no subfolders):

| File | What it is |
|---|---|
| `index.html` | the prototype page (artifact format: a `<title>` line and meta tags, then the page; no `<html>`/`<head>`/`<body>`) |
| `data.json` | league data |
| `player-detail.json` | player card data |
| `player-headshots.json` | headshot data |
| `playoffs.json` | bracket data |

A later bundle may add `research.json`. Any lowercase `*.json` file in this folder is served at `/preview/<file>`.

```bash
cp /path/to/bundle/{index.html,data.json,player-detail.json,player-headshots.json,playoffs.json} preview/
```

Reload `/preview`. Nothing needs a restart: files are read on each request, and browsers revalidate their private copy
(ETag), so a new bundle shows up on the next load.

## How it is served

- `/preview` returns `index.html` wrapped in a minimal document (doctype, charset, viewport, `<base href="/preview/">`,
  `noindex`). The `<base>` makes the prototype's relative `fetch('data.json')` calls load `/preview/data.json`.
- `/preview/<name>.json` returns the data files as `application/json` with `Cache-Control: private, no-cache`.
- Signed out: `/preview` redirects to `/login?next=/preview`, and the JSON files return 401.
- Who can see it: members of a league that was imported (the real league), never a demo account (`@ctedynasty.local`,
  public password). Anyone else gets "Preview not available" and the JSON files return 403
  (`src/lib/preview/access.ts`). Even so, keep real names out of a bundle unless publishing it is approved.
- Code: `src/app/preview/` (routes), `src/lib/preview/` (wrapper + file access).

## Deploys

The bundle files are **not committed**: the repo is public and the prototype has not been approved for publishing,
so `preview/index.html` and `preview/*.json` are in `.gitignore`. A deploy built from the repo therefore shows "not
installed". To show the preview on a hosted site, either commit the files once publishing is approved (remove the
two `.gitignore` lines), or set `PREVIEW_DIR` to a folder on a mounted volume that holds the five files.
