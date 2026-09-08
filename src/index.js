#!/usr/bin/env node

"use strict";

const fs = require("fs");
const path = require("path");
const { scanDirectory } = require("./scanner");
const { analyzeProject } = require("./analyzer");
const { planSkills, filterSkills } = require("./skills");
const { resolveTargets, writeSkills, PRESET_IDS } = require("./write");

const args = process.argv.slice(2);

function hasFlag(flag) {
  return args.includes(flag);
}

function getFlagValue(flag, defaultVal) {
  const idx = args.indexOf(flag);
  if (idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith("-")) {
    return args[idx + 1];
  }
  return defaultVal;
}

const c = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  cyan: "\x1b[36m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  red: "\x1b[31m",
};

function print(msg) {
  process.stdout.write(msg + "\n");
}
function bold(msg) {
  return c.bold + msg + c.reset;
}
function cyan(msg) {
  return c.cyan + msg + c.reset;
}
function green(msg) {
  return c.green + msg + c.reset;
}
function dim(msg) {
  return c.dim + msg + c.reset;
}

if (hasFlag("--help") || hasFlag("-h")) {
  print(`
  skillbrief — generate Agent Skills from a real repository

  Usage:
    npx skillbrief [options]

  Options:
    --depth <n>       Max folder depth to scan (default: 4)
    --output <dir>    Project root to write into (default: cwd)
    --for <ids>       agents, cursor, claude, or all
                      default: agents,cursor
    --only <ids>      Only emit these skill ids (comma-separated)
    --list            Show planned skills, do not write
    --dry-run         Print paths that would be written
    --force           Overwrite existing SKILL.md files
    --update          Add missing skills, keep existing ones
    --help            Show this help
    --version         Show version

  What it writes:
    .agents/skills/<name>/SKILL.md     portable Agent Skills
    .cursor/skills/<name>/SKILL.md     Cursor
    .claude/skills/<name>/SKILL.md     Claude Code (opt-in)

  codebrief tells the agent what the repo is.
  skillbrief tells the agent how to work in it.
`);
  process.exit(0);
}

if (hasFlag("--version") || hasFlag("-v")) {
  const pkg = require("../package.json");
  print(pkg.version || "1.0.0");
  process.exit(0);
}

function main() {
  const rootDir = path.resolve(getFlagValue("--output", process.cwd()));
  const maxDepth = Number(getFlagValue("--depth", "4")) || 4;
  const onlyRaw = getFlagValue("--only", "");
  const only = onlyRaw
    ? onlyRaw.split(",").map((s) => s.trim()).filter(Boolean)
    : [];
  const listOnly = hasFlag("--list");
  const dryRun = hasFlag("--dry-run") || listOnly;
  const force = hasFlag("--force");
  const update = hasFlag("--update");

  const { ids: targets, warnings } = resolveTargets(getFlagValue("--for", null));

  print("");
  print(bold(cyan("skillbrief") + " — Agent Skills from this repo"));
  print("");

  for (const w of warnings) {
    print(`${c.yellow}⚠${c.reset}  ${w}`);
  }
  if (warnings.length) print("");

  const fileTree = scanDirectory(rootDir, maxDepth);
  const analysis = analyzeProject(rootDir);
  const planned = filterSkills(planSkills(analysis, fileTree), only);

  print(
    `${green("✔")} ${fileTree.length} files · ${analysis.stack.join(", ") || "unknown stack"}`,
  );
  print(`${green("✔")} ${planned.length} skill${planned.length === 1 ? "" : "s"} planned`);
  print("");

  if (planned.length === 0) {
    print("  Nothing to generate. Check --only or the project scan.");
    print("");
    process.exit(1);
  }

  print(dim("  Skills"));
  for (const skill of planned) {
    print(`    ${bold(skill.name)}`);
    print(`      ${dim(skill.description)}`);
  }
  print("");

  if (listOnly) {
    print(dim(`  Targets: ${targets.join(", ")}  (${PRESET_IDS.join(" | ")})`));
    print(dim("  Re-run without --list to write files."));
    print("");
    return;
  }

  const results = writeSkills({
    outputDir: rootDir,
    skills: planned,
    targets,
    force,
    update,
    dryRun,
  });

  const invalid = results.filter((r) => r.status === "invalid");
  for (const item of invalid) {
    print(`${c.red}✖${c.reset}  ${item.skill}: ${item.errors.join("; ")}`);
  }

  const written = results.filter((r) => r.status === "written" || r.status === "overwritten" || r.status === "dry-run");
  const skipped = results.filter((r) => r.status === "skipped");
  const errors = results.filter((r) => r.status === "error");

  for (const item of written) {
    const tag = item.status === "dry-run" ? dim("dry-run") : green("✔");
    print(`  ${tag} ${item.path}`);
  }
  for (const item of skipped) {
    print(`  ${c.yellow}↷${c.reset}  ${item.path}  ${dim(item.reason)}`);
  }
  for (const item of errors) {
    print(`  ${c.red}✖${c.reset}  ${item.path}  ${dim(item.reason)}`);
  }

  print("");
  if (dryRun) {
    print(dim("  Dry run — no files written. Drop --dry-run to generate."));
  } else {
    print(dim("  Pair with codebrief for CONTEXT.md / always-on rules."));
    print(dim("  Skills load on demand. Keep alwaysApply rules short."));
  }
  print("");

  if (invalid.length || errors.length) process.exit(1);
}

try {
  main();
} catch (err) {
  print(`${c.red}Error:${c.reset} ${err.message}`);
  process.exit(1);
}
