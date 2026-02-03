import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { updateMyProfile } from "@/app/actions";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SubmitButton } from "@/components/SubmitButton";
import { PushNotificationsControl } from "@/components/PushNotificationsControl";

export default async function ProfileSettingsPage() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) redirect("/auth");

  const me = await prisma.user.findUnique({
    where: { email },
    include: {
      interests: { include: { topic: { select: { name: true } } } },
      topicFollows: { include: { topic: { select: { name: true } } } },
    },
  });
  if (!me) redirect("/auth");

  const interestNames: string[] = [];
  for (const i of me.interests as Array<{ topic: { name: string } }>) {
    interestNames.push(i.topic.name);
  }
  const followNames: string[] = [];
  for (const f of me.topicFollows as Array<{ topic: { name: string } }>) {
    followNames.push(f.topic.name);
  }

  const interestsText = interestNames.join(", ");
  const followsText = followNames.join(", ");

  return (
    <main className="max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Profile settings</h1>
        <Link href={`/u/${me.username}`} className="ui-link text-sm">
          Back
        </Link>
      </div>

      <div className="rounded-lg border border-border/60 bg-card p-4">
        <div className="text-sm font-medium">Security</div>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
          <Link href="/settings/access-tokens" className="ui-link">
            Access tokens
          </Link>
          <Link href="/settings/security" className="ui-link">
            Security activity
          </Link>
        </div>
      </div>

      <form action={updateMyProfile} className="space-y-4">
        <label className="block">
          <span className="text-sm">Display name</span>
          <input
            name="name"
            defaultValue={me.name ?? ""}
            className="ui-input"
          />
        </label>

        <label className="block">
          <span className="text-sm">Headline (optional)</span>
          <input
            name="headline"
            defaultValue={me.headline ?? ""}
            className="ui-input"
            placeholder="e.g. Full-stack developer"
          />
        </label>

        <label className="block">
          <span className="text-sm">Bio (optional)</span>
          <textarea
            name="bio"
            rows={4}
            defaultValue={me.bio ?? ""}
            className="ui-textarea"
          />
        </label>

        <label className="block">
          <span className="text-sm">Location (optional)</span>
          <input
            name="location"
            defaultValue={me.location ?? ""}
            className="ui-input"
          />
        </label>

        <label className="block">
          <span className="text-sm">Website (optional)</span>
          <input
            name="websiteUrl"
            defaultValue={me.websiteUrl ?? ""}
            className="ui-input"
            placeholder="https://…"
          />
        </label>

        <label className="block">
          <span className="text-sm">GitHub (optional)</span>
          <input
            name="githubUrl"
            defaultValue={me.githubUrl ?? ""}
            className="ui-input"
            placeholder="https://github.com/…"
          />
        </label>

        <label className="block">
          <span className="text-sm">LinkedIn (optional)</span>
          <input
            name="linkedinUrl"
            defaultValue={me.linkedinUrl ?? ""}
            className="ui-input"
            placeholder="https://linkedin.com/in/…"
          />
        </label>

        <label className="block">
          <span className="text-sm">Avatar URL (optional)</span>
          <input
            name="avatarUrl"
            defaultValue={me.avatarUrl ?? ""}
            className="ui-input"
            placeholder="https://…"
          />
        </label>

        <label className="block">
          <span className="text-sm">Skills (optional)</span>
          <textarea
            name="skills"
            rows={2}
            defaultValue={me.skills.join(", ")}
            className="ui-textarea"
            placeholder="e.g. TypeScript, Node.js, PostgreSQL"
          />
        </label>

        <label className="block">
          <span className="text-sm">My interests (optional)</span>
          <textarea
            name="interests"
            rows={2}
            defaultValue={interestsText}
            className="ui-textarea"
            placeholder="e.g. AI, Backend, UI"
          />
        </label>

        <label className="block">
          <span className="text-sm">Topics / groups I follow (optional)</span>
          <textarea
            name="followTopics"
            rows={2}
            defaultValue={followsText}
            className="ui-textarea"
            placeholder="e.g. React, DevOps, Rust"
          />
        </label>

        <SubmitButton className="ui-btn ui-btn-primary px-4" pendingText="Saving…">
          Save
        </SubmitButton>
      </form>

      <PushNotificationsControl />
    </main>
  );
}
