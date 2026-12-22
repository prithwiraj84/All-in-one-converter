"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Github, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/browser-client";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { GOOGLE_CLIENT_ID, loadGoogleIdentity, makeNonce, safeLocalPath } from "@/lib/google-identity";

type OAuthProvider = "google" | "github";

interface SocialButtonsProps {
  /** Optional path appended as a `next` query param to the OAuth callback. */
  redirectTo?: string;
  /** Runs right before the browser hands off to the provider — e.g. to stash state. */
  onBeforeRedirect?: () => void;
}

function GoogleGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        fill="#4285F4"
        d="M23.52 12.27c0-.82-.07-1.6-.21-2.36H12v4.46h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.72Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.88-3a7.2 7.2 0 0 1-4.06 1.15 7.14 7.14 0 0 1-6.71-4.94H1.28v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.29 14.3a7.18 7.18 0 0 1 0-4.6V6.62H1.28a12 12 0 0 0 0 10.78l4.01-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.44-3.44A11.96 11.96 0 0 0 12 0 12 12 0 0 0 1.28 6.62l4.01 3.08A7.14 7.14 0 0 1 12 4.75Z"
      />
    </svg>
  );
}

/**
 * Google's own button, rendered by Google in place of ours. Calls `onCredential`
 * with the ID token and the raw nonce, or `onUnavailable` if Google's script
 * can't load (then the regular redirect button is shown instead).
 */
function GoogleIdentityButton({
  onCredential,
  onUnavailable,
}: {
  onCredential: (token: string, nonce: string) => void;
  onUnavailable: () => void;
}) {
  const slot = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  // Google keeps the first callback it's given; route it to the latest props.
  const handlers = useRef({ onCredential, onUnavailable });
  handlers.current = { onCredential, onUnavailable };

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadGoogleIdentity(), makeNonce()])
      .then(([google, nonce]) => {
        const el = slot.current;
        if (cancelled || !el) return;
        google.initialize({
          client_id: GOOGLE_CLIENT_ID,
          nonce: nonce.hashed,
          ux_mode: "popup",
          context: "signin",
          itp_support: true,
          callback: ({ credential }) => handlers.current.onCredential(credential, nonce.raw),
        });
        google.renderButton(el, {
          type: "standard",
          theme: "outline",
          size: "large",
          shape: "pill",
          text: "continue_with",
          logo_alignment: "center",
          width: Math.max(200, Math.min(400, Math.floor(el.offsetWidth))),
        });
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) handlers.current.onUnavailable();
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="relative min-h-10">
      <div ref={slot} className="flex w-full justify-center" data-testid="google-identity-slot" />
      {!ready && (
        <div
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center gap-2 rounded-full border border-slate-200 text-sm text-muted-foreground"
        >
          <GoogleGlyph className="h-4 w-4" /> Continue with Google
        </div>
      )}
    </div>
  );
}

export function SocialButtons({ redirectTo, onBeforeRedirect }: SocialButtonsProps) {
  const router = useRouter();
  const [loading, setLoading] = useState<OAuthProvider | null>(null);
  // Google's own button when a client ID is set; the redirect flow otherwise or
  // if Google's script is blocked.
  const [googleButton, setGoogleButton] = useState(() => Boolean(GOOGLE_CLIENT_ID) && isSupabaseConfigured());

  async function handleGoogleCredential(token: string, nonce: string) {
    setLoading("google");
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithIdToken({ provider: "google", token, nonce });
      if (error) throw error;
      const target = safeLocalPath(redirectTo);
      if (target === window.location.pathname) {
        // Already where they should end up (e.g. a tool's download box): stay,
        // so a file made in this tab is still there to download.
        toast.success("Signed in");
        router.refresh();
        setLoading(null);
        return;
      }
      onBeforeRedirect?.();
      router.push(target);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't sign in with Google. Please try again.");
      setLoading(null);
    }
  }

  async function handleOAuth(provider: OAuthProvider) {
    if (!isSupabaseConfigured()) {
      toast.error("Login isn't configured yet. Add your Supabase keys and enable this provider.");
      return;
    }
    setLoading(provider);
    try {
      onBeforeRedirect?.();
      const supabase = createClient();
      const callback = new URL("/auth/callback", window.location.origin);
      if (redirectTo) callback.searchParams.set("next", redirectTo);

      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: callback.toString() },
      });

      if (error) {
        toast.error(error.message);
        setLoading(null);
      }
      // On success the browser redirects to the provider — keep the spinner.
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setLoading(null);
    }
  }

  return (
    <div className={cn("flex flex-col gap-2", googleButton && "mx-auto w-full max-w-[400px]")}>
      {googleButton ? (
        <div className="relative">
          <GoogleIdentityButton onCredential={handleGoogleCredential} onUnavailable={() => setGoogleButton(false)} />
          {loading === "google" && (
            <div className="absolute inset-0 flex items-center justify-center gap-2 rounded-full bg-white/90 text-sm font-medium">
              <Loader2 className="h-4 w-4 animate-spin" /> Signing you in…
            </div>
          )}
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="w-full px-3 text-sm sm:text-base"
          disabled={loading !== null}
          onClick={() => handleOAuth("google")}
        >
          {loading === "google" ? (
            <Loader2 className="animate-spin" />
          ) : (
            <GoogleGlyph className="h-4 w-4" />
          )}
          Continue with Google
        </Button>
      )}

      <Button
        type="button"
        variant="outline"
        size="lg"
        className={cn("w-full px-3 text-sm", googleButton ? "h-10 rounded-full" : "sm:text-base")}
        disabled={loading !== null}
        onClick={() => handleOAuth("github")}
      >
        {loading === "github" ? <Loader2 className="animate-spin" /> : <Github />}
        Continue with GitHub
      </Button>
    </div>
  );
}
