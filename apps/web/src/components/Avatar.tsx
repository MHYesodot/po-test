import React from "react";

import { toPublicMediaUrl } from "@/lib/mediaUrl";

type UserBadge = {
  username: string;
  name: string | null;
  avatarUrl: string | null;
};

type Props = {
  user: UserBadge;
  size?: "sm" | "md";
  alt?: string;
  className?: string;
};

export function Avatar({ user, size = "md", alt = "", className }: Props) {
  const initial = (user.name ?? user.username ?? "?").trim().slice(0, 1).toUpperCase();
  const cls = size === "sm" ? "h-9 w-9" : "h-10 w-10";
  const merged = `${cls}${className ? ` ${className}` : ""}`;

  const avatarSrc = toPublicMediaUrl(user.avatarUrl);

  if (avatarSrc) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={avatarSrc} alt={alt} className={`${merged} rounded-full object-cover`} />;
  }

  return (
    <div
      className={`flex ${merged} items-center justify-center rounded-full border border-border/60 bg-muted text-sm font-medium`}
      aria-hidden="true"
    >
      {initial}
    </div>
  );
}
