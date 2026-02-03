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
    redirect("/");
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
