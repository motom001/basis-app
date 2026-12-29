import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { ApprovalsPage } from "./ApprovalsPage.js";
import { demoApprovals } from "./demo.js";
import { deviceIdOf, type PushBrowser, type PushSupport } from "./push.js";

afterEach(cleanup);

const ENDPOINT = "https://web.push.apple.com/made-up";

function setup(options: { language?: string; support?: PushSupport; says?: boolean } = {}) {
  const demo = demoApprovals();
  const calls: { path: string; method: string; body: unknown }[] = [];
  const devices: { id: string; userAgent: string; createdAt: number }[] = [];
  let subscribed: string | null = null;
  const push: PushBrowser = {
    support: () => options.support ?? "yes",
    permission: () => "default",
    endpoint: async () => subscribed,
    async subscribe() {
      if (options.says === false) return null;
      subscribed = ENDPOINT;
      return { endpoint: ENDPOINT, keys: { p256dh: "x", auth: "y" } };
    },
    async unsubscribe() {
      subscribed = null;
    },
  };
  const fetcher: typeof fetch = async (input, init) => {
    const request = new Request(new URL(String(input), "http://example.org"), init);
    const path = new URL(request.url).pathname;
    if (request.method !== "GET")
      calls.push({
        path,
        method: request.method,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
    if (path === "/api/push" && request.method === "GET")
      return Response.json({ publicKey: "k", devices });
    if (path === "/api/push" && request.method === "POST") {
      devices.push({ id: await deviceIdOf(ENDPOINT), userAgent: "", createdAt: 0 });
      return Response.json({ id: devices[0]!.id }, { status: 201 });
    }
    if (path.startsWith("/api/push/") && request.method === "DELETE") {
      devices.pop();
      return new Response(null, { status: 204 });
    }
    return (await demo.handle(request))!;
  };
  render(
    <ApprovalsPage
      texts={createTexts(options.language ?? "en")}
      fetcher={fetcher}
      push={push}
      every={0}
    />,
  );
  return { calls };
}
const press = (button: HTMLElement) =>
  act(async () => {
    fireEvent.click(button);
  });

describe("approvals page (#561)", () => {
  it("shows what would happen, with the input, and allows one request", async () => {
    const { calls } = setup();
    const [first, second] = await screen.findAllByRole("article");
    expect(within(first!).getByText(/Demo greenhouse” on the ground floor/u)).toBeTruthy();
    expect(first!.querySelector("pre")!.textContent).toContain('"action": "add"');
    expect(within(second!).getByText("can delete something")).toBeTruthy();
    await press(within(first!).getByRole("button", { name: "Allow" }));
    expect(calls).toEqual([{ path: "/api/approvals/a1", method: "POST", body: { allow: true } }]);
    expect(await screen.findByText(/^Allowed\./u)).toBeTruthy();
    expect(screen.getAllByRole("article")).toHaveLength(1);
  });

  it("denies in German", async () => {
    const { calls } = setup({ language: "de" });
    const [first] = await screen.findAllByRole("article");
    await press(within(first!).getByRole("button", { name: "Ablehnen" }));
    expect(calls[0]!.body).toEqual({ allow: false });
    expect(await screen.findByText(/Es wurde nichts geändert/u)).toBeTruthy();
  });

  it("releases a system for a short time, never from a request that deletes, and ends it", async () => {
    const { calls } = setup();
    const [first, second] = await screen.findAllByRole("article");
    expect(within(second!).queryByRole("button", { name: /without asking/u })).toBeNull();
    await press(within(first!).getByRole("button", { name: /without asking for 15 min/u }));
    expect(calls[0]!.body).toEqual({ allow: true, releaseMinutes: 15 });
    expect(
      await screen.findByText(/Claude may change Home Assistant without asking/u),
    ).toBeTruthy();
    await press(screen.getByRole("button", { name: "End now" }));
    expect(calls[1]).toMatchObject({ path: "/api/approvals/releases/r1", method: "DELETE" });
    expect(screen.queryByText("Without asking for now")).toBeNull();
  });

  it("switches notifications of this device on and off", async () => {
    const { calls } = setup();
    await press(await screen.findByRole("button", { name: "Switch on for this device" }));
    expect(calls[0]).toMatchObject({ path: "/api/push", body: { endpoint: ENDPOINT } });
    await press(await screen.findByRole("button", { name: "Switch off for this device" }));
    expect(calls[1]).toMatchObject({ method: "DELETE" });
    expect(await screen.findByRole("button", { name: "Switch on for this device" })).toBeTruthy();
  });

  it("says when the person refused, and how an iPhone gets notifications", async () => {
    const { calls } = setup({ says: false });
    await press(await screen.findByRole("button", { name: "Switch on for this device" }));
    expect(calls).toEqual([]);
    expect(screen.getByText(/does not allow notifications/u)).toBeTruthy();
    cleanup();
    setup({ support: "home-screen", language: "de" });
    expect(await screen.findByText(/„Zum Home-Bildschirm“/u)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /einschalten/u })).toBeNull();
  });
});
