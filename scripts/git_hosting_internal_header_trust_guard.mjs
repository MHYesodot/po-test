import fs from "node:fs/promises";
import { execSync } from "node:child_process";

function gitLsFiles() {
  const out = execSync("git ls-files", { encoding: "utf8" });
  return out
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isServiceSourceFile(path) {
  if (!path.startsWith("git-hosting/services/")) return false;
  return path.endsWith(".ts") || path.endsWith(".js") || path.endsWith(".mjs");
}

const INTERNAL_HEADER_READ_RE = /(\breq\.)?headers\s*\[\s*['"]x-internal-[^'"]+['"]\s*\]/g;
const INTERNAL_API_KEY_READ_RE = /(\breq\.)?headers\s*\[\s*['"]x-internal-api-key['"]\s*\]/g;
const INTERNAL_KEY_GUARD_HINTS = [
  /\bcheckInternalApiKey\s*\(/,
  /\bINTERNAL_API_KEY\b/,
  /\bexpectedInternalKey\b/,
  /\bprovidedInternalKey\b/,
];

function containsAny(reList, content) {
  return reList.some((re) => re.test(content));
}

function findInternalHeaderReads(content) {
  const reads = [];
  INTERNAL_HEADER_READ_RE.lastIndex = 0;
  for (;;) {
    const m = INTERNAL_HEADER_READ_RE.exec(content);
    if (!m) break;
    reads.push(m[0]);
  }
  return reads;
}

async function main() {
  const files = gitLsFiles().filter(isServiceSourceFile);

  const offenders = [];

  for (const file of files) {
    const content = await fs.readFile(file, "utf8");

    // Find reads of any x-internal-* header.
    const reads = findInternalHeaderReads(content);
    if (reads.length === 0) continue;

    // If the only internal header referenced is x-internal-api-key, that's fine.
    const nonKeyReads = reads.filter((s) => !s.includes("x-internal-api-key"));
    if (nonKeyReads.length === 0) continue;

    // Enforce: if a service reads x-internal-* identity/actor headers,
    // it must have an internal-key verification mechanism in the same file.
    INTERNAL_API_KEY_READ_RE.lastIndex = 0;
    const readsInternalApiKey = INTERNAL_API_KEY_READ_RE.test(content);
    const hasGuardHints = containsAny(INTERNAL_KEY_GUARD_HINTS, content);
    const hasExplicitCheckInternalApiKeyCall = /\bcheckInternalApiKey\s*\(/.test(content);

    const ok = hasExplicitCheckInternalApiKeyCall || (readsInternalApiKey && hasGuardHints);

    if (!ok) {
      offenders.push({ file, sample: nonKeyReads[0] });
    }
  }

  if (offenders.length > 0) {
    console.error("ERROR: git-hosting internal header trust guard failed.");
    console.error(
      "Services must treat x-internal-* identity headers as untrusted unless an internal API key check is performed (fail closed)."
    );
    console.error("");
    for (const o of offenders.sort((a, b) => a.file.localeCompare(b.file))) {
      console.error(`- ${o.file} (example: ${o.sample})`);
    }
    console.error("");
    console.error("Fix: gate any use of x-internal-* identity/actor headers behind an INTERNAL_API_KEY verification.");
    process.exit(1);
  }

  console.log("OK: git-hosting internal header trust guard passed");
}

main().catch((err) => {
  console.error("ERROR: git-hosting internal header trust guard failed unexpectedly");
  console.error(err);
  process.exit(2);
});
