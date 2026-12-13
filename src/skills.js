"use strict";

const { buildSkillMarkdown, slugifySkillName, clipDescription } = require("./validate");

const USEFUL_SCRIPT = /^(test|lint|format|fmt|check|typecheck|types|tsc|build|dev|start|preview|migrate|db|prisma)/i;

function posixPath(p) {
  return String(p || "").replace(/\\/g, "/");
}

function indexTree(fileTree) {
  const files = [];
  const dirs = [];
  for (const entry of fileTree || []) {
    const p = posixPath(entry.path);
    if (entry.type === "dir") dirs.push(p);
    else files.push(p);
  }
  const fileSet = new Set(files);
  const dirSet = new Set(dirs);
  return {
    files,
    dirs,
    hasFile: (name) =>
      fileSet.has(name) || files.some((f) => f === name || f.endsWith("/" + name)),
    hasDir: (name) =>
      dirSet.has(name) || dirs.some((d) => d === name || d.endsWith("/" + name)),
    hasPath: (prefix) =>
      fileSet.has(prefix) ||
      dirSet.has(prefix) ||
      files.some((f) => f === prefix || f.startsWith(prefix + "/")) ||
      dirs.some((d) => d === prefix || d.startsWith(prefix + "/")),
  };
}

function usefulScripts(analysis) {
  const scripts = analysis.scripts || {};
  return Object.entries(scripts).filter(([name]) => USEFUL_SCRIPT.test(name));
}

function scriptLine(pm, name, cmd) {
  return `- \`${pm} run ${name}\` — \`${cmd}\``;
}

function dbScripts(analysis) {
  return Object.entries(analysis.scripts || {}).filter(
    ([name, cmd]) =>
      /^(db|migrate|seed|prisma|drizzle)\b|:(migrate|seed)\b/i.test(name) ||
      /\b(prisma (migrate|db)|drizzle-kit)\b/.test(cmd),
  );
}

function verifySteps(analysis) {
  const pm = analysis.packageManager || "npm";
  const scripts = analysis.scripts || {};
  const steps = [];
  if (scripts.test) steps.push(`Run tests: \`${pm} run test\``);
  if (scripts.lint) steps.push(`Lint: \`${pm} run lint\``);
  if (scripts.typecheck) steps.push(`Typecheck: \`${pm} run typecheck\``);
  else if (scripts.types) steps.push(`Typecheck: \`${pm} run types\``);
  else if (scripts.tsc) steps.push(`Typecheck: \`${pm} run tsc\``);
  if (scripts.build) steps.push(`Build: \`${pm} run build\``);
  if (steps.length === 0) {
    steps.push("If this change could break behavior, add or run the nearest existing test.");
  }
  return steps;
}

function stackSummary(analysis) {
  return (analysis.stack || []).map((s) => `- ${s}`).join("\n") || "- Unknown stack";
}

