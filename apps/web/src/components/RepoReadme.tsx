import Link from "next/link";
import { RepoMarkdown } from "./RepoMarkdown";

export function RepoReadme({
  owner,
  name,
  gitRef,
  readmePath,
  markdown,
}: {
  owner: string;
  name: string;
  gitRef: string;
  readmePath: string;
  markdown: string;
}) {
  const base = `/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;

  return (
    <section className="rounded-lg border border-border/60 bg-card">
      <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
        <div className="text-sm font-semibold">README</div>
        <Link
          className="ui-link text-sm"
          href={`${base}/-/blob/${encodeURIComponent(gitRef)}/${readmePath.split("/").map(encodeURIComponent).join("/")}`}
        >
          View file
        </Link>
      </div>

      <RepoMarkdown owner={owner} name={name} gitRef={gitRef} filePath={readmePath} markdown={markdown} />
    </section>
  );
}
