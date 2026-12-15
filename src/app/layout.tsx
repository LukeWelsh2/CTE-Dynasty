import type { Metadata, Viewport } from "next";
import { AppToaster } from "@/components/ui/toaster";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "CTE Dynasty", template: "%s · CTE Dynasty" },
  description: "CTE Dynasty — dynasty salary-cap fantasy football league",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "CTE Dynasty", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  // The browser UI continues the page: white in light (the default theme), the near-black page in dark. The theme is a
  // saved choice, not the OS setting, so `themeScript` below puts the chosen theme's colour first in <head> (the first
  // matching theme-color meta wins); these two only apply until it runs.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b0c" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Applies the saved theme before first paint (no flash). localStorage 'cte-theme': 'dark' → dark; 'system' → follow
// the OS (prefers-color-scheme), live; 'light' or nothing → light (the default). Must give the same answer as
// resolveTheme() in src/lib/ui/theme.ts. It also writes the theme's browser-UI colour into its own
// <meta id="cte-theme-color"> at the top of <head>; the theme control updates that meta when the choice changes.
const themeScript = `(function(){try{var d=document,h=d.documentElement,q=window.matchMedia?matchMedia('(prefers-color-scheme: dark)'):null;var a=function(){var t=null;try{t=localStorage.getItem('cte-theme')}catch(e){}var k=t==='dark'||(t==='system'&&!!q&&q.matches);h.classList.toggle('dark',k);var m=d.getElementById('cte-theme-color');if(!m){m=d.createElement('meta');m.id='cte-theme-color';m.name='theme-color';d.head.insertBefore(m,d.head.firstChild)}m.content=k?'#0b0b0c':'#ffffff'};a();if(q){var f=function(){var t=null;try{t=localStorage.getItem('cte-theme')}catch(e){}if(t==='system')a()};q.addEventListener?q.addEventListener('change',f):q.addListener&&q.addListener(f)}}catch(e){}})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {/* the self-hosted faces above the fold (globals.css) are preloaded so phones never flash the fallback: Figtree
            for text, Saira 800 for scores and crests, and the Barlow voice — 700 (heads), 700 italic (page names) and
            600 (tabs, tiles, chips, kickers and figures) */}
        <link rel="preload" href="/fonts/figtree-latin-wght.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/saira-extra-condensed-latin-800.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/barlow-semi-condensed-latin-700.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/barlow-semi-condensed-latin-700-italic.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/barlow-semi-condensed-latin-600.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body className="min-h-screen bg-surface font-sans text-ink">
        {children}
        <AppToaster />
      </body>
    </html>
  );
}
