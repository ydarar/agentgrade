import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@agentgrade/core": fileURLToPath(new URL("./packages/core/src/index.ts", import.meta.url)),
      "@agentgrade/contracts": fileURLToPath(new URL("./packages/contracts/src/index.ts", import.meta.url))
    }
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    coverage: {
      provider: "v8",
      all: true,
      include: ["packages/**/*.ts"],
      exclude: [
        "packages/contracts/src/**/*.ts",
        "packages/cli/src/cli.ts",
        "packages/cli/src/hook-runner.ts",
        "packages/cli/src/byok/**/*.ts",
        "packages/cli/src/runtime/byok.ts"
      ],
      reporter: ["text", "json-summary", "html"],
      thresholds: {
        statements: 80,
        lines: 80,
        functions: 80,
        branches: 70
      }
    }
  }
});
