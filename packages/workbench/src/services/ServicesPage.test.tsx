import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { DEMO_SERVICES } from "./demo.js";
import { ServicesPage } from "./ServicesPage.js";

afterEach(cleanup);

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("external services page", () => {
  it("lists services with figures, the failing one marked, and the last calls", async () => {
    const urls: string[] = [];
    render(
      <ServicesPage
        texts={createTexts("en")}
        fetcher={async (url) => {
          urls.push(String(url));
          return answer(DEMO_SERVICES);
        }}
      />,
    );
    expect(await screen.findAllByText("E-mail sending (SMTP)")).toHaveLength(2);
    expect(screen.getByText("fails 3 times in a row")).toBeTruthy();
    expect(screen.getAllByText("demo.weather").length).toBeGreaterThan(0);
    expect(screen.getByText("Timeout")).toBeTruthy();
    expect(urls).toEqual(["/api/workbench/services?hours=24"]);
    await act(async () => {
      fireEvent.change(screen.getByRole("combobox"), { target: { value: "168" } });
    });
    expect(urls.at(-1)).toBe("/api/workbench/services?hours=168");
  });

  it("says when nothing was called, in German, and asks only for one package", async () => {
    const urls: string[] = [];
    render(
      <ServicesPage
        texts={createTexts("de")}
        package="demo.weather"
        fetcher={async (url) => {
          urls.push(String(url));
          return answer({ ...DEMO_SERVICES, services: [], last: [], months: [] });
        }}
      />,
    );
    expect(
      await screen.findByText(
        "In den letzten 24 Stunden hat die App keinen externen Dienst aufgerufen.",
      ),
    ).toBeTruthy();
    expect(urls[0]).toBe("/api/workbench/services?hours=24&package=demo.weather");
  });

  it("says when it cannot load", async () => {
    render(<ServicesPage texts={createTexts("en")} fetcher={async () => answer({}, 500)} />);
    expect(await screen.findByText("The figures could not be loaded.")).toBeTruthy();
  });
});
