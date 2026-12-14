import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { SignInProtection } from "./SignInProtection.js";

afterEach(cleanup);

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("sign-in protection (#300)", () => {
  it("shows both requirements and switches one", async () => {
    const calls: string[] = [];
    let factor = { admin: false, person: false };
    render(
      <SignInProtection
        texts={createTexts("en")}
        passkeysApi="/api/passkeys/requirement"
        fetcher={async (url, init) => {
          calls.push(`${init?.method ?? "GET"} ${String(url)} ${String(init?.body ?? "")}`);
          if (String(url).includes("passkeys"))
            return answer({
              requirement: { admin: false, person: false },
              address: "https://home.example",
            });
          if (init?.method === "PUT") factor = { ...factor, ...JSON.parse(String(init.body)) };
          return answer({ requirement: factor });
        }}
      />,
    );
    const admins = await screen.findByRole("checkbox", {
      name: "Require for everyone who may administer",
    });
    expect((admins as HTMLInputElement).checked).toBe(false);
    expect(screen.getByText("Passkeys belong to https://home.example.")).toBeTruthy();
    await act(async () => {
      fireEvent.click(admins);
    });
    expect(calls).toContain('PUT /api/account/second-factor/requirement {"admin":true}');
    expect((admins as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText("Saved.")).toBeTruthy();
  });

  it("asks for a fresh sign-in, in German, and leaves passkeys out without their address", async () => {
    render(
      <SignInProtection
        texts={createTexts("de")}
        fetcher={async (_url, init) =>
          init?.method === "PUT"
            ? answer({ error: "x", code: "not-fresh" }, 403)
            : answer({ requirement: { admin: false, person: false } })
        }
      />,
    );
    const everyone = await screen.findByRole("checkbox", { name: "Für alle anderen verlangen" });
    await act(async () => {
      fireEvent.click(everyone);
    });
    expect(screen.getByText(/Bitte bestätige zuerst, dass du es bist./u)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Neu anmelden" }).getAttribute("href")).toMatch(
      /^\/signin\/fresh\?next=/u,
    );
    expect(screen.queryByText("Nur Passkeys")).toBeNull();
    // Without passkeys the page does not offer them as a second factor.
    expect(screen.getByText("Zwei-Faktor-Anmeldung (Authenticator-App)")).toBeTruthy();
    expect(screen.queryByText(/oder einen Passkey/u)).toBeNull();
  });
});
