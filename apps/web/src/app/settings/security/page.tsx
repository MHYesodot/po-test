import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { authOptions } from "@/lib/auth";
import { SecurityActivityPanel } from "@/components/SecurityActivityPanel";

export default async function SecuritySettingsPage() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) redirect("/auth");

  return (
    <main className="max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Security</h1>
        <div className="flex items-center gap-3">
          <Link href="/git-hosting" className="ui-link text-sm">
            Git Hosting
          </Link>
          <Link href="/settings/access-tokens" className="ui-link text-sm">
            Access tokens
          </Link>
          <Link href="/settings/profile" className="ui-link text-sm">
            Back
          </Link>
        </div>
      </div>

      <SecurityActivityPanel />
    </main>
  );
}
