"use client";

import * as React from "react";

type Token = {
  content: string;
  color?: string | null;
};

function isModifiedClick(e: React.MouseEvent) {
  return e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey;
}

function urlWithoutHash() {
  return `${window.location.pathname}${window.location.search}`;
}

type LineRange = { start: number; end: number };

function normalizeRange(r: LineRange): LineRange {
  return r.start <= r.end ? r : { start: r.end, end: r.start };
}

function rangeToHash(r: LineRange) {
  const n = normalizeRange(r);
  return n.start === n.end ? `#L${n.start}` : `#L${n.start}-L${n.end}`;
}

function parseHashToRange(hash: string): LineRange | null {
  if (!hash) return null;
  const m1 = hash.match(/^#L(\d+)$/);
  if (m1) {
    const n = Number(m1[1]);
    return Number.isFinite(n) && n > 0 ? { start: n, end: n } : null;
  }
  const m2 = hash.match(/^#L(\d+)-L(\d+)$/);
  if (m2) {
    const a = Number(m2[1]);
    const b = Number(m2[2]);
    if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b <= 0) return null;
    return { start: a, end: b };
  }
  return null;
}

function clampLine(n: number, max: number) {
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(max, n));
}

async function writeTextToClipboard(text: string) {
  // Prefer async Clipboard API.
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through
  }

  // Fallback for non-secure contexts / older browsers.
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "true");
    ta.style.position = "fixed";
    ta.style.top = "0";
    ta.style.left = "0";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function writeRichToClipboard({ text, html }: { text: string; html: string }) {
  try {
    type ClipboardItemCtor = new (items: Record<string, Blob>) => ClipboardItem;
    const ClipboardItemCtor =
      "ClipboardItem" in globalThis
        ? (globalThis.ClipboardItem as unknown as ClipboardItemCtor)
        : undefined;
    if (navigator.clipboard?.write && ClipboardItemCtor) {
      const item = new ClipboardItemCtor({
        "text/plain": new Blob([text], { type: "text/plain" }),
        "text/html": new Blob([html], { type: "text/html" }),
      });
      await navigator.clipboard.write([item]);
      return true;
    }
  } catch {
    // fall through
  }

  return writeTextToClipboard(text);
}

