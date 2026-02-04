import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { authOptions } from "@/lib/auth";
import { PersonalAccessTokensPanel } from "@/components/PersonalAccessTokensPanel";

export default async function AccessTokensSettingsPage() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) redirect("/auth");

  return (
    <main className="max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Access tokens</h1>
        <div className="flex items-center gap-3">
          <Link href="/git-hosting" className="ui-link text-sm">
            Git Hosting
          </Link>
          <Link href="/settings/security" className="ui-link text-sm">
            Security
          </Link>
          <Link href="/settings/profile" className="ui-link text-sm">
            Back
          </Link>
        </div>
      </div>

      <PersonalAccessTokensPanel />
    </main>
  );
}