function makeWorkingSkill(analysis) {
  const pkgSlug = slugifySkillName(analysis.name, "this-repo");
  const skillName = slugifySkillName(`working-in-${pkgSlug}`, "working-in-this-repo");
  const pm = analysis.packageManager || "npm";
  const scripts = usefulScripts(analysis);
  const scriptBlock =
    scripts.length > 0
      ? scripts.map(([k, v]) => scriptLine(pm, k, v)).join("\n")
      : "- No well-known npm scripts detected. Check package.json before inventing commands.";
  const conventions =
    (analysis.conventions || []).length > 0
      ? analysis.conventions.map((c) => `- ${c}`).join("\n")
      : "- Follow the nearest existing folder for the kind of file you are adding.";
  const rules =
    (analysis.extraRules || []).length > 0
      ? analysis.extraRules.map((r) => `- ${r}`).join("\n")
      : "- Match the style of the file you are editing. Do not introduce a second pattern.";
  const verify = verifySteps(analysis)
    .map((s) => `- ${s}`)
    .join("\n");

  const description = clipDescription(
    `How to make changes in ${analysis.name}: package manager, scripts, folder conventions, and verification. Use when editing this repo, adding files, choosing commands, or deciding where code belongs. Do not use for unrelated libraries or generic language questions.`,
  );

  const body = `# Working in ${analysis.name}

## When to use
Use this skill for implementation work inside this repository: new files, refactors, bug fixes, and command choice.

## When not to use
- The question is about a different codebase or a generic language topic.
- You only need to read one file and the change is a one-line typo.
- A more specific skill in this folder already covers the task (tests, database, UI, Next.js).

## Defaults
- Package manager: \`${pm}\`. Do not suggest a different one.
- Language: ${analysis.language || "unknown"}.
- App type: ${analysis.type || "unknown"}.

## Commands
${scriptBlock}

## Where code goes
${conventions}

## Project rules
${rules}

## Verify before finishing
${verify}

## Do not
- Do not add dependencies unless the task requires them, and ask first if it is unclear.
- Do not edit \`node_modules\`, build output, or lockfiles without a reason.
- Do not copy-paste a new architecture next to an existing one. Extend what is already here.

For the detected stack list, read [references/stack.md](references/stack.md).`;

  const stackMd = `# Detected stack

${stackSummary(analysis)}

## Tooling
- Auth: ${analysis.auth || "not detected"}
- API: ${analysis.api || "not detected"}
- Validation: ${analysis.validation || "not detected"}
- Database: ${analysis.database || "not detected"}
- Tests: ${analysis.testFramework || "not detected"}
- CSS: ${analysis.cssFramework || "not detected"}
- UI: ${analysis.uiLibrary || "not detected"}
- Bundler: ${analysis.bundler || "not detected"}
- Linter: ${analysis.linter || "not detected"}
- Formatter: ${analysis.formatter || "not detected"}
- Deploy: ${analysis.deployment || "not detected"}
${
  analysis.isMonorepo && analysis.packages && analysis.packages.length
    ? `\n## Packages\n${analysis.packages.map((p) => `- \`${p.path}\` — ${p.name}`).join("\n")}\n`
    : ""
}`;

  return {
    id: "working-in-this-repo",
    name: skillName,
    description,
    files: {
      "SKILL.md": buildSkillMarkdown({
        name: skillName,
        description,
        metadata: { generator: "skillbrief", kind: "core" },
        body,
      }),
      "references/stack.md": stackMd.trim() + "\n",
    },
  };
}

function makeNextSkill(analysis, tree) {
  const appRouter =
    tree.hasPath("app") || tree.hasPath("src/app");
  const pagesRouter =
    tree.hasPath("pages") || tree.hasPath("src/pages");
  const routerLabel = appRouter
    ? "App Router"
    : pagesRouter
      ? "Pages Router"
      : "Next.js (router folder not detected)";
  const name = "nextjs-in-this-repo";
  const description = clipDescription(
    `Next.js ${routerLabel} workflows for ${analysis.name}: new pages, server vs client components, and local verify. Use when adding routes, layouts, server actions, or "use client" boundaries. Do not use for plain React SPAs or backend-only changes.`,
  );
  const addPage = appRouter
    ? `1. Put the route under \`app/\` (or \`src/app/\`) as \`page.tsx\` / \`page.js\`.
2. Default to a Server Component. Add \`"use client"\` only for state, effects, or browser APIs.
3. Colocate loading/error UI as \`loading.tsx\` / \`error.tsx\` when the route needs them.
4. Reuse existing layouts instead of wrapping a new root layout.`
    : `1. Add a file under \`pages/\` (or \`src/pages/\`) matching the existing routing pattern.
2. Keep data fetching consistent with neighboring pages (getServerSideProps / getStaticProps / client fetch).
3. Do not introduce App Router folders unless the task is an explicit migration.`;

  const body = `# Next.js in ${analysis.name}

## When to use
Adding or changing routes, layouts, server components, client components, or Next.js data loading.

## When not to use
- The change is unrelated to routing or Next.js APIs (pure lib/utils, database-only, CSS-only).
- The project is not actually Next.js.

## Router
This repo looks like **${routerLabel}**.

## Adding a page
${addPage}

## Server vs client
- Keep data fetching and secrets on the server.
- Do not mark a whole tree as client to fix a single interactive leaf. Split the interactive piece.
${
  analysis.auth
    ? `- Auth: ${analysis.auth}. Use the existing server helpers; do not invent a parallel session check.`
    : ""
}

## Verify
${verifySteps(analysis).map((s) => `- ${s}`).join("\n")}
${analysis.scripts && analysis.scripts.dev ? `- Dev server: \`${analysis.packageManager} run dev\`.` : ""}`;

  return skill(name, description, "next", body);
}

function makeDbSkill(analysis, tree) {
  const name = "database-changes";
  const db = analysis.database;
  const description = clipDescription(
    `${db} changes in ${analysis.name}: schema, migrations, and query access. Use when adding tables, columns, queries, or seed data. Do not use for UI-only or unrelated API work.`,
  );
  let steps = `1. Find the existing schema and query helpers before creating a new data layer.
