import { describe, expect, it } from "vitest";
import { connectionState } from "./packages.js";
import { usesOf } from "./PackagesPage.js";

/** The mark behind a connection (ADR 0004 §6a): settings complete, and how its last call went. */
const settings = {
  fields: [
    { key: "address", name: "Address", type: "address" as const, required: true as const },
    { key: "password", name: "Password", type: "secret" as const, required: true as const },
    { key: "note", name: "Note", type: "text" as const },
  ],
  values: { address: "http://192.0.2.21" },
  secretsSet: ["password"],
  saved: "2026-12-13T10:00:00Z",
};
const call = (at: string, ok: boolean, instance?: string, error?: string) => ({
  at,
  kind: "call" as const,
  ok,
  ...(instance ? { instance } : {}),
  ...(error ? { error } : {}),
});

describe("connection state", () => {
  it("names required settings without a value, a secret counts when it is stored", () => {
    expect(connectionState({ ...settings, values: {}, secretsSet: [] }, [])).toEqual({
      kind: "todo",
      reason: "missing",
      missing: [
        { key: "address", name: "Address" },
        { key: "password", name: "Password" },
      ],
    });
  });

  it("is still to do when it was never called", () => {
    expect(connectionState(settings, [])).toEqual({ kind: "todo", reason: "untested" });
  });

  it("follows the last call of its own instance", () => {
    const lines = [
      call("2026-12-13T11:00:00Z", true, "garage"),
      { at: "2026-12-13T11:30:00Z", kind: "log" as const },
      call("2026-12-13T12:00:00Z", false, "carport", "no answer"),
    ];
    expect(connectionState(settings, lines, "garage")).toEqual({
      kind: "ok",
      reason: "ok",
      at: "2026-12-13T11:00:00Z",
    });
    expect(connectionState(settings, lines, "carport")).toEqual({
      kind: "failed",
      reason: "failed",
      at: "2026-12-13T12:00:00Z",
      error: "no answer",
    });
    // A package with one connection: every call counts.
    expect(connectionState(settings, lines).kind).toBe("failed");
  });

  it("asks for a new test when the settings changed after the last call", () => {
    expect(
      connectionState({ ...settings, saved: "2026-12-13T13:00:00Z" }, [
        call("2026-12-13T12:00:00Z", true),
      ]),
    ).toEqual({ kind: "todo", reason: "changed", at: "2026-12-13T12:00:00Z" });
  });
});

describe("how often a package is used (#316)", () => {
  it("counts the connections whose required settings are there", () => {
    const uses = usesOf({
      packages: [
        {
          id: "wallbox",
          name: "Wallbox",
          instances: [
            { id: "a", name: "A", created: "", by: "", state: { kind: "ok", reason: "ok" } },
            { id: "b", name: "B", created: "", by: "", state: { kind: "todo", reason: "missing" } },
          ],
        },
        {
          id: "weather",
          name: "Weather",
          many: false,
          instances: [
            {
              id: "default",
              name: "W",
              created: "",
              by: "",
              state: { kind: "todo", reason: "missing" },
            },
          ],
        },
      ],
    });
    expect(uses.get("wallbox")).toBe(1);
    expect(uses.get("weather")).toBe(0);
    expect(uses.has("other")).toBe(false);
  });
});
