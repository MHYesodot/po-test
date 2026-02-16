import fs from "node:fs/promises";
import { execSync } from "node:child_process";

function gitLsFiles() {
  const out = execSync("git ls-files", { encoding: "utf8" });
  return out
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isGitHostingLegacyDoc(path) {
  return path.startsWith("git-hosting/docs/") && path.endsWith(".md");
}

const REQUIRED_BANNER_LINE_1 =
  "Note: this document lives under `git-hosting/docs/**` as a legacy/working planning artifact. Platform-wide standards and contracts are authoritative under `docs/**`.";
const REQUIRED_BANNER_LINE_2 =
  "See: `docs/architecture/docs_topology_migration_plan.md`.";

const BANNED_LANGUAGE = [
  /\ballowlist\b/i,
  /\bdenylist\b/i,
  /\bwhitelist\b/i,
  /\bsafelist\b/i,
];

async function main() {
  const files = gitLsFiles().filter(isGitHostingLegacyDoc);

  const missingBanner = [];
  const bannedLanguageHits = [];

  for (const file of files) {
    const content = await fs.readFile(file, "utf8");
    const head = content.split(/\r?\n/).slice(0, 30).join("\n");

    const hasBanner =
      head.includes(REQUIRED_BANNER_LINE_1) && head.includes(REQUIRED_BANNER_LINE_2);

    if (!hasBanner) {
      missingBanner.push(file);
    }

    for (const re of BANNED_LANGUAGE) {
      re.lastIndex = 0;
      if (re.test(content)) {
        bannedLanguageHits.push({ file, pattern: String(re) });
        break;
      }
    }
  }

  if (missingBanner.length > 0 || bannedLanguageHits.length > 0) {
    console.error("ERROR: git-hosting/docs governance guard failed.");
    console.error(
      "Legacy docs under git-hosting/docs/** must carry the legacy banner and must not reintroduce allowlist/denylist language."
    );
    console.error("");

    if (missingBanner.length > 0) {
      console.error("Missing legacy banner:");
      for (const file of missingBanner.sort()) {
        console.error(`- ${file}`);
      }
      console.error("");
      console.error("Expected banner (within first ~30 lines):");
      console.error(REQUIRED_BANNER_LINE_1);
      console.error(REQUIRED_BANNER_LINE_2);
      console.error("");
    }

    if (bannedLanguageHits.length > 0) {
      console.error("Banned language detected:");
      for (const hit of bannedLanguageHits) {
        console.error(`- ${hit.file}`);
      }
      console.error("");
    }

    process.exit(1);
  }

  console.log("OK: git-hosting/docs governance guard passed");
}

main().catch((err) => {
  console.error("ERROR: git-hosting/docs governance guard failed unexpectedly");
  console.error(err);
  process.exit(2);
});
