import { Command } from "commander";
import { createRequire } from "node:module";
import { createInterface } from "node:readline/promises";
import process from "node:process";
import { confirmProceed, getAbortReason } from "./cli-flow.js";
import {
  buildSessionEndHookCommand,
  describeInitPlan,
  describeUninstallPlan,
  getAgentgradeStatus,
  getDefaultClaudeSettingsPath,
  installSessionEndHook,
  launchWorkbench,
  configureByokProject,
  runByok,
  runDoctor,
  runSessionEndHook,
  uninstallSessionEndHook
} from "./runtime/index.js";
import type { ByokProvider, ByokRunResult } from "./types/index.js";

const requireFromHere = createRequire(import.meta.url);
const cliPackageJson = requireFromHere("../package.json") as {
  version?: string;
};
const CLI_VERSION = typeof cliPackageJson.version === "string" ? cliPackageJson.version : "0.0.0";

interface InitCommandOptions {
  config?: string;
  project?: string;
  yes?: boolean;
}

interface StatusCommandOptions {
  project?: string;
  config?: string;
}

interface WebCommandOptions {
  project?: string;
  config?: string;
  host?: string;
  port?: number;
  open?: boolean;
  mock?: boolean;
}

interface ByokCommandOptions {
  project?: string;
  config?: string;
  provider?: ByokProvider;
  model?: string;
  format?: "json" | "text";
  write?: boolean;
  yes?: boolean;
}

type AskConfirmation = (prompt: string) => Promise<string>;

interface CliDependencies {
  buildSessionEndHookCommand: typeof buildSessionEndHookCommand;
  getDefaultClaudeSettingsPath: typeof getDefaultClaudeSettingsPath;
  installSessionEndHook: typeof installSessionEndHook;
  uninstallSessionEndHook: typeof uninstallSessionEndHook;
  runSessionEndHook: typeof runSessionEndHook;
  getAgentgradeStatus: typeof getAgentgradeStatus;
  runDoctor: typeof runDoctor;
  configureByokProject: typeof configureByokProject;
  runByok: typeof runByok;
  launchWorkbench: typeof launchWorkbench;
}

const defaultDependencies: CliDependencies = {
  buildSessionEndHookCommand,
  getDefaultClaudeSettingsPath,
  installSessionEndHook,
  uninstallSessionEndHook,
  runSessionEndHook,
  getAgentgradeStatus,
  runDoctor,
  configureByokProject,
  runByok,
  launchWorkbench
};

export interface CreateCliProgramOptions {
  askConfirmation?: AskConfirmation;
  dependencies?: Partial<CliDependencies>;
}

