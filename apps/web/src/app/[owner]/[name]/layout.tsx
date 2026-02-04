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

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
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
  );
}
