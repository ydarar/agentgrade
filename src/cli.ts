#!/usr/bin/env node

import { Command } from "commander";
import { createInterface } from "node:readline/promises";
import process from "node:process";
import {
  buildSessionEndHookCommand,
  describeUninstallPlan,
  describeInitPlan,
  getDefaultClaudeSettingsPath,
  installSessionEndHook,
  uninstallSessionEndHook
} from "./hooks/init.js";
import { runSessionEndHook } from "./hooks/runner.js";

interface InitCommandOptions {
  config?: string;
  yes?: boolean;
}

async function confirmProceed(prompt: string): Promise<boolean> {
  const input = process.stdin;
  const output = process.stdout;

  if (!input.isTTY || !output.isTTY) {
    return false;
  }

  const rl = createInterface({ input, output });
  try {
    const answer = (await rl.question(prompt)).trim().toLowerCase();
    return answer === "y" || answer === "yes";
  } finally {
    rl.close();
  }
}

function printInitPlan(configPath: string, command: string): void {
  console.log("agentgrade init will update Claude hook configuration.");
  for (const line of describeInitPlan(configPath, command)) {
    console.log(`- ${line}`);
  }
}

function printUninstallPlan(configPath: string): void {
  console.log("agentgrade uninstall will update Claude hook configuration.");
  for (const line of describeUninstallPlan(configPath)) {
    console.log(`- ${line}`);
  }
}

const program = new Command();

program.name("agentgrade").description("Agentgrade background hook setup");

program
  .command("init")
  .description("Install/update Claude Code SessionEnd hook")
  .option("--config <path>", "Custom Claude settings JSON path")
  .option("-y, --yes", "Skip confirmation prompt")
  .action(async (options: InitCommandOptions) => {
    const configPath = options.config ?? getDefaultClaudeSettingsPath();
    const command = buildSessionEndHookCommand();

    printInitPlan(configPath, command);

    if (!options.yes) {
      const accepted = await confirmProceed("Proceed with this change? [y/N] ");
      if (!accepted) {
        if (!process.stdin.isTTY || !process.stdout.isTTY) {
          console.error("Init aborted in non-interactive mode. Re-run with --yes to apply.");
          process.exitCode = 1;
          return;
        }
        console.log("Init cancelled. No files were changed.");
        return;
      }
    }

    try {
      const result = await installSessionEndHook({ configPath });
      if (result.changed) {
        console.log(`Updated ${result.configPath}`);
        console.log("Agentgrade SessionEnd hook is now installed.");
      } else {
        console.log(`No changes made: hook already configured in ${result.configPath}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Init failed: ${message}`);
      process.exitCode = 1;
    }
  });

program
  .command("hook-session-end")
  .description("Internal command used by Claude Code hooks")
  .action(async () => {
    try {
      await runSessionEndHook();
    } catch {
      process.exit(0);
    }
  });

program
  .command("uninstall")
  .description("Remove agentgrade Claude Code SessionEnd hook")
  .option("--config <path>", "Custom Claude settings JSON path")
  .option("-y, --yes", "Skip confirmation prompt")
  .action(async (options: InitCommandOptions) => {
    const configPath = options.config ?? getDefaultClaudeSettingsPath();
    printUninstallPlan(configPath);

    if (!options.yes) {
      const accepted = await confirmProceed("Proceed with this change? [y/N] ");
      if (!accepted) {
        if (!process.stdin.isTTY || !process.stdout.isTTY) {
          console.error("Uninstall aborted in non-interactive mode. Re-run with --yes to apply.");
          process.exitCode = 1;
          return;
        }
        console.log("Uninstall cancelled. No files were changed.");
        return;
      }
    }

    try {
      const result = await uninstallSessionEndHook({ configPath });
      if (result.changed) {
        console.log(`Updated ${result.configPath}`);
        console.log("Agentgrade SessionEnd hook has been removed.");
      } else {
        console.log(`No changes made: no agentgrade hook found in ${result.configPath}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Uninstall failed: ${message}`);
      process.exitCode = 1;
    }
  });

await program.parseAsync(process.argv);
