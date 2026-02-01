"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { hardRedirect } from "@/lib/hardRedirect";

export function AuthForm() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const form = new FormData(e.currentTarget);
      const email = String(form.get("email") ?? "");
      const password = String(form.get("password") ?? "");
      const username = String(form.get("username") ?? "");
      const name = String(form.get("name") ?? "");

      if (mode === "signup") {
        const res = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email, username, password, name }),
        });

        if (!res.ok) {
          const data = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(data?.error || "Sign up failed");
        }
      }

      const result = await signIn("credentials", {
        email,
        password,
        redirect: false,
        callbackUrl: "/",
      });

      if (result?.error) throw new Error("Invalid credentials");

      hardRedirect("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setLoading(false);
    }
  }

  return (
    <>
      <div className="mt-6 flex gap-2">
        <button
          type="button"
          className={`rounded-md px-3 py-2 text-sm transition-colors ${
            mode === "signin"
              ? "bg-primary text-primary-foreground"
              : "bg-muted hover:bg-muted/80"
          }`}
          onClick={() => setMode("signin")}
        >
          Sign in
        </button>
        <button
          type="button"
          className={`rounded-md px-3 py-2 text-sm transition-colors ${
            mode === "signup"
              ? "bg-primary text-primary-foreground"
              : "bg-muted hover:bg-muted/80"
          }`}
          onClick={() => setMode("signup")}
        >
          Sign up
        </button>
      </div>

      <form onSubmit={onSubmit} className="mt-6 space-y-3">
        {mode === "signup" ? (
          <>
            <label className="block">
              <span className="text-sm">Username</span>
              <input
                name="username"
                required
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
                placeholder="michael"
              />
            </label>
            <label className="block">
              <span className="text-sm">Name (optional)</span>
              <input
                name="name"
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
                placeholder="Michael"
              />
            </label>
          </>
        ) : null}

        <label className="block">
          <span className="text-sm">Email</span>
          <input
            name="email"
            type="email"
            required
            className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
            placeholder="you@example.com"
          />
        </label>

        <label className="block">
          <span className="text-sm">Password</span>
          <input
            name="password"
            type="password"
            required
            className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
            placeholder="••••••••"
          />
        </label>

        {error ? <p className="text-sm text-red-600">{error}</p> : null}

        <button
          disabled={loading}
          className="w-full rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
        >
          {loading ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}
        </button>
      </form>
    </>
  );
}
