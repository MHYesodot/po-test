export function hardRedirect(pathOrUrl: string) {
  if (typeof window === "undefined") return;

  const target = new URL(pathOrUrl, window.location.origin);
  window.location.assign(target.toString());
}
