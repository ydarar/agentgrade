#!/usr/bin/env node

import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cp, mkdir, rm, stat } from "node:fs/promises";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const packageRoot = path.resolve(__dirname, "..");
const sourceSkillDir = path.join(packageRoot, "skills", "agentgrade");
const targetSkillDirs = [
  path.join(os.homedir(), ".codex", "skills", "agentgrade"),
  path.join(os.homedir(), ".claude", "skills", "agentgrade")
];

function printHelp() {
  console.log(`agentgrade - skill installer

Usage:
  npx agentgrade [install]
  npx agentgrade uninstall
  npx agentgrade where
  npx agentgrade help

Commands:
  install    Install or replace the agentgrade skill (default)
  uninstall  Remove the installed agentgrade skill
  where      Print install target paths
  help       Show this help
`);
}

async function ensureSourceSkill() {
  try {
    const info = await stat(sourceSkillDir);
    if (!info.isDirectory()) {
      throw new Error("not a directory");
    }
  } catch {
    console.error(`Error: skill source not found at ${sourceSkillDir}`);
    process.exitCode = 1;
    return false;
  }
  return true;
}

async function installSkill() {
  const ok = await ensureSourceSkill();
  if (!ok) {
    return;
  }

  for (const targetSkillDir of targetSkillDirs) {
    await mkdir(path.dirname(targetSkillDir), { recursive: true });
    await rm(targetSkillDir, { recursive: true, force: true });
    await cp(sourceSkillDir, targetSkillDir, { recursive: true });
  }

  console.log("Installed skill: agentgrade");
  for (const targetSkillDir of targetSkillDirs) {
    console.log(`Target: ${targetSkillDir}`);
  }
  console.log("Use in Claude Code/Codex runtime: $agentgrade");
}

async function uninstallSkill() {
  for (const targetSkillDir of targetSkillDirs) {
    await rm(targetSkillDir, { recursive: true, force: true });
  }
  console.log("Removed skill: agentgrade");
  for (const targetSkillDir of targetSkillDirs) {
    console.log(`Target: ${targetSkillDir}`);
  }
}

async function main() {
  const cmd = (process.argv[2] ?? "install").toLowerCase();

  if (cmd === "install") {
    await installSkill();
    return;
  }

  if (cmd === "uninstall") {
    await uninstallSkill();
    return;
  }

  if (cmd === "where") {
    console.log(targetSkillDirs.join("\n"));
    return;
  }

  if (cmd === "help" || cmd === "--help" || cmd === "-h") {
    printHelp();
    return;
  }

  console.error(`Unknown command: ${cmd}`);
  printHelp();
  process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
