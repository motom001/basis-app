import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTexts } from "../texts/texts.js";
import type { DiscoverState, TipsAnswer, ToursAnswer } from "./discover.js";
import { DEMO_ANCHORS } from "./demo.js";
import { cause } from "./AnchorHelp.js";
import { createDiscover } from "./state.js";
import { DiscoverPage, TipOfTheDay } from "./TipOfTheDay.js";
import { TipDetail } from "./TipsPage.js";
import { TourDetail, TourList } from "./ToursPage.js";
import { TourPlayer, lightFor } from "./TourPlayer.js";

afterEach(cleanup);
beforeEach(() => {
  // jsdom has no modal dialogs and no layout: open is an attribute, every element counts as visible.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue({ length: 1 } as DOMRectList);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const answer = (body: unknown, status = 200) =>
  new Response(body === null ? null : JSON.stringify(body), { status });

const STATE: DiscoverState = {
  tours: [
    {
      key: "workbench",
      origin: "app",
      start: "firstVisit",
      page: "/workbench",
      title: "The Workbench",
      description: "Where you set up the house app.",
      end: "You find this tour again under Discover.",
      steps: [
        {
          key: "areas",
          title: "Areas",
          text: "Every task has its area.",
          target: ["workbench.nav"],
          place: "The list on the left.",
        },
        { key: "gone", title: "Gone", text: "Not here.", target: ["nowhere"] },
        { key: "end", title: "That's it", text: "Enjoy.", target: [] },
      ],
    },
  ],
  tips: [
    {
      key: "a",
      origin: "app",
      text: "First tip.",
      target: { anchor: "workbench.nav", page: "/workbench" },
      isNew: false,
      hidden: false,
      area: "workbench",
    },
    {
      key: "b",
      origin: "package:rooms-plus",
      text: "Second tip.",
      tour: "workbench",
      isNew: true,
      hidden: false,
    },
  ],
  tip: { key: "b", more: 0, seen: false },
  tipsOn: true,
  firstVisit: [],
};

function server(state: DiscoverState = STATE) {
  const sent: { url: string; method: string; body: unknown }[] = [];
  const fetcher = (async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method === "GET") return answer(state);
    sent.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : null });
    return answer(null, 204);
  }) as typeof fetch;
  return { sent, fetcher };
}

