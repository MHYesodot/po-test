"use client";

import { toPublicMediaUrl } from "@/lib/mediaUrl";

type Props = {
  title?: string;
  keptUrls: string[];
  newPreviewUrls: string[];
  onRemoveKept?: (url: string) => void;
  onRemoveNewAt?: (index: number) => void;
  footerText?: string | null;
};

export function ImagePreviewGrid({
  title = "Images",
  keptUrls,
  newPreviewUrls,
  onRemoveKept,
  onRemoveNewAt,
  footerText,
}: Props) {
  if (keptUrls.length === 0 && newPreviewUrls.length === 0) return null;

  return (
    <div className="ui-card-padded bg-muted/40">
      <div className="text-sm font-medium">{title}</div>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {keptUrls.map((url) => (
          <div key={url} className="relative rounded-md border border-border bg-card">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={toPublicMediaUrl(url) ?? url} alt="" className="h-28 w-full rounded-md object-cover" />
            {onRemoveKept ? (
              <button
                type="button"
                className="absolute right-1 top-1 ui-btn ui-btn-secondary px-2 py-1 text-xs"
                onClick={() => onRemoveKept(url)}
              >
                <span aria-hidden="true" className="mr-1">
                  ✖
                </span>
                <span>Remove</span>
              </button>
            ) : null}
          </div>
        ))}

        {newPreviewUrls.map((url, idx) => (
          <div key={url} className="relative rounded-md border border-border bg-card">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="" className="h-28 w-full rounded-md object-cover" />
            {onRemoveNewAt ? (
              <button
                type="button"
                className="absolute right-1 top-1 ui-btn ui-btn-secondary px-2 py-1 text-xs"
                onClick={() => onRemoveNewAt(idx)}
              >
                <span aria-hidden="true" className="mr-1">
                  ✖
                </span>
                <span>Remove</span>
              </button>
            ) : null}
          </div>
        ))}
      </div>
      {footerText ? <div className="mt-2 text-xs text-muted-foreground">{footerText}</div> : null}
    </div>
  );
}
