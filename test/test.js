"use strict";

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const {
  slugifySkillName,
  clipDescription,
  validateSkill,
  parseFrontmatter,
  buildSkillMarkdown,
} = require("../src/validate");
const { planSkills, filterSkills } = require("../src/skills");
const { analyzeProject } = require("../src/analyzer");
const { scanDirectory } = require("../src/scanner");
const { resolveTargets, writeSkills } = require("../src/write");

let failed = 0;
let passed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    failed++;
    console.error("  ✖ " + name);
    console.error("    " + err.message);
  }
}

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "skillbrief-"));
}

function writePkg(dir, pkg, extraFiles = {}) {
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg, null, 2));
  for (const [rel, content] of Object.entries(extraFiles)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
}

function idsOf(skills) {
  return skills.map((s) => s.id);
}

// ── database commands ─────────────────────────────────────────
test("database skill lists the repo's real script names", () => {
  const skills = planSkills(
    {
      name: "x",
      database: "Prisma ORM",
      packageManager: "pnpm",
      scripts: { "db:push": "prisma db push", lint: "eslint ." },
    },
    [],
  );
  const md = skills.find((s) => s.id === "database-changes").files["SKILL.md"];
  assert.ok(md.includes("`pnpm run db:push`"));
  assert.ok(!md.includes("`pnpm run lint` — "));
});

// ── validate ──────────────────────────────────────────────────
test("slugify lowercases and hyphenates", () => {
  assert.strictEqual(slugifySkillName("@acme/My App"), "acme-my-app");
});

test("slugify rejects consecutive hyphens and empty", () => {
  assert.strictEqual(slugifySkillName("---"), "project-skill");
  assert.strictEqual(slugifySkillName(""), "project-skill");
});

test("clipDescription enforces 1024", () => {
  const long = "x".repeat(2000);
  assert.strictEqual(clipDescription(long).length, 1024);
});

test("buildSkillMarkdown round-trips frontmatter", () => {
  const md = buildSkillMarkdown({
    name: "running-tests",
    description: "Run tests. Use when verifying changes.",
    metadata: { generator: "skillbrief" },
    body: "# Hello\n\nDo the thing.",
  });
  const parsed = parseFrontmatter(md);
  assert.ok(parsed);
  assert.strictEqual(parsed.fields.name, "running-tests");
  assert.strictEqual(parsed.fields.description, "Run tests. Use when verifying changes.");
  assert.strictEqual(parsed.fields.metadata.generator, "skillbrief");
  assert.ok(parsed.body.includes("Do the thing."));
});

test("validateSkill rejects name/directory mismatch", () => {
  const skill = {
    name: "foo",
    description: "A valid description that says when to use foo.",
    files: {
      "SKILL.md": buildSkillMarkdown({
        name: "foo",
        description: "A valid description that says when to use foo.",
        body: "x",
      }),
    },
  };
  const bad = validateSkill(skill, { directoryName: "bar" });
  assert.strictEqual(bad.ok, false);
  const good = validateSkill(skill, { directoryName: "foo" });
  assert.strictEqual(good.ok, true);
});

// ── resolveTargets ────────────────────────────────────────────
test("default targets are agents + cursor", () => {
  const { ids } = resolveTargets(null);
  assert.deepStrictEqual(ids, ["agents", "cursor"]);
});

test("--for all expands", () => {
  const { ids } = resolveTargets("all");
  assert.deepStrictEqual(ids, ["agents", "cursor", "claude"]);
});

test("unknown --for warns", () => {
  const { ids, warnings } = resolveTargets("nope,cursor");
  assert.deepStrictEqual(ids, ["cursor"]);
  assert.ok(warnings.length >= 1);
});

// ── planSkills ────────────────────────────────────────────────
test("plain Node CLI gets a core skill and tests, not Next/DB", () => {
  const dir = tmpDir();
  writePkg(
    dir,
    {
      name: "demo-cli",
      scripts: { test: "node test.js" },
      devDependencies: { vitest: "1.0.0" },
    },
    { "src/index.js": "console.log(1)\n" },
  );
  const analysis = analyzeProject(dir);
  const skills = planSkills(analysis, scanDirectory(dir, 3));
  assert.ok(idsOf(skills).includes("working-in-this-repo"));
  assert.ok(idsOf(skills).includes("running-tests"));
  assert.ok(!idsOf(skills).includes("nextjs-in-this-repo"));
  assert.ok(!idsOf(skills).includes("database-changes"));
  const core = skills.find((s) => s.id === "working-in-this-repo");
  assert.strictEqual(core.name, "working-in-demo-cli");
  assert.ok(validateSkill(core, { directoryName: core.name }).ok);
});

test("scripts.test alone still plans running-tests", () => {
  const dir = tmpDir();
  writePkg(dir, { name: "bare-test", scripts: { test: "node test.js" } }, {
    "index.js": "module.exports = 1\n",
  });
  const skills = planSkills(analyzeProject(dir), scanDirectory(dir, 2));
  assert.ok(idsOf(skills).includes("running-tests"));
});

