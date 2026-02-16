import { z } from "zod";

import { getGitHostingBrowseBaseUrl } from "@/lib/gitHosting";
import { buildGitHostingInternalHeaders, getGitHostingInternalApiKey } from "@/lib/gitHostingInternal";

export const commitItemSchema = z.object({
  oid: z.string(),
  authorName: z.string(),
  authoredAt: z.string(),
  subject: z.string(),
});

export type CommitItem = z.infer<typeof commitItemSchema>;

export const treeEntrySchema = z.object({
  mode: z.string(),
  type: z.enum(["blob", "tree", "commit"]),
  oid: z.string(),
  name: z.string(),
  lastCommit: commitItemSchema.nullable().optional(),
});

export type TreeEntry = z.infer<typeof treeEntrySchema>;

export const repoLookupSchema = z.object({
  repoId: z.string(),
  owner: z.string(),
  name: z.string(),
  visibility: z.enum(["PUBLIC", "INTERNAL", "PRIVATE"]),
  defaultBranch: z.string(),
});

export type RepoLookup = z.infer<typeof repoLookupSchema>;

export const treeResponseSchema = z.object({
  repoId: z.string(),
  owner: z.string(),
  name: z.string(),
  visibility: z.enum(["PUBLIC", "INTERNAL", "PRIVATE"]),
  defaultBranch: z.string(),
  ref: z.string(),
  path: z.string(),
  entries: z.array(treeEntrySchema),
});

export type TreeResponse = z.infer<typeof treeResponseSchema>;

export const blobResponseSchema = z.object({
  repoId: z.string(),
  owner: z.string(),
  name: z.string(),
  visibility: z.enum(["PUBLIC", "INTERNAL", "PRIVATE"]),
  defaultBranch: z.string(),
  ref: z.string(),
  path: z.string(),
  oid: z.string(),
  size: z.number(),
  isBinary: z.boolean(),
  truncated: z.boolean(),
  content: z.string().nullable(),
  rawUrl: z.string(),
});

export type BlobResponse = z.infer<typeof blobResponseSchema>;

export const branchItemSchema = z.object({ name: z.string(), oid: z.string() });
export type BranchItem = z.infer<typeof branchItemSchema>;

export const tagItemSchema = z.object({ name: z.string(), oid: z.string(), targetOid: z.string() });
export type TagItem = z.infer<typeof tagItemSchema>;

export const branchesResponseSchema = z.object({
  repoId: z.string(),
  owner: z.string(),
  name: z.string(),
  visibility: z.enum(["PUBLIC", "INTERNAL", "PRIVATE"]),
  defaultBranch: z.string(),
  branches: z.array(branchItemSchema),
  nextCursor: z.string().nullable(),
});

export type BranchesResponse = z.infer<typeof branchesResponseSchema>;

export const tagsResponseSchema = z.object({
  repoId: z.string(),
  owner: z.string(),
  name: z.string(),
  visibility: z.enum(["PUBLIC", "INTERNAL", "PRIVATE"]),
  defaultBranch: z.string(),
  tags: z.array(tagItemSchema),
  nextCursor: z.string().nullable(),
});

export type TagsResponse = z.infer<typeof tagsResponseSchema>;

export const commitsResponseSchema = z.object({
  repoId: z.string(),
  owner: z.string(),
  name: z.string(),
  visibility: z.enum(["PUBLIC", "INTERNAL", "PRIVATE"]),
  defaultBranch: z.string(),
  ref: z.string(),
  path: z.string(),
  commits: z.array(commitItemSchema),
  nextCursor: z.string().nullable(),
});

export type CommitsResponse = z.infer<typeof commitsResponseSchema>;

export const commitDetailSchema = commitItemSchema.extend({
  body: z.string(),
  parents: z.array(z.string()),
  files: z.array(z.object({ status: z.string(), path: z.string() })),
});

export type CommitDetail = z.infer<typeof commitDetailSchema>;

export const commitResponseSchema = z.object({
  repoId: z.string(),
  owner: z.string(),
  name: z.string(),
  visibility: z.enum(["PUBLIC", "INTERNAL", "PRIVATE"]),
  defaultBranch: z.string(),
  commit: commitDetailSchema,
});

