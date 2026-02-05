import { cache } from "react";
import {
  bundledLanguages,
  bundledThemes,
  createHighlighter,
  type BundledLanguage,
  type BundledTheme,
  type ThemedToken,
} from "shiki";

function extOf(name: string) {
  const idx = name.lastIndexOf(".");
  if (idx <= 0 || idx === name.length - 1) return "";
  return name.slice(idx + 1).toLowerCase();
}

export function languageFromPath(filePath: string): BundledLanguage | "text" {
  const ext = extOf(filePath);
  switch (ext) {
    case "ts":
      return "ts";
    case "tsx":
      return "tsx";
    case "js":
      return "js";
    case "jsx":
      return "jsx";
    case "json":
      return "json";
    case "md":
    case "markdown":
      return "md";
    case "yml":
    case "yaml":
      return "yaml";
    case "css":
      return "css";
    case "html":
      return "html";
    case "sh":
    case "bash":
      return "bash";
    case "sql":
      return "sql";
    case "prisma":
      return "prisma";
    case "go":
      return "go";
    case "rs":
      return "rust";
    case "py":
      return "python";
    case "toml":
      return "toml";
    case "xml":
      return "xml";
    default:
      return "text";
  }
}

const DEFAULT_THEME: BundledTheme = ("github-light" satisfies BundledTheme);

const getHighlighterCached = cache(async () => {
  // Ensure theme/lang exist in this shiki build.
  const theme: BundledTheme = DEFAULT_THEME in bundledThemes ? DEFAULT_THEME : ("github-light" as BundledTheme);

  return createHighlighter({
    themes: [theme],
    langs: [
      "text",
      "ts",
      "tsx",
      "js",
      "jsx",
      "json",
      "md",
      "yaml",
      "css",
      "html",
      "bash",
      "sql",
      "prisma",
      "go",
      "rust",
      "python",
      "toml",
      "xml",
    ].filter((l) => l === "text" || l in bundledLanguages) as Array<BundledLanguage | "text">,
  });
});

export async function highlightToTokensByLine(opts: {
  code: string;
  lang: BundledLanguage | "text";
}): Promise<Array<Array<ThemedToken>>> {
  const highlighter = await getHighlighterCached();

  const theme: BundledTheme = DEFAULT_THEME;
  const lang = opts.lang === "text" ? "text" : opts.lang;

  const normalized = opts.code.replace(/\r\n/g, "\n");

  try {
    // `codeToTokens` returns tokens grouped by line.
    const result = highlighter.codeToTokens(normalized, { lang, theme });
    if (Array.isArray(result)) return result as Array<Array<ThemedToken>>;
    if (result && typeof result === "object" && "tokens" in result) {
      return (result as unknown as { tokens: Array<Array<ThemedToken>> }).tokens;
    }
    return normalized.split("\n").map((line) => [{ content: line, color: "inherit" } as ThemedToken]);
  } catch {
    // Fallback: no highlighting.
    return normalized.split("\n").map((line) => [{ content: line, color: "inherit" } as ThemedToken]);
  }
}
