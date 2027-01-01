import { Cloud, Mail, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { StudioButton, StudioDialog } from "@/components/ui/primitives";
import { authClient, isConvexConfigured } from "@/lib/auth";
import { syncGuestAndPullCloud } from "@/lib/convexSync";
import { useStickFlowStore } from "@/storage/progressStore";

interface SignedInUser {
  name?: string | null;
  email?: string | null;
}

function SignedInAccountView({
  user,
  fallbackName,
  busy,
  onSignOut,
}: {
  user: SignedInUser;
  fallbackName: string;
  busy: boolean;
  onSignOut: () => void;
}) {
  return (
    <div className="space-y-4">
      <div className="sf-card-subtle p-4 space-y-1">
        <div className="text-sm font-extrabold text-[var(--sf-text)]">
          {user.name || fallbackName}
        </div>
        {user.email ? (
          <div className="text-xs font-mono text-[var(--sf-muted)]">{user.email}</div>
        ) : null}
      </div>
      <StudioButton variant="secondary" className="w-full" disabled={busy} onClick={onSignOut}>
        Sign Out
      </StudioButton>
    </div>
  );
}

function EmailAuthForm({
  defaultName,
  busy,
  cloudReady,
  onBusyChange,
  onStatus,
  onSuccess,
}: {
  defaultName: string;
  busy: boolean;
  cloudReady: boolean;
  onBusyChange: (busy: boolean) => void;
  onStatus: (msg: string | null) => void;
  onSuccess: () => void;
}) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState(defaultName);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    onStatus(null);
    if (!cloudReady) {
      onStatus(
        "Cloud sync is currently offline in this environment. Your local progress is safe and will merge automatically once cloud sync is enabled.",
      );
      return;
    }
    onBusyChange(true);
    try {
      if (mode === "signup") {
        await authClient.signUp.email({ email, password, name });
      } else {
        await authClient.signIn.email({ email, password });
      }
      await syncGuestAndPullCloud();
      onSuccess();
    } catch (err) {
      onStatus(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      onBusyChange(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
      {mode === "signup" ? (
        <input
          type="text"
          required
          aria-label="Display Name"
          placeholder="Display Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full rounded-xl bg-[var(--sf-surface-2)] border border-[var(--sf-border)] px-3.5 py-2.5 text-sm text-[var(--sf-text)]"
        />
      ) : null}
      <input
        type="email"
        required
        aria-label="Email address"
        placeholder="Email address"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="w-full rounded-xl bg-[var(--sf-surface-2)] border border-[var(--sf-border)] px-3.5 py-2.5 text-sm text-[var(--sf-text)]"
      />
      <input
        type="password"
        required
        minLength={8}
        aria-label="Password"
        placeholder="Password (min 8 characters)"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        className="w-full rounded-xl bg-[var(--sf-surface-2)] border border-[var(--sf-border)] px-3.5 py-2.5 text-sm text-[var(--sf-text)]"
      />
      <div className="flex items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={() => setMode((m) => (m === "signin" ? "signup" : "signin"))}
          className="text-xs font-bold text-[var(--sf-accent-text)] hover:underline cursor-pointer"
        >
          {mode === "signin" ? "Create an account" : "Already have an account?"}
        </button>
        <StudioButton type="submit" variant="primary" size="sm" disabled={busy}>
          {mode === "signin" ? "Sign In" : "Create Account"}
        </StudioButton>
      </div>
    </form>
  );
}

export function AuthDialog({
  open,
  onOpenChange,
  signedInUser,
  onAuthChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  signedInUser?: SignedInUser | null;
  onAuthChange?: () => void;
}) {
  const store = useStickFlowStore();
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cloudReady = isConvexConfigured();

  const handleGoogleSignIn = async () => {
    setStatusMsg(null);
    if (!cloudReady) {
      setStatusMsg(
        "Cloud sync is currently offline in this environment. Your practice progress, streaks, and custom grooves are safely stored on this device.",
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
      setStatusMsg(err instanceof Error ? err.message : "Could not sign in with Google.");
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    try {
      await authClient.signOut();
      onAuthChange?.();
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  };

  const dialogTitle = signedInUser ? "Account & Cloud Sync" : "Save your progress across devices";
  const dialogDescription = signedInUser
    ? `Signed in as ${signedInUser.name || signedInUser.email || "Drummer"}. Your streaks, medals, and grooves stay backed up.`
    : "Practice freely as a guest, or sign in to back up your streaks, BPM medals, and saved grooves.";

  return (
    <StudioDialog
      open={open}
      onOpenChange={onOpenChange}
      title={dialogTitle}
      description={dialogDescription}
    >
      {signedInUser ? (
        <SignedInAccountView
          user={signedInUser}
          fallbackName={store.preferences.displayName}
          busy={busy}
          onSignOut={() => void handleSignOut()}
        />
      ) : (
        <div className="space-y-4">
          <StudioButton
            variant="primary"
            size="lg"
            className="w-full"
            disabled={busy}
            onClick={() => void handleGoogleSignIn()}
          >
            <Cloud className="h-4 w-4" />
            Continue with Google
          </StudioButton>

          <div className="flex items-center gap-2 text-xs text-[var(--sf-muted)]">
            <div className="h-px flex-1 bg-[var(--sf-border)]" />
            <span>or</span>
            <div className="h-px flex-1 bg-[var(--sf-border)]" />
          </div>

          {showEmailForm ? (
            <EmailAuthForm
              defaultName={store.preferences.displayName}
              busy={busy}
              cloudReady={cloudReady}
              onBusyChange={setBusy}
              onStatus={setStatusMsg}
              onSuccess={() => {
                onAuthChange?.();
                setStatusMsg("Signed in and synced your progress.");
                onOpenChange(false);
              }}
            />
          ) : (
            <StudioButton
              variant="secondary"
              className="w-full"
              onClick={() => setShowEmailForm(true)}
            >
              <Mail className="h-4 w-4" />
              Sign in with Email
            </StudioButton>
          )}

          <div className="sf-card-subtle p-3.5 text-xs text-[var(--sf-muted)] flex items-start gap-2.5">
            <ShieldCheck
              className="h-4 w-4 shrink-0 mt-0.5"
              style={{ color: "var(--sf-perfect)" }}
            />
            <span>
              Your local progress ({store.progress.xp} XP, {store.progress.streak.currentStreak}
              -day streak) merges automatically when you sign in.
            </span>
          </div>

          {statusMsg ? (
            <p
              className="text-xs font-semibold rounded-xl p-3"
              style={{ backgroundColor: "var(--sf-late-soft)", color: "var(--sf-text)" }}
            >
              {statusMsg}
            </p>
          ) : null}
        </div>
      )}
    </StudioDialog>
  );
}
