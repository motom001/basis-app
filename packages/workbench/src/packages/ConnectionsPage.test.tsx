import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTexts, type Texts } from "../texts/texts.js";
import { demoPackagesFetcher } from "./demo.js";
import { useState } from "react";
import {
  ConnectionList,
  ConnectionPage,
  type ConnectionPreset,
  connectionPresetOf,
  connectionPresetQuery,
  useConnections,
} from "./ConnectionsPage.js";
import { usePackages } from "./PackagesPage.js";

afterEach(cleanup);

/** Connections (ADR 0004) on the demo wallbox with the instances Garage and Carport. */
function Area({
  texts,
  entry: first,
  fetcher,
  preset,
}: {
  texts: Texts;
  entry?: string;
  /** None: the browser's fetch, as an app that passes no fetcher (CustosHome). */
  fetcher?: typeof fetch;
  preset?: ConnectionPreset;
}) {
  const [entry, setEntry] = useState(first);
  const view = usePackages(fetcher ? { fetcher } : {});
  const connections = useConnections(view);
  const hrefOf = (x?: string) => `/workbench/connections${x ? `/${x}` : ""}`;
  return (
    <>
      <ConnectionList
        connections={connections}
        texts={texts}
        hrefOf={hrefOf}
        {...(entry ? { current: entry } : {})}
      />
      <ConnectionPage
        view={view}
        connections={connections}
        texts={texts}
        narrow={false}
        entry={entry}
        hrefOf={hrefOf}
        packageHref={(id) => `/workbench/packages/${id}`}
        go={(href) => setEntry(href.split("/").pop() || undefined)}
        preset={preset ?? null}
      />
    </>
  );
}

describe("connections", () => {
  it("asks nothing at a second connection the trusted wildcard certificate names (#277)", async () => {
    render(
      <Area texts={createTexts("en")} entry="wallbox:carport" fetcher={demoPackagesFetcher()} />,
    );
    expect(await screen.findByDisplayValue("https://carport.home.example")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Check certificate" }));
    expect(
      await screen.findByText(
        "This certificate is in your list of trusted certificates and names this address. Nothing to confirm.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("*.home.example, home.example")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Trust this certificate" })).toBeNull();
  });

  it("lists the instances by package and shows the settings of one", async () => {
    const calls: string[] = [];
    render(
      <Area
        texts={createTexts("en")}
        entry="wallbox:garage"
        fetcher={demoPackagesFetcher(calls)}
      />,
    );
    expect(await screen.findByText("Carport")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Garage" })).toBeTruthy();
    expect(await screen.findByDisplayValue("https://garage.home.example")).toBeTruthy();
    expect(calls).toContain("GET /api/workbench/packages/item/wallbox/instances/garage/settings");
    expect(
      screen.getByText("Short name @garage: in rules and the log; it never changes."),
    ).toBeTruthy();
  });

  it("adds a connection with a package and a name", async () => {
    const calls: string[] = [];
    render(<Area texts={createTexts("de")} entry="new" fetcher={demoPackagesFetcher(calls)} />);
    expect(await screen.findByRole("option", { name: "Demo-Wallbox" })).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), {
      target: { value: "Einfahrt" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Verbindung anlegen" }));
    });
    expect(calls).toContain("POST /api/workbench/packages/item/wallbox/instances");
    expect(await screen.findByRole("heading", { name: "Einfahrt" })).toBeTruthy();
  });

  it("reads a preset from the query and drops what is no setting value", () => {
    const query = connectionPresetQuery({
      package: "wallbox",
      name: "Einfahrt",
      values: { address: "http://192.0.2.30" },
    });
    expect(connectionPresetOf(query)).toEqual({
      package: "wallbox",
      name: "Einfahrt",
      values: { address: "http://192.0.2.30" },
    });
    expect(
      connectionPresetOf("?package=wallbox&values=" + encodeURIComponent('{"a":{"b":1},"c":true}')),
    ).toEqual({ package: "wallbox", values: { c: true } });
    expect(connectionPresetOf("?values=%7B%7D")).toBeNull();
    expect(connectionPresetOf("?package=wallbox&values=not-json")).toEqual({ package: "wallbox" });
  });

  it("fills in a finding and keeps its values as an unsaved draft of the new connection", async () => {
    const calls: string[] = [];
    render(
      <Area
        texts={createTexts("de")}
        entry="new"
        fetcher={demoPackagesFetcher(calls)}
        preset={{ package: "wallbox", name: "Einfahrt", values: { address: "http://192.0.2.30" } }}
      />,
    );
    expect(await screen.findByDisplayValue("Einfahrt")).toBeTruthy();
    expect(screen.getByText(/Was gefunden wurde, ist eingetragen/u)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Verbindung anlegen" }));
    });
    expect(calls).toContain("POST /api/workbench/packages/item/wallbox/instances");
    expect(await screen.findByDisplayValue("http://192.0.2.30")).toBeTruthy();
    expect(calls.some((c) => c.startsWith("PUT "))).toBe(false);
  });

  it("says when the package of a preset is not there", async () => {
    render(
      <Area
        texts={createTexts("en")}
        entry="new"
        fetcher={demoPackagesFetcher()}
        preset={{ package: "adguard_home", name: "Router" }}
      />,
    );
    expect(await screen.findByText(/The package “adguard_home” is not installed/u)).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Add connection" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("loads once with the browser's fetch, and does not load again after every render", async () => {
    // An app that passes no fetcher got a new default fetcher per render: every load set state, the next render
    // made a new request function, and the effects loaded again, without end (the page flickered).
    const calls: string[] = [];
    vi.stubGlobal("fetch", demoPackagesFetcher(calls));
    try {
      render(<Area texts={createTexts("de")} entry="wallbox:garage" />);
      expect(await screen.findByDisplayValue("https://garage.home.example")).toBeTruthy();
      await act(() => new Promise((done) => setTimeout(done, 300)));
      const count = (path: string) =>
        calls.filter((c) => c === `GET /api/workbench/packages${path}`).length;
      expect(count("/instances")).toBe(1);
      expect(count("/item/wallbox/instances/garage/settings")).toBe(1);
      expect(count("/item/wallbox")).toBe(1);
      expect(count("")).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
