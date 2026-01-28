import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { getServerSession } from "next-auth";
import "./globals.css";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SignOutButton } from "@/components/SignOutButton";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Portfolio Network",
  description: "Share projects, posts, and connect with other developers.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  const me = email
    ? await prisma.user.findUnique({ where: { email }, select: { username: true } })
    : null;

  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <header className="border-b border-black/[.08] dark:border-white/[.145]">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
            <Link href="/" className="font-semibold">
              Portfolio Network
            </Link>
            <nav className="flex items-center gap-2">
              {me ? (
                <>
                  <Link
                    href="/post/new"
                    className="rounded-md border border-black/[.08] px-3 py-2 text-sm transition-colors hover:bg-black/[.04] dark:border-white/[.145] dark:hover:bg-white/[.08]"
                  >
                    New post
                  </Link>
                  <Link
                    href="/projects/new"
                    className="rounded-md border border-black/[.08] px-3 py-2 text-sm transition-colors hover:bg-black/[.04] dark:border-white/[.145] dark:hover:bg-white/[.08]"
                  >
                    New project
                  </Link>
                  <Link
                    href={`/u/${me.username}`}
                    className="rounded-md border border-black/[.08] px-3 py-2 text-sm transition-colors hover:bg-black/[.04] dark:border-white/[.145] dark:hover:bg-white/[.08]"
                  >
                    Profile
                  </Link>
                  <Link
                    href="/friends"
                    className="rounded-md border border-black/[.08] px-3 py-2 text-sm transition-colors hover:bg-black/[.04] dark:border-white/[.145] dark:hover:bg-white/[.08]"
                  >
                    Friends
                  </Link>
                  <Link
                    href="/spaces/new"
                    className="rounded-md border border-black/[.08] px-3 py-2 text-sm transition-colors hover:bg-black/[.04] dark:border-white/[.145] dark:hover:bg-white/[.08]"
                  >
                    New page/group
                  </Link>
                  <SignOutButton />
                </>
              ) : (
                <Link
                  href="/auth"
                  className="rounded-md bg-foreground px-3 py-2 text-sm text-background"
                >
                  Sign in
                </Link>
              )}
            </nav>
          </div>
        </header>

        <div className="mx-auto max-w-5xl px-4 py-6">{children}</div>
      </body>
    </html>
  );
}
