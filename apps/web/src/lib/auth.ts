import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import AppleProvider from "next-auth/providers/apple";
import GitHubProvider from "next-auth/providers/github";
import GitLabProvider from "next-auth/providers/gitlab";
import GoogleProvider from "next-auth/providers/google";
import bcrypt from "bcryptjs";

import { prisma } from "@/lib/prisma";

function envOrUndefined(name: string) {
  const value = process.env[name];
  return value && value.trim().length > 0 ? value : undefined;
}

function baseUsernameFromEmail(email: string) {
  const local = email.split("@")[0] ?? "user";
  const cleaned = local
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned.length >= 3 ? cleaned : "user";
}

async function generateUniqueUsername(base: string) {
  const normalizedBase = base.slice(0, 20);

  for (let i = 0; i < 25; i++) {
    const suffix = i === 0 ? "" : `_${Math.random().toString(36).slice(2, 6)}`;
    const candidate = (normalizedBase + suffix).slice(0, 24);
    const existing = await prisma.user.findUnique({ where: { username: candidate } });
    if (!existing) return candidate;
  }

  // Very unlikely, but keep it deterministic enough.
  return `user_${Math.random().toString(36).slice(2, 10)}`;
}

async function ensureUserForOAuth(params: { email: string; name?: string | null; image?: string | null }) {
  const email = params.email.trim().toLowerCase();

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    // Opportunistically fill missing profile fields.
    if ((!existing.name || !existing.avatarUrl) && (params.name || params.image)) {
      await prisma.user.update({
        where: { id: existing.id },
        data: {
          name: existing.name ?? (params.name ?? undefined),
          avatarUrl: existing.avatarUrl ?? (params.image ?? undefined),
        },
      });
    }
    return existing;
  }

  const username = await generateUniqueUsername(baseUsernameFromEmail(email));

  return prisma.user.create({
    data: {
      email,
      username,
      name: params.name ?? username,
      avatarUrl: params.image ?? undefined,
      // OAuth users may not have local credentials.
      passwordHash: null,
    },
  });
}

export async function signupLocalUser(args: {
  email: string;
  username: string;
  password: string;
  name: string | null;
}): Promise<
  | { ok: true; user: { id: string; email: string; username: string } }
  | { ok: false; error: "exists" }
> {
  const email = args.email.trim().toLowerCase();
  const username = args.username.trim();

  const existing = await prisma.user.findFirst({
    where: { OR: [{ email }, { username }] },
    select: { id: true },
  });
  if (existing) return { ok: false, error: "exists" };

  const passwordHash = await bcrypt.hash(args.password, 12);
  const user = await prisma.user.create({
    data: {
      email,
      username,
      name: args.name,
      passwordHash,
    },
    select: { id: true, email: true, username: true },
  });

  return { ok: true, user };
}

export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt" },
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const email = credentials?.email?.trim().toLowerCase();
        const password = credentials?.password ?? "";

        if (!email || !password) return null;

        const user = await prisma.user.findUnique({ where: { email } });
        if (!user) return null;
        if (!user.passwordHash) return null;

        const ok = await bcrypt.compare(password, user.passwordHash);
        if (!ok) return null;

        return {
          id: user.id,
          email: user.email,
          name: user.name ?? user.username,
        };
      },
    }),
    ...(envOrUndefined("GOOGLE_CLIENT_ID") && envOrUndefined("GOOGLE_CLIENT_SECRET")
      ? [
          GoogleProvider({
            clientId: envOrUndefined("GOOGLE_CLIENT_ID")!,
            clientSecret: envOrUndefined("GOOGLE_CLIENT_SECRET")!,
          }),
        ]
      : []),
    ...(envOrUndefined("GITHUB_ID") && envOrUndefined("GITHUB_SECRET")
      ? [
          GitHubProvider({
            clientId: envOrUndefined("GITHUB_ID")!,
            clientSecret: envOrUndefined("GITHUB_SECRET")!,
          }),
        ]
      : []),
    ...(envOrUndefined("GITLAB_CLIENT_ID") && envOrUndefined("GITLAB_CLIENT_SECRET")
      ? [
          GitLabProvider({
            clientId: envOrUndefined("GITLAB_CLIENT_ID")!,
            clientSecret: envOrUndefined("GITLAB_CLIENT_SECRET")!,
            issuer: envOrUndefined("GITLAB_ISSUER"),
          }),
        ]
      : []),
    ...(envOrUndefined("APPLE_CLIENT_ID") && envOrUndefined("APPLE_CLIENT_SECRET")
      ? [
          AppleProvider({
            clientId: envOrUndefined("APPLE_CLIENT_ID")!,
            clientSecret: envOrUndefined("APPLE_CLIENT_SECRET")!,
          }),
        ]
      : []),
  ],
  pages: {
    signIn: "/auth",
  },
  callbacks: {
    async jwt({ token, user }) {
      // Runs on sign-in.
      if (user?.email) {
        const dbUser = await ensureUserForOAuth({
          email: user.email,
          name: user.name,
          image: (user as { image?: string | null }).image ?? null,
        });

        token.sub = dbUser.id;
        token.email = dbUser.email;
        token.name = dbUser.name ?? dbUser.username;
        (token as { handle?: string }).handle = dbUser.username;
        (token as { picture?: string | null }).picture = dbUser.avatarUrl;
      }

      // Backfill for existing sessions after we introduced token.handle.
      // Without this, users would need to re-login before git-hosting routes can read session.user.username.
      if (token.sub && !(token as { handle?: string | null }).handle) {
        const u = await prisma.user.findUnique({
          where: { id: String(token.sub) },
          select: { username: true },
        });
        if (u?.username) {
          (token as { handle?: string }).handle = u.username;
        }
      }

      return token;
    },
    async session({ session, token }) {
      if (session.user && token.sub) {
        (session.user as { id?: string }).id = token.sub;
      }
      const handle = (token as { handle?: string | null }).handle;
      if (session.user && handle) {
        (session.user as { username?: string }).username = String(handle);
      }
      if (session.user && token.email) {
        session.user.email = String(token.email);
      }
      if (session.user && token.name) {
        session.user.name = String(token.name);
      }
      const picture = (token as { picture?: string | null }).picture;
      if (session.user && picture) {
        (session.user as { image?: string }).image = picture;
      }
      return session;
    },
    async signIn({ user }) {
      // If the OAuth provider doesn't give us an email, we can't map to a DB user.
      if (!user?.email) return false;
      return true;
    },
  },
  secret:
    process.env.NEXTAUTH_SECRET ||
    (process.env.NODE_ENV !== "production" ? "dev-secret" : undefined),
};
