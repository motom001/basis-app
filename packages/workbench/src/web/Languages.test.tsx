import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createTexts } from "../texts/texts.js";
import type { LanguageSetting } from "../languages.js";
import type { LanguagesAnswer } from "../server/languages.js";
import {
  LanguageRequestError,
  LanguagesPage,
  useLanguages,
  type LanguagesApi,
} from "./Languages.js";

afterEach(cleanup);
const texts = createTexts("en");

function fakeApi() {
  let setting: LanguageSetting = { installation: "de", allowed: ["de", "en", "fr"] };
  const answer = (): LanguagesAnswer => ({
    setting,
    languages: [
      { code: "de", name: "German", ownName: "Deutsch", builtIn: true, locale: "de-DE", people: 0 },
      {
        code: "en",
        name: "English",
        ownName: "English",
        builtIn: true,
        locale: "en-GB",
        people: 0,
      },
      {
        code: "fr",
        name: "French",
        ownName: "français",
        builtIn: false,
        locale: "fr-FR",
        people: 2,
        pack: {
          id: "language-fr",
          name: "Français",
          version: "1.0.0",
          madeFor: "0.6.0",
          machine: true,
          coverage: { present: 90, total: 100, percent: 90 },
          dropped: 0,
        },
      },
    ],
  });
  const api: LanguagesApi & { save: ReturnType<typeof vi.fn> } = {
    load: async () => answer(),
    save: vi.fn(async (next: LanguageSetting, confirm?: boolean) => {
      if (!next.allowed.includes("fr") && setting.allowed.includes("fr") && !confirm)
        throw new LanguageRequestError(409, "people-chose", { people: { fr: 2 } });
      setting = next;
      return answer();
    }),
  };
  return api;
}

function Page({ api, ask }: { api: LanguagesApi; ask: (q: string) => boolean }) {
  const state = useLanguages(api);
  return <LanguagesPage state={state} texts={texts} ask={ask} />;
}

describe("languages in the browser", () => {
  it("shows packs with coverage and keeps German always allowed", async () => {
    render(<Page api={fakeApi()} ask={() => true} />);
    expect(await screen.findByText("90 % translated")).toBeTruthy();
    expect(screen.getByText("machine-translated")).toBeTruthy();
    expect((screen.getByRole("checkbox", { name: /German/u }) as HTMLInputElement).disabled).toBe(
      true,
    );
    expect(screen.getAllByText(/2 people chose it/u).length).toBeGreaterThan(0);
  });

  it("asks before taking away a language someone chose, then saves with confirmation", async () => {
    const api = fakeApi();
    const ask = vi.fn(() => true);
    render(<Page api={api} ask={ask} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: /French/u }));
    fireEvent.click(screen.getByRole("button", { name: /Save languages/iu }));
    await waitFor(() =>
      expect(ask).toHaveBeenCalledWith(expect.stringContaining("French (2)"), {
        yes: "Save anyway",
        danger: true,
      }),
    );
    await waitFor(() =>
      expect(api.save).toHaveBeenLastCalledWith(
        { installation: "de", allowed: ["de", "en"] },
        true,
      ),
    );
    expect(await screen.findByText("Saved.")).toBeTruthy();
  });

  it("does nothing when the question is declined", async () => {
    const api = fakeApi();
    render(<Page api={api} ask={() => false} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: /French/u }));
    fireEvent.click(screen.getByRole("button", { name: /Save languages/iu }));
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("Saved.")).toBeNull();
  });
});
