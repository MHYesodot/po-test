function isPlaceholderSecret(v) {
  const s = String(v ?? "").trim().toLowerCase();
  if (!s) return true;
  return s === "replace-me" || s.includes("replace-me") || s.includes("change-me") || s.startsWith("dev-");
}

function requireVar(name) {
  const v = process.env[name];
  if (!v || !String(v).trim()) {
    throw new Error(`${name} is required`);
  }
  return v;
}

function requireNonPlaceholder(name) {
  const v = requireVar(name);
  if (isPlaceholderSecret(v)) {
    throw new Error(`${name} must not be a placeholder (replace-me/dev-*/change-me)`);
  }
}

function main() {
  // Only enforce hard guardrails in production.
  if (process.env.NODE_ENV !== "production") return;

  requireNonPlaceholder("NEXTAUTH_SECRET");
  requireNonPlaceholder("REALTIME_SECRET");
  requireNonPlaceholder("REALTIME_PUBLISH_SECRET");

  // Git-hosting internal auth.
  requireNonPlaceholder("GH_AUTH_INTERNAL_API_KEY");
  requireNonPlaceholder("GH_AUTH_JWT_SECRET");

  // We don't validate DATABASE_URL shape here; prisma migrate deploy will.
}

try {
  main();
} catch (err) {
  // eslint-disable-next-line no-console
  console.error("Runtime env validation failed:");
  // eslint-disable-next-line no-console
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
