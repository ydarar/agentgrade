#!/usr/bin/env node

import { runSessionEndHook } from "./hooks/runner.js";

try {
  await runSessionEndHook();
} catch {
  // Claude hooks should stay non-blocking even if background analysis fails.
  process.exit(0);
}
