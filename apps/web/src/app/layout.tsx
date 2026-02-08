import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { getServerSession } from "next-auth";
import "./globals.css";

import { authOptions } from "@/lib/auth";
import { isSiteAdminEmail } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import { AppNav } from "@/components/AppNav";
import { CreatePostLauncher } from "@/components/CreatePostLauncher";
import { ToastHost } from "@/components/ToastHost";
import { InstallPwaPrompt } from "@/components/InstallPwaPrompt";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { PostInstallNotificationsPrompt } from "@/components/PostInstallNotificationsPrompt";
import { createPost } from "@/app/actions";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Codeza",
  description: "Share projects, posts, and connect with other developers.",
  applicationName: "Codeza",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Codeza",
    statusBarStyle: "default",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  const isAdmin = email ? isSiteAdminEmail(email) : false;
  const me = email
    ? await prisma.user.findUnique({
        where: { email },
        select: { id: true, username: true, name: true, avatarUrl: true },
      })
    : null;

  const [unreadNotifications, unreadMessages] = me
    ? await Promise.all([
        prisma.notification.count({ where: { userId: me.id, readAt: null, type: { not: "DM" } } }),
        prisma.directMessage.count({ where: { recipientId: me.id, readAt: null } }),
      ])
    : [0, 0];

  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <AppNav
          me={me}
          isAdmin={isAdmin}
          unreadNotifications={unreadNotifications}
          unreadMessages={unreadMessages}
        />
        {me ? (
          <CreatePostLauncher
            me={{ username: me.username, name: me.name, avatarUrl: me.avatarUrl }}
            createPostAction={createPost}
          />
        ) : null}
        <ToastHost />
        <ServiceWorkerRegister />
        <InstallPwaPrompt />
        <PostInstallNotificationsPrompt enabled={Boolean(me)} />

        <div className="mx-auto max-w-5xl px-4 py-6 pb-24 sm:px-6 sm:pb-6 lg:px-8">
          {children}

          <footer className="mt-10 hidden border-t border-border/60 pt-6 text-sm text-muted-foreground sm:block">
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              <Link className="ui-link" href="/accessibility">
                Accessibility
              </Link>
              <Link className="ui-link" href="/privacy">
                Privacy
              </Link>
              <Link className="ui-link" href="/terms">
                Terms
              </Link>
              <Link className="ui-link" href="/about">
                About
              </Link>
              <Link className="ui-link" href="/advertising">
                Advertising
              </Link>
              <Link className="ui-link" href="/business">
                Business opportunities
              </Link>
            </div>
          </footer>
        </div>
      </body>
    </html>
  );
}
