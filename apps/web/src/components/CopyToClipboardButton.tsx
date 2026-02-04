"use client";

import { useEffect, useState } from "react";

type Props = {
  text: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
};

export function CopyToClipboardButton({
  text,
  label = "Copy",
  copiedLabel = "Copied",
  className,
}: Props) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // best-effort only
    }
  }

  return (
    <button
      type="button"
      className={className ?? "ui-button"}
      onClick={onCopy}
      aria-label={copied ? copiedLabel : label}
      title={copied ? copiedLabel : label}
    >
      {copied ? copiedLabel : label}
    </button>
  );
}
