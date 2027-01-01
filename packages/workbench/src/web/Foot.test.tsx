import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HelpSetting, SupportLink, WorkbenchFoot } from "./Foot.js";
import { createTexts, WORKBENCH_TEXTS } from "../texts/texts.js";
import type { HelpInfo } from "../help.js";

afterEach(cleanup);
const texts = createTexts("en", WORKBENCH_TEXTS);
const help: HelpInfo = {
  mode: "online",
  online: "https://manual.demo.invalid/{version}/",
  offline: "/help/",
  version: "2.0.0",
};

describe("foot of the Workbench", () => {
  it("shows the manual, and support only with a sponsor", () => {
    const { rerender } = render(<WorkbenchFoot help={help} texts={texts} />);
    expect(screen.getByRole("link", { name: /manual/i }).getAttribute("href")).toBe(
      "https://manual.demo.invalid/2.0.0/",
    );
    expect(screen.queryByRole("link", { name: /support/i })).toBeNull();
    rerender(
      <WorkbenchFoot help={{ ...help, sponsor: "https://sponsor.demo.invalid/" }} texts={texts} />,
    );
    expect(screen.getByRole("link", { name: /support/i }).getAttribute("href")).toBe(
      "https://sponsor.demo.invalid/",
    );
  });

  it("shows support only with a web address", () => {
    const { container, rerender } = render(<SupportLink href="" texts={texts} />);
    expect(container.innerHTML).toBe("");
    rerender(<SupportLink href="javascript:alert(1)" texts={texts} />);
    expect(container.innerHTML).toBe("");
    rerender(<SupportLink href="https://sponsor.demo.invalid/" texts={texts} />);
    expect(screen.getByRole("link").getAttribute("href")).toBe("https://sponsor.demo.invalid/");
  });

  it("is empty without help", () => {
    const { container } = render(<WorkbenchFoot help={null} texts={texts} />);
    expect(container.innerHTML).toBe("");
  });

  it("switches help for full admins and is read-only for others", async () => {
    const save = vi.fn(async () => ({ ...help, mode: "offline" as const }));
    const { rerender } = render(
      <HelpSetting help={help} texts={texts} mayChange={false} save={save} />,
    );
    expect(screen.getByRole("group").hasAttribute("disabled")).toBe(true);
    rerender(<HelpSetting help={help} texts={texts} mayChange save={save} />);
    fireEvent.click(screen.getAllByRole("radio")[1] as HTMLElement);
    await waitFor(() => expect(save).toHaveBeenCalledWith("offline"));
    await screen.findByText(texts.t("workbench.help.saved"));
  });
});