describe("tour player", () => {
  it("walks through the visible steps, leaves out the one without target and says where the place is", async () => {
    const { sent, fetcher } = server();
    const discover = createDiscover({ fetcher, navigate: () => {} });
    await discover.load();
    render(
      <>
        <nav data-anchor="workbench.nav">Areas</nav>
        <TourPlayer discover={discover} texts={createTexts("en")} />
      </>,
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await act(async () => {
      discover.start("workbench");
      await vi.advanceTimersByTimeAsync(3500);
    });
    vi.useRealTimers();
    expect(screen.getByText("Step 1 of 2")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Areas" })).toBeTruthy();
    expect(screen.getByText("The list on the left.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Step 2 of 2")).toBeTruthy();
    expect(screen.getByText("You find this tour again under Discover.")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Done" }));
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(sent).toEqual([
      { url: "/api/discover/tours/workbench", method: "POST", body: { state: "seen" } },
    ]);
  });

  it("lights small targets round and big ones with a rim", () => {
    expect(lightFor({ left: 100, top: 10, width: 24, height: 24 })).toEqual({
      style: { left: 80, top: -10, width: 64, height: 64 },
      small: true,
    });
    expect(lightFor({ left: 0, top: 0, width: 400, height: 300 }).style).toMatchObject({
      width: 424,
      height: 324,
    });
  });
});

describe("tip of the day", () => {
  it("shows the tip of the day first, counts it as shown, and hides it", async () => {
    const { sent, fetcher } = server();
    const discover = createDiscover({ fetcher });
    await act(async () => {
      render(<TipOfTheDay discover={discover} texts={createTexts("de")} allHref="/discover" />);
      await discover.load();
    });
    expect(screen.getByRole("heading", { name: "Tipp des Tages" })).toBeTruthy();
    expect(screen.getByText("Neu: Second tip.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Nächster Tipp" }));
    expect(screen.getByText("First tip.")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Diesen Tipp ausblenden" }));
    });
    expect(sent.map((s) => [s.url, (s.body as { action: string }).action])).toEqual([
      ["/api/discover/tips/b", "shown"],
      ["/api/discover/tips/a", "hide"],
    ]);
  });

  it("shows nothing when the person turned tips off", async () => {
    const { fetcher } = server({ ...STATE, tipsOn: false, tip: null });
    const discover = createDiscover({ fetcher });
    await act(async () => {
      render(<TipOfTheDay discover={discover} texts={createTexts("en")} />);
      await discover.load();
    });
    expect(screen.queryByRole("heading", { name: "Tip of the day" })).toBeNull();
  });

  it("lists every tour and tip on the page Discover and turns the tip of the day off", async () => {
    const { sent, fetcher } = server();
    const discover = createDiscover({ fetcher });
    await act(async () => {
      render(
        <DiscoverPage
          discover={discover}
          texts={createTexts("en")}
          areaName={(a) => `Area ${a}`}
        />,
      );
      await discover.load();
    });
    expect(screen.getByRole("button", { name: "Start (3 steps)" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Area workbench" })).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByLabelText("Show me a tip of the day"));
    });
    expect(sent).toEqual([
      { url: "/api/discover/settings", method: "PUT", body: { tipsOn: false } },
    ]);
  });
});

const TOURS: ToursAnswer = {
  anchors: DEMO_ANCHORS,
  tours: [
    {
      key: "workbench",
      origin: "app",
      title: { en: "The Workbench", de: "Die Werkbank" },
      description: { en: "Where you set up.", de: "Wo du einrichtest." },
      start: "firstVisit",
      for: "admins",
      steps: 2,
      on: true,
      yaml: "key: workbench\n",
    },
    {
      key: "rooms-plus:old",
      origin: "package:rooms-plus",
      packageName: "Rooms plus",
      title: { en: "rooms-plus:old" },
      description: {},
      start: "manual",
      for: "everyone",
      steps: 0,
      on: true,
      yaml: "",
      errors: ['tour "old" step "a": unknown anchor "gone.anchor"'],
    },
    {
      key: "own:holiday",
      origin: "own",
      title: { en: "Holiday" },
      description: { en: "Where to set it." },
      start: "manual",
      for: "everyone",
      steps: 1,
      on: false,
      yaml: "key: holiday\n",
      changed: "2026-12-12T10:00:00Z",
      by: "anna",
    },
  ],
};

describe("Workbench: tours", () => {
  it("lists tours with origin, start, audience and steps, and marks broken and switched off ones", async () => {
    render(
      <TourList
        texts={createTexts("de")}
        fetcher={(async () => answer(TOURS)) as typeof fetch}
        hrefOf={(k) => `/workbench/tours/${k}`}
      />,
    );
    expect(
      await screen.findByText("App · beim ersten Besuch · für Verwaltende · 2 Schritte"),
    ).toBeTruthy();
    expect(screen.getByText("läuft nicht")).toBeTruthy();
    expect(screen.getByText("aus")).toBeTruthy();
    expect(screen.getByText("Paket Rooms plus · von Hand · für alle · 0 Schritte")).toBeTruthy();
  });

  it("checks an own tour and shows the line and the cause in German", async () => {
    const fetcher = (async (url: string) =>
      String(url).endsWith("/check")
        ? answer({ errors: [{ line: 5, text: 'step "a": unknown anchor "nowhere"' }], tour: null })
        : answer(TOURS)) as typeof fetch;
    render(
      <TourDetail texts={createTexts("de")} fetcher={fetcher} id="own:holiday" go={() => {}} />,
    );
    // Role queries are slow on a page this size: wait for the text first.
    await screen.findByText("Prüfen");
    await act(async () => {
      fireEvent.click(screen.getByText("Prüfen"));
    });
    expect(screen.getByText(/den Ankerpunkt nowhere gibt es nicht/u)).toBeTruthy();
    expect(screen.getByText("Zeile 5:")).toBeTruthy();
    expect(screen.getByText(/Zuletzt gespeichert von anna/u)).toBeTruthy();
  });

  it("shows tours of the app read-only, to copy as own", async () => {
    render(
      <TourDetail
        texts={createTexts("en")}
        fetcher={(async () => answer(TOURS)) as typeof fetch}
        id="workbench"
        go={() => {}}
      />,
    );
    expect(await screen.findByRole("button", { name: "Copy as own" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });
});

describe("Workbench: tips", () => {
  it("shows an adapted tip whose original changed, and goes back to the original", async () => {
    const tips: TipsAnswer = {
      anchors: DEMO_ANCHORS,
      tours: [],
      tips: [
        {
          key: "search_areas",
          origin: "app",
          data: {
            text: { en: "Search the Workbench.", de: "Durchsuche die Werkbank." },
            target: "workbench.search",
            for: "admins",
          },
          on: true,
          adapted: true,
          original: {
            text: { en: "Find any area.", de: "Finde jeden Bereich." },
            target: "workbench.search",
            for: "admins",
          },
          originalBefore: {
            text: { en: "Old text.", de: "Alter Text." },
            target: "workbench.search",
            for: "admins",
          },
          changed: "2026-12-12T10:00:00Z",
          by: "anna",
        },
      ],
    };
    const sent: string[] = [];
    const fetcher = (async (url: string, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        sent.push(String(url));
        return answer(null, 204);
      }
      return answer(tips);
    }) as typeof fetch;
    render(
      <TipDetail texts={createTexts("en")} fetcher={fetcher} id="search_areas" go={() => {}} />,
    );
    expect(await screen.findByText(/The original changed since you adapted it/u)).toBeTruthy();
    expect(screen.getByText(/Old text\./u)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Back to the original" }));
    });
    expect(sent).toEqual(["/api/workbench/tips/item?key=search_areas"]);
    expect(screen.getByText("Back to the original.")).toBeTruthy();
  });

  it("says common causes of the check in German and keeps others as they are", () => {
    const de = createTexts("de");
    expect(cause('tip "a".text.de: 161 characters, at most 160', de)).toBe(
      'tip "a".text.de: 161 Zeichen, höchstens 160',
    );
    expect(cause("something new", de)).toBe("something new");
  });
});
