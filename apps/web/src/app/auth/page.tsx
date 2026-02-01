"use client";

import { useMemo } from "react";
import { useSearchParams } from "next/navigation";

import { AuthForm } from "@/components/AuthForm";
import { OAuthButtons } from "@/components/OAuthButtons";

function describeAuthError(code: string) {
  switch (code) {
    case "OAuthSignin":
      return "Google sign-in couldn’t start. Verify the OAuth client ID/secret and provider configuration.";
    case "OAuthCallback":
      return "Google sign-in callback failed. Most commonly this is a redirect URI mismatch or cookie/state issue.";
    case "AccessDenied":
      return "Access denied by provider or configuration.";
    case "Configuration":
      return "Server configuration error. Check NEXTAUTH_URL, NEXTAUTH_SECRET, and provider env vars.";
    case "Callback":
      return "Callback handling failed.";
    case "Signin":
      return "Sign-in failed.";
    case "SessionRequired":
      return "You must be signed in to view that page.";
    default:
      return "Sign-in failed. Check the error code and server logs.";
  }
}

export default function AuthPage() {
  const sp = useSearchParams();
  const errorCode = sp.get("error");
  const errorText = useMemo(() => (errorCode ? describeAuthError(errorCode) : null), [errorCode]);

  return (
    <main className="mx-auto max-w-md px-4 py-10">
      <h1 className="text-2xl font-semibold">Welcome</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Sign in to share projects and posts.
      </p>

      {errorCode ? (
        <div className="mt-4 rounded-md border border-border/60 bg-card px-3 py-2 text-sm">
          <div className="font-semibold text-destructive">Sign-in error: {errorCode}</div>
          {errorText ? <div className="mt-1 text-muted-foreground">{errorText}</div> : null}
          <div className="mt-1 text-muted-foreground">
            If this keeps happening, copy the full URL (including the <code>error</code> query param) and the server logs.
          </div>
        </div>
      ) : null}

      <AuthForm />
      <OAuthButtons />
    </main>
  );
}
