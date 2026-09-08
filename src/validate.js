"use strict";

const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function slugifySkillName(raw, fallback = "project-skill") {
  const slug = String(raw || "")
    .toLowerCase()
    .replace(/^@/, "")
    .replace(/[/_.]+/g, "-")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 64);
  if (NAME_RE.test(slug)) return slug;
  const safe = fallback.replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-");
  return NAME_RE.test(safe) ? safe.slice(0, 64) : "project-skill";
}

function clipDescription(text) {
  const value = String(text || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!value) return "Use this skill when working in this repository.";
  if (value.length <= 1024) return value;
  return value.slice(0, 1021) + "...";
}

function yamlQuote(value) {
  return JSON.stringify(String(value));
}

function parseFrontmatter(markdown) {
  const match = String(markdown || "").match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) return null;
  const fields = {};
  let metadata = null;
  let inMetadata = false;
  for (const line of match[1].split("\n")) {
    if (inMetadata) {
      const nested = line.match(/^\s+([A-Za-z0-9_-]+):\s*(.*)$/);
      if (nested) {
        metadata[nested[1]] = unquote(nested[2]);
        continue;
      }
      inMetadata = false;
    }
    const top = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!top) continue;
    if (top[1] === "metadata" && top[2] === "") {
      inMetadata = true;
      metadata = {};
      continue;
    }
    fields[top[1]] = unquote(top[2]);
  }
  if (metadata) fields.metadata = metadata;
  return { fields, body: match[2] };
}

function unquote(raw) {
  const value = String(raw || "").trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    try {
      return JSON.parse(value.startsWith("'") ? `"${value.slice(1, -1)}"` : value);
    } catch {
      return value.slice(1, -1);
    }
  }
  return value;
}

function validateSkill(skill, { directoryName } = {}) {
  const errors = [];
  const name = skill && skill.name;
  const description = skill && skill.description;
  const files = (skill && skill.files) || {};
  const markdown = files["SKILL.md"];

  if (!markdown) errors.push("missing SKILL.md");
  if (!name) errors.push("missing name");
  else {
    if (name.length < 1 || name.length > 64) errors.push("name must be 1-64 characters");
    if (!NAME_RE.test(name)) {
      errors.push(
        "name must be lowercase alphanumeric with single hyphens (no leading, trailing, or consecutive hyphens)",
      );
    }
    if (directoryName && name !== directoryName) {
      errors.push(`name "${name}" must match directory "${directoryName}"`);
    }
  }

  if (!description) errors.push("missing description");
  else {
    if (description.length < 1 || description.length > 1024) {
      errors.push("description must be 1-1024 characters");
    }
  }

  if (markdown) {
    const parsed = parseFrontmatter(markdown);
    if (!parsed) errors.push("SKILL.md must start with YAML frontmatter");
    else {
      if (parsed.fields.name !== name) {
        errors.push("frontmatter name must match skill.name");
      }
      if (parsed.fields.description !== description) {
        errors.push("frontmatter description must match skill.description");
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

function buildSkillMarkdown({ name, description, metadata, body }) {
  const desc = clipDescription(description);
  const metaLines = Object.entries(metadata || {})
    .map(([k, v]) => `  ${k}: ${yamlQuote(v)}`)
    .join("\n");
  const metaBlock = metaLines ? `metadata:\n${metaLines}\n` : "";
  return `---
name: ${name}
description: ${yamlQuote(desc)}
${metaBlock}---

${String(body || "").trim()}\n`;
}

module.exports = {
  NAME_RE,
  slugifySkillName,
  clipDescription,
  yamlQuote,
  parseFrontmatter,
  validateSkill,
  buildSkillMarkdown,
};
