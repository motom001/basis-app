import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAINTENANCE_CHANGED } from "@basis-app/ui";
import { createTexts } from "../texts/texts.js";
import { MaintenancePage } from "./MaintenancePage.js";
import { demoMaintenance } from "./demo.js";
import { localInput, planProblem } from "./maintenance.js";

afterEach(cleanup);

function setup(language = "en") {
  const demo = demoMaintenance();
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const request = new Request(new URL(String(input), "http://example.org"), init);
    if (init?.method === "POST")
      calls.push({
        path: String(input),
        body: JSON.parse(String(init.body)) as Record<string, unknown>,
      });
    return (await demo.handle(request))!;
  };
  const ask = vi.fn(() => true);
  render(<MaintenancePage texts={createTexts(language)} fetcher={fetcher} ask={ask} every={0} />);
  return { calls, ask };
}
const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });

describe("maintenance page (#557)", () => {
  it("announces with text and start, then ends it, and tells the bar each time", async () => {
    const changed = vi.fn();
    addEventListener(MAINTENANCE_CHANGED, changed);
    const { calls } = setup();
    fireEvent.change(await screen.findByLabelText(/Text for everyone/u), {
      target: { value: "Update" },
    });
    await press("+1 hr");
    await press("Announce maintenance");
    expect(calls[0]).toMatchObject({
      path: "/api/maintenance/on",
      body: { text: "Update", end: null },
    });
    const lead = Date.parse(String(calls[0]!.body.start)) - Date.now();
    expect(lead).toBeGreaterThan(58 * 60_000);
    expect(lead).toBeLessThanOrEqual(60 * 60_000);
    expect(screen.getByText("announced")).toBeTruthy();
    expect(screen.getByText("lea@demo.invalid")).toBeTruthy();
    await press("End maintenance");
    expect(calls[1]?.path).toBe("/api/maintenance/off");
    expect(screen.getByText(/Everyone can sign in again/u)).toBeTruthy();
    expect(changed).toHaveBeenCalledTimes(2);
    removeEventListener(MAINTENANCE_CHANGED, changed);
  });

  it("keeps what is typed the moment the form appears", async () => {
    // Outside act(), as in a browser: the page paints first, effects follow later.
    const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const typed = new Promise<HTMLTextAreaElement | HTMLInputElement>((done) => {
      const seen = new MutationObserver(() => {
        const field = screen.queryByLabelText<HTMLInputElement>(/Text for everyone/u);
        if (!field) return;
        seen.disconnect();
        fireEvent.change(field, { target: { value: "Update" } });
        done(field);
      });
      seen.observe(document.body, { childList: true, subtree: true });
    });
    env.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      setup();
      const field = await typed;
      await new Promise((r) => setTimeout(r, 50));
      expect(field.value).toBe("Update");
    } finally {
      env.IS_REACT_ACT_ENVIRONMENT = true;
    }
  });

  it("locks right now only after the question, and shows who is left", async () => {
    const { calls, ask } = setup("de");
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(4);
    ask.mockReturnValueOnce(false);
    await press("Jetzt sofort sperren");
    expect(calls).toHaveLength(0);
    await press("Jetzt sofort sperren");
    expect(calls[0]).toMatchObject({ path: "/api/maintenance/on", body: { lockNow: true } });
    expect(screen.getByText(/sofort gesperrt/u)).toBeTruthy();
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(2);
  });

  it("shows the server's reason when a switch is refused", async () => {
    render(
      <MaintenancePage
        texts={createTexts("en")}
        every={0}
        ask={() => true}
        fetcher={async (_input, init) =>
          init?.method === "POST"
            ? Response.json({ error: "adminsOnly", message: "Only admins." }, { status: 403 })
            : Response.json({ stage: "off", text: "", end: null, sessions: null })
        }
      />,
    );
    await screen.findByText("off");
    expect(screen.queryByRole("table")).toBeNull();
    await press("Lock right now");
    expect(screen.getByRole("alert").textContent).toContain("Only admins.");
  });

  it("checks start and end", () => {
    const now = new Date(2026, 9, 29, 10, 0);
    const at = (hours: number) => localInput(new Date(now.getTime() + hours * 3_600_000));
    expect(planProblem(at(1), "", now)).toBeNull();
    expect(planProblem(at(1), at(2), now)).toBeNull();
    expect(planProblem("", "", now)).toMatch(/missing/u);
    expect(planProblem(at(-1), "", now)).toMatch(/past/u);
    expect(planProblem(at(25), "", now)).toMatch(/far/u);
    expect(planProblem(at(2), at(1), now)).toMatch(/early/u);
  });
});
