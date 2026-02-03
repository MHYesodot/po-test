export type ToastKind = "success" | "error" | "info";

export function toast(message: string, kind: ToastKind = "info") {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent("pn_toast", { detail: { message, kind } }));
  } catch {
    // ignore
  }
}
