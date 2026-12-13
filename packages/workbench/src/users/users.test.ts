import { describe, expect, it } from "vitest";
import { demoUsersHandler } from "./demo.js";
import { awayOn, deviceOf, managesAll, mayManage, userState, usersApi } from "./users.js";

const api = () => {
  const handler = demoUsersHandler({ now: () => Date.parse("2026-12-12T10:00:00Z") });
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) =>
    (await handler(new Request(new URL(String(input), "http://demo.invalid"), init))) ??
    new Response(null, { status: 404 })) as typeof fetch;
  return usersApi({ fetcher });
};

describe("users (#174)", () => {
  it("lists made-up people with state, administration and absence", async () => {
    const list = await api().list();
    expect(list.map((u) => u.email).every((e) => e.endsWith("@demo.invalid"))).toBe(true);
    const lea = list.find((u) => u.id === "demo-lea")!;
    expect([userState(lea), managesAll(lea), mayManage(lea)]).toEqual(["active", true, true]);
    const mo = list.find((u) => u.id === "demo-mo")!;
    expect([managesAll(mo), mayManage(mo)]).toEqual([false, true]);
    expect(userState(list.find((u) => u.id === "demo-dana")!)).toBe("invited");
    expect(userState(list.find((u) => u.id === "demo-kim")!)).toBe("locked");
    expect(awayOn(list.find((u) => u.id === "demo-sam")!.absence, "2026-12-12")).toBe(true);
  });

  it("saves rights to manage, creates, locks, and signs out devices", async () => {
    const a = api();
    const mo = await a.update("demo-mo", { role: "person", adminAreas: [] });
    expect(mayManage(mo)).toBe(false);
    const { account, link } = await a.create({ email: "neu@demo.invalid", name: "Neu" });
    expect(userState(account)).toBe("invited");
    expect(link?.sent).toBe(false);
    await expect(a.create({ email: "neu@demo.invalid", name: "x" })).rejects.toThrow(/taken/u);
    expect((await a.lock("demo-mo")).locked).toBe(true);
    expect(await a.sessions("demo-lea")).toHaveLength(3);
    await a.endSessions("demo-lea");
    expect((await a.sessions("demo-lea")).map((s) => s.current)).toEqual([true]);
    const system = await a.serviceAccounts();
    expect(system.summary).toMatchObject({ count: 5, packages: 4, programs: 1, farReaching: 1 });
  });

  it("names devices from the user agent", () => {
    expect(deviceOf("Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36")).toEqual({
      browser: "Chrome",
      system: "Windows",
    });
  });
});
