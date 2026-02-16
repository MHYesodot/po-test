import fs from "node:fs/promises";
import { execSync } from "node:child_process";

function gitLsFiles() {
  const out = execSync("git ls-files", { encoding: "utf8" });
  return out
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isScriptFile(path) {
  if (!path.startsWith("scripts/")) return false;
  return path.endsWith(".mjs") || path.endsWith(".js");
}

const BANNED_PATTERNS = [
  /\bconst\s+ALLOWLIST\b/g,
  /\bALLOWLIST\s*=\s*new\s+Set\s*\(\s*\[/g,
];

async function main() {
  const files = gitLsFiles().filter(isScriptFile);
  const offenders = [];

  for (const file of files) {
    const content = await fs.readFile(file, "utf8");
    for (const re of BANNED_PATTERNS) {
      re.lastIndex = 0;
      if (re.test(content)) {
        offenders.push(file);
        break;
      }
    }
  }

  if (offenders.length > 0) {
    console.error("ERROR: allowlist mechanism detected in scripts/.");
    console.error("Guards must be exception-free; do not add ALLOWLISTs.");
    console.error("");
    for (const file of offenders.sort()) {
      console.error(`- ${file}`);
    }
    console.error("");
    process.exit(1);
  }

  console.log("OK: no-allowlists guard passed");
}

main().catch((err) => {
  console.error("ERROR: no-allowlists guard failed unexpectedly");
  console.error(err);
  process.exit(2);
});
