"use client";

import { useEffect, useMemo, useState } from "react";

type MermaidApi = {
  initialize: (config: Record<string, unknown>) => void;
  render: (id: string, code: string) => Promise<{ svg: string; bindFunctions?: (element: Element) => void }>;
};

let mermaidInitDone = false;

export function MermaidBlock({ code }: { code: string }) {
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const id = useMemo(() => `mmd-${Math.random().toString(36).slice(2)}`, []);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      try {
        const mod = (await import("mermaid")) as unknown as { default: MermaidApi };
        const mermaid = mod.default;

        if (!mermaidInitDone) {
          mermaid.initialize({
            startOnLoad: false,
            securityLevel: "strict",
            theme: window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "dark" : "default",
            flowchart: { htmlLabels: false },
          });
          mermaidInitDone = true;
        }

        const normalized = code.trim();
        const out = await mermaid.render(id, normalized);
        if (cancelled) return;

        setSvg(out.svg);
        setError(null);
      } catch (e) {
        if (cancelled) return;
        const msg = e instanceof Error ? e.message : String(e);
        setSvg(null);
        setError(msg);
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [code, id]);

  if (error) {
    return (
      <div className="mermaid">
        <div className="mb-2 text-xs font-semibold text-muted-foreground">Mermaid render error</div>
        <pre className="m-0 whitespace-pre-wrap text-xs">{error}</pre>
        <details className="mt-2">
          <summary className="cursor-pointer text-xs text-muted-foreground">Show source</summary>
          <pre className="mt-2 whitespace-pre-wrap text-xs">{code}</pre>
        </details>
      </div>
    );
  }

  if (!svg) {
    return (
      <div className="mermaid">
        <div className="text-xs text-muted-foreground">Rendering diagram…</div>
      </div>
    );
  }

  return <div className="mermaid" dangerouslySetInnerHTML={{ __html: svg }} />;
}
