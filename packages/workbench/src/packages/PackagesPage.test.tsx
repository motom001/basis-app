import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTexts, type Texts } from "../texts/texts.js";
import { DEMO_CERTIFICATE, DEMO_PLAN, demoPackagesFetcher } from "./demo.js";
import { PACKAGE_PAGES } from "./packages.js";
import { PackageList, PackagePage, RangesInput, usePackages } from "./PackagesPage.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function Area({
  texts,
  id,
  fetcher,
  connectionHref,
  cataloguePageHref,
}: {
  texts: Texts;
  id?: string;
  fetcher?: typeof fetch;
  connectionHref?: (entry: string, search?: string) => string;
  cataloguePageHref?: (id: string, language: string) => string;
}) {
  // No fetcher: the browser's fetch, as an app that passes none (CustosHome).
  const view = usePackages(fetcher ? { fetcher } : {});
  const hrefOf = (x: string) => `/workbench/packages/${x}`;
  return (
    <>
      <PackageList view={view} texts={texts} hrefOf={hrefOf} {...(id ? { current: id } : {})} />
      <PackagePage
        view={view}
        texts={texts}
        hrefOf={hrefOf}
        {...(id ? { id } : {})}
        {...(connectionHref ? { connectionHref } : {})}
        {...(cataloguePageHref ? { cataloguePageHref } : {})}
      />
    </>
  );
}

const click = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
};

