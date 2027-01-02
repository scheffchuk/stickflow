import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import type * as React from "react";
import { AppShell } from "@/components/AppShell";
import { FluidRoot } from "@/components/fluid-root";
import appCss from "@/styles/app.css?url";

const THEME_INIT_SCRIPT = `(function(){try{var raw=localStorage.getItem("stickflow_state_v1");var pref="system";if(raw){var p=JSON.parse(raw);if(p&&p.preferences&&(p.preferences.theme==="dark"||p.preferences.theme==="light"||p.preferences.theme==="system")){pref=p.preferences.theme;}}var resolved=pref==="system"?(window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):pref;var r=document.documentElement;r.classList.toggle("dark",resolved==="dark");r.dataset.theme=resolved;r.style.colorScheme=resolved;}catch(e){var r=document.documentElement;var dark=window.matchMedia("(prefers-color-scheme: dark)").matches;r.classList.toggle("dark",dark);r.dataset.theme=dark?"dark":"light";r.style.colorScheme=dark?"dark":"light";}})();`;

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "StickFlow — Drum Kit & Rudiment Practice" },
      {
        name: "description",
        content:
          "Learn drum kit grooves, all 40 PAS rudiments, sight-reading, polyrhythms, and steady internal time with scrolling percussion notation.",
      },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      {
        rel: "preconnect",
        href: "https://fonts.gstatic.com",
        crossOrigin: "anonymous",
      },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;600;700&display=swap",
      },
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "manifest", href: "/manifest.webmanifest" },
    ],
  }),
  component: RootDocument,
});

function RootDocument() {
  return (
    <html
      lang="en"
      className="font-sans antialiased"
      style={{ "--fluid-accent": "light-dark(#009966, #00D492)" } as React.CSSProperties}
      suppressHydrationWarning
    >
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <FluidRoot>
          <AppShell>
            <Outlet />
          </AppShell>
        </FluidRoot>
        <Scripts />
      </body>
    </html>
  );
}
