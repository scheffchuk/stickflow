import { Mail } from "lucide-react";
import { useState } from "react";
import { Banner, BannerDescription } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authClient, isConvexConfigured } from "@/lib/auth";
import { syncGuestAndPullCloud } from "@/lib/convexSync";
import { fontWeights } from "@/lib/font-weight";
import { useShape } from "@/lib/shape-context";
import { typeClass } from "@/lib/type-scale";
import { cn } from "@/lib/utils";
import { useStickFlowStore } from "@/storage/progressStore";

interface SignedInUser {
  name?: string | null;
  email?: string | null;
}

function GoogleLogo({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29A11.99 11.99 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.98-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96Z"
      />
    </svg>
  );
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
  const shape = useShape();
  return (
    <div className="flex flex-col gap-4">
      <div className={cn("flex flex-col gap-1 bg-hover p-4", shape.container)}>
        <div
          className={cn(typeClass("subtitle"), "text-foreground")}
          style={{ fontVariationSettings: fontWeights.semibold }}
        >
          {user.name || fallbackName}
        </div>
        {user.email ? (
          <div className={cn(typeClass("caption"), "text-muted-foreground")}>
            {user.email}
          </div>
        ) : null}
      </div>
      <Button variant="secondary" className="w-full" loading={busy} onClick={onSignOut}>
        Sign out
      </Button>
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
      onStatus("Cloud sync is unavailable right now. Your progress remains saved on this device.");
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
    <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
      <FieldGroup>
        {mode === "signup" ? (
          <Field>
            <FieldLabel htmlFor="auth-display-name">Display name</FieldLabel>
            <Input
              id="auth-display-name"
              type="text"
              required
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
        ) : null}
        <Field>
          <FieldLabel htmlFor="auth-email">Email</FieldLabel>
          <Input
            id="auth-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="auth-password">Password</FieldLabel>
          <Input
            id="auth-password"
            type="password"
            required
            minLength={8}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
      </FieldGroup>

      <div className="flex items-center justify-between gap-2 pt-1">
        <Button
          type="button"
          variant="ghost"
          size="compact"
          onClick={() => setMode((m) => (m === "signin" ? "signup" : "signin"))}
        >
          {mode === "signin" ? "Create account" : "Sign in instead"}
        </Button>
        <Button type="submit" variant="primary" size="compact" loading={busy}>
          {mode === "signin" ? "Sign in" : "Create account"}
        </Button>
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
        "Cloud sync is unavailable right now. Your progress remains saved on this device.",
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm" className="max-h-[88dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{signedInUser ? "Account" : "Sign in"}</DialogTitle>
        </DialogHeader>

        {signedInUser ? (
          <SignedInAccountView
            user={signedInUser}
            fallbackName={store.preferences.displayName}
            busy={busy}
            onSignOut={() => void handleSignOut()}
          />
        ) : (
          <div className="flex flex-col gap-3">
            <Button
              variant="primary"
              className="w-full"
              loading={busy}
              onClick={() => void handleGoogleSignIn()}
            >
              <span className="inline-flex items-center gap-2">
                <GoogleLogo size={16} />
                Continue with Google
              </span>
            </Button>

            {showEmailForm ? (
              <EmailAuthForm
                defaultName={store.preferences.displayName}
                busy={busy}
                cloudReady={cloudReady}
                onBusyChange={setBusy}
                onStatus={setStatusMsg}
                onSuccess={() => {
                  onAuthChange?.();
                  onOpenChange(false);
                }}
              />
            ) : (
              <Button
                variant="secondary"
                className="w-full"
                leadingIcon={Mail}
                onClick={() => setShowEmailForm(true)}
              >
                Continue with email
              </Button>
            )}

            {statusMsg ? (
              <Banner status="warning" contrast="high" size="compact">
                <BannerDescription>{statusMsg}</BannerDescription>
              </Banner>
            ) : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
