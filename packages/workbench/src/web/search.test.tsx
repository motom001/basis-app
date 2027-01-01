import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { APP_BAR_TEXTS_EN, AppBar } from "@basis-app/ui";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAreaList } from "../areas.js";
import { REGION_AREA } from "../region.js";
import { createTexts } from "../texts/texts.js";
import { markSetting } from "./mark-setting.js";
import { useWorkbenchSearch } from "./search.js";

const areas = createAreaList({ areas: [REGION_AREA, { path: "users", group: "accounts" }] });
const texts = createTexts("en");

const answers: Record<string, unknown> = {
  "/api/workbench/search": {
    entries: [{ area: "users", id: "1", title: "Kim Muster", text: "kim@example.org" }],
    values: { "region.time-zone": "Europe/Berlin" },
  },
  "/api/workbench/search/manual": {
    href: "https://manual.example/en/",
    sections: [
      { path: "region/#zone", title: "Time zone", page: "Region", isPage: false, text: "Why." },
    ],
  },
};

function Bar({ fetcher }: { readonly fetcher: typeof fetch }) {
  const search = useWorkbenchSearch({ areas, texts, managed: null, fetcher });
  return (
    <AppBar
      brand="Demo"
      home="/"
      appName="Demo"
      areas={[]}
      search={search}
      texts={APP_BAR_TEXTS_EN}
    />
  );
}
const type = (value: string) =>
  fireEvent.change(screen.getByRole("combobox"), { target: { value } });

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("the Workbench's search in the app bar", () => {
  it("loads entries, values and the manual with the first letter, the manual only once", async () => {
    const asked: string[] = [];
    const fetcher = (async (input) => {
      const url = new URL(String(input), "http://demo.invalid");
      asked.push(url.pathname + url.search);
      return Response.json(answers[url.pathname]);
    }) as typeof fetch;
    render(<Bar fetcher={fetcher} />);
    expect(asked).toEqual([]);
    type("zone");
    await screen.findByText("Europe/Berlin", { selector: ".ba-results__value" });
    const manual = await screen.findByRole("option", { name: /Why\./u });
    expect(manual.getAttribute("href")).toBe("https://manual.example/en/region/#zone");
    expect(manual.getAttribute("target")).toBe("_blank");
    type("");
    type("kim");
    expect((await screen.findByRole("option")).getAttribute("href")).toBe("/workbench/users/1");
    await waitFor(() => expect(asked).toHaveLength(3));
    expect(asked.filter((a) => a.includes("manual"))).toEqual([
      "/api/workbench/search/manual?lang=en",
    ]);
  });

  it("finds areas and settings without a server that prepares it", async () => {
    render(<Bar fetcher={async () => new Response(null, { status: 404 })} />);
    type("time zone");
    await act(async () => {});
    expect(screen.getAllByRole("option")[0]?.textContent).toContain("Region › Time zone");
    expect(screen.queryByRole("button", { name: /Manual/u })).toBeNull();
  });
});

describe("marking a setting after the jump", () => {
  it("waits for the page to load it and brings it into view", () => {
    vi.useFakeTimers();
    const seen: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      seen.push(this.textContent ?? "");
    };
    markSetting(location.pathname, "Time zone");
    vi.advanceTimersByTime(500);
    document.body.innerHTML =
      "<main><details><label><span>Time zone</span></label></details></main>";
    vi.advanceTimersByTime(500);
    expect(seen).toEqual(["Time zone"]);
    expect(document.querySelector("details")?.open).toBe(true);
  });
});
