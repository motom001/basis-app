import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { DEMO_LOG_SETTINGS } from "./demo.js";
import { LoggingPage } from "./LoggingPage.js";
import { LOG_DEFAULTS, type LogSettingsAnswer } from "./settings.js";

afterEach(cleanup);

const open = async (first: LogSettingsAnswer, test: unknown = { sent: true }) => {
  const sent: { readonly url: string; readonly body: unknown }[] = [];
  let answer = first;
  const fetcher: typeof fetch = async (url, init) => {
    if (init?.body) sent.push({ url: String(url), body: JSON.parse(String(init.body)) });
    if (init?.method === "POST") return Response.json(test);
    if (init?.method === "PUT")
      answer = { ...answer, settings: { ...answer.settings, ...JSON.parse(String(init.body)) } };
    return Response.json(answer);
  };
  render(<LoggingPage texts={createTexts("en")} fetcher={fetcher} logHref="/workbench/log" />);
  await screen.findByText("What is written");
  return sent;
};
const click = (element: HTMLElement) =>
  act(async () => {
    fireEvent.click(element);
  });

describe("the page Logging", () => {
  it("saves only what was changed", async () => {
    const sent = await open({ ...DEMO_LOG_SETTINGS, settings: LOG_DEFAULTS });
    expect(screen.queryByLabelText("At most (MB)")).toBeNull();
    await click(screen.getByLabelText("On the disk"));
    fireEvent.change(screen.getByLabelText("Keep for"), { target: { value: "168" } });
    fireEvent.change(screen.getByLabelText("At most (MB)"), { target: { value: "20" } });
    await click(screen.getByRole("button", { name: "Save" }));
    expect(sent).toEqual([
      {
        url: "/api/workbench/log/settings",
        body: { storage: "disk", keepHours: 168, maxMB: 20 },
      },
    ]);
    expect(screen.getByText("Saved. It holds from now on.")).toBeTruthy();
  });

  it("offers the disk only where the app has a folder", async () => {
    await open({ ...DEMO_LOG_SETTINGS, disk: false });
    expect((screen.getByLabelText("On the disk") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText("Only in memory") as HTMLInputElement).checked).toBe(true);
  });

  it("tests the log server before saving and says what is wrong", async () => {
    const sent = await open(DEMO_LOG_SETTINGS, {
      sent: false,
      trouble: { problem: "refused", code: "ECONNREFUSED" },
    });
    await click(screen.getByRole("button", { name: /Log server/u }));
    fireEvent.change(screen.getByLabelText("Way"), { target: { value: "tls" } });
    expect((screen.getByLabelText("Port") as HTMLInputElement).value).toBe("6514");
    await click(screen.getByRole("button", { name: "Send a test line" }));
    expect(sent[0]).toMatchObject({
      url: "/api/workbench/log/settings/test",
      body: { server: { host: "nas.home.example", port: 6514, way: "tls" } },
    });
    expect(screen.getByText(/Nobody listens/u)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Address"), { target: { value: "http://nas" } });
    expect(
      (screen.getByRole("button", { name: "Send a test line" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
