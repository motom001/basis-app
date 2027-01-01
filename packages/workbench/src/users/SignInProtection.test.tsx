import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Questions, QUESTION_TEXTS_EN } from "@basis-app/ui";
import { createTexts } from "../texts/texts.js";
import { SetUpNotice } from "./SetUpNotice.js";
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

  it("asks first when somebody requires of admins what they have not set up themselves", async () => {
    const sent: string[] = [];
    render(
      <>
        <SignInProtection
          texts={createTexts("en")}
          fetcher={async (_url, init) => {
            if (init?.method === "PUT") sent.push(String(init.body));
            return answer({ requirement: { admin: false, person: false }, own: false });
          }}
        />
        <Questions texts={QUESTION_TEXTS_EN} />
      </>,
    );
    const tick = async (name: string) => {
      const box = await screen.findByRole("checkbox", { name });
      await act(async () => {
        fireEvent.click(box);
      });
    };
    await tick("Require for everyone else");
    expect(sent).toEqual(['{"person":true}']);
    await tick("Require for everyone who may administer");
    expect(sent).toHaveLength(1);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Require it" }));
    });
    expect(sent[1]).toBe('{"admin":true}');
  });

  it("tells people who were signed in before what they still have to set up", () => {
    const { container, rerender } = render(<SetUpNotice texts={createTexts("de")} needs={null} />);
    expect(container.textContent).toBe("");
    rerender(<SetUpNotice texts={createTexts("de")} needs="passkey" />);
    expect(container.textContent).toContain("einen Passkey");
    expect(screen.getByRole("link", { name: "Jetzt einrichten" }).getAttribute("href")).toMatch(
      /^\/signin\/required\?next=/u,
    );
  });
});
