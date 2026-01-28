import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { addSpaceMember, removeSpaceMember } from "@/app/actions";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function ManageSpacePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) redirect("/auth");

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!me) redirect("/auth");

  const space = await prisma.space.findUnique({
    where: { slug },
    include: {
      members: {
        include: { user: { select: { id: true, username: true, name: true } } },
        orderBy: [{ role: "asc" }, { createdAt: "asc" }],
      },
    },
  });

  if (!space) {
    return (
      <main>
        <p>Not found.</p>
      </main>
    );
  }

  const members = space.members as Array<{
    id: string;
    userId: string;
    role: "OWNER" | "ADMIN" | "EDITOR" | "MEMBER";
    user: { id: string; username: string; name: string | null };
  }>;

  const isOwner = Boolean(members.find((m) => m.userId === me.id && m.role === "OWNER"));
  if (!isOwner) {
    return (
      <main>
        <p>Not allowed.</p>
      </main>
    );
  }

  return (
    <main className="max-w-3xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Manage: {space.name}</h1>
        <Link href={`/spaces/${space.slug}`} className="text-sm underline">
          Back
        </Link>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Add admin / editor / member</h2>
        <form action={addSpaceMember} className="grid gap-2 sm:grid-cols-3">
          <input type="hidden" name="slug" value={space.slug} />
          <input
            name="username"
            className="rounded-md border border-black/[.08] bg-background px-3 py-2 text-sm dark:border-white/[.145]"
            placeholder="username"
          />
          <select
            name="role"
            defaultValue="MEMBER"
            className="rounded-md border border-black/[.08] bg-background px-3 py-2 text-sm dark:border-white/[.145]"
          >
            <option value="MEMBER">Member</option>
            <option value="EDITOR">Editor</option>
            <option value="ADMIN">Admin</option>
          </select>
          <button className="rounded-md bg-foreground px-4 py-2 text-sm text-background">
            Add
          </button>
        </form>
        <p className="text-xs text-zinc-600 dark:text-zinc-400">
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
                className="flex items-center justify-between gap-3 rounded-md border border-black/[.08] p-3 text-sm dark:border-white/[.145]"
              >
                <div>
                  <Link className="underline" href={`/u/${m.user.username}`}>
                    {m.user.name ?? m.user.username}
                  </Link>
                  <span className="text-zinc-600 dark:text-zinc-400"> · {m.role}</span>
                </div>

                {m.role === "OWNER" ? (
                  <span className="text-zinc-600 dark:text-zinc-400">Owner</span>
                ) : (
                  <form action={removeSpaceMember}>
                    <input type="hidden" name="slug" value={space.slug} />
                    <input type="hidden" name="memberId" value={m.id} />
                    <button className="underline">Remove</button>
                  </form>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-zinc-600 dark:text-zinc-400">No members.</p>
        )}
      </section>
    </main>
  );
}
