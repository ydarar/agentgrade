#!/usr/bin/env node

import { runSessionEndHook } from "./hooks/runner.js";

try {
  await runSessionEndHook();
} catch (error) {
  // Claude hooks should stay non-blocking even if background analysis fails.
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[agentgrade][hook] SessionEnd hook failed: ${message}`);
  process.exit(0);
}
