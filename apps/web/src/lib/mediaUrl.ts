function isLocalhostHost(hostname: string) {
  return hostname === "localhost" || hostname === "127.0.0.1";
}

/**
 * Normalizes stored media URLs so they work from external devices.
 *
 * - New uploads are stored as same-origin URLs: `/api/media/<key>`.
 * - Older rows may contain absolute MinIO URLs like `https://exciting-anywhere-sleeve-greetings.trycloudflare.com:9000/<bucket>/<key>`.
 *   Those break when accessed over a tunnel, so we rewrite them to `/api/media/<key>`.
 */
export function toPublicMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;

  if (url.startsWith("/api/media/")) return url;

  // Keep other relative URLs as-is.
  if (url.startsWith("/")) return url;

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }

  if (!isLocalhostHost(parsed.hostname)) return url;

  const segments = parsed.pathname
    .split("/")
    .filter(Boolean)
    .map((s) => {
      try {
        return decodeURIComponent(s);
      } catch {
        return s;
      }
    });

  if (segments.length < 2) return url;

  const configuredBucket = process.env.MINIO_BUCKET;
  const bucket = configuredBucket || segments[0];
  if (segments[0] !== bucket) return url;

  const key = segments.slice(1).join("/");
  if (!key) return url;

  return `/api/media/${encodeURIComponent(key).replace(/%2F/g, "/")}`;
}
