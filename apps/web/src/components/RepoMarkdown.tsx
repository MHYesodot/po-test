import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeSlug from "rehype-slug";
import rehypeAutolinkHeadings from "rehype-autolink-headings";
import { isValidElement } from "react";

import { MermaidBlock } from "@/components/MermaidBlock";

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

function resolveRelative(baseDir: string, urlPath: string) {
  const base = baseDir ? baseDir.replace(/\/+$/, "") + "/" : "";
  return normalizeRepoPath(base + urlPath);
}

function splitUrl(url: string) {
  let path = url;
  let query = "";
  let hash = "";

  const hashIdx = path.indexOf("#");
  if (hashIdx >= 0) {
    hash = path.slice(hashIdx);
    path = path.slice(0, hashIdx);
  }

  const qIdx = path.indexOf("?");
  if (qIdx >= 0) {
    query = path.slice(qIdx);
    path = path.slice(0, qIdx);
  }

  return { path, query, hash };
}

const sanitizeSchema = {
  ...defaultSchema,
  tagNames: [
    ...(defaultSchema.tagNames ?? []),
    "input",
    "table",
    "colgroup",
    "col",
    "thead",
    "tbody",
    "tr",
    "th",
    "td",
    "del",
    "details",
    "summary",
    "kbd",
  ],
  attributes: {
    ...defaultSchema.attributes,
    a: [...((defaultSchema.attributes as Record<string, unknown[]> | undefined)?.a ?? []), "className", "id", "name"],
    code: [...((defaultSchema.attributes as Record<string, unknown[]> | undefined)?.code ?? []), "className"],
    h1: [...((defaultSchema.attributes as Record<string, unknown[]> | undefined)?.h1 ?? []), "id"],
    h2: [...((defaultSchema.attributes as Record<string, unknown[]> | undefined)?.h2 ?? []), "id"],
    h3: [...((defaultSchema.attributes as Record<string, unknown[]> | undefined)?.h3 ?? []), "id"],
    h4: [...((defaultSchema.attributes as Record<string, unknown[]> | undefined)?.h4 ?? []), "id"],
    h5: [...((defaultSchema.attributes as Record<string, unknown[]> | undefined)?.h5 ?? []), "id"],
    h6: [...((defaultSchema.attributes as Record<string, unknown[]> | undefined)?.h6 ?? []), "id"],
    input: ["type", "checked", "disabled"],
    table: [...((defaultSchema.attributes as Record<string, unknown[]> | undefined)?.table ?? []), "align"],
    colgroup: [...((defaultSchema.attributes as Record<string, unknown[]> | undefined)?.colgroup ?? [])],
    col: [...((defaultSchema.attributes as Record<string, unknown[]> | undefined)?.col ?? []), "span", "width"],
    th: [
      ...((defaultSchema.attributes as Record<string, unknown[]> | undefined)?.th ?? []),
      "align",
      "scope",
      "colSpan",
      "rowSpan",
      "colspan",
      "rowspan",
    ],
    td: [
      ...((defaultSchema.attributes as Record<string, unknown[]> | undefined)?.td ?? []),
      "align",
      "colSpan",
      "rowSpan",
      "colspan",
      "rowspan",
    ],
    kbd: [...((defaultSchema.attributes as Record<string, unknown[]> | undefined)?.kbd ?? [])],
  },
} as typeof defaultSchema;

