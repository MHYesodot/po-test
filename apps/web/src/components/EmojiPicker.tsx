"use client";

import { useEffect } from "react";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (emoji: string) => void;
  variant?: "default" | "icon";
};

const EMOJIS = [
  "😀",
  "😅",
  "😂",
  "😊",
  "😍",
  "🥳",
  "🤔",
  "👍",
  "👏",
  "🙏",
  "🔥",
  "🎉",
  "💡",
  "✅",
  "🚀",
  "💪",
  "❤️",
  "😮",
  "😢",
  "😡",
  "🙌",
  "🤝",
  "📌",
  "⭐",
];

function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

export function EmojiPicker({ open, onOpenChange, onPick, variant = "default" }: Props) {
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest("[data-emoji-root='true']")) return;
      onOpenChange(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open, onOpenChange]);

  return (
    <div className="relative" data-emoji-root="true">
      <button
        type="button"
        className={variant === "icon" ? "ui-action" : "ui-btn ui-btn-secondary"}
        onClick={() => onOpenChange(!open)}
        aria-expanded={open}
        aria-label={variant === "icon" ? "Emoji" : undefined}
      >
        <span aria-hidden="true" className={variant === "icon" ? "" : "mr-2"}>
          🙂
        </span>
        {variant === "default" ? <span>Emoji</span> : null}
      </button>

      {open ? (
        <div className="absolute left-0 top-full z-10 mt-2 w-64 rounded-lg border border-border/60 bg-card p-2 shadow-sm">
          <div className="grid grid-cols-8 gap-1">
            {EMOJIS.map((e) => (
              <button
                key={e}
                type="button"
                className={cn("h-8 w-8 rounded-md text-lg transition-colors", "hover:bg-muted")}
                onClick={() => onPick(e)}
              >
                {e}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
