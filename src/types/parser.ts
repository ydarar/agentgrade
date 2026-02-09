export type SessionFormat = "claude" | "openclaw" | "auto";

export type ParseInput =
  | {
      path: string;
      format?: SessionFormat;
    }
  | {
      contents: string;
      format?: SessionFormat;
    };
