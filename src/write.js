"use strict";

const fs = require("fs");
const path = require("path");
const { validateSkill } = require("./validate");

const TARGETS = {
  agents: ".agents/skills",
  cursor: ".cursor/skills",
  claude: ".claude/skills",
};

const PRESET_IDS = Object.keys(TARGETS);

function resolveTargets(forValue) {
  const raw = String(forValue || "agents,cursor")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const warnings = [];
  const ids = [];

  for (const id of raw) {
    if (id === "all") {
      for (const preset of PRESET_IDS) {
        if (!ids.includes(preset)) ids.push(preset);
      }
      continue;
    }
    if (!TARGETS[id]) {
      warnings.push(`Unknown --for target "${id}". Use: ${PRESET_IDS.join(", ")}, all`);
      continue;
    }
    if (!ids.includes(id)) ids.push(id);
  }

  if (ids.length === 0) {
    ids.push("agents", "cursor");
    warnings.push("No valid --for targets; defaulting to agents,cursor");
  }

  return { ids, warnings };
}

function writeSkills({
  outputDir,
  skills,
  targets,
  force = false,
  update = false,
  dryRun = false,
}) {
  const results = [];

  for (const skill of skills) {
    const check = validateSkill(skill, { directoryName: skill.name });
    if (!check.ok) {
      results.push({
        skill: skill.name,
        status: "invalid",
        errors: check.errors,
      });
      continue;
    }

    for (const targetId of targets) {
      const relDir = path.join(TARGETS[targetId], skill.name);
      const destDir = path.join(outputDir, relDir);
      const skillMdPath = path.join(destDir, "SKILL.md");
      const exists = fs.existsSync(skillMdPath);

      if (exists && !force) {
        results.push({
          skill: skill.name,
          target: targetId,
          status: "skipped",
          path: path.join(relDir, "SKILL.md"),
          reason: update
            ? "already exists (--update keeps it)"
            : "already exists (use --force to overwrite)",
        });
        continue;
      }

      const files = [];
      if (!dryRun) {
        try {
          fs.mkdirSync(destDir, { recursive: true });
          for (const [rel, content] of Object.entries(skill.files)) {
            const full = path.join(destDir, rel);
            fs.mkdirSync(path.dirname(full), { recursive: true });
            fs.writeFileSync(full, content, "utf-8");
            files.push(path.join(relDir, rel));
          }
        } catch (err) {
          results.push({
            skill: skill.name,
            target: targetId,
            status: "error",
            path: path.join(relDir, "SKILL.md"),
            reason: err.message,
          });
          continue;
        }
      } else {
        for (const rel of Object.keys(skill.files)) {
          files.push(path.join(relDir, rel));
        }
      }

      results.push({
        skill: skill.name,
        target: targetId,
        status: dryRun ? "dry-run" : exists ? "overwritten" : "written",
        path: path.join(relDir, "SKILL.md"),
        files,
      });
    }
  }

  return results;
}

module.exports = {
  TARGETS,
  PRESET_IDS,
  resolveTargets,
  writeSkills,
};
