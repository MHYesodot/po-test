import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { authOptions } from "@/lib/auth";
import { getGitHostingMetadataBaseUrl, getGitHostingRouterBaseUrl } from "@/lib/gitHosting";
import { getGitHostingAuthBaseUrl } from "@/lib/gitHostingAuthClient";
import { ghAuthFetchHealthz } from "@/lib/gitHostingAuthClient";
import { ghMetadataFetchHealthz } from "@/lib/gitHostingMetadataClient";
import { ghRouterFetchHealthz } from "@/lib/gitHostingRouterClient";

export const runtime = "nodejs";

type CheckResult = {
  name: string;
  baseUrl: string | null;
  baseHost: string | null;
  ok: boolean;
  status: number | null;
  ms: number | null;
  error: string | null;
};

function safeHost(url: string): string | null {
  try {
    const u = new URL(url);
    return u.host;
  } catch {
    return null;
  }
}

async function checkHealthz(
  name: string,
  baseUrl: string | null,
  fetcher: (signal: AbortSignal) => Promise<Response>,
): Promise<CheckResult> {
  if (!baseUrl) {
    return {
      name,
      baseUrl: null,
      baseHost: null,
      ok: false,
      status: null,
      ms: null,
      error: "missing base url",
    };
  }

  const baseHost = safeHost(baseUrl);
  const started = Date.now();

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2500);

    const res = await fetcher(ctrl.signal);

    clearTimeout(t);

    const ms = Date.now() - started;
    const ok = res.ok;

    return {
      name,
      baseUrl,
      baseHost,
      ok,
      status: res.status,
      ms,
      error: ok ? null : `HTTP ${res.status}`,
    };
  } catch (e) {
    const ms = Date.now() - started;
    const msg = e instanceof Error ? e.message : String(e);
    return {
      name,
      baseUrl,
      baseHost,
      ok: false,
      status: null,
      ms,
      error: msg || "request failed",
    };
  }
}

export default async function GitHostingStatusPage() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) redirect("/auth");

  const metadataBase = getGitHostingMetadataBaseUrl();
  const routerBase = getGitHostingRouterBaseUrl();
  const authBase = getGitHostingAuthBaseUrl();

  const internalKeyConfigured = Boolean((process.env.GH_AUTH_INTERNAL_API_KEY ?? "").trim());

  const checks = await Promise.all([
    checkHealthz("Metadata", metadataBase, (signal) => ghMetadataFetchHealthz({ signal })),
    checkHealthz("Router", routerBase, (signal) => ghRouterFetchHealthz({ signal })),
    checkHealthz("Auth", authBase, (signal) => ghAuthFetchHealthz({ signal })),
  ]);

  const allOk = checks.every((c) => c.ok);

  return (
    <main className="max-w-3xl space-y-6">
      <div>
        <div>
          <h1 className="text-2xl font-semibold">Git Hosting status</h1>
          <div className="mt-1 text-sm text-muted-foreground">
            Quick runtime checks for the Git Hosting control plane.
          </div>
        </div>
      </div>

      <div className={"rounded-lg border border-border/60 bg-card p-4 " + (allOk ? "" : "border-red-500/40")}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="font-semibold">Overall</div>
          <div className={"text-sm font-semibold " + (allOk ? "text-green-600" : "text-red-600")}
          >
            {allOk ? "OK" : "Issues"}
          </div>
        </div>
        <div className="mt-2 text-sm text-muted-foreground">
          Internal API key configured: {internalKeyConfigured ? "yes" : "no"}
        </div>
      </div>

      <div className="rounded-lg border border-border/60 bg-card p-4">
        <div className="font-semibold">Services</div>
        <div className="mt-3 space-y-2">
          {checks.map((c) => (
            <div key={c.name} className="rounded-md border border-border/60 bg-background px-3 py-2">
              <div className="flex items-center justify-between gap-3">
                <div className="font-medium">{c.name}</div>
                <div className={"text-xs font-semibold " + (c.ok ? "text-green-600" : "text-red-600")}
                >
                  {c.ok ? "OK" : "FAIL"}
                </div>
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                host: {c.baseHost ?? "(invalid url)"}
                {c.status ? ` • status: ${c.status}` : ""}
                {typeof c.ms === "number" ? ` • ${c.ms}ms` : ""}
              </div>
              {c.error ? <div className="mt-1 text-xs text-red-600">{c.error}</div> : null}
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-lg border border-border/60 bg-card p-4">
        <div className="font-semibold">Troubleshooting</div>
        <div className="mt-2 text-sm text-muted-foreground">
          If something fails here, run the full check locally: <span className="font-mono">bash scripts/preflight.sh</span>
        </div>

        <div className="mt-3 rounded-md border border-border/60 bg-background p-3">
          <div className="text-sm font-medium">Services are OK but clone/push fails</div>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>
              Use the repo’s HTTPS clone URL (it should point at the Router host shown above).
            </li>
            <li>
              When Git prompts for a password, paste a Personal Access Token (PAT) — not your account password.
            </li>
            <li>
              If you get <span className="font-mono">401</span>/<span className="font-mono">403</span>, confirm you’re a repo member and have the right role in the repo’s Members page.
            </li>
            <li>
              If it hangs or times out, the Router may be reachable from the web app but not from your machine/network; verify you can reach the Router host directly.
            </li>
          </ul>
        </div>
      </div>
    </main>
  );
}
