import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { addSpaceMember, removeSpaceMember } from "@/app/actions";
import { authOptions } from "@/lib/auth";
import { getManageSpacePageData } from "@/app/actions";
import { getSessionUser } from "@/lib/userDirectory";

export default async function ManageSpacePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const session = await getServerSession(authOptions);
  const me = getSessionUser(session);
  if (!me?.id) redirect("/auth");

  const data = await getManageSpacePageData({ slug, meId: me.id });
  if (!data || data.status === "not-found") {
    return (
      <main>
        <p>Not found.</p>
      </main>
    );
  }

  if (data.status === "not-allowed") {
    return (
      <main>
        <p>Not allowed.</p>
      </main>
    );
  }

  const space = data.space;
  const members = data.members;

  return (
    <main className="max-w-3xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Manage: {space.name}</h1>
        <Link href={`/spaces/${space.slug}`} className="ui-link text-sm">
          Back
        </Link>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Add admin / editor / member</h2>
        <form action={addSpaceMember} className="grid gap-2 sm:grid-cols-3">
          <input type="hidden" name="slug" value={space.slug} />
          <input
            name="username"
            className="rounded-md border border-input bg-background px-3 py-2 text-sm"
            placeholder="username"
          />
          <select
            name="role"
            defaultValue="MEMBER"
            className="rounded-md border border-input bg-background px-3 py-2 text-sm"
          >
            <option value="MEMBER">Member</option>
            <option value="EDITOR">Editor</option>
            <option value="ADMIN">Admin</option>
          </select>
          <button className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary/90">
            Add
          </button>
        </form>
        <p className="text-xs text-muted-foreground">
          Tip: this upserts the membership and sets the role.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Members</h2>
        {members.length ? (
          <div className="space-y-2">
            {members.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-3 rounded-md border border-border/60 bg-card p-3 text-sm"
              >
                <div>
                  <Link className="ui-link" href={`/u/${m.user.username}`}>
                    {m.user.name ?? m.user.username}
                  </Link>
                  <span className="text-muted-foreground"> · {m.role}</span>
                </div>

                {m.role === "OWNER" ? (
                  <span className="text-muted-foreground">Owner</span>
                ) : (
                  <form action={removeSpaceMember}>
                    <input type="hidden" name="slug" value={space.slug} />
                    <input type="hidden" name="memberId" value={m.id} />
                    <button className="ui-action">Remove</button>
                  </form>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground">No members.</p>
        )}
      </section>
    </main>
  );
}
