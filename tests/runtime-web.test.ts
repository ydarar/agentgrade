import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolveWorkbenchPath } from "../packages/cli/src/runtime/web.js";

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function makeWorkbenchPackage(basePath: string): Promise<void> {
  await mkdir(basePath, { recursive: true });
  await writeFile(
    path.join(basePath, "package.json"),
    JSON.stringify(
      {
        name: "@agentgrade/workbench",
        version: "0.1.0"
      },
      null,
      2
    ),
    "utf8"
  );
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (!dir) {
      continue;
    }
    await rm(dir, { recursive: true, force: true });
  }
  delete process.env.AGENTGRADE_WORKBENCH_DIR;
});

describe("runtime web path resolution", () => {
  it("resolves an explicit workbench path", async () => {
    const root = await makeTempDir("agentgrade-web-explicit-");
    const workbenchPath = path.join(root, "workbench");
    await makeWorkbenchPackage(workbenchPath);

    const resolved = await resolveWorkbenchPath({
      explicitPath: workbenchPath,
      cwd: root
    });

    expect(resolved).toBe(path.resolve(workbenchPath));
  });

  it("resolves an installed workbench package from resolver output", async () => {
    const root = await makeTempDir("agentgrade-web-installed-");
    const installedPath = path.join(root, "node_modules", "@agentgrade", "workbench");
    await makeWorkbenchPackage(installedPath);

    const resolved = await resolveWorkbenchPath({
      cwd: root,
      moduleUrl: "file:///tmp/agentgrade/dist/runtime/web.js",
      packageJsonResolver: (specifier) => {
        if (specifier === "@agentgrade/workbench/package.json") {
          return path.join(installedPath, "package.json");
        }
        return null;
      }
    });

    expect(resolved).toBe(path.resolve(installedPath));
  });

  it("falls back to local apps/workbench in repo-style layouts", async () => {
    const root = await makeTempDir("agentgrade-web-local-");
    const localWorkbench = path.join(root, "apps", "workbench");
    await makeWorkbenchPackage(localWorkbench);

    const resolved = await resolveWorkbenchPath({
      cwd: root,
      moduleUrl: "file:///tmp/agentgrade/dist/runtime/web.js",
      packageJsonResolver: () => null
    });

    expect(resolved).toBe(path.resolve(localWorkbench));
  });

  it("throws a clear error when no workbench package can be found", async () => {
    const root = await makeTempDir("agentgrade-web-missing-");

    await expect(
      resolveWorkbenchPath({
        cwd: root,
        moduleUrl: "file:///tmp/agentgrade/dist/runtime/web.js",
        packageJsonResolver: () => null
      })
    ).rejects.toThrow("Install a dashboard package");
  });
});