test("Next + Prisma + Tailwind + Auth plans specialized skills", () => {
  const dir = tmpDir();
  writePkg(
    dir,
    {
      name: "shop",
      scripts: { test: "vitest", lint: "eslint .", dev: "next dev" },
      dependencies: {
        next: "15.0.0",
        react: "19.0.0",
        "@prisma/client": "6.0.0",
        "next-auth": "5.0.0",
        tailwindcss: "3.0.0",
        "@radix-ui/react-dialog": "1.0.0",
        zod: "3.0.0",
      },
      devDependencies: { prisma: "6.0.0", vitest: "2.0.0" },
    },
    {
      "app/page.tsx": "export default function Page(){return null}",
      "prisma/schema.prisma": "generator client {\n  provider = \"prisma-client-js\"\n}\n",
      "components/ui/button.tsx": "export {}",
    },
  );
  const analysis = analyzeProject(dir);
  const skills = planSkills(analysis, scanDirectory(dir, 4));
  const idList = idsOf(skills);
  assert.ok(idList.includes("nextjs-in-this-repo"), idList.join(","));
  assert.ok(idList.includes("database-changes"), idList.join(","));
  assert.ok(idList.includes("running-tests"), idList.join(","));
  assert.ok(idList.includes("styling-ui"), idList.join(","));
  assert.ok(idList.includes("auth-changes"), idList.join(","));
  for (const skill of skills) {
    const result = validateSkill(skill, { directoryName: skill.name });
    assert.ok(result.ok, skill.name + ": " + result.errors.join("; "));
    assert.ok(skill.description.length <= 1024);
    assert.ok(/use when/i.test(skill.description));
  }
});

test("filterSkills --only keeps matching ids", () => {
  const planned = [
    { id: "working-in-this-repo", name: "working-in-x" },
    { id: "running-tests", name: "running-tests" },
  ];
  const filtered = filterSkills(planned, ["running-tests"]);
  assert.strictEqual(filtered.length, 1);
  assert.strictEqual(filtered[0].id, "running-tests");
});

test("core skill description stays within spec limit", () => {
  const analysis = {
    name: "n".repeat(80),
    packageManager: "pnpm",
    language: "TypeScript",
    type: "Next.js",
    scripts: {},
    conventions: [],
    extraRules: [],
    stack: ["Next.js"],
  };
  const [core] = planSkills(analysis, []);
  assert.ok(core.description.length <= 1024);
  assert.ok(core.name.length <= 64);
});

// ── writeSkills ───────────────────────────────────────────────
test("writeSkills writes SKILL.md and skips without --force", () => {
  const dir = tmpDir();
  const skill = planSkills(
    {
      name: "demo",
      packageManager: "npm",
      language: "javascript",
      type: "unknown",
      scripts: { test: "node test.js" },
      conventions: [],
      extraRules: [],
      stack: ["javascript"],
      testFramework: "Vitest",
    },
    [],
  )[0];

  const first = writeSkills({
    outputDir: dir,
    skills: [skill],
    targets: ["agents"],
    force: false,
  });
  assert.strictEqual(first[0].status, "written");
  const skillPath = path.join(dir, ".agents/skills", skill.name, "SKILL.md");
  assert.ok(fs.existsSync(skillPath));
  const stackPath = path.join(dir, ".agents/skills", skill.name, "references/stack.md");
  assert.ok(fs.existsSync(stackPath));

  const second = writeSkills({
    outputDir: dir,
    skills: [skill],
    targets: ["agents"],
    force: false,
    update: true,
  });
  assert.strictEqual(second[0].status, "skipped");

  const third = writeSkills({
    outputDir: dir,
    skills: [skill],
    targets: ["agents"],
    force: true,
  });
  assert.strictEqual(third[0].status, "overwritten");
});

test("dry-run does not create files", () => {
  const dir = tmpDir();
  const skill = planSkills(
    {
      name: "dry",
      packageManager: "npm",
      language: "javascript",
      type: "unknown",
      scripts: {},
      conventions: [],
      extraRules: [],
      stack: [],
    },
    [],
  )[0];
  writeSkills({
    outputDir: dir,
    skills: [skill],
    targets: ["cursor"],
    dryRun: true,
  });
  assert.ok(!fs.existsSync(path.join(dir, ".cursor")));
});

test("CLI --list exits 0 and writes nothing", () => {
  const dir = tmpDir();
  writePkg(dir, { name: "cli-demo", scripts: { test: "node -e 1" } }, {
    "index.js": "module.exports = 1\n",
  });
  const bin = path.join(__dirname, "../src/index.js");
  const out = execFileSync(process.execPath, [bin, "--list"], {
    cwd: dir,
    encoding: "utf-8",
  });
  assert.ok(out.includes("skillbrief"));
  assert.ok(out.includes("working-in-cli-demo"));
  assert.ok(!fs.existsSync(path.join(dir, ".agents")));
});

test("CLI writes .agents/skills", () => {
  const dir = tmpDir();
  writePkg(
    dir,
    {
      name: "cli-write",
      scripts: { test: "node -e 1" },
      devDependencies: { vitest: "2.0.0" },
    },
    { "index.js": "module.exports = 1\n" },
  );
  const bin = path.join(__dirname, "../src/index.js");
  execFileSync(process.execPath, [bin, "--for", "agents"], {
    cwd: dir,
    encoding: "utf-8",
  });
  const core = "working-in-cli-write";
  assert.ok(fs.existsSync(path.join(dir, ".agents/skills", core, "SKILL.md")));
  assert.ok(fs.existsSync(path.join(dir, ".agents/skills", "running-tests", "SKILL.md")));
});

console.log("");
console.log(`  ${passed} passed, ${failed} failed`);
console.log("");
process.exit(failed ? 1 : 0);
