import { text, type TextKey } from "./texts.js";

export interface Problem {
  key: TextKey;
  values?: Record<string, string | number>;
}

/**
 * A refusal of the mail module that a person can fix (invalid input, missing key …). It carries text keys
 * rather than a sentence, so that the route answers in the language of whoever asked.
 */
export class MailError extends Error {
  readonly problems: Problem[];
  /** The mail server's answer, for reading up (never a password). */
  readonly technical: string | undefined;
  constructor(
    readonly status: number,
    problems: Problem | Problem[],
    technical?: string,
  ) {
    const list = Array.isArray(problems) ? problems : [problems];
    super(list.map((p) => text("en", p.key, p.values)).join(" "));
    this.name = "MailError";
    this.problems = list;
    this.technical = technical;
  }

  /** The sentences in the given language, joined. */
  messageIn(locale: string | null | undefined): string {
    return this.problems.map((p) => text(locale, p.key, p.values)).join(" ");
  }
}
