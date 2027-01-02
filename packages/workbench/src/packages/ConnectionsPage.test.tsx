import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTexts, type Texts } from "../texts/texts.js";
import { demoPackagesFetcher } from "./demo.js";
import { useState } from "react";
import { Questions } from "@basis-app/ui";
import {
  ConnectionList,
  ConnectionPage,
  type ConnectionPreset,
  connectionParts,
  connectionPresetOf,
  connectionPresetQuery,
  useConnections,
} from "./ConnectionsPage.js";
import { usePackages } from "./PackagesPage.js";
import { suggestedConnectionName } from "./connections.js";
import { DEMO_OPENAPI } from "../tools/demo.js";
import { useTools } from "../tools/tools.js";
import type { ConnectionState, InstancesAnswer } from "./packages.js";

afterEach(cleanup);

/** The page of Garage with its tools, as an app passes them. */
function WithTools({ fetcher, language }: { fetcher: typeof fetch; language: string }) {
  const texts = createTexts(language);
  const view = usePackages({ fetcher });
  const connections = useConnections(view);
  const tools = useTools({ fetcher, language });
  return (
    <ConnectionPage
      view={view}
      connections={connections}
      texts={texts}
      narrow={false}
      entry="wallbox:garage"
      hrefOf={(x) => `/workbench/connections/${x ?? ""}`}
      packageHref={(id) => `/workbench/packages/${id}`}
      tools={tools}
      go={() => undefined}
    />
  );
}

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
    ).toBeTruthy(); // Where to get the password: the link of the setting, filled with the address (#313).
    const link = screen.getByRole("link", { name: /Where to get it/u });
    expect(link.getAttribute("href")).toBe("https://garage.home.example/settings/access");
  });

  it("tries out a tool of this connection on its page", async () => {
    const calls: string[] = [];
    const packages = demoPackagesFetcher();
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
    render(
      <WithTools
        language="de"
        fetcher={async (url, init) => {
          const at = String(url);
          if (!at.startsWith("/rest/v1")) return packages(url, init);
          calls.push(at);
          if (at.includes("openapi.json")) return json(DEMO_OPENAPI);
          if (at.endsWith("/viewers")) return json({ people: [], assistants: [] });
          return json({ text: "Garage: idle, 11 kW ready." });
        }}
      />,
    );
    // Only what this connection offers: neither the shelf nor the carport.
    const pick = await screen.findByLabelText<HTMLSelectElement>("Werkzeug");
    expect([...pick.options].map((o) => o.text)).toEqual(["Wählen …", "Wallbox status"]);
    fireEvent.change(pick, { target: { value: "wallbox.@garage.status" } });
    fireEvent.click(screen.getByRole("button", { name: "Aufrufen" }));
    expect(await screen.findByText("Garage: idle, 11 kW ready.")).toBeTruthy();
    expect(calls).toContain("/rest/v1/wallbox/%40garage/status");
  });

  it("has no section for trying out in an app without tools", async () => {
    render(
      <Area texts={createTexts("de")} entry="wallbox:garage" fetcher={demoPackagesFetcher()} />,
    );
    await screen.findByRole("switch");
    expect(screen.queryByText("Testen")).toBeNull();
  });

  it("asks before unsaved settings are lost, and not once they are back or saved", async () => {
    render(
      <>
        <Area texts={createTexts("de")} entry="wallbox:garage" fetcher={demoPackagesFetcher([])} />
        <Questions />
      </>,
    );
    const field = await screen.findByDisplayValue<HTMLInputElement>("https://garage.home.example");
    const saved = field.value;
    const leave = () => fireEvent.click(screen.getByText("Carport").closest("a")!);
    fireEvent.change(field, { target: { value: "http://192.0.2.9" } });
    expect(leave()).toBe(false);
    expect(await screen.findByText("Änderungen verwerfen?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Weiter bearbeiten" }));
    await waitFor(() => expect(screen.queryByText("Änderungen verwerfen?")).toBeNull());
    expect(field.value).toBe("http://192.0.2.9");
    fireEvent.change(field, { target: { value: saved } });
    leave();
    expect(screen.queryByText("Änderungen verwerfen?")).toBeNull();
  });

  it("disables a connection and enables it again (#653)", async () => {
    const calls: string[] = [];
    render(
      <Area
        texts={createTexts("de")}
        entry="wallbox:garage"
        fetcher={demoPackagesFetcher(calls)}
      />,
    );
    const active = (on: boolean) => screen.findByRole("switch", { name: /Aktiv/u, checked: on });
    fireEvent.click(await active(true));
    const back = await active(false);
    expect(calls).toContain("POST /api/workbench/packages/item/wallbox/instances/garage/disable");
    // In the list and on its page; its settings stay, but there is nothing to test.
    expect(screen.getAllByText("deaktiviert").length).toBeGreaterThan(1);
    expect(await screen.findByDisplayValue("https://garage.home.example")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Verbindung testen" })).toBeNull();
    fireEvent.click(back);
    expect(await active(true)).toBeTruthy();
    expect(screen.queryByText("deaktiviert")).toBeNull();
  });

  it("removes the last connection of a package that needs settings for good (#657)", async () => {
    const calls: string[] = [];
    const fetcher = demoPackagesFetcher(calls);
    await fetcher("/api/workbench/packages/item/wallbox/instances/carport", { method: "DELETE" });
    render(<Area texts={createTexts("de")} entry="wallbox:garage" fetcher={fetcher} />);
    expect(
      await screen.findByText(
        "Das Paket bleibt installiert, ohne Verbindung. Das Paket selbst entfernst du unter Pakete.",
      ),
    ).toBeTruthy();
    const remove = screen.getAllByRole("button", { name: "Verbindung entfernen" });
    fireEvent.click(remove.at(-1)!);
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: "Verbindung entfernen" }).at(-1)!);
    });
    expect(calls).toContain("DELETE /api/workbench/packages/item/wallbox/instances/garage");
    await waitFor(() => expect(screen.queryByText("Garage")).toBeNull());
    expect(screen.queryByRole("heading", { name: "Garage" })).toBeNull();
  });

  it("adds the one connection of a package that has none yet (#657)", async () => {
    const calls: string[] = [];
    const demo = demoPackagesFetcher(calls);
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith("/packages/instances"))
        return Response.json({
          packages: [
            { id: "station", name: "Station", many: false, needsSettings: true, instances: [] },
          ],
        });
      if (url.endsWith("/item/station/instances") && init?.method === "POST") {
        calls.push(`POST ${JSON.parse(String(init.body)).name}`);
        return Response.json({ id: "default", name: "Station" }, { status: 201 });
      }
      return demo(input, init);
    };
    render(<Area texts={createTexts("de")} entry="new" fetcher={fetcher} />);
    await screen.findByRole("option", { name: "Station" });
    expect(screen.queryByRole("button", { name: "Verbindung öffnen" })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Verbindung anlegen" }));
    });
    expect(calls).toContain("POST Station");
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

  it("names a new connection after the package and the host it reaches, without user and password (#332)", async () => {
    render(
      <Area
        texts={createTexts("de")}
        entry="new"
        fetcher={demoPackagesFetcher()}
        preset={{
          package: "wallbox",
          values: { address: "http://admin:geheim@192.0.2.30:8080/api" },
        }}
      />,
    );
    expect(await screen.findByDisplayValue("Demo-Wallbox @ 192.0.2.30:8080")).toBeTruthy();
    expect(screen.queryByDisplayValue(/geheim|admin/u)).toBeNull();
  });

  it("suggests a name that is free within the package", () => {
    expect(suggestedConnectionName("Ablago", { url: "https://u:p@nas.example:8443/x" })).toBe(
      "Ablago @ nas.example:8443",
    );
    expect(suggestedConnectionName("Ablago", { host: "box.local" })).toBe("Ablago @ box.local");
    expect(suggestedConnectionName("Ablago", { place: "Garten", wind: "km/h" })).toBe("Ablago");
    expect(suggestedConnectionName("Ablago", undefined, ["ablago", "Ablago (2)"])).toBe(
      "Ablago (3)",
    );
  });

  it("puts the package's own set-up steps first, folded, as Help? (#331)", async () => {
    render(
      <Area texts={createTexts("de")} entry="weather:default" fetcher={demoPackagesFetcher()} />,
    );
    const help = await screen.findByRole("button", { name: /Hilfe\?/u, expanded: false });
    // A folded section keeps its body, hidden: the steps are there once the package has loaded.
    const step = await screen.findByText("Den Ort des Hauses wählen.");
    expect(step.closest("[hidden]")).not.toBeNull();
    fireEvent.click(help);
    expect(screen.getByText("Den Ort des Hauses wählen.").closest("[hidden]")).toBeNull();
    // Only the steps of "Einrichten", not the whole README.
    expect(screen.queryByText(/heute und morgen/u)).toBeNull();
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

  it("shows a package with one connection too, with the settings of its page", async () => {
    const calls: string[] = [];
    render(
      <Area
        texts={createTexts("de")}
        entry="weather:default"
        fetcher={demoPackagesFetcher(calls)}
      />,
    );
    expect(await screen.findByRole("heading", { name: "Wettervorhersage", level: 1 })).toBeTruthy();
    await screen.findByRole("button", { name: "Einstellungen speichern" });
    expect(calls).toContain("GET /api/workbench/packages/item/weather/settings");
    expect(calls.some((c) => c.includes("/item/weather/instances"))).toBe(false);
    expect(screen.queryByText(/Kürzel @default/u)).toBeNull();
    // The only connection is emptied, not removed: the package stays (#315).
    expect(screen.getByText(/Das Paket bleibt installiert/u)).toBeTruthy();
    // The first button of that name is the jump to the section, the last one is in it.
    fireEvent.click(screen.getAllByRole("button", { name: "Verbindung entfernen" }).at(-1)!);
    expect(screen.getByText(/Adresse, Einstellungen und versiegelte Geheimnisse/u)).toBeTruthy();
    fireEvent.click(
      within(screen.getByText(/„Wettervorhersage“ entfernen\?/u)).getByRole("button", {
        name: "Verbindung entfernen",
      }),
    );
    await waitFor(() =>
      expect(calls).toContain("DELETE /api/workbench/packages/item/weather/settings"),
    );
    expect(screen.getByRole("heading", { name: "Wettervorhersage", level: 1 })).toBeTruthy();
  });

  it("tests a connection with its saved settings and names the error when it does not work", async () => {
    const calls: string[] = [];
    render(
      <Area
        texts={createTexts("de")}
        entry="wallbox:carport"
        fetcher={demoPackagesFetcher(calls)}
      />,
    );
    const test = await screen.findByRole("button", { name: "Verbindung testen" });
    await act(async () => {
      fireEvent.click(test);
    });
    expect(calls).toContain("POST /api/workbench/packages/item/wallbox/instances/carport/check");
    expect(
      await screen.findByText(
        /Die Verbindung steht nicht: https:\/\/carport\.home\.example did not answer/u,
      ),
    ).toBeTruthy();
    // A change in the form waits to be saved before it can be tested.
    fireEvent.change(screen.getByRole("textbox", { name: "Benutzer" }), {
      target: { value: "garage" },
    });
    expect(
      (screen.getByRole("button", { name: "Verbindung testen" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("tests the one connection of a package with the package's own settings", async () => {
    const calls: string[] = [];
    render(
      <Area
        texts={createTexts("en")}
        entry="weather:default"
        fetcher={demoPackagesFetcher(calls)}
      />,
    );
    const test = await screen.findByRole("button", { name: "Test connection" });
    await act(async () => {
      fireEvent.click(test);
    });
    expect(calls).toContain("POST /api/workbench/packages/item/weather/check");
    expect(await screen.findByText(/The connection works: .* 140 ms/u)).toBeTruthy();
  });

  it("shows a test as the last call right away, without a reload of the page", async () => {
    const demo = demoPackagesFetcher();
    const at = "2027-01-01T12:00:00.000Z";
    let tested = false;
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      const answer = await demo(input, init);
      if (url.endsWith("/check")) tested = true;
      if (!url.endsWith("/item/weather")) return answer;
      const item = (await answer.json()) as { state: { history: unknown[] } };
      item.state.history = tested ? [{ at, kind: "call", call: "tool", ok: true, ms: 140 }] : [];
      return new Response(JSON.stringify(item), { headers: answer.headers });
    };
    render(<Area texts={createTexts("en")} entry="weather:default" fetcher={fetcher} />);
    const test = await screen.findByRole("button", { name: "Test connection" });
    const last = () => screen.getByText("Last call").nextElementSibling?.textContent;
    expect(last()).toBe("–");
    await act(async () => {
      fireEvent.click(test);
    });
    await waitFor(() => expect(last()).toBe(new Date(at).toLocaleString("en")));
  });

  it("marks each connection: works, to do or failed, with the reason", async () => {
    render(<Area texts={createTexts("de")} fetcher={demoPackagesFetcher()} />);
    const garage = await screen.findByRole("link", { name: /Garage/u });
    expect(garage.textContent).toMatch(/läuft/u);
    const carport = screen.getByRole("link", { name: /Carport/u });
    expect(carport.textContent).toMatch(
      /Fehler.*fehlgeschlagen.*carport\.home\.example did not answer/u,
    );
    // The reason stands in sight below the name, so it is not said twice.
    expect(carport.querySelector(".ba-pk-why")?.textContent).toMatch(
      /^Der letzte Aufruf ist fehlgeschlagen/u,
    );
    expect(carport.querySelector("[title]")).toBeNull();
    expect(screen.getByRole("link", { name: /Wettervorhersage/u }).textContent).toMatch(
      /offen.*Noch nicht getestet/u,
    );
  });

  it("loads the list again after a connection test, so its mark follows", async () => {
    const calls: string[] = [];
    render(
      <Area
        texts={createTexts("de")}
        entry="wallbox:garage"
        fetcher={demoPackagesFetcher(calls)}
      />,
    );
    const test = await screen.findByRole("button", { name: "Verbindung testen" });
    const before = calls.filter((c) => c.endsWith("/packages/instances")).length;
    await act(async () => {
      fireEvent.click(test);
    });
    await screen.findByText(/Die Verbindung steht/u);
    expect(calls.filter((c) => c.endsWith("/packages/instances")).length).toBe(before + 1);
  });

  it("finds connections by search", async () => {
    render(<Area texts={createTexts("de")} fetcher={demoPackagesFetcher()} />);
    expect(await screen.findByRole("link", { name: /Carport/u })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Wettervorhersage/u })).toBeTruthy();
    fireEvent.change(screen.getByRole("searchbox", { name: "Verbindungen durchsuchen" }), {
      target: { value: "garage" },
    });
    expect(screen.getByRole("link", { name: /Garage/u })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Carport/u })).toBeNull();
    expect(screen.queryByRole("link", { name: /Wettervorhersage/u })).toBeNull();
    fireEvent.change(screen.getByRole("searchbox", { name: "Verbindungen durchsuchen" }), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByRole("searchbox", { name: "Verbindungen durchsuchen" }), {
      target: { value: "nichts davon" },
    });
    expect(screen.getByText("Keine Verbindung passt zur Suche.")).toBeTruthy();
  });

  it("opens a package's only connection right away when a finding asks for it", async () => {
    render(
      <Area
        texts={createTexts("de")}
        entry="new"
        fetcher={demoPackagesFetcher()}
        preset={{ package: "weather", name: "Wetter" }}
      />,
    );
    // No click on "Open connection" (#312).
    expect(await screen.findByRole("heading", { name: "Wettervorhersage", level: 1 })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Verbindung anlegen" })).toBeNull();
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

describe("the list by state (#656)", () => {
  const ok = { kind: "ok", reason: "ok", at: "2026-05-12T09:00:00Z" } as const;
  const one = (id: string, name: string, state: ConnectionState) => ({
    id,
    name,
    created: "2026-05-01T09:00:00Z",
    by: "demo-anna",
    state,
  });
  const answer: InstancesAnswer = {
    packages: [
      { id: "weather", name: "Weather", many: false, instances: [one("default", "Weather", ok)] },
      {
        id: "wallbox",
        name: "Demo wallbox",
        de: { name: "Demo-Wallbox", description: "" },
        instances: [
          one("garage", "Garage", ok),
          one("yard", "Yard", { kind: "disabled", reason: "disabled", at: ok.at, by: "Anna" }),
          one("carport", "Carport", {
            kind: "failed",
            reason: "failed",
            at: ok.at,
            error: "no answer",
          }),
        ],
      },
    ],
  };
  const list = (only?: string) =>
    render(
      <ConnectionList
        connections={{ answer, failed: false, reload: async () => {} }}
        texts={createTexts("en")}
        hrefOf={(x) => `/c${x ? `/${x}` : ""}`}
        only={only}
      />,
    );
  const names = () => [...document.querySelectorAll(".ba-entry__title")].map((e) => e.textContent);

  it("puts faults first with their reason, what is disabled last", () => {
    list();
    expect(names()).toEqual(["Carport", "Garage", "Weather", "Yard"]);
    expect(screen.getByText(/The last call failed .*no answer/u)).toBeTruthy();
    expect(screen.queryByText(/@default/u)).toBeNull();
    // The package stands below a name of its own only.
    expect(document.querySelectorAll(".ba-entry__sub")).toHaveLength(3);
  });

  it("filters by state and finds a connection by its package or short name", () => {
    list();
    fireEvent.click(screen.getByRole("radio", { name: "Disabled 1" }));
    expect(names()).toEqual(["Yard"]);
    fireEvent.click(screen.getByRole("radio", { name: "All 4" }));
    const search = screen.getByRole("searchbox");
    fireEvent.change(search, { target: { value: "wallbox" } });
    expect(names()).toEqual(["Carport", "Garage", "Yard"]);
    fireEvent.change(search, { target: { value: "@default" } });
    expect(names()).toEqual(["Weather"]);
  });

  it("shows one package and keeps it while a connection is opened", () => {
    list("wallbox");
    expect(names()).toEqual(["Carport", "Garage", "Yard"]);
    expect(screen.getByRole("link", { name: /Garage/u }).getAttribute("href")).toBe(
      "/c/wallbox:garage?package=wallbox",
    );
    expect(screen.getByRole("link", { name: "Show all" }).getAttribute("href")).toBe("/c");
    cleanup();
    list("gone");
    expect(names()).toHaveLength(4);
  });

  it("leads from a package without a connection to a new one", () => {
    const hrefOf = (x?: string) => `/c${x ? `/${x}` : ""}`;
    const none = {
      packages: [{ id: "hue", name: "Philips Hue", many: false, instances: [] }],
    };
    expect(connectionParts(none, createTexts("en"), hrefOf)).toEqual([
      { id: "hue", label: "Philips Hue", note: "0", href: "/c/new?package=hue", current: false },
    ]);
    render(
      <ConnectionList
        connections={{ answer: none, failed: false, reload: async () => {} }}
        texts={createTexts("en")}
        hrefOf={hrefOf}
        only="hue"
      />,
    );
    expect(screen.getByText("There is no connection yet.")).toBeTruthy();
    // Also when it allows only one: the first one is still to be added.
    expect(screen.getByRole("link", { name: "+ Connection" }).getAttribute("href")).toBe("/c/new");
  });

  it("gives the navigation each package with its number", () => {
    const parts = connectionParts(answer, createTexts("de"), (x) => `/c${x ? `/${x}` : ""}`, {
      entry: "wallbox:yard",
    });
    expect(parts.map((p) => [p.label, p.note, p.href, p.current])).toEqual([
      ["Demo-Wallbox", "3", "/c?package=wallbox", true],
      ["Weather", "1", "/c/weather:default", false],
    ]);
  });
});
