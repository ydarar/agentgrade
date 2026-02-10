function debugLoggingEnabled(): boolean {
  const raw = process.env.AGENTGRADE_DEBUG;
  if (!raw) {
    return false;
  }
  const normalized = raw.trim().toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on";
}

function formatError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

export function logParserDebug(message: string, error?: unknown): void {
  if (!debugLoggingEnabled()) {
    return;
  }
  const suffix = error ? ` ${formatError(error)}` : "";
  console.error(`[agentgrade][parser][debug] ${message}${suffix}`);
}
