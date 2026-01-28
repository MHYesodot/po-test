import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { getServerSession } from "next-auth";
import "./globals.css";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AppNav } from "@/components/AppNav";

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
    ? await prisma.user.findUnique({
        where: { email },
        select: { username: true, name: true, avatarUrl: true },
      })
    : null;

  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <AppNav me={me} />

        <div className="mx-auto max-w-5xl px-4 py-6 pb-24 sm:px-6 sm:pb-6 lg:px-8">
          {children}
        </div>
      </body>
    </html>
  );
}
