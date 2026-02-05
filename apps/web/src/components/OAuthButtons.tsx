"use client";

import { useEffect, useMemo, useState, type ReactElement } from "react";
import { getProviders, signIn, type ClientSafeProvider } from "next-auth/react";
import { useSearchParams } from "next/navigation";

import { FaApple, FaGitlab, FaGithub, FaGoogle } from "react-icons/fa";


type ProviderMap = Record<string, ClientSafeProvider>;
const DESIRED_OAUTH: Array<"google" | "apple" | "github" | "gitlab"> = [
  "google",
  "apple",
  "github",
  "gitlab",
];

function labelFor(id: string) {
  switch (id) {
    case "google":
      return "Continue with Google";
    case "apple":
      return "Continue with Apple";
    case "github":
      return "Continue with GitHub";
    case "gitlab":
      return "Continue with GitLab";
    default:
      return `Continue with ${id}`;
  }
}

function GoogleGIcon({ className }: { className?: string }) {
  // Multicolor Google "G" mark (common sign-in icon variant)
  return (
    <svg
      className={className}
      viewBox="0 0 48 48"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.6 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 5.99C44.39 37.98 46.98 31.83 46.98 24.55z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-5.99c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.6 48 24 48z"
      />
    </svg>
  );
}

function iconMeta(id: string): { bg: string; fg: string; node: ReactElement } | null {
  const cls = "h-4 w-4";
  switch (id) {
    case "google":
      // Google blue
      return { bg: "#4285F4", fg: "#ffffff", node: <FaGoogle className={cls} aria-hidden="true" /> };
    case "apple":
      // Apple graphite
      return { bg: "#1D1D1F", fg: "#ffffff", node: <FaApple className={cls} aria-hidden="true" /> };
    case "github":
      // GitHub dark
      return { bg: "#24292F", fg: "#ffffff", node: <FaGithub className={cls} aria-hidden="true" /> };
    case "gitlab":
      // GitLab orange
      return { bg: "#FC6D26", fg: "#ffffff", node: <FaGitlab className={cls} aria-hidden="true" /> };
    default:
      return null;
  }
}

function IconForProvider({ id }: { id: string }) {
  if (id === "google") {
    return (
      <span
        className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-border/60 bg-white"
        aria-hidden="true"
      >
        <GoogleGIcon className="h-4 w-4" />
      </span>
    );
  }

  const meta = iconMeta(id);
  if (!meta) return null;
  return (
    <span
      className="inline-flex h-6 w-6 items-center justify-center rounded-full"
      style={{ backgroundColor: meta.bg, color: meta.fg }}
      aria-hidden="true"
    >
      {meta.node}
    </span>
  );
}

function safeCallbackUrl(raw: string | null): string {
  const fallback = "/";
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  // Allow safe relative paths.
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;

  try {
    const target = new URL(trimmed, window.location.origin);
    if (target.origin !== window.location.origin) return fallback;
    return target.pathname + target.search + target.hash;
  } catch {
    return fallback;
  }
}

export function OAuthButtons() {
  const sp = useSearchParams();
  const callbackUrl = useMemo(() => safeCallbackUrl(sp.get("callbackUrl")), [sp]);
  const [providers, setProviders] = useState<ProviderMap>({});
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const p = await getProviders();
        setProviders((p as ProviderMap | null) ?? {});
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : "Failed to load providers");
      } finally {
        setLoaded(true);
      }
    })();
  }, []);

  const enabledProviderIds = useMemo(() => {
    return new Set(Object.values(providers).filter((p) => p.id !== "credentials").map((p) => p.id));
  }, [providers]);

  return (
    <div className="mt-6 space-y-2">
      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Or
      </div>
      {!loaded ? (
        <div className="rounded-md border border-border/60 bg-card px-3 py-2 text-sm text-muted-foreground">
          Loading sign-in options…
        </div>
      ) : null}
      {loaded && loadError ? (
        <div className="rounded-md border border-border/60 bg-card px-3 py-2 text-sm text-muted-foreground">
          Couldn’t load providers: {loadError}
        </div>
      ) : null}
      {loaded && actionError ? (
        <div className="rounded-md border border-border/60 bg-card px-3 py-2 text-sm text-muted-foreground">
          Sign-in failed: {actionError}
        </div>
      ) : null}
      {DESIRED_OAUTH.map((id) => {
        const isEnabled = enabledProviderIds.has(id);
        return (
        <button
          key={id}
          type="button"
          disabled={loadingId !== null || !isEnabled}
          className="flex w-full items-center justify-center gap-2 rounded-md border border-border/60 bg-card px-3 py-2 text-sm transition-colors hover:bg-muted disabled:opacity-60"
          onClick={() => {
            if (!isEnabled) return;
            setLoadingId(id);
            setActionError(null);
            void (async () => {
              try {
                // For OAuth providers, prefer NextAuth's built-in redirect flow.
                // This should open the provider consent screen and then return to /api/auth/callback/<provider>.
                await signIn(id, { callbackUrl });
              } catch (err) {
                setActionError(err instanceof Error ? err.message : "Unknown error");
                setLoadingId(null);
              }
            })();
          }}
        >
          <span className={isEnabled ? "opacity-100" : "opacity-50"}>
            <IconForProvider id={id} />
          </span>
          <span>
            {loadingId === id ? "Please wait…" : isEnabled ? labelFor(id) : `${labelFor(id)} (not configured)`}
          </span>
        </button>
        );
      })}
    </div>
  );
}
