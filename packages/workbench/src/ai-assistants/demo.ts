import type { AiAssistantsAnswer } from "./AiAssistantsPage.js";

/** A made-up answer for the demo and the screenshots: two people of a demo home, no real data (#280). */
export function demoAiAssistants(now: number = Date.now()): AiAssistantsAnswer {
  const hours = (h: number) => now - h * 3_600_000;
  return {
    mcp: "https://home.example/mcp",
    pairing: { mode: "window", until: null },
    assistants: [
      {
        id: "demo-claude-ada",
        app: "Claude",
        host: "claude.ai",
        account: { id: "demo-ada", name: "Ada Demo" },
        scopes: ["mcp:read", "mcp:write"],
        createdAt: hours(24 * 9),
        lastUsedAt: hours(1),
      },
      {
        id: "demo-claude-code-lea",
        app: "Claude Code",
        host: "localhost",
        account: { id: "demo-lea", name: "Lea Demo" },
        scopes: ["mcp:read"],
        createdAt: hours(30),
        lastUsedAt: null,
      },
    ],
  };
}
