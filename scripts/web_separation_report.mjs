import fs from "node:fs/promises";
import { execSync } from "node:child_process";

function gitLsFiles() {
  const out = execSync("git ls-files", { encoding: "utf8" });
  return out
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isWebSourceFile(p) {
  if (!p.startsWith("apps/web/src/")) return false;
  return p.endsWith(".ts") || p.endsWith(".tsx") || p.endsWith(".mts") || p.endsWith(".d.ts");
}

const PATTERNS = [
  { id: "prisma", label: "@/lib/prisma", re: /from\s+"@\/lib\/prisma"|from\s+'@\/lib\/prisma'/g },
  { id: "graph", label: "@/lib/graph", re: /from\s+"@\/lib\/graph"|from\s+'@\/lib\/graph'/g },
];

async function main() {
  const files = gitLsFiles().filter(isWebSourceFile);
  const hitsByPattern = new Map(PATTERNS.map((p) => [p.id, []]));

  for (const file of files) {
    const content = await fs.readFile(file, "utf8");
    for (const p of PATTERNS) {
      p.re.lastIndex = 0;
      if (p.re.test(content)) {
        hitsByPattern.get(p.id)?.push(file);
      }
    }
  }

  console.log("== web:separation_report ==");
  console.log("Goal: track remaining direct DB/graph coupling inside apps/web.");
  console.log("Note: this is non-gating (exit 0) by design.");
  console.log("");

  let total = 0;
  for (const p of PATTERNS) {
    const hits = hitsByPattern.get(p.id) ?? [];
    total += hits.length;
    console.log(`${p.label}: ${hits.length} file(s)`);
    for (const f of hits.sort().slice(0, 25)) {
      console.log(`- ${f}`);
    }
    if (hits.length > 25) {
      console.log(`- … (${hits.length - 25} more)`);
    }
    console.log("");
  }

  console.log(`Total direct coupling files (union not deduped): ${total}`);
  console.log("Next step: extract a vertical slice into a system API, then burn this count down.");
}

main().catch((err) => {
  console.error("ERROR: web separation report failed unexpectedly");
  console.error(err);
  // Non-gating by intent.
  process.exit(0);
});
