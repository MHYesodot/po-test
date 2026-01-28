"use client";

import { signOut } from "next-auth/react";

export function SignOutButton() {
  return (
    <button
      onClick={() => signOut({ callbackUrl: "/auth" })}
      className="rounded-md border border-border/60 bg-card px-3 py-2 text-sm transition-colors hover:bg-muted"
      type="button"
    >
      Sign out
    </button>
  );
}
