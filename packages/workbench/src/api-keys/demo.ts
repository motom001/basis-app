import type { AllApiKeysAnswer } from "./apiKeys.js";

/** Made-up API keys of several people for the showcase and the tests (#319). */
const at = (days: number) => Date.parse("2026-12-12T09:00:00Z") - days * 86_400_000;

export function demoAllApiKeys(): AllApiKeysAnswer {
  return {
    max: 10,
    keys: [
      {
        id: "key-dashboard",
        accountId: "acc-anna",
        name: "Dashboard",
        prefix: "bas_key_Dm4q",
        level: "read",
        tool: null,
        expiresAt: null,
        createdAt: at(40),
        lastUsedAt: at(0),
      },
      {
        id: "key-scanner",
        accountId: "acc-ben",
        name: "Office scanner",
        prefix: "bas_key_Sc7x",
        level: "tool",
        tool: "weather.forecast",
        expiresAt: at(-90),
        createdAt: at(12),
        lastUsedAt: at(3),
      },
      {
        id: "key-old",
        accountId: "acc-ben",
        name: "Old test script",
        prefix: "bas_key_Ol2k",
        level: "write",
        tool: null,
        extras: ["passwords"],
        expiresAt: at(5),
        createdAt: at(60),
        lastUsedAt: null,
      },
    ],
    owners: { "acc-anna": { name: "demo-anna" }, "acc-ben": { name: "demo-ben" } },
  };
}
