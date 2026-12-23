import { useEffect } from "react";
import { IS_WEB } from "../config/host";
import { setHostViewport } from "../lib/hostViewport";

// When embedded in the FreightCompare parent app's iframe, this app has no
// idea the host is in dark mode — it's a separate document/origin, so the
// host's `dark` class on its own <html> never reaches in here. Real bug
// (reported live, 2026-09-19): switching to Transporter Login while the
// host app was in night mode showed a fully light-mode form (and an equally
// light-mode "Loading transporter login…" screen on the host side, fixed
// separately in TransporterFrameContext.tsx).
//
// Mirrors useReportIframeHeight's handshake shape: announce readiness to the
// parent immediately (parent may have already applied its theme before this
// iframe finished loading, so we can't just wait passively for a change
// event — we ask), then listen for `fc_theme` messages for live toggles.
export function useEmbeddedTheme() {
  useEffect(() => {
    // The transporter side of the app is yellow end to end. The website keeps its accent picker (below).
    if (!IS_WEB) { document.documentElement.setAttribute('data-accent', 'yellow'); document.documentElement.setAttribute('data-host', 'app'); }
    if (window.parent === window) return; // standalone (not embedded) — nothing to sync to

    const applyTheme = (theme: string) => {
      document.documentElement.classList.toggle('dark', theme === 'dark');
      // Full-coverage dark theme (index.css). Was website-only until 2026-11-18; in the app the per-page dark:
      // styles alone left the page background white, so dark-mode text (e.g. the dashboard's
      // "Welcome back" heading) was white on white. Explicit dark: utilities still win over it.
      document.documentElement.classList.toggle('web-dark', theme === 'dark');
    };

    // Host's accent picker (blue/purple/black/yellow) — website only, like web-dark; recolours via index.css.
    const applyAccent = (accent: unknown) => {
      if (IS_WEB && typeof accent === 'string') document.documentElement.setAttribute('data-accent', accent);
    };

    const handler = (event: MessageEvent) => {
      if (event.data?.type === 'fc_viewport' && typeof event.data.height === 'number') setHostViewport(event.data.height);
      if (event.data?.type === 'fc_theme' && typeof event.data.theme === 'string') {
        // Fleet's dark mode is warm, not navy (postcss-fleet-dark.js).
        if (!IS_WEB && event.data.app === 'fleet') document.documentElement.setAttribute('data-app', 'fleet');
        applyTheme(event.data.theme);
        applyAccent(event.data.accent);
      }
    };
    window.addEventListener('message', handler);
    window.parent.postMessage({ type: 'transporter_iframe_ready' }, '*');

    return () => window.removeEventListener('message', handler);
  }, []);
}
