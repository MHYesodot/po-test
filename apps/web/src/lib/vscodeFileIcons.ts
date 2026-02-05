import type { IconifyIcon } from "@iconify/types";

import defaultFile from "@iconify/icons-vscode-icons/default-file";

import fileTypeCss from "@iconify/icons-vscode-icons/file-type-css";
import fileTypeDocker from "@iconify/icons-vscode-icons/file-type-docker";
import fileTypeDotenv from "@iconify/icons-vscode-icons/file-type-dotenv";
import fileTypeGit from "@iconify/icons-vscode-icons/file-type-git";
import fileTypeHtml from "@iconify/icons-vscode-icons/file-type-html";
import fileTypeImage from "@iconify/icons-vscode-icons/file-type-image";
import fileTypeJs from "@iconify/icons-vscode-icons/file-type-js";
import fileTypeJest from "@iconify/icons-vscode-icons/file-type-jest";
import fileTypeJson from "@iconify/icons-vscode-icons/file-type-json";
import fileTypeMarkdown from "@iconify/icons-vscode-icons/file-type-markdown";
import fileTypeMdx from "@iconify/icons-vscode-icons/file-type-mdx";
import fileTypeNext from "@iconify/icons-vscode-icons/file-type-next";
import fileTypeNpm from "@iconify/icons-vscode-icons/file-type-npm";
import fileTypePdf from "@iconify/icons-vscode-icons/file-type-pdf2";
import fileTypePnpm from "@iconify/icons-vscode-icons/file-type-pnpm";
import fileTypePrisma from "@iconify/icons-vscode-icons/file-type-prisma";
import fileTypeLicense from "@iconify/icons-vscode-icons/file-type-license";
import fileTypeTsbuildinfo from "@iconify/icons-vscode-icons/file-type-tsbuildinfo";
import fileTypeTypescriptDef from "@iconify/icons-vscode-icons/file-type-typescriptdef";
import fileTypeEslint from "@iconify/icons-vscode-icons/file-type-eslint";
import fileTypePrettier from "@iconify/icons-vscode-icons/file-type-prettier";
import fileTypePostcssConfig from "@iconify/icons-vscode-icons/file-type-postcssconfig";
import fileTypeTailwind from "@iconify/icons-vscode-icons/file-type-tailwind";
import fileTypeReactJs from "@iconify/icons-vscode-icons/file-type-reactjs";
import fileTypeReactTs from "@iconify/icons-vscode-icons/file-type-reactts";
import fileTypeShell from "@iconify/icons-vscode-icons/file-type-shell";
import fileTypeSql from "@iconify/icons-vscode-icons/file-type-sql";
import fileTypeText from "@iconify/icons-vscode-icons/file-type-text";
import fileTypeToml from "@iconify/icons-vscode-icons/file-type-toml";
import fileTypeTsconfig from "@iconify/icons-vscode-icons/file-type-tsconfig";
import fileTypeTypescript from "@iconify/icons-vscode-icons/file-type-typescript";
import fileTypeYaml from "@iconify/icons-vscode-icons/file-type-yaml";
import fileTypeYarn from "@iconify/icons-vscode-icons/file-type-yarn";
import fileTypeZip from "@iconify/icons-vscode-icons/file-type-zip";

export type RepoTreeEntryType = "blob" | "tree" | "commit";

function extOf(name: string) {
  const idx = name.lastIndexOf(".");
  if (idx <= 0 || idx === name.length - 1) return "";
  return name.slice(idx + 1).toLowerCase();
}

export function getVscodeIconForTreeEntry(opts: {
  type: RepoTreeEntryType;
  name: string;
  expanded?: boolean;
}): IconifyIcon {
  // Folder icons are handled in UI components (we keep them neutral/gray).
  if (opts.type === "tree") return defaultFile;
  if (opts.type === "commit") return fileTypeGit;

  const lower = opts.name.toLowerCase();

  // Common dotfiles
  if (lower === ".gitignore" || lower.endsWith(".gitignore")) return fileTypeGit;
  if (lower === ".dockerignore") return fileTypeDocker;
  if (lower === ".env" || lower.startsWith(".env.")) return fileTypeDotenv;

  // Common named files
  if (lower === "license" || lower === "license.md" || lower === "license.txt") return fileTypeLicense;
  if (lower === "readme" || lower === "readme.md" || lower === "readme.txt") return fileTypeMarkdown;
  if (lower === "dockerfile" || lower.startsWith("docker-compose")) return fileTypeDocker;
  if (lower === "package.json") return fileTypeNpm;
  if (lower === "package-lock.json") return fileTypeNpm;
  if (lower === "yarn.lock") return fileTypeYarn;
  if (lower === "pnpm-lock.yaml") return fileTypePnpm;
  if (lower === "tsconfig.json") return fileTypeTsconfig;
  if (lower === "next.config.js" || lower === "next.config.ts") return fileTypeNext;
  if (lower === "eslint.config.js" || lower === "eslint.config.mjs" || lower === ".eslintrc" || lower.startsWith(".eslintrc.")) {
    return fileTypeEslint;
  }
  if (
    lower === "prettier.config.js" ||
    lower === "prettier.config.mjs" ||
    lower === ".prettierrc" ||
    lower.startsWith(".prettierrc.")
  ) {
    return fileTypePrettier;
  }
  if (lower === "postcss.config.js" || lower === "postcss.config.mjs" || lower === "postcss.config.cjs") {
    return fileTypePostcssConfig;
  }
  if (lower === "tailwind.config.js" || lower === "tailwind.config.ts" || lower === "tailwind.config.cjs") {
    return fileTypeTailwind;
  }
  if (lower === "jest.config.js" || lower === "jest.config.ts" || lower === "jest.config.cjs" || lower === "jest.config.mjs") {
    return fileTypeJest;
  }

  const ext = extOf(opts.name);
  if (lower.endsWith(".d.ts")) return fileTypeTypescriptDef;
  if (lower.endsWith(".tsbuildinfo")) return fileTypeTsbuildinfo;
  switch (ext) {
    case "ts":
      return fileTypeTypescript;
    case "tsx":
      return fileTypeReactTs;
    case "js":
    case "mjs":
    case "cjs":
      return fileTypeJs;
    case "jsx":
      return fileTypeReactJs;
    case "json":
      return fileTypeJson;
    case "md":
    case "markdown":
      return fileTypeMarkdown;
    case "mdx":
      return fileTypeMdx;
    case "yml":
    case "yaml":
      return fileTypeYaml;
    case "toml":
      return fileTypeToml;
    case "sh":
    case "bash":
    case "zsh":
      return fileTypeShell;
    case "prisma":
      return fileTypePrisma;
    case "sql":
      return fileTypeSql;
    case "png":
    case "jpg":
    case "jpeg":
    case "gif":
    case "svg":
    case "webp":
    case "avif":
      return fileTypeImage;
    case "zip":
    case "gz":
    case "tgz":
      return fileTypeZip;
    case "pdf":
      return fileTypePdf;
    case "txt":
      return fileTypeText;
    case "html":
    case "htm":
      return fileTypeHtml;
    case "css":
      return fileTypeCss;
    default:
      return defaultFile;
  }
}
