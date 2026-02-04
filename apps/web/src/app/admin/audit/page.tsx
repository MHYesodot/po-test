import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { authOptions } from "@/lib/auth";
import { isSiteAdminEmail } from "@/lib/admin";
import { AdminAuditPanel } from "@/components/AdminAuditPanel";

export default async function AdminAuditPage() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) redirect("/auth");

  if (!isSiteAdminEmail(email)) {
    return (
      <main className="mx-auto max-w-3xl space-y-4">
        <div>
          <h1 className="text-2xl font-semibold">Audit</h1>
          <div className="mt-1 text-sm text-muted-foreground">Admin-only global security & access activity.</div>
        </div>

        <div className="rounded-lg border border-border/60 bg-card p-4">
          <div className="font-semibold">Not authorized</div>
          <div className="mt-2 text-sm text-muted-foreground">
            Your account isn’t in the admin allowlist.
          </div>

          <div className="mt-3 text-sm">
            Signed in as: <span className="font-mono">{email}</span>
          </div>

          <div className="mt-3 text-sm text-muted-foreground">
            To enable access, set <span className="font-mono">CODEZA_ADMIN_EMAILS</span> to include this email (comma or space separated), then restart the web app.
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Audit</h1>
        <div className="mt-1 text-sm text-muted-foreground">Admin-only global security & access activity.</div>
      </div>

      <AdminAuditPanel />

      <div className="text-xs text-muted-foreground">
        Access is controlled by <span className="font-mono">CODEZA_ADMIN_EMAILS</span>.
      </div>
    </main>
  );
}
