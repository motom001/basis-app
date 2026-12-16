import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { PasswordOffSetting } from "./PasswordOffSetting.js";

afterEach(cleanup);

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("password off (#348)", () => {
  it("switches off only after the warning is confirmed, then shows the red notice", async () => {
    const calls: string[] = [];
    let state = { off: false, accounts: 1, may: true, since: null as number | null };
    render(
      <PasswordOffSetting
        texts={createTexts("en")}
        fetcher={async (url, init) => {
          calls.push(`${init?.method ?? "GET"} ${String(url)} ${String(init?.body ?? "")}`);
          if (init?.method === "PUT") state = { ...state, off: true, since: 1 };
          return answer(state);
        }}
      />,
    );
    const button = await screen.findByRole("button", { name: /Switch the password off/u });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox"));
    await act(async () => {
      fireEvent.click(button);
    });
    expect(calls).toContain('PUT /api/account/password-off {"off":true,"understood":true}');
    expect(
      screen.getByText(/Anyone who reaches this app is signed in as you/u).closest(".ba-notice"),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Switch the password on" })).toBeTruthy();
  });

  it("switches on with a new password and hint, and checks the repetition", async () => {
    const calls: string[] = [];
    render(
      <PasswordOffSetting
        texts={createTexts("en")}
        fetcher={async (url, init) => {
          calls.push(`${init?.method ?? "GET"} ${String(url)} ${String(init?.body ?? "")}`);
          return answer({ off: init?.method !== "PUT", accounts: 1, may: true, since: null });
        }}
      />,
    );
    const fill = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    await screen.findByRole("button", { name: "Switch the password on" });
    fill("New password", "a new demo password");
    fill("New password again", "something else");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Switch the password on" }));
    });
    expect(screen.getByText("The two passwords are not the same.")).toBeTruthy();
    fill("New password again", "a new demo password");
    fill("Password hint (optional)", "the summer song");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Switch the password on" }));
    });
    expect(calls).toContain(
      'PUT /api/account/password-off {"off":false,"password":"a new demo password","hint":"the summer song"}',
    );
    expect(screen.getByText("The password is on again.")).toBeTruthy();
  });

  it("says why it cannot be switched off with several accounts, in German", async () => {
    render(
      <PasswordOffSetting
        texts={createTexts("de")}
        fetcher={async () => answer({ off: false, accounts: 3, may: false, since: null })}
      />,
    );
    expect(
      await screen.findByText(/solange du das einzige aktive Konto bist. Gerade sind es 3/u),
    ).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("asks for a fresh sign-in", async () => {
    render(
      <PasswordOffSetting
        texts={createTexts("en")}
        fetcher={async (_url, init) =>
          init?.method === "PUT"
            ? answer({ error: "x", code: "not-fresh" }, 403)
            : answer({ off: false, accounts: 1, may: true, since: null })
        }
      />,
    );
    fireEvent.click(await screen.findByRole("checkbox"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Switch the password off/u }));
    });
    expect(screen.getByRole("link", { name: "Sign in again" }).getAttribute("href")).toMatch(
      /^\/signin\/fresh\?next=/u,
    );
  });
});
