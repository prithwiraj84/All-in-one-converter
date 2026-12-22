/**
 * Google's own "Sign in with Google" button (Google Identity Services).
 *
 * With the usual OAuth redirect, Google's account chooser names the Supabase
 * project address ("to continue to xxxx.supabase.co"). This button runs on our
 * own site, so Google names our domain instead (or the app name, once the brand
 * is verified in Google Cloud). The ID token it returns is exchanged with
 * supabase.auth.signInWithIdToken.
 */

/** Web client ID from Google Cloud (public). Empty = use the OAuth redirect. */
export const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";

const SCRIPT_SRC = "https://accounts.google.com/gsi/client";

export interface GoogleCredentialResponse {
  credential: string;
}

export interface GoogleIdentity {
  initialize(config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    nonce?: string;
    ux_mode?: "popup" | "redirect";
    context?: "signin" | "signup" | "use";
    auto_select?: boolean;
    itp_support?: boolean;
  }): void;
  renderButton(parent: HTMLElement, options: Record<string, string | number>): void;
}

declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleIdentity } };
  }
}

let loader: Promise<GoogleIdentity> | null = null;

/** Loads Google's script once. Rejects if it's blocked or slow (ad blockers, offline). */
export function loadGoogleIdentity(timeoutMs = 8000): Promise<GoogleIdentity> {
  const ready = () => window.google?.accounts?.id;
  const existing = ready();
  if (existing) return Promise.resolve(existing);
  if (!loader) {
    loader = new Promise<GoogleIdentity>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SCRIPT_SRC;
      script.async = true;
      script.onload = () => {
        const id = ready();
        if (id) resolve(id);
        else reject(new Error("Google sign-in didn't start."));
      };
      script.onerror = () => reject(new Error("Google sign-in was blocked."));
      document.head.appendChild(script);
      setTimeout(() => reject(new Error("Google sign-in took too long to load.")), timeoutMs);
    }).catch((err) => {
      loader = null; // let a later visit to the page try again
      throw err;
    });
  }
  return loader;
}

/**
 * A fresh one-time value for the sign-in: Google puts its SHA-256 hash into the
 * ID token and Supabase checks it against the raw value, so a token captured
 * elsewhere can't be replayed here.
 */
export async function makeNonce(): Promise<{ raw: string; hashed: string }> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const raw = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  const hashed = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  return { raw, hashed };
}

/** Only paths on this site ("/files"), never another host ("//evil.com"). */
export function safeLocalPath(path: string | undefined, fallback = "/dashboard"): string {
  return path && /^\/(?![/\\])[^\\\s]*$/.test(path) ? path : fallback;
}