2. Follow the current ORM/client. Do not add a second database library.
3. Migrate with the project's scripts, then run tests.`;
  if (/prisma/i.test(db || "")) {
    const schema = tree.hasFile("schema.prisma")
      ? "Edit the existing Prisma schema (often `prisma/schema.prisma`)."
      : "Edit the Prisma schema in the existing prisma directory.";
    steps = `1. ${schema}
2. Run the migration with the script in package.json (see Commands below if listed).
3. Access data only through the existing Prisma client. Do not write ad-hoc SQL unless the repo already does.`;
  } else if (/drizzle/i.test(db || "")) {
    steps = `1. Change schema files next to the existing Drizzle schema.
2. Generate/run migrations with the repo's drizzle scripts.
3. Use the existing db client. Keep SQL-first style consistent with neighboring queries.`;
  } else if (/supabase/i.test(db || "")) {
    steps = `1. Prefer the existing Supabase client helpers.
2. Do not embed service-role keys in client code.
3. Match how neighboring features read/write tables.`;
  }

  const found = dbScripts(analysis);
  const commands = found.length
    ? `\n## Commands\n${found.map(([k, v]) => scriptLine(analysis.packageManager || "npm", k, v)).join("\n")}\n`
    : "";

  const body = `# Database changes (${db})

## When to use
Schema edits, migrations, queries, seed data, or anything that touches persistent storage.

## When not to use
Pure presentation changes, copy updates, or refactors that never touch data.

## Steps
${steps}
${commands}
## Verify
${verifySteps(analysis).map((s) => `- ${s}`).join("\n")}`;

  return skill(name, description, "database", body);
}

function makeTestSkill(analysis) {
  const name = "running-tests";
  const fw = analysis.testFramework;
  const pm = analysis.packageManager || "npm";
  const description = clipDescription(
    `How to run and add ${fw} tests in ${analysis.name}. Use when writing tests, fixing CI failures, or checking a change. Do not use for production-only feature work that does not need a test.`,
  );
  const testCmd = analysis.scripts && analysis.scripts.test
    ? `${pm} run test`
    : `the existing ${fw} command`;
  const body = `# Tests (${fw})

## When to use
Adding tests, debugging a failing suite, or verifying a behavior change.

## When not to use
The task is unrelated to tests and you are not being asked to verify behavior.

## How
1. Put new tests next to existing ones (same folder naming: \`*.test.*\`, \`*.spec.*\`, or \`__tests__\`).
2. Copy the nearest similar test for imports, setup, and assertions.
3. Run \`${testCmd}\`. Prefer the file-level filter if the full suite is slow.
4. Do not snapshot giant UI trees unless the repo already does.

## Verify
- \`${testCmd}\` passes for the files you touched.`;

  return skill(name, description, "test", body);
}

function makeUiSkill(analysis) {
  const name = "styling-ui";
  const bits = [analysis.cssFramework, analysis.uiLibrary].filter(Boolean).join(" + ");
  const description = clipDescription(
    `UI and styling in ${analysis.name} using ${bits}. Use when adding components, layout, or visual changes. Do not use for backend, schema, or API-only work.`,
  );
  const rules = [];
  if (/tailwind/i.test(analysis.cssFramework || "")) {
    rules.push("Use Tailwind utilities. Avoid new CSS files and inline style objects unless neighbors already use them.");
  }
  if (/shadcn/i.test(analysis.uiLibrary || "")) {
    rules.push("Reuse components in `/components/ui` (or the existing UI kit folder) before creating a new primitive.");
  }
  if (analysis.uiLibrary && !/shadcn/i.test(analysis.uiLibrary)) {
    rules.push(`Prefer ${analysis.uiLibrary} primitives already in the repo.`);
  }
  if (rules.length === 0) {
    rules.push("Match the styling approach of the nearest component.");
  }

  const body = `# UI and styling (${bits})

## When to use
New or changed components, layout, spacing, theming, or visual bugs.

## When not to use
Server logic, database, or API work with no UI.

## Rules
${rules.map((r) => `- ${r}`).join("\n")}

## Steps
1. Find a similar existing screen/component and copy its structure.
2. Do not introduce a second UI library.
3. Keep class/markup density similar to neighboring files.

## Verify
- Check the changed screen still renders (dev server or component test if present).`;

  return skill(name, description, "ui", body);
}

