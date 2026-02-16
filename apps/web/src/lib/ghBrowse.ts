import { z } from "zod";

import { ghBrowseFetchJson } from "@/lib/gitHostingBrowseClient";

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

export async function browseLookupByName(opts: { owner: string; name: string; internalUserId?: string | null }) {
  const data = await ghBrowseFetchJson({
    method: "GET",
    path: `/by-name/${encodeURIComponent(opts.owner)}/${encodeURIComponent(opts.name)}`,
    internalUserId: opts.internalUserId,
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
  const data = await ghBrowseFetchJson({
    method: "GET",
    path: `/by-name/${encodeURIComponent(opts.owner)}/${encodeURIComponent(opts.name)}/tree`,
    internalUserId: opts.internalUserId,
    searchParams: {
      ref: opts.ref,
      path: opts.path,
      withLastCommit: opts.withLastCommit === false ? 0 : undefined,
    },
  });

  return treeResponseSchema.parse(data);
}

export async function browseBlob(opts: { owner: string; name: string; ref?: string; path: string; internalUserId?: string | null }) {
  const data = await ghBrowseFetchJson({
    method: "GET",
    path: `/by-name/${encodeURIComponent(opts.owner)}/${encodeURIComponent(opts.name)}/blob`,
    internalUserId: opts.internalUserId,
    searchParams: {
      ref: opts.ref,
      path: opts.path,
    },
  });

  return blobResponseSchema.parse(data);
}

export async function browseBranches(opts: { owner: string; name: string; limit?: number; cursor?: string; internalUserId?: string | null }) {
  const data = await ghBrowseFetchJson({
    method: "GET",
    path: `/by-name/${encodeURIComponent(opts.owner)}/${encodeURIComponent(opts.name)}/branches`,
    internalUserId: opts.internalUserId,
    searchParams: {
      limit: opts.limit,
      cursor: opts.cursor,
    },
  });

  return branchesResponseSchema.parse(data);
}

export async function browseTags(opts: { owner: string; name: string; limit?: number; cursor?: string; internalUserId?: string | null }) {
  const data = await ghBrowseFetchJson({
    method: "GET",
    path: `/by-name/${encodeURIComponent(opts.owner)}/${encodeURIComponent(opts.name)}/tags`,
    internalUserId: opts.internalUserId,
    searchParams: {
      limit: opts.limit,
      cursor: opts.cursor,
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
  const data = await ghBrowseFetchJson({
    method: "GET",
    path: `/by-name/${encodeURIComponent(opts.owner)}/${encodeURIComponent(opts.name)}/commits`,
    internalUserId: opts.internalUserId,
    searchParams: {
      ref: opts.ref,
      path: opts.path,
      limit: opts.limit,
      cursor: opts.cursor,
    },
  });

  return commitsResponseSchema.parse(data);
}

export async function browseCommit(opts: { owner: string; name: string; oid: string; internalUserId?: string | null }) {
  const data = await ghBrowseFetchJson({
    method: "GET",
    path: `/by-name/${encodeURIComponent(opts.owner)}/${encodeURIComponent(opts.name)}/commit`,
    internalUserId: opts.internalUserId,
    searchParams: {
      oid: opts.oid,
    },
  });

  return commitResponseSchema.parse(data);
}

export async function browseCommitDiff(opts: { owner: string; name: string; oid: string; internalUserId?: string | null }) {
  const data = await ghBrowseFetchJson({
    method: "GET",
    path: `/by-name/${encodeURIComponent(opts.owner)}/${encodeURIComponent(opts.name)}/commit-diff`,
    internalUserId: opts.internalUserId,
    searchParams: {
      oid: opts.oid,
    },
  });

  return commitDiffResponseSchema.parse(data);
}
