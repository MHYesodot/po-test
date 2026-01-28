import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { createSpace } from "@/app/actions";
import { authOptions } from "@/lib/auth";

export default async function NewSpacePage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) redirect("/auth");

  return (
    <main className="max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Create a page / group</h1>
        <Link href="/" className="text-sm underline">
          Back
        </Link>
      </div>

      <form action={createSpace} className="space-y-4">
        <label className="block">
          <span className="text-sm">Type</span>
          <select
            name="type"
            defaultValue="PAGE"
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
          >
            <option value="PAGE">Official page (business / brand)</option>
            <option value="GROUP">Group</option>
          </select>
        </label>

        <label className="block">
          <span className="text-sm">Name</span>
          <input
            name="name"
            required
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
            placeholder="e.g. My Startup" 
          />
        </label>

        <label className="block">
          <span className="text-sm">Description (optional)</span>
          <textarea
            name="description"
            rows={4}
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
          />
        </label>

        <label className="block">
          <span className="text-sm">Avatar URL (optional)</span>
          <input
            name="avatarUrl"
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
            placeholder="https://…"
          />
        </label>

        <label className="block">
          <span className="text-sm">Cover image URL (optional)</span>
          <input
            name="coverImageUrl"
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
            placeholder="https://…"
          />
        </label>

        <button className="rounded-md bg-foreground px-4 py-2 text-sm text-background">
          Create
        </button>
      </form>
    </main>
  );
}