function makeApiSkill(analysis) {
  const name = "api-changes";
  const api = analysis.api || analysis.type;
  const description = clipDescription(
    `API changes in ${analysis.name} (${api}). Use when adding endpoints, tRPC procedures, handlers, or server routes. Do not use for frontend-only styling.`,
  );
  const extra = /tRPC/i.test(String(api))
    ? "Use tRPC for internal APIs. Do not add a parallel REST handler for the same feature."
    : "Follow the existing handler/router pattern. Put new routes next to similar ones.";
  const body = `# API changes (${api})

## When to use
New or changed HTTP/RPC endpoints, input validation, or server handlers.

## When not to use
Pure UI work, or database schema work that has its own skill.

## Rules
- ${extra}
${analysis.validation ? `- Validate inputs with ${analysis.validation}.` : "- Validate inputs the same way neighboring handlers do."}
${analysis.auth ? `- Auth: ${analysis.auth}. Guard routes the same way existing private routes are guarded.` : ""}

## Verify
${verifySteps(analysis).map((s) => `- ${s}`).join("\n")}`;

  return skill(name, description, "api", body);
}

function makeAuthSkill(analysis) {
  const name = "auth-changes";
  const description = clipDescription(
    `Authentication in ${analysis.name} via ${analysis.auth}. Use when changing login, session, guards, or protected routes. Do not use for unrelated feature work.`,
  );
  const body = `# Auth (${analysis.auth})

## When to use
Login, session, authorization, protected pages/APIs, or role checks.

## When not to use
Features that never touch identity or permissions.

## Rules
- Use the existing ${analysis.auth} helpers. Do not add a second auth library.
- Keep secrets on the server. Do not expose private keys to the client.
- Copy the nearest protected route/handler for the guard pattern.

## Verify
${verifySteps(analysis).map((s) => `- ${s}`).join("\n")}`;

  return skill(name, description, "auth", body);
}

function skill(name, description, kind, body) {
  return {
    id: name,
    name,
    description,
    files: {
      "SKILL.md": buildSkillMarkdown({
        name,
        description,
        metadata: { generator: "skillbrief", kind },
        body,
      }),
    },
  };
}

function isNext(analysis) {
  return /next\.js/i.test(analysis.type || "");
}

function isHttpApi(analysis) {
  const blob = `${analysis.api || ""} ${analysis.type || ""}`;
  return /tRPC|Express|Fastify|Hono|Nest|Koa/i.test(blob);
}

function planSkills(analysis, fileTree) {
  const tree = indexTree(fileTree);
  const planned = [makeWorkingSkill(analysis)];

  if (isNext(analysis)) planned.push(makeNextSkill(analysis, tree));
  if (analysis.database) planned.push(makeDbSkill(analysis, tree));
  if (analysis.testFramework || (analysis.scripts && analysis.scripts.test)) {
    planned.push(
      makeTestSkill({
        ...analysis,
        testFramework: analysis.testFramework || "package.json test script",
      }),
    );
  }
  if (analysis.cssFramework || analysis.uiLibrary) planned.push(makeUiSkill(analysis));
  if (isHttpApi(analysis)) planned.push(makeApiSkill(analysis));
  if (analysis.auth) planned.push(makeAuthSkill(analysis));

  return planned;
}

function filterSkills(planned, only) {
  if (!only || only.length === 0) return planned;
  const wanted = new Set(only);
  return planned.filter((s) => wanted.has(s.id) || wanted.has(s.name));
}

module.exports = {
  planSkills,
  filterSkills,
  usefulScripts,
  indexTree,
  slugifySkillName,
};
