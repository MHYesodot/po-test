import fs from "node:fs/promises";
import { execSync } from "node:child_process";

function gitLsFiles() {
  const out = execSync("git ls-files", { encoding: "utf8" });
  return out
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function fileExistsInRepo(path, allFilesSet) {
  return allFilesSet.has(path);
}

function hasAll(reList, content) {
  return reList.every((re) => re.test(content));
}

const ENTRYPOINTS = [
  "git-hosting/services/auth/src/index.ts",
  "git-hosting/services/browse/src/index.ts",
  "git-hosting/services/metadata/src/index.ts",
  "git-hosting/services/router/src/index.ts",
  "git-hosting/services/storage/src/index.ts"
];

const ENTRYPOINT_REQUIRED = [
  /getOrCreateCorrelationId/, // must compute or inherit
  /addHook\(\s*['"]onRequest['"]/,
  /header\(\s*['"]x-correlation-id['"]/,
  /child\(\s*\{[^\}]*correlation_id\s*:/
];

const OUTBOUND_FORWARDING_FILES = [
  "git-hosting/services/router/src/routes/route.ts",
  "git-hosting/services/metadata/src/routes/repos.ts",
  "git-hosting/services/auth/src/routes/authorize.ts",
  "git-hosting/services/auth/src/routes/authorizeInternal.ts",
  "git-hosting/services/auth/src/routes/pdpDecide.ts",
  "git-hosting/services/storage/src/routes/git-http.ts",
  "git-hosting/services/browse/src/routes/browse.ts"
];

const OUTBOUND_REQUIRED = [/['"]x-correlation-id['"]/];

async function main() {
  const allFiles = gitLsFiles();
  const allFilesSet = new Set(allFiles);

  const offenders = [];

  for (const file of ENTRYPOINTS) {
    if (!fileExistsInRepo(file, allFilesSet)) {
      offenders.push({ file, reason: "missing entrypoint file" });
      continue;
    }

    const content = await fs.readFile(file, "utf8");
    if (!hasAll(ENTRYPOINT_REQUIRED, content)) {
      offenders.push({
        file,
        reason: "missing correlation-id onRequest hook that sets x-correlation-id"
      });
    }
  }

  for (const file of OUTBOUND_FORWARDING_FILES) {
    if (!fileExistsInRepo(file, allFilesSet)) continue;
    const content = await fs.readFile(file, "utf8");
    if (!hasAll(OUTBOUND_REQUIRED, content)) {
      offenders.push({ file, reason: "expected outbound forwarding of x-correlation-id" });
    }
  }

  if (offenders.length > 0) {
    console.error("ERROR: git-hosting correlation-id guard failed.");
    console.error(
      "Services must set x-correlation-id on responses, bind correlation_id into request logs, and forward it on internal HTTP calls (per docs/architecture/observability_correlation_id_standard_v0.md and docs/architecture/observability_structured_logging_standard_v0.md)."
    );
    console.error("");

    for (const o of offenders.sort((a, b) => a.file.localeCompare(b.file))) {
      console.error(`- ${o.file}: ${o.reason}`);
    }

    console.error("");
    console.error(
      "Fix: add an onRequest hook that computes getOrCreateCorrelationId(req.headers), reply.header('x-correlation-id', id), and binds req.log = req.log.child({ correlation_id: id }); then include 'x-correlation-id' on internal fetch/undici requests."
    );
    process.exit(1);
  }

  console.log("OK: git-hosting correlation-id guard passed");
}

main().catch((err) => {
  console.error("ERROR: git-hosting correlation-id guard failed unexpectedly");
  console.error(err);
  process.exit(2);
});