export function RepoMarkdown({
  owner,
  name,
  gitRef,
  filePath,
  markdown,
}: {
  owner: string;
  name: string;
  gitRef: string;
  filePath: string;
  markdown: string;
}) {
  const base = `/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  const baseDir = filePath.split("/").slice(0, -1).join("/");

  function rewriteToBlob(url: string) {
    const { path, query, hash } = splitUrl(url);
    const p = resolveRelative(baseDir, path);
    const full = `${base}/-/blob/${encodeURIComponent(gitRef)}${p ? "/" + p.split("/").map(encodeURIComponent).join("/") : ""}`;
    return `${full}${query}${hash}`;
  }

  function rewriteToRaw(url: string) {
    const { path, query, hash } = splitUrl(url);
    const p = resolveRelative(baseDir, path);
    const full = `${base}/-/raw/${encodeURIComponent(gitRef)}${p ? "/" + p.split("/").map(encodeURIComponent).join("/") : ""}`;
    return `${full}${query}${hash}`;
  }

  function rewriteRepoRootToBlob(url: string) {
    const u = url.replace(/^\/+/, "");
    const { path, query, hash } = splitUrl(u);
    const p = normalizeRepoPath(path);
    const full = `${base}/-/blob/${encodeURIComponent(gitRef)}${p ? "/" + p.split("/").map(encodeURIComponent).join("/") : ""}`;
    return `${full}${query}${hash}`;
  }

  function rewriteRepoRootToRaw(url: string) {
    const u = url.replace(/^\/+/, "");
    const { path, query, hash } = splitUrl(u);
    const p = normalizeRepoPath(path);
    const full = `${base}/-/raw/${encodeURIComponent(gitRef)}${p ? "/" + p.split("/").map(encodeURIComponent).join("/") : ""}`;
    return `${full}${query}${hash}`;
  }

  return (
    <div
      className={
        "repo-markdown prose prose-sm max-w-none px-4 py-4 " +
        "prose-slate dark:prose-invert " +
        "prose-a:ui-link " +
        "prose-code:before:content-none prose-code:after:content-none " +
        "prose-code:text-foreground " +
        "prose-code:rounded prose-code:bg-muted/60 prose-code:px-1 prose-code:py-0.5 " +
        "prose-pre:rounded-md prose-pre:bg-muted prose-pre:border prose-pre:border-border/60 " +
        "prose-pre:px-3 prose-pre:py-3 prose-pre:overflow-x-auto " +
        "prose-pre:text-foreground prose-pre:leading-relaxed prose-pre:text-[13px] md:prose-pre:text-sm " +
        "prose-table:w-full"
      }
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[
          rehypeSlug,
          [rehypeAutolinkHeadings, { behavior: "wrap" }],
          [rehypeSanitize, sanitizeSchema],
        ]}
        components={{
          table: ({ children, ...props }) => {
            const { node, className, ...tableProps } = props as React.ComponentPropsWithoutRef<"table"> & { node?: unknown };
            void node;

            return (
              <div className="not-prose my-4 overflow-x-auto rounded-md border border-border/60">
                <table className={"w-full text-sm " + String(className ?? "")} {...tableProps}>
                  {children}
                </table>
              </div>
            );
          },
          th: ({ children, ...props }) => {
            const { node, className, ...thProps } = props as React.ComponentPropsWithoutRef<"th"> & { node?: unknown };
            void node;
            return (
              <th
                className={
                  "border-b border-border/60 bg-muted/40 px-2 py-1 text-left align-bottom font-semibold " +
                  String(className ?? "")
                }
                {...thProps}
              >
                {children}
              </th>
            );
          },
          td: ({ children, ...props }) => {
            const { node, className, ...tdProps } = props as React.ComponentPropsWithoutRef<"td"> & { node?: unknown };
            void node;
            return (
              <td className={"border-b border-border/60 px-2 py-1 align-top " + String(className ?? "")} {...tdProps}>
                {children}
              </td>
            );
          },
          a: ({ href, children, ...props }) => {
            const h = String(href ?? "");
            const { node, ...anchorProps } = props as React.ComponentPropsWithoutRef<"a"> & { node?: unknown };
            void node;

            if (!h) return <a {...anchorProps}>{children}</a>;
            if (h.startsWith("#")) return <a href={h} {...anchorProps}>{children}</a>;

            if (isSafeAbsoluteUrl(h)) {
              return (
                <a href={h} target="_blank" rel="noreferrer" {...anchorProps}>
                  {children}
                </a>
              );
            }

            // GitLab-style: "/path" means repo-root relative, not site-root.
            if (h.startsWith("/") && !h.startsWith("//")) {
              return (
                <Link href={rewriteRepoRootToBlob(h)} {...anchorProps}>
                  {children}
                </Link>
              );
            }

            return (
              <Link href={rewriteToBlob(h)} {...anchorProps}>
                {children}
              </Link>
            );
          },
          img: ({ src, alt, ...props }) => {
            const s = String(src ?? "");
            if (!s) return null;

            const finalSrc = isSafeAbsoluteUrl(s)
              ? s
              : s.startsWith("/")
                ? rewriteRepoRootToRaw(s)
                : rewriteToRaw(s);

            // eslint-disable-next-line @next/next/no-img-element
            return <img src={finalSrc} alt={alt ?? ""} loading="lazy" {...props} />;
          },
          pre: ({ children, ...props }) => {
            if (Array.isArray(children) && children.length === 1 && isValidElement(children[0]) && children[0].type === MermaidBlock) {
              return children[0];
            }
            if (isValidElement(children) && children.type === MermaidBlock) {
              return children;
            }
            return <pre {...props}>{children}</pre>;
          },
          code: ({ className, children, ...props }) => {
            const codeText = String(children ?? "");
            const cls = String(className ?? "");
            const lang = /language-([^\s]+)/.exec(cls)?.[1] ?? "";

            if (lang.toLowerCase() === "mermaid") {
              return <MermaidBlock code={codeText} />;
            }

            return (
              <code className={className ?? "font-mono text-[0.9em]"} {...props}>
                {codeText}
              </code>
            );
          },
        }}
      >
        {markdown}
      </ReactMarkdown>
    </div>
  );
}
