import { z } from "zod";

export const repoVisibilitySchema = z.enum(["PUBLIC", "INTERNAL", "PRIVATE"]);
export type RepoVisibility = z.infer<typeof repoVisibilitySchema>;

export function getGitHostingMetadataBaseUrl() {
  return process.env.GH_METADATA_BASE_URL ?? "http://localhost:7101";
}

export function getGitHostingRouterBaseUrl() {
  return process.env.GH_ROUTER_BASE_URL ?? "http://localhost:7103";
}

export function getGitHostingBrowseBaseUrl() {
  return process.env.GH_BROWSE_BASE_URL ?? "http://localhost:7105";
}

export type GhRepo = {
  id: string;
  ownerType: "USER" | "ORG";
  ownerId: string;
  ownerHandle?: string | null;
  name: string;
  visibility: RepoVisibility;
  defaultBranch: string;
  archivedAt?: string | null;
  deletedAt?: string | null;
  primaryRegion: string;
  shardKey: string;
  createdAt: string;
  updatedAt: string;
};

export type GhRoute = {
  repoId: string;
  shardKey: string;
  primaryRegion: string;
  endpoints: {
    gitHttp: string;
    gitSsh: string;
  };
};