export type CommitResponse = z.infer<typeof commitResponseSchema>;

export const commitDiffResponseSchema = z.object({
  repoId: z.string(),
  owner: z.string(),
  name: z.string(),
  visibility: z.enum(["PUBLIC", "INTERNAL", "PRIVATE"]),
  defaultBranch: z.string(),
  oid: z.string(),
  truncated: z.boolean(),
  diff: z.string(),
});

export type CommitDiffResponse = z.infer<typeof commitDiffResponseSchema>;

async function fetchJson(input: URL, init: RequestInit): Promise<unknown> {
  const res = await fetch(input, { ...init, cache: "no-store" });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const err = new Error(`browse_error:${res.status}:${body.slice(0, 200)}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return res.json();
}

export async function browseLookupByName(opts: { owner: string; name: string; internalUserId?: string | null }) {
  const baseUrl = getGitHostingBrowseBaseUrl();
  const url = new URL(`/by-name/${encodeURIComponent(opts.owner)}/${encodeURIComponent(opts.name)}`, baseUrl);

  const internalApiKey = getGitHostingInternalApiKey();
  const internalHeaders = opts.internalUserId && internalApiKey ? buildGitHostingInternalHeaders({
    apiKey: internalApiKey,
    internalUserId: opts.internalUserId,
  }) : {};

  const data = await fetchJson(url, {
    method: "GET",
    headers: {
      accept: "application/json",
      ...internalHeaders,
    },
  });

  return repoLookupSchema.parse(data);
}

export async function browseTree(opts: {
  owner: string;
  name: string;
  ref?: string;
  path?: string;
  withLastCommit?: boolean;
  internalUserId?: string | null;
}) {
  const baseUrl = getGitHostingBrowseBaseUrl();
  const url = new URL(`/by-name/${encodeURIComponent(opts.owner)}/${encodeURIComponent(opts.name)}/tree`, baseUrl);
  if (opts.ref) url.searchParams.set("ref", opts.ref);
  if (opts.path) url.searchParams.set("path", opts.path);
  if (opts.withLastCommit === false) url.searchParams.set("withLastCommit", "0");

  const internalApiKey = getGitHostingInternalApiKey();
  const internalHeaders = opts.internalUserId && internalApiKey ? buildGitHostingInternalHeaders({
    apiKey: internalApiKey,
    internalUserId: opts.internalUserId,
  }) : {};

  const data = await fetchJson(url, {
    method: "GET",
    headers: {
      accept: "application/json",
      ...internalHeaders,
    },
  });

  return treeResponseSchema.parse(data);
}

export async function browseBlob(opts: { owner: string; name: string; ref?: string; path: string; internalUserId?: string | null }) {
  const baseUrl = getGitHostingBrowseBaseUrl();
  const url = new URL(`/by-name/${encodeURIComponent(opts.owner)}/${encodeURIComponent(opts.name)}/blob`, baseUrl);
  if (opts.ref) url.searchParams.set("ref", opts.ref);
  url.searchParams.set("path", opts.path);

  const internalApiKey = getGitHostingInternalApiKey();
  const internalHeaders = opts.internalUserId && internalApiKey ? buildGitHostingInternalHeaders({
    apiKey: internalApiKey,
    internalUserId: opts.internalUserId,
  }) : {};

  const data = await fetchJson(url, {
    method: "GET",
    headers: {
      accept: "application/json",
      ...internalHeaders,
    },
  });

  return blobResponseSchema.parse(data);
}

export async function browseBranches(opts: { owner: string; name: string; limit?: number; cursor?: string; internalUserId?: string | null }) {
  const baseUrl = getGitHostingBrowseBaseUrl();
  const url = new URL(`/by-name/${encodeURIComponent(opts.owner)}/${encodeURIComponent(opts.name)}/branches`, baseUrl);
  if (opts.limit) url.searchParams.set("limit", String(opts.limit));
  if (opts.cursor) url.searchParams.set("cursor", opts.cursor);

  const internalApiKey = getGitHostingInternalApiKey();
  const internalHeaders = opts.internalUserId && internalApiKey ? buildGitHostingInternalHeaders({
    apiKey: internalApiKey,
    internalUserId: opts.internalUserId,
  }) : {};

  const data = await fetchJson(url, {
    method: "GET",
    headers: {
      accept: "application/json",
      ...internalHeaders,
    },
  });

  return branchesResponseSchema.parse(data);
}

export async function browseTags(opts: { owner: string; name: string; limit?: number; cursor?: string; internalUserId?: string | null }) {
  const baseUrl = getGitHostingBrowseBaseUrl();
  const url = new URL(`/by-name/${encodeURIComponent(opts.owner)}/${encodeURIComponent(opts.name)}/tags`, baseUrl);
  if (opts.limit) url.searchParams.set("limit", String(opts.limit));
  if (opts.cursor) url.searchParams.set("cursor", opts.cursor);

  const internalApiKey = getGitHostingInternalApiKey();
  const internalHeaders = opts.internalUserId && internalApiKey ? buildGitHostingInternalHeaders({
    apiKey: internalApiKey,
    internalUserId: opts.internalUserId,
  }) : {};

  const data = await fetchJson(url, {
    method: "GET",
    headers: {
      accept: "application/json",
      ...internalHeaders,
    },
  });

  return tagsResponseSchema.parse(data);
}

export async function browseCommits(opts: {
  owner: string;
  name: string;
  ref?: string;
  path?: string;
  limit?: number;
  cursor?: string;
  internalUserId?: string | null;
}) {
  const baseUrl = getGitHostingBrowseBaseUrl();
  const url = new URL(`/by-name/${encodeURIComponent(opts.owner)}/${encodeURIComponent(opts.name)}/commits`, baseUrl);
  if (opts.ref) url.searchParams.set("ref", opts.ref);
  if (opts.path) url.searchParams.set("path", opts.path);
  if (opts.limit) url.searchParams.set("limit", String(opts.limit));
  if (opts.cursor) url.searchParams.set("cursor", opts.cursor);

  const internalApiKey = getGitHostingInternalApiKey();
  const internalHeaders = opts.internalUserId && internalApiKey ? buildGitHostingInternalHeaders({
    apiKey: internalApiKey,
    internalUserId: opts.internalUserId,
  }) : {};

  const data = await fetchJson(url, {
    method: "GET",
    headers: {
      accept: "application/json",
      ...internalHeaders,
    },
  });

  return commitsResponseSchema.parse(data);
}

export async function browseCommit(opts: { owner: string; name: string; oid: string; internalUserId?: string | null }) {
  const baseUrl = getGitHostingBrowseBaseUrl();
  const url = new URL(`/by-name/${encodeURIComponent(opts.owner)}/${encodeURIComponent(opts.name)}/commit`, baseUrl);
  url.searchParams.set("oid", opts.oid);

  const internalApiKey = getGitHostingInternalApiKey();
  const internalHeaders = opts.internalUserId && internalApiKey ? buildGitHostingInternalHeaders({
    apiKey: internalApiKey,
    internalUserId: opts.internalUserId,
  }) : {};

  const data = await fetchJson(url, {
    method: "GET",
    headers: {
      accept: "application/json",
      ...internalHeaders,
    },
  });

  return commitResponseSchema.parse(data);
}

export async function browseCommitDiff(opts: { owner: string; name: string; oid: string; internalUserId?: string | null }) {
  const baseUrl = getGitHostingBrowseBaseUrl();
  const url = new URL(`/by-name/${encodeURIComponent(opts.owner)}/${encodeURIComponent(opts.name)}/commit-diff`, baseUrl);
  url.searchParams.set("oid", opts.oid);

  const internalApiKey = getGitHostingInternalApiKey();
  const internalHeaders = opts.internalUserId && internalApiKey ? buildGitHostingInternalHeaders({
    apiKey: internalApiKey,
    internalUserId: opts.internalUserId,
  }) : {};

  const data = await fetchJson(url, {
    method: "GET",
    headers: {
      accept: "application/json",
      ...internalHeaders,
    },
  });

  return commitDiffResponseSchema.parse(data);
}
