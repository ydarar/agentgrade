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
  runDoctor,
  runSessionEndHook,
  uninstallSessionEndHook
} from "./runtime/index.js";
import type { ByokProvider } from "./types/index.js";

const requireFromHere = createRequire(import.meta.url);
const cliPackageJson = requireFromHere("../package.json") as {
  version?: string;
};
const CLI_VERSION = typeof cliPackageJson.version === "string" ? cliPackageJson.version : "0.0.0";

interface InitCommandOptions {
  config?: string;
  project?: string;
  yes?: boolean;
  setApi?: boolean;
  provider?: ByokProvider;
  apiKey?: string;
  model?: string;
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

interface DoctorCommandOptions extends StatusCommandOptions {
  online?: boolean;
}

type AskInput = (prompt: string) => Promise<string>;

interface CliDependencies {
  buildSessionEndHookCommand: typeof buildSessionEndHookCommand;
  getDefaultClaudeSettingsPath: typeof getDefaultClaudeSettingsPath;
  installSessionEndHook: typeof installSessionEndHook;
  uninstallSessionEndHook: typeof uninstallSessionEndHook;
  runSessionEndHook: typeof runSessionEndHook;
  getAgentgradeStatus: typeof getAgentgradeStatus;
  runDoctor: typeof runDoctor;
  configureByokProject: typeof configureByokProject;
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
  launchWorkbench
};

export interface CreateCliProgramOptions {
  askConfirmation?: AskInput;
  askSecret?: AskInput;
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

async function defaultAskSecret(prompt: string): Promise<string> {
  const input = process.stdin;
  const output = process.stdout;
  if (!(input.isTTY === true && output.isTTY === true && typeof input.setRawMode === "function")) {
    return defaultAskConfirmation(prompt);
  }

  return new Promise((resolve, reject) => {
    const characters: string[] = [];
    const wasRaw = input.isRaw === true;

    const cleanup = () => {
      input.off("data", onData);
      if (!wasRaw) {
        input.setRawMode(false);
      }
      input.pause();
    };

    const finish = (value: string) => {
      cleanup();
      output.write("\n");
      resolve(value);
    };

    const fail = (message: string) => {
      cleanup();
      output.write("\n");
      reject(new Error(message));
    };

    const onData = (chunk: Buffer | string) => {
      const value = typeof chunk === "string" ? chunk : chunk.toString("utf8");
      for (const char of value) {
        if (char === "\r" || char === "\n") {
          finish(characters.join(""));
          return;
        }
        if (char === "\u0003") {
          fail("Input cancelled.");
          return;
        }
        if (char === "\u007f" || char === "\b") {
          if (characters.length > 0) {
            characters.pop();
          }
          continue;
        }
        if (char === "\u001b") {
          continue;
        }
        if (char >= " ") {
          characters.push(char);
        }
      }
    };

    output.write(prompt);
    if (!wasRaw) {
      input.setRawMode(true);
    }
    input.resume();
    input.on("data", onData);
  });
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

function parseSetupProvider(value: string): ByokProvider | undefined {
  const normalized = value.trim().toLowerCase();
  if (normalized === "openai" || normalized === "anthropic") {
    return normalized;
  }
  return undefined;
}

export function createCliProgram(options: CreateCliProgramOptions = {}): Command {
  const askConfirmation = options.askConfirmation ?? defaultAskConfirmation;
  const askSecret = options.askSecret ?? defaultAskSecret;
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
    .option("--set-api", "Configure/update BYOK API key for this project")
    .option("--provider <provider>", "BYOK provider (openai|anthropic)", parseByokProvider)
    .option("--api-key <key>", "BYOK API key value (discouraged in shell history)")
    .option("--model <id>", "Model ID override for selected provider")
    .option("-y, --yes", "Skip confirmation prompt")
    .action(async (options: InitCommandOptions) => {
      const configPath = options.config ?? deps.getDefaultClaudeSettingsPath();
      const projectPath = options.project ?? process.cwd();
      const command = deps.buildSessionEndHookCommand();
      const context = {
        inputIsTTY: process.stdin.isTTY === true,
        outputIsTTY: process.stdout.isTTY === true
      };

      printInitPlan(configPath, command);

      if (!options.yes) {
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

        let shouldConfigureByok = options.setApi === true;
        if (!shouldConfigureByok && !options.yes) {
          shouldConfigureByok = await confirmProceed(
            "Configure a BYOK provider key for this project now? [y/N] ",
            context,
            askConfirmation
          );
        }

        if (shouldConfigureByok) {
          let provider = options.provider;
          if (!provider) {
            if (!(context.inputIsTTY && context.outputIsTTY)) {
              if (options.setApi) {
                console.error("Init failed: BYOK provider is required in non-interactive mode. Pass --provider.");
                process.exitCode = 1;
                return;
              }
              console.log("Skipped BYOK setup in non-interactive mode.");
              return;
            }
            const providerInput = await askConfirmation("Provider [openai|anthropic]: ");
            provider = parseSetupProvider(providerInput);
            if (!provider) {
              if (options.setApi) {
                console.error("Init failed: provider must be openai or anthropic.");
                process.exitCode = 1;
              } else {
                console.log("Skipped BYOK setup: provider must be openai or anthropic.");
              }
              return;
            }
          }

          let key = (options.apiKey ?? "").trim();
          if (key.length === 0) {
            if (!(context.inputIsTTY && context.outputIsTTY)) {
              if (options.setApi) {
                console.error("Init failed: BYOK API key is required in non-interactive mode. Pass --api-key.");
                process.exitCode = 1;
                return;
              }
              console.log("Skipped BYOK setup in non-interactive mode.");
              return;
            }
            try {
              key = (await askSecret(`${provider} API key (input hidden): `)).trim();
            } catch (error) {
              const message = error instanceof Error ? error.message : String(error);
              console.error(`Init failed: ${message}`);
              process.exitCode = 1;
              return;
            }
            if (key.length === 0) {
              if (options.setApi) {
                console.error("Init failed: no API key entered.");
                process.exitCode = 1;
              } else {
                console.log("Skipped BYOK setup: no key entered.");
              }
              return;
            }
          }

          const setupResult = await deps.configureByokProject({
            projectPath,
            provider,
            apiKey: key,
            model: options.model
          });
          console.log(`Saved BYOK config to ${setupResult.path}`);
          console.log("BYOK keys are recommended for higher-confidence analysis, not required.");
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
    .option("--online", "Run live BYOK provider connectivity checks")
    .action(async (options: DoctorCommandOptions) => {
      try {
        const report = await deps.runDoctor({
          projectPath: options.project,
          configPath: options.config,
          online: options.online === true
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
