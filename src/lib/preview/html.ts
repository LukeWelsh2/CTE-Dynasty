// New-design preview (/preview): pure helpers for serving the prototype bundle in preview/ (see preview/README.md).
// The bundle's index.html is an artifact fragment (a <title>, meta / font links, then the page: no html/head/body),
// so it is wrapped in a minimal document. A <base href="/preview/"> makes its relative fetch('data.json') calls
// load /preview/data.json even though the page itself is served at /preview.

export const PREVIEW_BASE = "/preview/";

/** Bundle data files served at /preview/<name>: lowercase .json names only (no paths, no dot-files). */
export function isPreviewDataFile(name: string): boolean {
  return /^[a-z0-9][a-z0-9_-]{0,63}\.json$/.test(name);
}

const escapeAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/**
 * Wrap the bundle's index.html in a document: doctype, charset, viewport, <base>, noindex. The leading run of
 * head-type tags (<title>, <meta>, <link>) moves into <head>; everything else becomes the body, unchanged. A file
 * that is already a full document only gets the <base> (and a viewport if it has none).
 */
export function wrapPreviewHtml(src: string, base = PREVIEW_BASE): string {
  const baseTag = `<base href="${escapeAttr(base)}">`;
  const viewport = '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">';
  const text = src.replace(/^﻿/, "");
  if (/^\s*(<!doctype\b|<html\b)/i.test(text)) {
    const extra = `${/<meta\s[^>]*name=["']?viewport["']?/i.test(text) ? "" : viewport}${baseTag}`;
    if (/<head\b[^>]*>/i.test(text)) return text.replace(/<head\b[^>]*>/i, (m) => `${m}${extra}`);
    return text.replace(/<html\b[^>]*>/i, (m) => `${m}<head>${extra}</head>`);
  }
  const lead = /^(?:\s*(?:<title\b[^>]*>[\s\S]*?<\/title>|<meta\b[^>]*>|<link\b[^>]*>))*/i.exec(text)?.[0] ?? "";
  const head = lead.trim();
  const body = text.slice(lead.length).replace(/^\s*\n/, "");
  const hasViewport = /<meta\s[^>]*name=["']?viewport["']?/i.test(head);
  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    hasViewport ? "" : viewport,
    baseTag,
    '<meta name="robots" content="noindex">',
    head,
    "</head>",
    "<body>",
    body,
    "</body>",
    "</html>",
    "",
  ]
    .filter((l) => l !== "")
    .join("\n");
}

/** Weak ETag from a file's size + modified time (the bundle is replaced by copying files in). */
export function previewEtag(size: number, mtimeMs: number): string {
  return `W/"${size.toString(36)}-${Math.floor(mtimeMs).toString(36)}"`;
}

/** True when the request's If-None-Match already names this ETag (→ 304). */
export function etagMatches(ifNoneMatch: string | null, etag: string): boolean {
  if (!ifNoneMatch) return false;
  return ifNoneMatch
    .split(",")
    .map((t) => t.trim())
    .some((t) => t === "*" || t === etag || t.replace(/^W\//, "") === etag.replace(/^W\//, ""));
}
