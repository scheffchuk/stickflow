import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import appCss from "@/styles/app.css?url";

const THEME_INIT_SCRIPT = `(function(){try{var raw=localStorage.getItem("stickflow_state_v1");var t="light";if(raw){var p=JSON.parse(raw);if(p&&p.preferences&&(p.preferences.theme==="dark"||p.preferences.theme==="light")){t=p.preferences.theme;}}document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme="light";}})();`;

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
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
        href: "https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;600;700&family=Nunito:wght@500;600;700;800;900&display=swap",
      },
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.webmanifest" },
    ],
  }),
  component: RootDocument,
});

function RootDocument() {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <AppShell>
          <Outlet />
        </AppShell>
        <Scripts />
      </body>
    </html>
  );
}
