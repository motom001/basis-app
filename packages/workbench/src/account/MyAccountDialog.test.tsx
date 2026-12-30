import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTexts } from "../texts/texts.js";
import { demoAccountFetcher } from "./demo.js";
import { MyAccountDialog } from "./MyAccountDialog.js";

afterEach(cleanup);

describe("my account as a window (#574)", () => {
  it("shows all groups in a dialog, follows the address and closes", async () => {
    const onClose = vi.fn();
    const fetcher = demoAccountFetcher();
    const show = (section?: string) => (
      <MyAccountDialog
        texts={createTexts("en")}
        fetcher={fetcher}
        hrefOf={(g, i) => `/account/${g}${i ? `/${i}` : ""}`}
        {...(section ? { section } : {})}
        about={{ name: "Demo House", version: "0.42.0", licence: "Apache-2.0" }}
        onClose={onClose}
      />
    );
    const { rerender } = render(show());
    const dialog = await screen.findByRole("dialog", { name: "My account" });
    await within(dialog).findByText(/anna@demo\.invalid/u);
    // The title stands in the window's head, not once more in the page.
    expect(within(dialog).getAllByText("My account")).toHaveLength(1);
    expect(within(dialog).getByRole("list", { name: "Account" })).toBeTruthy();
    // Back button: the address changes from outside, the window follows.
    await act(async () => rerender(show("security")));
    expect(within(dialog).getByRole("list", { name: "Security" })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