export function BlobCodeViewer({
  rawLines,
  tokensByLine,
}: {
  rawLines: string[];
  tokensByLine: Token[][] | null;
}) {
  const [selectedRange, setSelectedRange] = React.useState<LineRange | null>(null);
  const dragRef = React.useRef<{
    active: boolean;
    moved: boolean;
    start: number;
    end: number;
    prev: LineRange | null;
  } | null>(null);

  // If user loads with #L<n>, reflect it in selection.
  React.useEffect(() => {
    const parsed = parseHashToRange(window.location.hash);
    if (!parsed) return;
    const max = rawLines.length || 1;
    setSelectedRange({
      start: clampLine(parsed.start, max),
      end: clampLine(parsed.end, max),
    });
  }, [rawLines.length]);

  React.useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (!selectedRange) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;

      // Ignore clicks on any line-number control (the handler will update selection).
      if (target.closest("[data-line-number-button='1']")) return;

      // Keep selection if clicking inside any selected row.
      const rowEl = target.closest("tr[data-line-number]") as HTMLElement | null;
      if (rowEl) {
        const n = Number(rowEl.getAttribute("data-line-number"));
        const norm = normalizeRange(selectedRange);
        if (Number.isFinite(n) && n >= norm.start && n <= norm.end) return;
      }

      setSelectedRange(null);
      try {
        window.history.replaceState(null, "", urlWithoutHash());
      } catch {
        // ignore
      }
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [selectedRange]);

  const setRangeAndHash = React.useCallback(
    (r: LineRange | null) => {
      setSelectedRange(r);
      try {
        if (!r) {
          window.history.replaceState(null, "", urlWithoutHash());
        } else {
          window.history.replaceState(null, "", rangeToHash(r));
        }
      } catch {
        // ignore
      }
    },
    [setSelectedRange]
  );

  const getSelectedText = React.useCallback(
    (r: LineRange) => {
      const max = rawLines.length || 1;
      const n = normalizeRange({
        start: clampLine(r.start, max),
        end: clampLine(r.end, max),
      });
      return rawLines.slice(n.start - 1, n.end).join("\n");
    },
    [rawLines]
  );

  const getSelectedHtml = React.useCallback(
    (r: LineRange) => {
      const max = rawLines.length || 1;
      const n = normalizeRange({
        start: clampLine(r.start, max),
        end: clampLine(r.end, max),
      });

      const lines: string[] = [];
      for (let i = n.start; i <= n.end; i++) {
        const idx = i - 1;
        const tokens = tokensByLine && tokensByLine[idx] ? tokensByLine[idx] : null;
        if (tokens) {
          const htmlLine = tokens
            .map((t) => {
              const content = escapeHtml(t.content);
              return t.color ? `<span style=\"color:${escapeHtml(t.color)}\">${content}</span>` : content;
            })
            .join("");
          lines.push(htmlLine.length ? htmlLine : "&nbsp;");
        } else {
          const raw = rawLines[idx] ?? "";
          lines.push(raw.length ? escapeHtml(raw) : "&nbsp;");
        }
      }

      // Use <pre><code> so rich editors preserve monospace + whitespace.
      return `<pre style=\"margin:0;white-space:pre;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,\\\"Liberation Mono\\\",\\\"Courier New\\\",monospace;\"><code>${lines.join(
        "\n"
      )}</code></pre>`;
    },
    [rawLines, tokensByLine]
  );

  // Make Ctrl/Cmd+C copy highlighted lines (unless the user has an actual selection).
  React.useEffect(() => {
    if (!selectedRange) return;

    const onCopy = (e: ClipboardEvent) => {
      const sel = window.getSelection?.();
      if (sel && sel.toString()) return;

      const text = getSelectedText(selectedRange);
      if (!text) return;

      const html = getSelectedHtml(selectedRange);
      if (e.clipboardData) {
        e.clipboardData.setData("text/plain", text);
        e.clipboardData.setData("text/html", html);
        e.preventDefault();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const isCopy = (e.ctrlKey || e.metaKey) && (e.key === "c" || e.key === "C");
      if (!isCopy) return;

      const sel = window.getSelection?.();
      if (sel && sel.toString()) return;

      const text = getSelectedText(selectedRange);
      if (!text) return;

      const html = getSelectedHtml(selectedRange);

      // Ensure we don't also trigger the default (which may copy nothing).
      e.preventDefault();
      void writeRichToClipboard({ text, html });
    };

    document.addEventListener("copy", onCopy, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("copy", onCopy, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [getSelectedHtml, getSelectedText, selectedRange]);

  const beginDrag = React.useCallback(
    (lineNumber: number) => {
      const max = rawLines.length || 1;
      const start = clampLine(lineNumber, max);
      dragRef.current = {
        active: true,
        moved: false,
        start,
        end: start,
        prev: selectedRange,
      };
      setRangeAndHash({ start, end: start });

      const onMove = (e: PointerEvent) => {
        const cur = dragRef.current;
        if (!cur?.active) return;

        const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
        const btn = el?.closest("[data-line-number]") as HTMLElement | null;
        if (!btn) return;
        const n = Number(btn.getAttribute("data-line-number"));
        if (!Number.isFinite(n)) return;
        const end = clampLine(n, max);
        if (end === cur.end) return;
        cur.moved = true;
        cur.end = end;
        setRangeAndHash({ start: cur.start, end: cur.end });
      };

      const onUp = () => {
        const cur = dragRef.current;
        dragRef.current = null;
        window.removeEventListener("pointermove", onMove, true);
        window.removeEventListener("pointerup", onUp, true);
        window.removeEventListener("pointercancel", onUp, true);

        if (!cur) return;
        // Toggle off if it was a simple click on the same single-line selection.
        const prev = cur.prev;
        const prevNorm = prev ? normalizeRange(prev) : null;
        if (!cur.moved && prevNorm && prevNorm.start === prevNorm.end && prevNorm.start === cur.start) {
          setRangeAndHash(null);
        }
      };

      window.addEventListener("pointermove", onMove, true);
      window.addEventListener("pointerup", onUp, true);
      window.addEventListener("pointercancel", onUp, true);
    },
    [rawLines.length, selectedRange, setRangeAndHash]
  );

  return (
    <div className="overflow-auto">
      <table className="w-full border-collapse font-mono text-sm leading-6">
        <tbody>
          {rawLines.map((line, idx) => {
            const n = idx + 1;
            const anchor = `L${n}`;
            const tokens = tokensByLine && tokensByLine[idx] ? tokensByLine[idx] : null;
            const norm = selectedRange ? normalizeRange(selectedRange) : null;
            const selected = norm ? n >= norm.start && n <= norm.end : false;

            return (
              <tr
                key={anchor}
                id={anchor}
                data-line-anchor={anchor}
                data-line-number={n}
                className={selected ? "bg-muted/50" : "hover:bg-muted/20"}
              >
                <td
                  className={`sticky left-0 w-14 select-none px-3 py-0.5 text-right align-top text-xs text-muted-foreground ${
                    selected ? "bg-muted/60" : "bg-muted/40"
                  }`}
                >
                  <button
                    type="button"
                    data-line-number-button="1"
                    data-line-number={n}
                    className="block w-full tabular-nums hover:underline"
                    onPointerDown={(e) => {
                      if (isModifiedClick(e)) return;
                      e.preventDefault();
                      e.stopPropagation();
                      beginDrag(n);
                    }}
                  >
                    {n}
                  </button>
                </td>
                <td className="px-4 py-0.5 align-top">
                  {tokens ? (
                    <span className="whitespace-pre">
                      {tokens.length
                        ? tokens.map((t, i) => (
                            <span key={i} style={{ color: t.color || "inherit" }}>
                              {t.content}
                            </span>
                          ))
                        : "\u00A0"}
                    </span>
                  ) : (
                    <span className="whitespace-pre">{line.length ? line : "\u00A0"}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
