import { describe, expect, it, vi } from "vitest";
import {
  confirmProceed,
  getAbortReason,
  isInteractiveTerminal,
  parseConfirmationAnswer
} from "../packages/cli/src/cli-flow.js";

describe("cli confirmation flow", () => {
  it("parses confirmation answers", () => {
    expect(parseConfirmationAnswer("y")).toBe(true);
    expect(parseConfirmationAnswer(" yes ")).toBe(true);
    expect(parseConfirmationAnswer("n")).toBe(false);
    expect(parseConfirmationAnswer("")).toBe(false);
  });

  it("detects interactive terminals", () => {
    expect(isInteractiveTerminal({ inputIsTTY: true, outputIsTTY: true })).toBe(true);
    expect(isInteractiveTerminal({ inputIsTTY: false, outputIsTTY: true })).toBe(false);
    expect(isInteractiveTerminal({ inputIsTTY: true, outputIsTTY: false })).toBe(false);
  });

  it("returns false without prompting in non-interactive mode", async () => {
    const ask = vi.fn(async (_prompt: string) => "yes");
    const accepted = await confirmProceed(
      "Proceed?",
      { inputIsTTY: false, outputIsTTY: false },
      ask
    );

    expect(accepted).toBe(false);
    expect(ask).not.toHaveBeenCalled();
  });

  it("prompts and accepts interactive yes", async () => {
    const ask = vi.fn(async (_prompt: string) => "yes");
    const accepted = await confirmProceed(
      "Proceed?",
      { inputIsTTY: true, outputIsTTY: true },
      ask
    );

    expect(accepted).toBe(true);
    expect(ask).toHaveBeenCalledWith("Proceed?");
  });

  it("categorizes abort reason", () => {
    expect(
      getAbortReason({ accepted: false, context: { inputIsTTY: false, outputIsTTY: false } })
    ).toBe("non_interactive");
    expect(
      getAbortReason({ accepted: false, context: { inputIsTTY: true, outputIsTTY: true } })
    ).toBe("cancelled");
    expect(
      getAbortReason({ accepted: true, context: { inputIsTTY: true, outputIsTTY: true } })
    ).toBeNull();
  });
});
