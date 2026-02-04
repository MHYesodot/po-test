"use client";

import { useEffect } from "react";

export function GitCreateRepoAutofocus({
  targetId = "create-repo",
  inputId = "create-repo-name",
}: {
  targetId?: string;
  inputId?: string;
}) {
  useEffect(() => {
    if (typeof window === "undefined") return;

    const hash = window.location.hash || "";
    if (hash !== "#create") return;

    const target = document.getElementById(targetId);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    // Give the browser a tick to scroll before focusing.
    const t = window.setTimeout(() => {
      const input = document.getElementById(inputId) as HTMLInputElement | null;
      input?.focus();
      input?.select?.();
    }, 150);

    return () => window.clearTimeout(t);
  }, [targetId, inputId]);

  return null;
}
