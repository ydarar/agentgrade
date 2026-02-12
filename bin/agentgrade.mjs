#!/usr/bin/env node

import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cp, mkdir, rm, stat } from "node:fs/promises";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const packageRoot = path.resolve(__dirname, "..");
const sourceSkillDir = path.join(packageRoot, "skills", "agentgrade");
const codexHome = process.env.CODEX_HOME
  ? path.resolve(process.env.CODEX_HOME)
  : path.join(os.homedir(), ".codex");
const targetSkillDir = path.join(codexHome, "skills", "agentgrade");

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
  where      Print install target path
  help       Show this help

Environment:
  CODEX_HOME Override Codex home directory (default: ~/.codex)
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

  await mkdir(path.dirname(targetSkillDir), { recursive: true });
  await rm(targetSkillDir, { recursive: true, force: true });
  await cp(sourceSkillDir, targetSkillDir, { recursive: true });

  console.log("Installed skill: agentgrade");
  console.log(`Target: ${targetSkillDir}`);
  console.log("Use in your runtime: $agentgrade");
}

async function uninstallSkill() {
  await rm(targetSkillDir, { recursive: true, force: true });
  console.log("Removed skill: agentgrade");
  console.log(`Target: ${targetSkillDir}`);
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
    console.log(targetSkillDir);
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
