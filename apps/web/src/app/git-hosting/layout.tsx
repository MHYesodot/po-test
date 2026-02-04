import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { authOptions } from "@/lib/auth";
import { isSiteAdminEmail } from "@/lib/admin";
import { GitHostingSidebar } from "@/components/GitHostingSidebar";

export default async function GitHostingLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) redirect("/auth");

  const isAdmin = isSiteAdminEmail(email);

  return (
    <>
      <GitHostingSidebar isAdmin={isAdmin} />
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="py-6 pb-24 sm:pl-64 sm:pb-6">
          {children}
        </div>
      </div>
    </>
  );
}
