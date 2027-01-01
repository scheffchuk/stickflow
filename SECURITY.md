# StickFlow Security Model

## Trust Boundaries

1. **Authentication & Session Isolation (`convex/auth.ts`, `convex/auth.config.ts`):**
   - Uses `@convex-dev/better-auth` with Google OAuth (default) and Email/Password.
   - Every user-scoped Convex query and mutation resolves the authenticated identity via `authComponent.getAuthUser(ctx)` and scopes reads/writes strictly to that `userId`. Never trust a client-supplied `userId`.
2. **Client vs. Server Boundaries:**
   - Browser-only audio/MIDI/mic/storage modules live in `*.client.ts` or `src/components/**` and `src/hooks/**`.
   - `convex/**` validates all mutation payloads with strict Convex `v.*` schemas and numeric bounds (BPM `20..300`, accuracy `0..100`, pattern size caps).
3. **Untrusted File Uploads & Imports (`src/domain/parsers/`):**
   - `.mid` and MusicXML (`.xml` / `.mxl`) imports run strictly client-side in pure TypeScript with bounded file-size limits (`<= 2 MB`), bounded decompressed ZIP entry limits (`<= 5 MB` against zip bombs), and zero `eval` or unsafe `innerHTML` injection.
   - Parsed XML uses `DOMParser` (`application/xml`) or pure structured token parsing—never injected raw into the DOM.
4. **Daily Leaderboard & Shared Challenge Links:**
   - Daily Challenge leaderboard (`dailyScores` table) is strictly **opt-in** and stores only display alias, score, accuracy, BPM, and input lane—never email addresses or private practice logs.
   - Challenge links encode deterministic seed + level + BPM parameters validated against bounded enums/ranges before rendering.
5. **Secrets & Environment Variables:**
   - `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, and `GOOGLE_CLIENT_SECRET` exist only in Convex server environment variables (`npx convex env set`), never in `VITE_*` client env vars or committed files.

## Open Findings / Operational Notes

- Before deploying to production, configure `SITE_URL`, `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, and `GOOGLE_CLIENT_SECRET` via `npx convex env set` and restrict Google OAuth redirect URIs to your deployed domain.