describe("package pages", () => {
  it("points a package with several connections to the area Connections (ADR 0004)", async () => {
    const demo = demoPackagesFetcher();
    // The demo weather package, as if it allowed several connections.
    const fetcher: typeof fetch = async (input, init) => {
      const answer = await demo(input, init);
      if (!String(input).endsWith("/api/workbench/packages")) return answer;
      const body = (await answer.json()) as { installed: { id: string }[] };
      body.installed = body.installed.map((p) =>
        p.id === "weather" ? { ...p, instances: "many" } : p,
      );
      return new Response(JSON.stringify(body), { headers: answer.headers });
    };
    render(<Area texts={createTexts("de")} id="weather" fetcher={fetcher} />);
    fireEvent.click(await screen.findByRole("tab", { name: "Verbindungen" }));
    expect(screen.getByText(/Dieses Paket kann mehrere Verbindungen/u)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Einstellungen speichern" })).toBeNull();
    history.replaceState(null, "", "/"); // the tab went into the address
  });

  it("names the connection of each history entry and shows those of one connection (ADR 0004)", async () => {
    const demo = demoPackagesFetcher();
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith("/item/weather/instances"))
        return new Response(
          JSON.stringify([
            { id: "garden", name: "Garten", created: "2026-12-01T09:00:00Z", by: "demo-anna" },
          ]),
          { headers: { "content-type": "application/json" } },
        );
      const answer = await demo(input, init);
      if (url.endsWith("/item/weather")) {
        const item = (await answer.json()) as {
          state: { history: { kind: string; call?: string; instance?: string }[] };
        };
        // Events to the garden, actions to a connection that was removed since ("roof").
        item.state.history = item.state.history.map((l) =>
          l.kind === "call" ? { ...l, instance: l.call === "event" ? "garden" : "roof" } : l,
        );
        return new Response(JSON.stringify(item), { headers: answer.headers });
      }
      if (!url.endsWith("/api/workbench/packages")) return answer;
      const body = (await answer.json()) as { installed: { id: string }[] };
      body.installed = body.installed.map((p) =>
        p.id === "weather" ? { ...p, instances: "many" } : p,
      );
      return new Response(JSON.stringify(body), { headers: answer.headers });
    };
    render(<Area texts={createTexts("de")} id="weather" fetcher={fetcher} />);
    fireEvent.click(await screen.findByRole("tab", { name: /Verlauf/u }));
    const pick = (await screen.findByRole("combobox", { name: "Verbindung" })) as HTMLSelectElement;
    await waitFor(() => {
      expect([...pick.options].map((o) => o.text)).toEqual(["Alle Verbindungen", "Garten", "roof"]);
    });
    expect(screen.getAllByText("Ereignis day.started").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Aktion refresh/u).length).toBeGreaterThan(0);
    fireEvent.change(pick, { target: { value: "garden" } });
    expect(screen.getAllByText("Ereignis day.started").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Aktion refresh/u)).toBeNull();
    expect(screen.queryByText(/aktualisiert von/u)).toBeNull();
    fireEvent.change(pick, { target: { value: "roof" } });
    expect(screen.queryByText("Ereignis day.started")).toBeNull();
    expect(screen.getAllByText(/Aktion refresh/u).length).toBeGreaterThan(0);
    history.replaceState(null, "", "/");
  });

  it("lists the connections of such a package and offers a new one, when the app says where they are", async () => {
    const demo = demoPackagesFetcher();
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith("/item/weather/instances"))
        return new Response(
          JSON.stringify([
            { id: "garden", name: "Garten", created: "2026-12-01T09:00:00Z", by: "demo-anna" },
            { id: "roof", name: "Dach", created: "2026-12-02T09:00:00Z", by: "demo-anna" },
          ]),
          { headers: { "content-type": "application/json" } },
        );
      const answer = await demo(input, init);
      if (!url.endsWith("/api/workbench/packages")) return answer;
      const body = (await answer.json()) as { installed: { id: string }[] };
      body.installed = body.installed.map((p) =>
        p.id === "weather" ? { ...p, instances: "many" } : p,
      );
      return new Response(JSON.stringify(body), { headers: answer.headers });
    };
    render(
      <Area
        texts={createTexts("de")}
        id="weather"
        fetcher={fetcher}
        connectionHref={(e, q) => `/workbench/connections/${e}${q ?? ""}`}
      />,
    );
    fireEvent.click(await screen.findByRole("tab", { name: "Verbindungen" }));
    const garden = await screen.findByRole("link", { name: /Garten/u });
    expect(garden.getAttribute("href")).toBe("/workbench/connections/weather:garden");
    expect(screen.getByRole("link", { name: /Dach/u }).getAttribute("href")).toBe(
      "/workbench/connections/weather:roof",
    );
    expect(screen.getByRole("link", { name: "+ Verbindung" }).getAttribute("href")).toBe(
      "/workbench/connections/new?package=weather",
    );
    history.replaceState(null, "", "/");
  });

  it("offers the first connection of a fresh package, also one that allows only one (#657)", async () => {
    const demo = demoPackagesFetcher();
    const fetcher: typeof fetch = async (input, init) =>
      String(input).endsWith("/item/weather/instances") ? Response.json([]) : demo(input, init);
    render(
      <Area
        texts={createTexts("de")}
        id="weather"
        fetcher={fetcher}
        connectionHref={(e, q) => `/workbench/connections/${e}${q ?? ""}`}
      />,
    );
    // On the overview, right after the install, and in the tab.
    const href = "/workbench/connections/new?package=weather";
    expect((await screen.findByRole("link", { name: "+ Verbindung" })).getAttribute("href")).toBe(
      href,
    );
    fireEvent.click(await screen.findByRole("tab", { name: "Verbindungen" }));
    expect(await screen.findByText(/^Noch keine Verbindung\./u)).toBeTruthy();
    expect(screen.getByRole("link", { name: "+ Verbindung" }).getAttribute("href")).toBe(href);
    expect(screen.queryByText(/genau eine Verbindung/u)).toBeNull();
    history.replaceState(null, "", "/");
  });

  it("lists the one connection of a package like several, without + Connection (#408)", async () => {
    render(
      <Area
        texts={createTexts("de")}
        id="weather"
        fetcher={demoPackagesFetcher()}
        connectionHref={(e, q) => `/workbench/connections/${e}${q ?? ""}`}
      />,
    );
    fireEvent.click(await screen.findByRole("tab", { name: "Verbindungen" }));
    const card = await screen.findByRole("region", { name: "Verbindungen dieses Pakets" });
    const one = await within(card).findByRole("link", { name: /Wettervorhersage/u });
    expect(one.getAttribute("href")).toBe("/workbench/connections/weather:default");
    expect(within(card).getByText(/@default/u)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "+ Verbindung" })).toBeNull();
    expect(screen.getByText(/genau eine Verbindung/u)).toBeTruthy();
    // The form lives on the connection's page, not here.
    expect(screen.queryByRole("button", { name: "Verbindung testen" })).toBeNull();
    history.replaceState(null, "", "/");
  });

  it("lists what is installed and fetches the catalogue only on button press", async () => {
    const calls: string[] = [];
    render(<Area texts={createTexts("en")} fetcher={demoPackagesFetcher(calls)} />);
    expect(await screen.findByText("Weather forecast")).toBeTruthy();
    expect(screen.getByText("came along as a dependency")).toBeTruthy();
    expect(screen.getByText("Catalogue not fetched yet.")).toBeTruthy();
    expect(calls).toEqual(["GET /api/workbench/packages"]);

    await click("Fetch catalogue");
    expect(calls.at(-1)).toBe("POST /api/workbench/packages/catalogues");
    // The chosen tab stays; the numbers and a line say what was found.
    expect(
      screen.getByRole("tab", { name: /^Installed\s*\d+$/u }).getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByRole("tab", { name: /^New versions\s*2$/u })).toBeTruthy();
    expect(screen.getByText("2 packages have a new version.")).toBeTruthy();
    expect(screen.getByText("1.3.0 available")).toBeTruthy();
    expect(screen.queryByText("Heating schedule")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: /^Available\s*\d+$/u }));
    expect(screen.getByText("Heating schedule")).toBeTruthy();
    expect(screen.getByText("for the start")).toBeTruthy();
    expect(screen.getByText(/garden-club\.demo\.invalid.*no answer within 10 s/u)).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "Category" }), {
      target: { value: "language" },
    });
    expect(screen.getByText("French")).toBeTruthy();
    expect(screen.queryByText("Heating schedule")).toBeNull();
  });

  it("shows newer versions after fetching the catalogue and updates them, without the search (#56)", async () => {
    const calls: string[] = [];
    const demo = demoPackagesFetcher(calls);
    // An app without the search for new versions (CustosHome): canUpdate is false.
    const fetcher: typeof fetch = async (input, init) => {
      const response = await demo(input, init);
      if (!String(input).endsWith("/packages")) return response;
      return new Response(JSON.stringify({ ...(await response.json()), canUpdate: false }));
    };
    render(<Area texts={createTexts("de")} fetcher={fetcher} />);
    await screen.findByText("Wettervorhersage");
    expect(screen.queryByText("Nach neuen Versionen suchen")).toBeNull();
    // Three tabs with a count each, the same in every app (#416).
    expect(screen.getByRole("tab", { name: /^Neue Versionen\s*0$/u })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Alle aktualisieren/u })).toBeNull();
    await click("Katalog abrufen");
    fireEvent.click(screen.getByRole("tab", { name: /^Neue Versionen\s*2$/u }));
    expect(screen.getByText("1.3.0 verfügbar")).toBeTruthy();
    await click("Alle aktualisieren (2)");
    expect(calls.at(-1)).toBe("POST /api/workbench/packages/plan");
  });

  it("keeps the button still while the app fetches by itself, and a click meanwhile wins", async () => {
    const demo = demoPackagesFetcher();
    const waiting: (() => void)[] = [];
    const fetcher: typeof fetch = async (input, init) => {
      if (String(input).endsWith("/catalogues")) {
        await new Promise<void>((done) => waiting.push(done));
        if (JSON.parse(String(init?.body)).all === false)
          return Response.json({ catalogues: [], fetched: "2026-01-01T00:00:00Z", updates: [] });
      }
      return demo(input, init);
    };
    let view!: ReturnType<typeof usePackages>;
    function Quiet() {
      view = usePackages({ fetcher });
      return <PackageList view={view} texts={createTexts("en")} hrefOf={(x) => x} />;
    }
    render(<Quiet />);
    await screen.findByText("Weather forecast");
    act(() => void view.fetchCatalogues(false, { quiet: true }));
    const button = screen.getByRole("button", { name: "Fetch catalogue" });
    expect(button.getAttribute("aria-busy")).toBeNull();
    expect(screen.getByText("The catalogue is being fetched …")).toBeTruthy();

    fireEvent.click(button);
    expect(button.getAttribute("aria-busy")).toBe("true");
    await act(async () => waiting[1]!());
    expect(await screen.findByText("2 packages have a new version.")).toBeTruthy();
    await act(async () => waiting[0]!());
    expect(screen.getByText("2 packages have a new version.")).toBeTruthy();
  });

  it("searches new versions and opens one preview for all, the button confirms what it lists", async () => {
    const calls: string[] = [];
    const fetcher = demoPackagesFetcher(calls);
    const { rerender } = render(<Area texts={createTexts("en")} fetcher={fetcher} />);
    await screen.findByText("Weather forecast");
    await click("Search for new versions");
    expect(
      screen.getByRole("tab", { name: /^Installed\s*\d+$/u }).getAttribute("aria-selected"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("tab", { name: /^New versions\s*2$/u }));
    expect(screen.getByText("1.3.0 available")).toBeTruthy();
    await click("Update all (2)");
    expect(calls.at(-1)).toBe("POST /api/workbench/packages/plan");
    // The preview opens in the dialog over the page (#416).
    expect(screen.getByRole("dialog", { name: "Preview: install" })).toBeTruthy();
    expect(screen.getByText("1.2.0 → 1.3.0")).toBeTruthy();
    expect(
      screen.getByText(
        "Its tours and tips do not bring French: people who chose it see them in English.",
      ),
    ).toBeTruthy();
    // What the code may do, phrased on the page: read tools in one line, a tool that changes something marked.
    expect(
      screen.getByText("AI assistants can use it to look up: Room temperatures, Heating schedule"),
    ).toBeTruthy();
    expect(
      screen.getByText(/AI assistants can use it to change something.*Heat one room now/u),
    ).toBeTruthy();
    expect(screen.getByText("changes something")).toBeTruthy();
    // A tool that reaches far stays locked for AI assistants until allowed (#344).
    expect(
      screen.getByText("Locked for AI assistants until you allow it under Rights: Who is at home"),
    ).toBeTruthy();
    expect(
      screen.getByText("Connects to the address you enter in the setting “Heating controller”"),
    ).toBeTruthy();
    expect(
      screen.getByText("Connects over the internet to https://weather.demo.invalid/api/"),
    ).toBeTruthy();
    // Pressing the button is the confirmation: no tick for what is listed (#261).
    expect(screen.queryByText("Please confirm first")).toBeNull();
    const run = screen.getByRole("button", { name: "Install" });
    expect((run as HTMLButtonElement).disabled).toBe(false);
    await click("Install");
    expect(calls).toContain("POST /api/workbench/packages/run");
    expect(screen.getByRole("dialog", { name: "Done" })).toBeTruthy();
    expect(screen.getByText("1 done, 1 failed, 0 skipped.")).toBeTruthy();
    expect(screen.getByText(/does not match its checksum/u)).toBeTruthy();
    // Choosing a package in the list shows that package; the summary does not wait for "Close".
    rerender(<Area texts={createTexts("en")} id="weather" fetcher={fetcher} />);
    expect(screen.queryByRole("heading", { name: "Done" })).toBeNull();
    expect(await screen.findByRole("heading", { name: "Weather forecast" })).toBeTruthy();
  });

  it("shows in German what a package may do, the buttons at the foot of the dialog", async () => {
    render(<Area texts={createTexts("de")} fetcher={demoPackagesFetcher()} />);
    await screen.findByText("Wettervorhersage");
    await click("Nach neuen Versionen suchen");
    fireEvent.click(screen.getByRole("tab", { name: /^Neue Versionen\s*2$/u }));
    await click("Alle aktualisieren (2)");
    expect(
      screen.getByText("KI-Assistenten können damit nachsehen: Raumtemperaturen, Heizplan"),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Verbindet sich mit der Adresse, die du in der Einstellung „Heizungssteuerung“ einträgst",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Tool for AI assistants/u)).toBeNull();
    // The buttons stay at the foot of the dialog, the main action last; the list scrolls above them.
    const dialog = screen.getByRole("dialog", { name: "Vorschau: installieren" });
    const foot = dialog.querySelector(".ba-dialog__foot");
    const buttons = [...(foot?.querySelectorAll("button") ?? [])].map((b) => b.textContent);
    expect(buttons).toEqual(["Abbrechen", "Installieren"]);
    expect(dialog.querySelector(".ba-dialog__body .ba-pk-item")).toBeTruthy();
  });

  it("names an app's own content kind by the app's text in the preview", async () => {
    const demo = demoPackagesFetcher();
    const fetcher: typeof fetch = async (input, init) => {
      const answer = await demo(input, init);
      if (!String(input).endsWith("/plan")) return answer;
      const plan = (await answer.json()) as {
        items: { contents: { kind: string; label: string; added: string[] }[] }[];
      };
      plan.items[0]!.contents.push({
        kind: "discovery",
        label: "app.kind.discovery",
        added: ["Heizung"],
        changed: [],
        removed: [],
      } as never);
      return new Response(JSON.stringify(plan), { headers: answer.headers });
    };
    const texts = createTexts("de", { de: { "app.kind.discovery": "Woran die App es erkennt" } });
    render(<Area texts={texts} fetcher={fetcher} />);
    await screen.findByText("Wettervorhersage");
    await click("Nach neuen Versionen suchen");
    fireEvent.click(screen.getByRole("tab", { name: /^Neue Versionen\s*2$/u }));
    await click("Alle aktualisieren (2)");
    const dialog = screen.getByRole("dialog", { name: "Vorschau: installieren" });
    expect(dialog.textContent).toContain("Woran die App es erkennt");
    expect(dialog.textContent).not.toContain("app.kind.discovery");
  });

  it("shows one package in the tabs Overview, Connection and History, in German", async () => {
    render(<Area texts={createTexts("de")} id="weather" fetcher={demoPackagesFetcher()} />);
    expect(await screen.findByRole("heading", { name: "Wettervorhersage" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Übersicht" }).getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(await screen.findByText("41 Aufrufe, 1 fehlgeschlagen")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Aktion starten" })).toBeTruthy();
    expect(screen.queryByText("kein Text")).toBeNull();

    await click("Verlauf zeigen");
    expect(screen.getByRole("tab", { name: /Verlauf/u }).getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(
      screen.getByText("weather service did not answer in time", { exact: false }),
    ).toBeTruthy();
    expect(screen.getByText(/aktualisiert von 1\.1\.0 auf 1\.2\.0/u)).toBeTruthy();
    expect(window.location.search).toBe("?tab=history");
    expect(await screen.findByText("41 (im Mittel 5,9 je Tag)")).toBeTruthy();
    expect(screen.getByText("Zeit 1-mal, Speicher 0-mal")).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "Zeitraum" }), {
      target: { value: "30" },
    });
    expect(await screen.findByText("171 (im Mittel 5,7 je Tag)")).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "Nur Fehler zeigen" }));
    expect(screen.queryByText("Ereignis day.started")).toBeNull();
    expect(screen.queryByText(/aktualisiert von/u)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Aktion refresh/u }));
    expect(screen.getByText("room-kitchen")).toBeTruthy();
    expect(screen.getByText("time limit of 120 s reached")).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "Nur Fehler zeigen" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Verlauf durchsuchen …" }), {
      target: { value: "1.2.0" },
    });
    expect(screen.getByText(/aktualisiert von 1\.1\.0 auf 1\.2\.0/u)).toBeTruthy();
    expect(screen.queryByText("Aktion refresh")).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: "Verbindung" }));
    const place = (await screen.findByLabelText("Ort *")) as HTMLInputElement;
    expect(place.value).toBe("Musterstadt");
    expect(
      (screen.getByLabelText("Schlüssel des Wetterdienstes") as HTMLInputElement).placeholder,
    ).toBe("gespeichert – leer lassen, um es zu behalten");
    expect((screen.getByLabelText("Vor Frost warnen") as HTMLInputElement).checked).toBe(true);
    fireEvent.change(place, { target: { value: "" } });
    expect(screen.getByText(/Ungespeicherte Änderungen/u)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Einstellungen speichern" }));
    expect(await screen.findByText("Please fill this in.")).toBeTruthy();
    expect(place.getAttribute("aria-invalid")).toBe("true");
    fireEvent.change(place, { target: { value: "Beispielheim" } });
    fireEvent.click(screen.getByRole("button", { name: "Einstellungen speichern" }));
    expect(await screen.findByText("Einstellungen gespeichert.")).toBeTruthy();
    expect(place.value).toBe("Beispielheim");
    expect(screen.getByText("Der Code hält 2 Einträge (18 kB).")).toBeTruthy();
    expect(screen.getByText("kein Text")).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "Übersicht" }));
    expect(window.location.search).toBe("");
    await click("Entfernen");
    expect(screen.getByRole("heading", { name: "Vorschau: entfernen" })).toBeTruthy();
    expect(
      (
        screen.getByRole("checkbox", {
          name: "Damit entstandene Daten behalten",
        }) as HTMLInputElement
      ).checked,
    ).toBe(true);
  });

  it("shows catalogues, history and the upload with the manager's message", async () => {
    const calls: string[] = [];
    const { rerender } = render(
      <Area
        texts={createTexts("en")}
        id={PACKAGE_PAGES.sources}
        fetcher={demoPackagesFetcher(calls)}
      />,
    );
    expect(await screen.findByText("Key SHA256:demo-1f2e3d4c")).toBeTruthy();
    expect(screen.getByText("official")).toBeTruthy();
    rerender(
      <Area
        texts={createTexts("en")}
        id={PACKAGE_PAGES.history}
        fetcher={demoPackagesFetcher(calls)}
      />,
    );
    expect(await screen.findByText(/Plant care 0\.9\.0 installed/u)).toBeTruthy();
    rerender(
      <Area
        texts={createTexts("en")}
        id={PACKAGE_PAGES.upload}
        fetcher={demoPackagesFetcher(calls)}
      />,
    );
    const input = screen.getByLabelText("Package or bundle file (.zip)");
    fireEvent.change(input, {
      target: { files: [new File([new Uint8Array([1, 2])], "plants.zip")] },
    });
    await click("Check and show preview");
    expect(calls.at(-1)).toBe("POST /api/workbench/packages/plan/upload");
    expect(screen.getByRole("alert").textContent).toBe("This file is not a package.");
  });

  it("never calls an uploaded file official when its checksum is in no catalogue (#218)", async () => {
    const calls: string[] = [];
    const demo = demoPackagesFetcher(calls);
    const item = DEMO_PLAN.items[0]!;
    const unlisted = {
      ...DEMO_PLAN,
      items: [{ ...item, check: { kind: "file", official: false, confirm: true } }],
    };
    const fetcher: typeof fetch = async (input, init) =>
      String(input).endsWith("/plan/upload")
        ? new Response(JSON.stringify(unlisted), {
            headers: { "content-type": "application/json" },
          })
        : demo(input, init);
    render(<Area texts={createTexts("en")} id={PACKAGE_PAGES.upload} fetcher={fetcher} />);
    fireEvent.change(await screen.findByLabelText("Package or bundle file (.zip)"), {
      target: { files: [new File([new Uint8Array([1, 2])], "plants.zip")] },
    });
    await click("Check and show preview");
    expect(screen.getByText("uploaded file, in no catalogue")).toBeTruthy();
    expect(screen.queryByText("checksum in the official catalogue")).toBeNull();
  });

  it("tries a package on a sample file in the tab Try out, only when it offers one", async () => {
    const calls: string[] = [];
    render(
      <Area texts={createTexts("de")} id="scan_cleanup" fetcher={demoPackagesFetcher(calls)} />,
    );
    expect(await screen.findByRole("heading", { name: "Scans aufräumen" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("tab", { name: "Ausprobieren" }));
    expect(
      screen.getByText("Zeigt, welche Seiten eines Scans als leer gelten und entfernt würden."),
    ).toBeTruthy();
    const start = screen.getByRole("button", { name: "Ausprobieren" });
    expect((start as HTMLButtonElement).disabled).toBe(true);
    const input = screen.getByLabelText("Beispieldatei");
    fireEvent.change(input, {
      target: { files: [new File(["x"], "notes.txt", { type: "text/plain" })] },
    });
    expect(screen.getByText("Diese Art von Datei nimmt das Paket nicht.")).toBeTruthy();
    fireEvent.change(input, {
      target: { files: [new File(["%PDF"], "scan.pdf", { type: "application/pdf" })] },
    });
    // Always a stand-in: Vitest's own version cannot read the Blob of newer jsdom releases.
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:demo");
    vi.spyOn(URL, "revokeObjectURL").mockReturnValue(undefined);
    fireEvent.click(screen.getByRole("button", { name: "Ausprobieren" }));
    expect(await screen.findByText("blank, would be removed")).toBeTruthy();
    expect(screen.getByText("scan-cleaned.pdf")).toBeTruthy();
    expect(calls.some((c) => c.startsWith("POST") && c.endsWith("/item/scan_cleanup/test"))).toBe(
      true,
    );
  });

  it("shows the description and the changes as Markdown, in German when the package brings it", async () => {
    render(<Area texts={createTexts("de")} id="weather" fetcher={demoPackagesFetcher()} />);
    await screen.findByRole("heading", { name: "Wettervorhersage" });
    await click("Katalog abrufen");
    await click("Beschreibung und Änderungen");
    expect(screen.getByRole("heading", { level: 4, name: "Einrichten" })).toBeTruthy();
    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.getByText("heute und morgen").tagName).toBe("STRONG");
    expect(screen.getByRole("heading", { level: 3, name: "Änderungen" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 4, name: "1.3.0" })).toBeTruthy();
    expect(screen.getByText("Frostwarnung für den Garten.")).toBeTruthy();
    expect(screen.queryByText("Setting up")).toBeNull();
    expect(screen.queryByText(/\*\*|^# /u)).toBeNull();
  });

  it("shows the English description where the interface is English", async () => {
    render(<Area texts={createTexts("en")} id="weather" fetcher={demoPackagesFetcher()} />);
    await screen.findByRole("heading", { name: "Weather forecast" });
    await click("Fetch catalogue");
    await click("Description and changes");
    expect(screen.getByRole("heading", { level: 4, name: "Setting up" })).toBeTruthy();
    expect(screen.queryByText("Einrichten")).toBeNull();
  });

  it("links to the package's page in the official catalogue, only when the app says where it is (#810)", async () => {
    const page = (id: string, language: string) => `https://catalogue.example/${language}/${id}`;
    const at = (id: string, known: boolean) => (
      <Area
        texts={createTexts("de")}
        id={id}
        fetcher={demoPackagesFetcher()}
        {...(known ? { cataloguePageHref: page } : {})}
      />
    );
    const name = /Im Paketkatalog ansehen/u;
    const { unmount } = render(at("weather", true));
    await screen.findByRole("heading", { name: "Wettervorhersage" });
    await click("Katalog abrufen");
    const link = screen.getByRole("link", { name });
    expect(link.getAttribute("href")).toBe("https://catalogue.example/de/weather");
    expect(link.getAttribute("target")).toBe("_blank");
    unmount();
    render(at("weather", false));
    await screen.findByRole("heading", { name: "Wettervorhersage" });
    await click("Katalog abrufen");
    expect(screen.queryByRole("link", { name })).toBeNull();
  });

  it("links no package of another catalogue, which may have no website (#810)", async () => {
    const demo = demoPackagesFetcher();
    const fetcher: typeof fetch = async (input, init) => {
      const answer = await demo(input, init);
      if (!String(input).includes("/catalogues")) return answer;
      const body = (await answer.json()) as { catalogues: { official: boolean }[] };
      body.catalogues = body.catalogues.map((c) => ({ ...c, official: false }));
      return new Response(JSON.stringify(body), { headers: answer.headers });
    };
    render(
      <Area
        texts={createTexts("en")}
        id="weather"
        fetcher={fetcher}
        cataloguePageHref={(id) => `https://catalogue.example/${id}`}
      />,
    );
    await screen.findByRole("heading", { name: "Weather forecast" });
    await click("Fetch catalogue");
    expect(screen.getByRole("button", { name: "Description and changes" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /View in the package catalogue/u })).toBeNull();
  });

  it("shows no Test tab for a package without code.test", async () => {
    render(<Area texts={createTexts("en")} id="weather" fetcher={demoPackagesFetcher()} />);
    expect(await screen.findByRole("tab", { name: "Overview" })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: "Try out" })).toBeNull();
  });

  it("lists the trusted certificates with their connections and stops trusting one (#277)", async () => {
    const calls: string[] = [];
    render(
      <Area
        texts={createTexts("en")}
        id={PACKAGE_PAGES.certificates}
        fetcher={demoPackagesFetcher(calls)}
      />,
    );
    const card = await screen.findByRole("listitem", { name: "*.home.example" });
    expect(within(card).getByText("*.home.example, home.example")).toBeTruthy();
    expect(within(card).getByText("https://garage.home.example")).toBeTruthy();
    expect(within(card).getByText("https://carport.home.example")).toBeTruthy();
    fireEvent.click(within(card).getByRole("button", { name: "Stop trusting" }));
    expect(
      within(card).getByText(
        "Stop trusting it? The 2 connections that use it then reach their addresses only with a certificate of a known authority.",
      ),
    ).toBeTruthy();
    fireEvent.click(within(card).getByRole("button", { name: "Keep" }));
    fireEvent.click(within(card).getByRole("button", { name: "Stop trusting" }));
    await act(async () => {
      fireEvent.click(within(card).getAllByRole("button", { name: "Stop trusting" }).at(-1)!);
    });
    expect(
      await screen.findByText(
        "No certificate trusted yet. Certificates of known authorities count without it.",
      ),
    ).toBeTruthy();
    expect(calls.some((c) => c.startsWith("DELETE") && c.includes("/certificates/"))).toBe(true);
    expect(screen.getByRole("link", { name: "Certificates" }).getAttribute("aria-current")).toBe(
      "page",
    );
  });

  it("says a German page for the trusted certificates (#277)", async () => {
    render(
      <Area
        texts={createTexts("de")}
        id={PACKAGE_PAGES.certificates}
        fetcher={demoPackagesFetcher()}
      />,
    );
    const card = await screen.findByRole("listitem", { name: "*.home.example" });
    expect(within(card).getByText("Genutzt von")).toBeTruthy();
    expect(within(card).getAllByText(/Demo-Wallbox · Garage/u)).toHaveLength(1);
  });

  describe("connecting by a button on the device (#563)", () => {
    const FP = DEMO_CERTIFICATE.fingerprint;
    const fields = [
      { key: "address", name: "Address", nameDe: "Adresse", type: "address", required: true },
      { key: "app_key", name: "Key", type: "secret", required: true },
    ];
    const pairing = {
      address: "address",
      key: "app_key",
      press: "Press the round button.",
      pressDe: "Drück den runden Knopf.",
      device: "The number is on its bottom.",
      deviceDe: "Die Nummer steht auf der Unterseite.",
    };
    const settings = (paired: boolean) => ({
      fields,
      pairing,
      values: paired ? { address: "https://192.0.2.10" } : {},
      secretsSet: paired ? ["app_key"] : [],
      saved: paired ? "2026-12-12T10:00:00.000Z" : null,
      by: paired ? "demo-anna" : null,
      pins: paired ? { address: FP } : {},
    });
    /** The demo weather package as a lamp bridge: its button counts from the second try on. */
    function bridge(confirm: boolean) {
      const demo = demoPackagesFetcher();
      const sent: Record<string, unknown>[] = [];
      let tries = 0;
      const json = (x: unknown) =>
        new Response(JSON.stringify(x), { headers: { "content-type": "application/json" } });
      const fetcher: typeof fetch = async (input, init) => {
        const url = String(input);
        if (url.endsWith("/item/weather/settings/pairing")) {
          const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
          sent.push(body);
          if (init?.method === "POST")
            return json({
              address: `https://${String(body.address)}`,
              device: "aabbccfffe00d3e0",
              fingerprint: FP,
              verified: !confirm,
              confirm,
            });
          return json(
            ++tries > 1
              ? { paired: true, settings: settings(true) }
              : { paired: false, waiting: true },
          );
        }
        if (url.endsWith("/item/weather/settings")) return json(settings(tries > 1));
        return demo(input, init);
      };
      return { fetcher, sent };
    }
    const type = async (address: string) => {
      fireEvent.change(await screen.findByRole("textbox", { name: "Adresse" }), {
        target: { value: address },
      });
      await click("Verbinden");
    };

    it("leads from the address over the button to a connection that works", async () => {
      const { fetcher, sent } = bridge(false);
      render(<Area texts={createTexts("de")} id="weather" fetcher={fetcher} />);
      fireEvent.click(await screen.findByRole("tab", { name: "Verbindung" }));
      await screen.findByText("Per Knopfdruck verbinden");
      expect(screen.queryByRole("button", { name: "Einstellungen speichern" })).toBeNull();
      await type("192.0.2.10");
      expect(await screen.findByText(/Die Unterschrift des Herstellers ist gültig/u)).toBeTruthy();
      expect(screen.getByText("Drück den runden Knopf.")).toBeTruthy();
      await click("Habe ich gemacht");
      expect(await screen.findByText(/noch nicht bemerkt/u)).toBeTruthy();
      await click("Habe ich gemacht");
      expect(
        await screen.findByText("Verbunden. Der Schlüssel ist verschlüsselt gespeichert."),
      ).toBeTruthy();
      expect(await screen.findByRole("button", { name: "Neu verbinden" })).toBeTruthy();
      expect(sent.at(-1)).toMatchObject({
        address: "https://192.0.2.10",
        fingerprint: FP,
        confirmed: false,
      });
      history.replaceState(null, "", "/");
    });

    it("asks first when the maker did not sign for the device", async () => {
      const { fetcher, sent } = bridge(true);
      render(<Area texts={createTexts("de")} id="weather" fetcher={fetcher} />);
      fireEvent.click(await screen.findByRole("tab", { name: "Verbindung" }));
      await type("192.0.2.10");
      expect(await screen.findByText(/Es nennt die Nummer aabbccfffe00d3e0/u)).toBeTruthy();
      expect(screen.getByText("Die Nummer steht auf der Unterseite.")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Habe ich gemacht" })).toBeNull();
      await click("Ja, das ist mein Gerät");
      await click("Habe ich gemacht");
      expect(sent.at(-1)).toMatchObject({ confirmed: true });
      history.replaceState(null, "", "/");
    });
  });

  it("checks and trusts the certificate of a service address in the settings (#193)", async () => {
    const calls: string[] = [];
    render(<Area texts={createTexts("en")} id="weather" fetcher={demoPackagesFetcher(calls)} />);
    fireEvent.click(await screen.findByRole("tab", { name: "Connection" }));
    expect(
      await screen.findByText(
        "No certificate confirmed here: certificates of known authorities and those in your list of trusted certificates count.",
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Check certificate" }));
    expect(await screen.findByText(DEMO_CERTIFICATE.fingerprint)).toBeTruthy();
    expect(screen.getByText("self-signed, not confirmed by a known authority")).toBeTruthy();
    expect(screen.getByText("Compare the fingerprint with the one the device shows.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Trust this certificate" }));
    expect(await screen.findByText("This is the confirmed certificate.")).toBeTruthy();
    expect(
      screen.getByText(
        "The confirmed certificate counts here, and every trusted certificate that names this address.",
      ),
    ).toBeTruthy();
    expect(calls.some((c) => c.startsWith("PUT") && c.endsWith("/certificate/station"))).toBe(true);
    // A changed address must be saved before its certificate can be checked.
    fireEvent.change(screen.getByLabelText("Weather station at home"), {
      target: { value: "https://other.example" },
    });
    expect(screen.getByText("Save the address first, then check its certificate.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Check certificate" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Discard changes" }));
    fireEvent.click(screen.getByRole("button", { name: "Stop trusting it" }));
    expect(
      await screen.findByText(
        "No certificate confirmed here: certificates of known authorities and those in your list of trusted certificates count.",
      ),
    ).toBeTruthy();
  });

  it("shows what Test connection did: the tool, its input, the answer, the log and the network calls", async () => {
    render(<Area texts={createTexts("de")} id="weather" fetcher={demoPackagesFetcher()} />);
    fireEvent.click(await screen.findByRole("tab", { name: "Verbindung" }));
    fireEvent.click(await screen.findByRole("button", { name: "Verbindung testen" }));
    expect(await screen.findByText("Getestet mit forecast, Eingabe: ohne Eingabe")).toBeTruthy();
    expect(screen.getByText(/Musterstadt, 3 days/u)).toBeTruthy();
    expect(screen.getByText("asked the station for 3 days")).toBeTruthy();
    expect(screen.getByText("GET weather.demo.invalid: 200")).toBeTruthy();
  });

  it("lists the ranges one per row, checks each and picks found networks with a tap (#403)", () => {
    const seen: string[] = [];
    function Field() {
      const [value, setValue] = useState("192.168.10.0/24, 192.168.0.0/8");
      return (
        <RangesInput
          id="r"
          labelId="r-label"
          value={value}
          example="192.168.1.0/24"
          networks={[
            { range: "192.168.10.0/24", label: "Home network", labelDe: "Heimnetz" },
            { range: "192.168.30.0/24", label: "Guests", labelDe: "Gäste" },
          ]}
          texts={createTexts("de")}
          onChange={(v) => {
            seen.push(v);
            setValue(v);
          }}
        />
      );
    }
    render(<Field />);
    expect(
      screen.getByText(
        "192.168.10.0/24: Hosts 192.168.10.1 bis 192.168.10.254 (254), Maske 255.255.255.0",
      ),
    ).toBeTruthy();
    // The problem stands at its own row, which is marked.
    const wide = screen.getByRole("textbox", { name: "Adressbereich 2" });
    expect(wide.getAttribute("aria-invalid")).toBe("true");
    expect(
      screen.getByText(
        "192.168.0.0/8: weiter als 192.168.0.0/16, reicht bis zu öffentlichen Adressen. Meintest du 192.168.0.0/16?",
      ),
    ).toBeTruthy();
    fireEvent.change(wide, { target: { value: "192.168.0.0/16" } });
    expect(seen.at(-1)).toBe("192.168.10.0/24, 192.168.0.0/16");

    // A known network: chosen when listed, a tap adds or removes it.
    const home = screen.getByRole("button", { name: /192\.168\.10\.0\/24 · Heimnetz/u });
    expect(home.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /192\.168\.30\.0\/24 · Gäste/u }));
    expect(seen.at(-1)).toBe("192.168.10.0/24, 192.168.0.0/16, 192.168.30.0/24");
    fireEvent.click(home);
    expect(seen.at(-1)).toBe("192.168.0.0/16, 192.168.30.0/24");

    // A row is added empty and saved only once it holds something; × removes one.
    fireEvent.click(screen.getByRole("button", { name: "+ Adressbereich hinzufügen" }));
    expect(screen.getAllByRole("textbox")).toHaveLength(3);
    expect(seen.at(-1)).toBe("192.168.0.0/16, 192.168.30.0/24");
    fireEvent.click(screen.getByRole("button", { name: "192.168.0.0/16 entfernen" }));
    expect(seen.at(-1)).toBe("192.168.30.0/24");
  });

  it("shows the admin who connected a package of users and the allowed hosts of the home network (#396)", async () => {
    const calls: string[] = [];
    const demo = demoPackagesFetcher();
    let hosts: string[] = [];
    const answer = (body: unknown) =>
      new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
    const fetcher: typeof fetch = async (input, init) => {
      const path = new URL(String(input), "https://demo.invalid").pathname;
      if (path.endsWith("/item/weather/users")) {
        calls.push(`${init?.method ?? "GET"} ${path}`);
        if (init?.method === "PUT")
          hosts = (JSON.parse(String(init.body)) as { homeHosts: string[] }).homeHosts;
        return answer({
          connected: [
            { user: "demo-sam", name: "Sam Demo", since: "2026-12-12T10:00:00Z", saved: null },
          ],
          homeHosts: hosts,
        });
      }
      const response = await demo(input, init);
      if (!path.endsWith("/item/weather") && !path.endsWith("/packages")) return response;
      // The demo weather package, as one each person connects in their account.
      const body = (await response.json()) as Record<string, unknown>;
      const asUser = (p: { id: string; code?: Record<string, unknown> }) =>
        p.id === "weather" ? { ...p, code: { ...p.code, instances: "user" } } : p;
      if (Array.isArray(body.installed)) body.installed = body.installed.map(asUser);
      else if (body.installed) body.installed = asUser(body.installed as { id: string });
      return answer(body);
    };
    render(<Area texts={createTexts("de")} id="weather" fetcher={fetcher} />);
    fireEvent.click(await screen.findByRole("tab", { name: "Verbindung" }));
    expect(await screen.findByText("Sam Demo")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Erlaubte Hosts im Heimnetz"), {
      target: { value: "nas.home.example" },
    });
    await click("Hosts speichern");
    expect(await screen.findByText("Hosts gespeichert.")).toBeTruthy();
    expect(hosts).toEqual(["nas.home.example"]);
    expect(calls).toEqual([
      "GET /api/workbench/packages/item/weather/users",
      "PUT /api/workbench/packages/item/weather/users",
    ]);
  });

  it("shows calls of a package without code in its history, but no code and no limits", async () => {
    const demo = demoPackagesFetcher();
    const asked: string[] = [];
    // The demo weather package as one without code, whose calls the app hands in.
    const without = ({ code: _code, ...p }: { id: string; code?: unknown }) => p;
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      asked.push(url);
      const answer = await demo(input, init);
      if (!url.endsWith("/item/weather") && !url.endsWith("/api/workbench/packages")) return answer;
      const body = (await answer.json()) as Record<string, unknown>;
      if (Array.isArray(body.installed))
        body.installed = body.installed.map((p) => (p.id === "weather" ? without(p) : p));
      else body.installed = without(body.installed as { id: string });
      return new Response(JSON.stringify(body), { headers: answer.headers });
    };
    render(<Area texts={createTexts("en")} id="weather" fetcher={fetcher} />);
    const tab = await screen.findByRole("tab", { name: /History/u });
    await waitFor(() => expect(asked.some((u) => u.endsWith("/item/weather"))).toBe(true));
    expect(screen.queryByRole("heading", { name: "Code" })).toBeNull();
    fireEvent.click(tab);
    expect((await screen.findAllByText("Event day.started")).length).toBeGreaterThan(0);
    expect(screen.queryByRole("heading", { name: "Usage" })).toBeNull();
    expect(asked.some((u) => u.includes("/usage"))).toBe(false);
    history.replaceState(null, "", "/");
  });

  it("says so when a package has no settings", async () => {
    render(<Area texts={createTexts("en")} id="scan_cleanup" fetcher={demoPackagesFetcher()} />);
    fireEvent.click(await screen.findByRole("tab", { name: "Connection" }));
    expect(await screen.findByText("This package has no settings.")).toBeTruthy();
  });

  it("shows one notice with the reason when the server is gone, and loads again (#254)", async () => {
    let down = false;
    const demo = demoPackagesFetcher();
    const fetcher = ((input: RequestInfo | URL, init?: RequestInit) => {
      if (down && !String(input).endsWith("/packages")) throw new TypeError("Failed to fetch");
      return demo(input, init);
    }) as typeof fetch;
    down = true;
    render(<Area texts={createTexts("en")} id="weather" fetcher={fetcher} />);
    fireEvent.click(await screen.findByRole("tab", { name: "Connection" }));
    const offline =
      "The server cannot be reached right now, perhaps it is restarting. The page tries again on its own.";
    expect(await screen.findByText(offline)).toBeTruthy();
    expect(screen.getAllByText(offline)).toHaveLength(1);
    expect(screen.queryByText("The packages could not be loaded.")).toBeNull();

    down = false;
    await click("Try again");
    expect(
      await screen.findByText(
        "No certificate confirmed here: certificates of known authorities and those in your list of trusted certificates count.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(offline)).toBeNull();
  });

  it("names a run-out sign-in, and tries the list again when the window comes back", async () => {
    let status = 401;
    const demo = demoPackagesFetcher();
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) =>
      status === 200
        ? demo(input, init)
        : new Response(JSON.stringify({ error: "signed out" }), { status })) as typeof fetch;
    render(<Area texts={createTexts("de")} fetcher={fetcher} />);
    expect(
      await screen.findByText("Deine Anmeldung ist abgelaufen. Bitte melde dich neu an."),
    ).toBeTruthy();

    status = 502;
    await click("Erneut versuchen");
    expect(await screen.findByText(/Der Server ist gerade nicht erreichbar/u)).toBeTruthy();
    status = 200;
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(await screen.findByText("Wettervorhersage")).toBeTruthy();
    expect(screen.queryByText(/Der Server ist gerade nicht erreichbar/u)).toBeNull();
  });

  it("loads a package page once with the browser's fetch, and not again after every render", async () => {
    // A new default fetcher per render made every load start the next one, without end (the page flickered).
    const calls: string[] = [];
    vi.stubGlobal("fetch", demoPackagesFetcher(calls));
    try {
      render(<Area texts={createTexts("de")} id="weather" />);
      fireEvent.click(await screen.findByRole("tab", { name: "Verbindung" }));
      const settle = () => act(() => new Promise((done) => setTimeout(done, 300)));
      await settle();
      const settled = calls.length;
      await settle();
      // Quiet once loaded: no request after the page has settled.
      expect(calls.length).toBe(settled);
      // The item loads again once the list has arrived; nothing more than that.
      const counts = new Map<string, number>();
      for (const c of calls) counts.set(c, (counts.get(c) ?? 0) + 1);
      expect([...counts].filter(([, n]) => n > 2)).toEqual([]);
      expect(counts.get("GET /api/workbench/packages")).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
