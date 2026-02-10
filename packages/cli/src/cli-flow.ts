export interface ConfirmationContext {
  inputIsTTY: boolean;
  outputIsTTY: boolean;
}

export type ConfirmationAbortReason = "non_interactive" | "cancelled";

export function isInteractiveTerminal(context: ConfirmationContext): boolean {
  return context.inputIsTTY && context.outputIsTTY;
}

export function parseConfirmationAnswer(answer: string): boolean {
  const normalized = answer.trim().toLowerCase();
  return normalized === "y" || normalized === "yes";
}

export async function confirmProceed(
  prompt: string,
  context: ConfirmationContext,
  ask: (prompt: string) => Promise<string>
): Promise<boolean> {
  if (!isInteractiveTerminal(context)) {
    return false;
  }
  const answer = await ask(prompt);
  return parseConfirmationAnswer(answer);
}

export function getAbortReason(options: {
  accepted: boolean;
  context: ConfirmationContext;
}): ConfirmationAbortReason | null {
  if (options.accepted) {
    return null;
  }
  if (!isInteractiveTerminal(options.context)) {
    return "non_interactive";
  }
  return "cancelled";
}
