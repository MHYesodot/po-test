export function isSiteAdminEmail(email: string): boolean {
  const raw = (process.env.CODEZA_ADMIN_EMAILS ?? "").trim();
  if (!raw) return false;

  const normalized = email.trim().toLowerCase();
  const allow = raw
    .split(/[\s,]+/g)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  return allow.includes(normalized);
}
