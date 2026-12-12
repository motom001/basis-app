import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { BUILT_IN_DESIGNS, type Design, type DesignInput } from "../designs.js";
import { createTexts } from "../texts/texts.js";
import {
  applyDesign,
  DesignEditor,
  DesignList,
  MyDesign,
  rescue,
  useDesigns,
  type DesignsApi,
  type Look,
} from "./Designs.js";

afterEach(() => {
  cleanup();
  applyDesign(null);
});
const texts = createTexts("en");

function fakeApi() {
  let designs: Design[] = [...BUILT_IN_DESIGNS];
  let standard = "automatic";
  const api: DesignsApi = {
    list: async () => ({ designs, standard }),
    create: vi.fn(async (d: DesignInput) => {
      const created = { ...d, id: "forest", logo: null };
      designs = [...designs, created];
      return created;
    }),
    change: vi.fn(async (id: string, d: DesignInput) => {
      const changed = { ...d, id, logo: null };
      designs = designs.map((x) => (x.id === id ? changed : x));
      return changed;
    }),
    remove: vi.fn(async (id: string) => {
      designs = designs.filter((x) => x.id !== id);
    }),
    setDefault: vi.fn(async (id: string) => {
      standard = id;
      return { designs, standard };
    }),
    setLogo: vi.fn(),
    removeLogo: vi.fn(),
  };
  return api;
}

function Editor({
  api,
  id,
  go = () => {},
  restore = () => {},
}: {
  api: DesignsApi;
  id: string;
  go?: (to: string | null) => void;
  restore?: () => void;
}) {
  const state = useDesigns(api);
  return (
    <>
      <DesignList state={state} texts={texts} open={id} />
      {state.list && (
        <DesignEditor
          state={state}
          id={id}
          texts={texts}
          appName="Demo"
          go={go}
          restore={restore}
        />
      )}
    </>
  );
}

const style = () => document.getElementById("ba-design")?.textContent ?? "";

describe("designs in the browser", () => {
  it("lists the designs with the default marked", async () => {
    render(<Editor api={fakeApi()} id="light" />);
    expect(await screen.findByRole("link", { name: /Automatic.*Default/u })).toBeTruthy();
    expect(screen.getByRole("link", { name: /High contrast/u })).toBeTruthy();
  });

  it("applies the edited colours at once and puts the own design back on leaving", async () => {
    const restore = vi.fn();
    const api = fakeApi();
    const { unmount } = render(<Editor api={api} id="light" restore={restore} />);
    const field = await screen.findByRole("textbox", { name: "Primary colour" });
    // The field shows the saved design one render before the preview effect puts it on the page.
    await waitFor(() => expect(style()).toContain("--ba-accent: #1F4E79;"));
    fireEvent.change(field, { target: { value: "#2B7656" } });
    expect(style()).toContain("--ba-accent: #2B7656;");
    fireEvent.click(screen.getByRole("button", { name: /Save design/iu }));
    await waitFor(() =>
      expect(api.change).toHaveBeenCalledWith(
        "light",
        expect.objectContaining({ primary: "#2B7656" }),
      ),
    );
    await screen.findByText("Design saved.");
    unmount();
    expect(restore).toHaveBeenCalled();
  });

  it("creates a new design and opens it", async () => {
    const api = fakeApi();
    const go = vi.fn();
    render(<Editor api={api} id="new" go={go} />);
    fireEvent.change(await screen.findByRole("textbox", { name: "Name" }), {
      target: { value: "Forest" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create design/iu }));
    await waitFor(() => expect(go).toHaveBeenCalledWith("forest"));
  });

  it("makes a design the default; the default cannot be deleted", async () => {
    const api = fakeApi();
    render(<Editor api={api} id="dark" />);
    fireEvent.click(await screen.findByRole("button", { name: "Make default" }));
    await waitFor(() => expect(api.setDefault).toHaveBeenCalledWith("dark"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Delete design" })).toBeNull());
  });

  it("knows the rescue way", () => {
    expect(rescue("?design=standard")).toBe(true);
    expect(rescue("?x=1")).toBe(false);
  });

  it("lets each person choose their own design", async () => {
    const choose = vi.fn();
    function Mine() {
      const [look, setLook] = useState<Look>({
        design: BUILT_IN_DESIGNS[0]!,
        brand: { wordmark: null, logo: null },
        standard: "automatic",
        mine: null,
        choices: BUILT_IN_DESIGNS,
      });
      return (
        <MyDesign
          look={look}
          texts={texts}
          choose={async (id) => {
            choose(id);
            setLook({ ...look, mine: id });
          }}
        />
      );
    }
    render(<Mine />);
    expect(
      (screen.getByRole("radio", { name: "Like everyone (Automatic)" }) as HTMLInputElement)
        .checked,
    ).toBe(true);
    await act(async () => {
      fireEvent.click(screen.getByRole("radio", { name: "Dark" }));
    });
    expect(choose).toHaveBeenCalledWith("dark");
    expect((screen.getByRole("radio", { name: "Dark" }) as HTMLInputElement).checked).toBe(true);
  });
});
