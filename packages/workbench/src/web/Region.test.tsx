import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createTexts } from "../texts/texts.js";
import { DEFAULT_REGION, type Region } from "../region.js";
import type { RegionAnswer } from "../server/region.js";
import { RegionPage, useRegion, type RegionApi } from "./Region.js";

afterEach(cleanup);
const texts = createTexts("en");

function fakeApi(): RegionApi & { saved: Region[] } {
  const saved: Region[] = [];
  const answer = (region: Region): RegionAnswer => ({
    region,
    countries: { DE: "Germany" },
    states: { BY: "Bavaria", SN: "Saxony" },
    timeZones: ["Europe/Berlin", "UTC"],
    holidays: region.state ? [{ date: "2026-11-18", name: "Day of Repentance and Prayer" }] : [],
  });
  return {
    saved,
    load: async () => answer(DEFAULT_REGION),
    save: vi.fn(async (region: Region) => {
      saved.push(region);
      return answer(region);
    }),
  };
}

function Page({ api }: { api: RegionApi }) {
  const state = useRegion(api);
  return <RegionPage state={state} texts={texts} />;
}

describe("region in the browser", () => {
  it("previews the draft's formats before saving", async () => {
    render(<Page api={fakeApi()} />);
    const preview = (await screen.findByText("Preview")).nextElementSibling as HTMLElement;
    expect(within(preview).getByText("11/24/2026")).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "Date" }), {
      target: { value: "yyyy-mm-dd" },
    });
    expect(within(preview).getByText("2026-11-24")).toBeTruthy();
  });

  it("saves the state and shows its holidays", async () => {
    const api = fakeApi();
    render(<Page api={api} />);
    expect(await screen.findByText("Without a state there are no holidays.")).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: /State/u }), { target: { value: "SN" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Sat" }));
    fireEvent.click(screen.getByRole("button", { name: /Save Region/iu }));
    await waitFor(() =>
      expect(api.saved[0]).toMatchObject({
        state: "SN",
        formats: { workingDays: [1, 2, 3, 4, 5, 6] },
      }),
    );
    expect(await screen.findByText("Day of Repentance and Prayer")).toBeTruthy();
  });
});
