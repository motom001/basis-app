import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { DEMO_CHECK, DEMO_VERSIONS } from "./demo.js";
import { VersionsPage } from "./VersionsPage.js";

afterEach(cleanup);
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("versions page", () => {
  it("shows the version, copies a summary for support and checks on button press only", async () => {
    const calls: string[] = [];
    const copied: string[] = [];
    render(
      <VersionsPage
        texts={createTexts("en")}
        copy={async (text) => {
          copied.push(text);
        }}
        fetcher={async (url, init) => {
          calls.push(`${init?.method ?? "GET"} ${String(url)}`);
          return answer(String(url).endsWith("/check") ? DEMO_CHECK : DEMO_VERSIONS);
        }}
      />,
    );
    expect(await screen.findByText("0.42.0")).toBeTruthy();
    expect(screen.getByText("0a1b2c3")).toBeTruthy();
    expect(screen.getByText("Weather forecast")).toBeTruthy();
    expect(screen.getByText("Licence changed")).toBeTruthy();
    expect(screen.getByText("no licence found")).toBeTruthy();
    expect(calls).toEqual(["GET /api/workbench/versions"]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy for support" }));
    });
    expect(copied[0]).toContain("**Demo House** 0.42.0");
    expect(screen.getByText(/The text holds versions only/u)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Check for newer versions" }));
    });
    expect(calls.at(-1)).toBe("POST /api/workbench/versions/check");
    expect(
      screen.getByText("2 newer versions up to 0.44.0. What is new is in the release notes."),
    ).toBeTruthy();
    expect(screen.getByText("You update")).toBeTruthy();
  });

  it("shows the summary to copy by hand when the clipboard refuses, in German", async () => {
    render(
      <VersionsPage
        texts={createTexts("de")}
        copy={async () => Promise.reject(new Error("denied"))}
        fetcher={async () => answer({ ...DEMO_VERSIONS, components: null, packages: [] })}
      />,
    );
    await screen.findByText("0.42.0");
    expect(screen.getByText("Dieser Bau bringt keine Liste der Bestandteile mit.")).toBeTruthy();
    expect(screen.getByText("Kein Paket installiert.")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Für den Support kopieren" }));
    });
    expect(screen.getByText(/Kopieren ging nicht/u)).toBeTruthy();
  });
});
