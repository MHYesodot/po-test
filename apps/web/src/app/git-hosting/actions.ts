"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getGitHostingMetadataBaseUrl, repoVisibilitySchema } from "@/lib/gitHosting";
import { buildGitHostingInternalHeaders, getGitHostingInternalApiKey } from "@/lib/gitHostingInternal";

function getGhAuthBaseUrl() {
  return process.env.GH_AUTH_BASE_URL ?? "http://localhost:7102";
}

function normalizeRepoName(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 200);
}

export async function createGitHostingRepo(formData: FormData) {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) redirect("/auth");

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
  if (!me) redirect("/auth");

  const nameRaw = String(formData.get("name") ?? "");
  const name = normalizeRepoName(nameRaw);
  if (!name) {
    throw new Error("Repo name is required");
  }

  const visibilityRaw = String(formData.get("visibility") ?? "PRIVATE").toUpperCase();
  const visibility = repoVisibilitySchema.safeParse(visibilityRaw).success
    ? repoVisibilitySchema.parse(visibilityRaw)
    : "PRIVATE";

  const baseUrl = getGitHostingMetadataBaseUrl();
  const res = await fetch(new URL("/repos", baseUrl), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      ownerType: "USER",
      ownerId: me.id,
      ownerHandle: me.username,
      name,
      visibility,
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`metadata error: ${res.status}: ${text}`);
  }

  const data = (await res.json()) as { repo?: { id?: string } };
  const repoId = data?.repo?.id;
  if (!repoId) {
    throw new Error("metadata error: missing repo id");
  }

  // Ensure the repo owner has an explicit grant for Git operations.
  // This makes pushes work even if the /authorize owner fallback can't reach metadata.
  const authUrl = new URL("/grants", getGhAuthBaseUrl());
  const apiKey = getGitHostingInternalApiKey();
  const internalHeaders = apiKey
    ? buildGitHostingInternalHeaders({ apiKey })
    : {};

  const grantRes = await fetch(authUrl, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      ...internalHeaders,
    },
    body: JSON.stringify({
      userId: me.id,
      userHandle: me.username,
      repoId,
      role: "OWNER",
    }),
    cache: "no-store",
  });

  if (!grantRes.ok) {
    const text = await grantRes.text();
    throw new Error(`auth grant error: ${grantRes.status}: ${text}`);
  }

  revalidatePath("/git-hosting/repos");
}