async function defaultAskConfirmation(prompt: string): Promise<string> {
  const input = process.stdin;
  const output = process.stdout;

  const rl = createInterface({ input, output });
  try {
    return await rl.question(prompt);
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

function printJson(value: unknown): void {
  console.log(JSON.stringify(value, null, 2));
}

function parsePort(value: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error("Port must be an integer between 1 and 65535.");
  }
  return parsed;
}

function parseByokProvider(value: string): ByokProvider {
  const normalized = value.trim().toLowerCase();
  if (normalized === "openai" || normalized === "anthropic") {
    return normalized;
  }
  throw new Error("Provider must be one of: openai, anthropic.");
}

function parseByokFormat(value: string): "json" | "text" {
  const normalized = value.trim().toLowerCase();
  if (normalized === "json" || normalized === "text") {
    return normalized;
  }
  throw new Error("Format must be one of: json, text.");
}

function byokRecommendationCount(result: ByokRunResult): number {
  if (!result.byok) {
    return 0;
  }
  return result.byok.core.length + result.byok.highLeverage.length + result.byok.optional.length;
}

function printByokText(result: ByokRunResult): void {
  console.log(`Project: ${result.projectPath}`);
  console.log(`Provider: ${result.provider ?? "none"}`);
  console.log(`Model: ${result.model ?? "n/a"}`);
  console.log(`Key present: ${result.keyPresent ? "yes" : "no"}`);
  if (!result.byok) {
    console.log("No BYOK recommendation payload was produced.");
  } else {
    console.log(
      `Archetype: ${result.byok.projectInference.archetype} (${result.byok.projectInference.confidence.toFixed(2)})`
    );
    console.log(`Recommendations: ${byokRecommendationCount(result)}`);
    console.log(
      `Tier counts: core=${result.byok.core.length}, high_leverage=${result.byok.highLeverage.length}, optional=${result.byok.optional.length}`
    );
    if (result.byok.degradedReason) {
      console.log(`Degraded: ${result.byok.degradedReason}`);
    }
    if (result.byok.configPatchPreview) {
      console.log(`Patch target: ${result.byok.configPatchPreview.targetPath}`);
      console.log(`Patch operations: ${result.byok.configPatchPreview.operations.length}`);
    }
  }
  if (result.patchApplied) {
    console.log(`Applied MCP patch: ${result.patchPath}`);
  }
  for (const warning of result.warnings) {
    console.log(`Warning: ${warning}`);
  }
}

function parseSetupProvider(value: string): ByokProvider | null {
  const normalized = value.trim().toLowerCase();
  if (normalized === "openai" || normalized === "anthropic") {
    return normalized;
  }
  return null;
}

export function createCliProgram(options: CreateCliProgramOptions = {}): Command {
  const askConfirmation = options.askConfirmation ?? defaultAskConfirmation;
  const deps: CliDependencies = {
    ...defaultDependencies,
    ...(options.dependencies ?? {})
  };
  const program = new Command();

  program.name("agentgrade").description("Agentgrade background hook setup").version(CLI_VERSION);

  program
    .command("init")
    .description("Install/update Claude Code SessionEnd hook")
    .option("--config <path>", "Custom Claude settings JSON path")
    .option("--project <path>", "Project path for optional BYOK setup (default: current directory)")
    .option("-y, --yes", "Skip confirmation prompt")
    .action(async (options: InitCommandOptions) => {
      const configPath = options.config ?? deps.getDefaultClaudeSettingsPath();
      const projectPath = options.project ?? process.cwd();
      const command = deps.buildSessionEndHookCommand();

      printInitPlan(configPath, command);

      if (!options.yes) {
        const context = {
          inputIsTTY: process.stdin.isTTY === true,
          outputIsTTY: process.stdout.isTTY === true
        };
        const accepted = await confirmProceed("Proceed with this change? [y/N] ", context, askConfirmation);
        const abortReason = getAbortReason({
          accepted,
          context
        });
        if (abortReason) {
          if (abortReason === "non_interactive") {
            console.error("Init aborted in non-interactive mode. Re-run with --yes to apply.");
            process.exitCode = 1;
            return;
          }
          console.log("Init cancelled. No files were changed.");
          return;
        }
      }

      try {
        const result = await deps.installSessionEndHook({ configPath });
        if (result.changed) {
          console.log(`Updated ${result.configPath}`);
          console.log("Agentgrade SessionEnd hook is now installed.");
        } else {
          console.log(`No changes made: hook already configured in ${result.configPath}`);
        }

        if (!options.yes) {
          const context = {
            inputIsTTY: process.stdin.isTTY === true,
            outputIsTTY: process.stdout.isTTY === true
          };
          const configureByokNow = await confirmProceed(
            "Configure a BYOK provider key for this project now? [y/N] ",
            context,
            askConfirmation
          );
          if (configureByokNow) {
            const providerInput = await askConfirmation("Provider [openai|anthropic]: ");
            const provider = parseSetupProvider(providerInput);
            if (!provider) {
              console.log("Skipped BYOK setup: provider must be openai or anthropic.");
              return;
            }

            const key = (await askConfirmation(`${provider} API key (input visible): `)).trim();
            if (key.length === 0) {
              console.log("Skipped BYOK setup: no key entered.");
              return;
            }

            const model = (await askConfirmation("Model override (optional, Enter for default): ")).trim();
            const setupResult = await deps.configureByokProject({
              projectPath,
              provider,
              apiKey: key,
              model: model.length > 0 ? model : undefined
            });
            console.log(`Saved BYOK config to ${setupResult.path}`);
            console.log("BYOK keys are recommended for higher-confidence analysis, not required.");
          }
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`Init failed: ${message}`);
        process.exitCode = 1;
      }
    });

  program
    .command("status")
    .description("Show agentgrade runtime status for a project")
    .option("--project <path>", "Project path to inspect")
    .option("--config <path>", "Custom Claude settings JSON path")
    .action(async (options: StatusCommandOptions) => {
      try {
        const result = await deps.getAgentgradeStatus({
          projectPath: options.project,
          configPath: options.config
        });
        printJson(result);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`Status failed: ${message}`);
        process.exitCode = 1;
      }
    });

  program
    .command("doctor")
    .description("Run setup diagnostics for hook-based background analysis")
    .option("--project <path>", "Project path to inspect")
    .option("--config <path>", "Custom Claude settings JSON path")
    .action(async (options: StatusCommandOptions) => {
      try {
        const report = await deps.runDoctor({
          projectPath: options.project,
          configPath: options.config
        });
        printJson(report);
        if (report.summary.fail > 0) {
          process.exitCode = 1;
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`Doctor failed: ${message}`);
        process.exitCode = 1;
      }
    });

  program
    .command("byok")
    .description("Run provider-keyed LLM intelligence and MCP recommendations")
    .option("--project <path>", "Project path to inspect")
    .option("--config <path>", "Custom Claude settings JSON path")
    .option("--provider <provider>", "Provider to use (openai|anthropic)", parseByokProvider)
    .option("--model <id>", "Model ID override for the selected provider")
    .option("--format <format>", "Output format (json|text)", parseByokFormat, "text")
    .option("--write", "Write MCP patch preview to config")
    .option("-y, --yes", "Skip confirmation prompt for --write")
    .action(async (options: ByokCommandOptions) => {
      if (options.write && !options.yes) {
        const context = {
          inputIsTTY: process.stdin.isTTY === true,
          outputIsTTY: process.stdout.isTTY === true
        };
        const accepted = await confirmProceed("Apply MCP patch preview to disk? [y/N] ", context, askConfirmation);
        const abortReason = getAbortReason({
          accepted,
          context
        });
        if (abortReason) {
          if (abortReason === "non_interactive") {
            console.error("BYOK write aborted in non-interactive mode. Re-run with --yes to apply.");
            process.exitCode = 1;
            return;
          }
          console.log("BYOK write cancelled. No files were changed.");
          return;
        }
      }

      try {
        const result = await deps.runByok({
          projectPath: options.project,
          configPath: options.config,
          provider: options.provider,
          model: options.model,
          write: options.write === true
        });

        if (options.format === "json") {
          printJson(result);
        } else {
          printByokText(result);
        }

      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`BYOK failed: ${message}`);
        process.exitCode = 1;
      }
    });

  program
    .command("web")
    .description("Launch local agentgrade dashboard for the current project")
    .option("--project <path>", "Project path to inspect")
    .option("--config <path>", "Custom Claude settings JSON path")
    .option("--host <host>", "Host interface for local server", "127.0.0.1")
    .option("--port <number>", "Port for local server", parsePort, 4210)
    .option("--no-open", "Do not open browser automatically")
    .option("--mock", "Enable demo data when analysis files are missing")
    .action(async (options: WebCommandOptions) => {
      const projectPath = options.project ?? process.cwd();
      const host = options.host ?? "127.0.0.1";
      const port = options.port ?? 4210;
      const open = options.open !== false;
      const useMockData = options.mock === true;

      try {
        const status = await deps.getAgentgradeStatus({
          projectPath,
          configPath: options.config
        });

        if (!status.hookInstalled) {
          console.log("Claude SessionEnd hook is not installed. Run `agentgrade init` to collect session analyses.");
        }
        if (status.analyses.total === 0) {
          console.log("No local analysis files found in .agentgrade/sessions yet.");
        }

        const url = `http://${host}:${port}`;
        console.log(`Launching workbench at ${url}`);

        await deps.launchWorkbench({
          projectPath,
          host,
          port,
          open,
          useMockData
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`Web failed: ${message}`);
        process.exitCode = 1;
      }
    });

  program
    .command("hook-session-end", { hidden: true })
    .description("Internal command used by Claude Code hooks")
    .action(async () => {
      try {
        await deps.runSessionEndHook();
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
      const configPath = options.config ?? deps.getDefaultClaudeSettingsPath();
      printUninstallPlan(configPath);

      if (!options.yes) {
        const context = {
          inputIsTTY: process.stdin.isTTY === true,
          outputIsTTY: process.stdout.isTTY === true
        };
        const accepted = await confirmProceed("Proceed with this change? [y/N] ", context, askConfirmation);
        const abortReason = getAbortReason({
          accepted,
          context
        });
        if (abortReason) {
          if (abortReason === "non_interactive") {
            console.error("Uninstall aborted in non-interactive mode. Re-run with --yes to apply.");
            process.exitCode = 1;
            return;
          }
          console.log("Uninstall cancelled. No files were changed.");
          return;
        }
      }

      try {
        const result = await deps.uninstallSessionEndHook({ configPath });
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

  return program;
}

export async function runCli(argv: string[] = process.argv): Promise<void> {
  const program = createCliProgram();
  await program.parseAsync(argv);
}
