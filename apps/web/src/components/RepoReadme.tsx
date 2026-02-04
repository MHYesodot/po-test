import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";

function isSafeAbsoluteUrl(url: string) {
  return /^https?:\/\//i.test(url) || /^mailto:/i.test(url);
}

function normalizeRepoPath(path: string) {
  const parts = path
    .split("/")
    .filter(Boolean)
    .filter((p) => p !== ".");

  const out: string[] = [];
  for (const p of parts) {
    if (p === "..") {
      out.pop();
      continue;
    }
    out.push(p);
  }

  return out.join("/");
}

function resolveRelative(baseDir: string, url: string) {
  const base = baseDir ? baseDir.replace(/\/+$/, "") + "/" : "";
  return normalizeRepoPath(base + url);
}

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
  const baseDir = readmePath.split("/").slice(0, -1).join("/");

  function rewriteToBlob(url: string) {
    const p = resolveRelative(baseDir, url);
    return `${base}/-/blob/${encodeURIComponent(gitRef)}${p ? "/" + p.split("/").map(encodeURIComponent).join("/") : ""}`;
  }

  function rewriteToRaw(url: string) {
    const p = resolveRelative(baseDir, url);
    return `${base}/-/raw/${encodeURIComponent(gitRef)}${p ? "/" + p.split("/").map(encodeURIComponent).join("/") : ""}`;
  }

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

      <div className="prose prose-sm max-w-none px-4 py-4">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          rehypePlugins={[rehypeSanitize]}
          components={{
            a: ({ href, children, ...props }) => {
              const h = String(href ?? "");
              const { node: _node, ...anchorProps } = props as React.ComponentPropsWithoutRef<"a"> & { node?: unknown };
              if (!h) return <a {...anchorProps}>{children}</a>;
              if (h.startsWith("#") || h.startsWith("/")) return <a href={h} {...anchorProps}>{children}</a>;
              if (isSafeAbsoluteUrl(h)) return <a href={h} target="_blank" rel="noreferrer" {...anchorProps}>{children}</a>;
              return (
                <Link href={rewriteToBlob(h)} {...anchorProps}>
                  {children}
                </Link>
              );
            },
            img: ({ src, alt, ...props }) => {
              const s = String(src ?? "");
              if (!s) return null;
              const finalSrc = isSafeAbsoluteUrl(s) || s.startsWith("/") ? s : rewriteToRaw(s);
              // eslint-disable-next-line @next/next/no-img-element
              return <img src={finalSrc} alt={alt ?? ""} loading="lazy" {...props} />;
            },
            code: ({ className, children }) => {
              return (
                <code className={className}>
                  {String(children ?? "")}
                </code>
              );
            },
          }}
        >
          {markdown}
        </ReactMarkdown>
      </div>
    </section>
  );
}
