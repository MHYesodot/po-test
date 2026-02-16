import { getServerSession } from "next-auth";
import { cookies } from "next/headers";
import type { CSSProperties } from "react";

import { authOptions } from "@/lib/auth";
import { isSiteAdminEmail } from "@/lib/admin";
import { GitHostingSidebar } from "@/components/GitHostingSidebar";
import { RepoTabs } from "@/components/RepoTabs";

export const runtime = "nodejs";

export default async function RepoLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ owner: string; name: string }>;
}) {
  const { owner, name } = await params;

  const cookieStore = await cookies();
  const cookieVal = cookieStore.get("repo-files-sidebar-open")?.value;
  const filesSidebarOpen = cookieVal === "0" ? false : true;
  const filesSidebarLeftPad = filesSidebarOpen ? "304px" : "0px";
  const paneStyle = {
    ["--repo-files-pane-left-pad" as string]: filesSidebarLeftPad,
  } as CSSProperties;

  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  const isAdmin = email ? isSiteAdminEmail(email) : false;

  return (
    <>
      <div className="relative left-1/2 right-1/2 -ml-[50vw] -mr-[50vw] w-screen">
        <GitHostingSidebar isAdmin={isAdmin} repoSlug={{ owner, name }} />
        <div className="sm:pl-64">
          <div
            id="repo-files-pane-shell"
            className="transition-[padding] duration-200 lg:pl-[var(--repo-files-pane-left-pad)]"
            style={paneStyle}
          >
            <div className="mx-auto w-full max-w-screen-2xl space-y-6 px-4 sm:px-6">
              <header className="space-y-3">
                <div>
                  <div className="text-sm text-muted-foreground">Repository</div>
                  <h1 className="text-2xl font-semibold">
                    {owner} / {name}
                  </h1>
                </div>

                <RepoTabs owner={owner} name={name} />
              </header>

              {children}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
