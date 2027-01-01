import { Cloud, Mail, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { StudioButton, StudioDialog } from "@/components/ui/primitives";
import { authClient, isConvexConfigured } from "@/lib/auth";
import { syncGuestAndPullCloud } from "@/lib/convexSync";
import { buildConvexGuestSyncPayload, useStickFlowStore } from "@/storage/progressStore";

export function AuthDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const store = useStickFlowStore();
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState(store.preferences.displayName);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const convexReady = isConvexConfigured();

  const handleGoogleSignIn = async () => {
    setStatusMsg(null);
    if (!convexReady) {
      setStatusMsg(
        "Guest mode is active. Run `npx convex dev` and set GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET via `npx convex env set` to enable live Google OAuth cloud sync.",
      );
      return;
    }
    setBusy(true);
    try {
      await authClient.signIn.social({
        provider: "google",
        callbackURL: window.location.origin,
      });
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Google sign-in failed");
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    if (!convexReady) {
      const payload = buildConvexGuestSyncPayload(store);
      setStatusMsg(
        `Guest progress (${payload.xp} XP, ${payload.lessons.length} lessons) is safely saved locally. Link Convex via \`npx convex dev\` to sync across devices.`,
      );
      return;
    }
    setBusy(true);
    try {
      if (mode === "signup") {
        await authClient.signUp.email({ email, password, name });
      } else {
        await authClient.signIn.email({ email, password });
      }
      await syncGuestAndPullCloud();
      setStatusMsg("Signed in and merged guest progress with Convex.");
      onOpenChange(false);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <StudioDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Sync Your Drumming Progress"
      description="Continue instantly as a guest, or sign in with Google to sync streaks, BPM medals, and custom grooves via Convex."
    >
      <div className="space-y-4">
        <StudioButton
          variant="primary"
          size="lg"
          className="w-full"
          disabled={busy}
          onClick={() => {
            void handleGoogleSignIn();
          }}
        >
          <Cloud className="h-4 w-4" />
          Continue with Google (Default)
        </StudioButton>

        <div className="flex items-center gap-2 text-[11px] text-[var(--sf-muted)]">
          <div className="h-px flex-1 bg-[var(--sf-border)]" />
          <span>or</span>
          <div className="h-px flex-1 bg-[var(--sf-border)]" />
        </div>

        {!showEmailForm ? (
          <StudioButton
            variant="secondary"
            className="w-full"
            onClick={() => setShowEmailForm(true)}
          >
            <Mail className="h-4 w-4" />
            Sign in with Email &amp; Password
          </StudioButton>
        ) : (
          <form onSubmit={(e) => void handleEmailSubmit(e)} className="space-y-3">
            {mode === "signup" ? (
              <input
                type="text"
                required
                aria-label="Display Name"
                placeholder="Display Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg bg-[var(--sf-surface-2)] border border-[var(--sf-border)] px-3 py-2 text-sm"
              />
            ) : null}
            <input
              type="email"
              required
              aria-label="Email address"
              placeholder="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg bg-[var(--sf-surface-2)] border border-[var(--sf-border)] px-3 py-2 text-sm"
            />
            <input
              type="password"
              required
              minLength={8}
              aria-label="Password"
              placeholder="Password (min 8 chars)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg bg-[var(--sf-surface-2)] border border-[var(--sf-border)] px-3 py-2 text-sm"
            />
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setMode((m) => (m === "signin" ? "signup" : "signin"))}
                className="text-xs text-[var(--sf-accent)] hover:underline cursor-pointer"
              >
                {mode === "signin" ? "Need an account? Sign up" : "Already have an account? Sign in"}
              </button>
              <StudioButton type="submit" variant="primary" size="sm" disabled={busy}>
                {mode === "signin" ? "Sign In" : "Create Account"}
              </StudioButton>
            </div>
          </form>
        )}

        <div className="rounded-lg bg-[var(--sf-surface-2)] border border-[var(--sf-border)] p-3 text-xs text-[var(--sf-muted)] flex items-start gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>
            Guest progress ({store.progress.xp} XP, {store.progress.streak.currentStreak}-day streak)
            automatically merges into your Convex account on sign-in.
          </span>
        </div>

        {statusMsg ? (
          <p className="text-xs rounded-lg bg-amber-500/10 border border-amber-500/30 p-2.5 text-[var(--sf-text)]">
            {statusMsg}
          </p>
        ) : null}
      </div>
    </StudioDialog>
  );
}
