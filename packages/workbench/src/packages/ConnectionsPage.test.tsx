import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts, type Texts } from "../texts/texts.js";
import { demoPackagesFetcher } from "./demo.js";
import { ConnectionList, ConnectionPage, useConnections } from "./ConnectionsPage.js";
import { usePackages } from "./PackagesPage.js";

afterEach(cleanup);

/** Connections (ADR 0004) on the demo wallbox with the instances Garage and Carport. */
function Area({ texts, entry, fetcher }: { texts: Texts; entry?: string; fetcher: typeof fetch }) {
  const view = usePackages({ fetcher });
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
        go={() => {}}
      />
    </>
  );
}

describe("connections", () => {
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
    expect(await screen.findByDisplayValue("http://192.0.2.21")).toBeTruthy();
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
    expect(await screen.findByText("Einfahrt")).toBeTruthy();
  });
});
