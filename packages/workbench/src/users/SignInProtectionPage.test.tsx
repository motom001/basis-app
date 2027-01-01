import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createAreaList } from "../areas.js";
import { parseLocation } from "../location.js";
import { createTexts } from "../texts/texts.js";
import { Workbench } from "../web/Workbench.js";
import { demoSignInProtectionHandler } from "./protection-demo.js";
import { SignInProtectionPage } from "./SignInProtectionPage.js";
import { SIGN_IN_PROTECTION_AREA, USERS_AREA } from "./users.js";

afterEach(cleanup);

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** The made-up server, remembering what was sent; `refuse` answers instead of it. */
function server(refuse: (method: string, path: string) => Response | null = () => null) {
  const handler = demoSignInProtectionHandler();
  const sent: { method: string; path: string; body: unknown }[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const method = init?.method ?? "GET";
    const path = String(input);
    if (method !== "GET") sent.push({ method, path, body: JSON.parse(String(init?.body)) });
    return (
      refuse(method, path) ??
      (await handler(new Request(new URL(path, "https://app.invalid"), init ?? {}))) ??
      answer({}, 404)
    );
  };
  return { sent, fetcher };
}

const click = (element: HTMLElement) =>
  act(async () => {
    fireEvent.click(element);
  });
const type = (element: HTMLElement, value: string) =>
  fireEvent.change(element, { target: { value } });

describe("the page Sign-in protection (#719)", () => {
  it("has all its parts, in German too", async () => {
    render(<SignInProtectionPage texts={createTexts("de")} fetcher={server().fetcher} />);
    for (const name of [
      "Fehlversuche",
      "Zwei-Faktor-Anmeldung und Passkeys",
      "Anmeldung über einen Anbieter",
      "Gesperrte Anmeldungen",
    ])
      expect(await screen.findByRole("heading", { name }), name).toBeTruthy();
    expect(screen.getByLabelText(/^Nie sperren/u)).toBeTruthy();
    expect(screen.getByText(/Gerade sind 2 Anmeldungen gesperrt/u)).toBeTruthy();
  });

  it("saves the limits and what is never locked", async () => {
    const { sent, fetcher } = server();
    render(<SignInProtectionPage texts={createTexts("en")} fetcher={fetcher} />);
    const form = await screen.findByRole("form", { name: "Failed tries" });
    type(within(form).getAllByLabelText("Failed tries allowed")[0]!, "8");
    type(within(form).getByLabelText(/^Never lock/u), "192.168.0.0/16; 10.0.0.5");
    await act(async () => {
      fireEvent.submit(form);
    });
    expect(sent).toEqual([
      {
        method: "PUT",
        path: "/api/account/sign-in-protection",
        body: {
          account: { attempts: 8, minutes: 1 },
          address: { attempts: 30, minutes: 60 },
          exceptions: ["192.168.0.0/16", "10.0.0.5"],
        },
      },
    ]);
    expect(within(form).getByText("Saved.")).toBeTruthy();
  });

  it("keeps what was typed and leads to the fresh sign-in when the server asks for one", async () => {
    const { fetcher } = server((method) =>
      method === "PUT" ? answer({ error: "x", code: "not-fresh" }, 403) : null,
    );
    render(<SignInProtectionPage texts={createTexts("en")} fetcher={fetcher} />);
    const form = await screen.findByRole("form", { name: "Failed tries" });
    const tries = within(form).getAllByLabelText<HTMLInputElement>("Failed tries allowed")[0]!;
    type(tries, "50");
    await act(async () => {
      fireEvent.submit(form);
    });
    expect(tries.value).toBe("50");
    expect(within(form).getByRole("link", { name: "Sign in again" }).getAttribute("href")).toMatch(
      /^\/signin\/fresh\?next=/u,
    );
  });

  it("unlocks one sign-in", async () => {
    const { sent, fetcher } = server();
    render(<SignInProtectionPage texts={createTexts("en")} fetcher={fetcher} />);
    await click(await screen.findByRole("button", { name: "Unlock 203.0.113.9" }));
    expect(sent[0]).toMatchObject({
      path: "/api/account/sign-in-protection/unlock",
      body: { kind: "address", email: null, address: "203.0.113.9" },
    });
    expect(screen.getByText("Unlocked: 203.0.113.9.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Unlock 203.0.113.9" })).toBeNull();
    expect(screen.getByText(/1 sign-in is locked right now/u)).toBeTruthy();
  });

  it("sets up a provider; an empty secret is not sent, and a preset fills in its address", async () => {
    const { sent, fetcher } = server();
    render(<SignInProtectionPage texts={createTexts("en")} fetcher={fetcher} />);
    const form = await screen.findByRole("form", { name: "Sign-in through a provider" });
    // Its fields open with the switch.
    expect(within(form).queryByLabelText(/^Which provider/u)).toBeNull();
    await click(within(form).getByRole("switch"));
    type(within(form).getByLabelText(/^Which provider/u), "google");
    const issuer = within(form).getByLabelText<HTMLInputElement>(/^Address of the provider/u);
    expect(issuer.value).toBe("https://accounts.google.com");
    type(within(form).getByLabelText("Client ID"), "demo");
    await act(async () => {
      fireEvent.submit(form);
    });
    expect(sent[0]).toMatchObject({
      method: "PUT",
      path: "/api/oidc",
      body: { preset: "google", issuer: "https://accounts.google.com", clientId: "demo" },
    });
    expect(sent[0]!.body).not.toHaveProperty("clientSecret");
    await click(within(form).getByRole("button", { name: "Check connection" }));
    expect(within(form).getByText(/^Connection works/u)).toBeTruthy();
  });

  it("leaves out passkeys and the provider where the app does not serve them", async () => {
    const { fetcher } = server((_method, path) =>
      path === "/api/oidc" || path.startsWith("/api/passkeys") ? answer({}, 404) : null,
    );
    render(<SignInProtectionPage texts={createTexts("en")} fetcher={fetcher} />);
    expect(await screen.findByText("Two-factor sign-in (authenticator app)")).toBeTruthy();
    expect(screen.queryByText("Passkeys only")).toBeNull();
    expect(screen.queryByText("Sign-in through a provider")).toBeNull();
  });
});

describe("it comes along with Users (#719)", () => {
  const areasOf = (...areas: Parameters<typeof createAreaList>[0][]) => createAreaList(...areas);

  it("whoever takes the area Users gets Sign-in protection right after it", () => {
    const list = areasOf({ areas: [{ path: "rights", group: "accounts" }, USERS_AREA] });
    expect(list.all().map((a) => a.path)).toEqual(["rights", "users", "sign-in-protection"]);
    // Whoever manages the users keeps what they could do on that page.
    expect(list.mayOpen(["users"], "sign-in-protection")).toBe(true);
    expect(list.mayOpen(["log"], "sign-in-protection")).toBe(false);
    expect(areasOf({ areas: [] }).get("sign-in-protection")).toBeUndefined();
  });

  it("follows the group of Users, and an area the app names itself wins", () => {
    const list = areasOf({
      groups: ["people"],
      areas: [
        { ...SIGN_IN_PROTECTION_AREA, group: "people", help: "mine/" },
        { ...USERS_AREA, group: "people" },
      ],
    });
    expect(list.all().map((a) => a.path)).toEqual(["sign-in-protection", "users"]);
    expect(list.get("sign-in-protection")?.help).toBe("mine/");
    const own = areasOf({ groups: ["people"], areas: [{ ...USERS_AREA, group: "people" }] });
    expect(own.get("sign-in-protection")?.group).toBe("people");
  });

  it("the Workbench shows its page without content from the app", async () => {
    const areas = areasOf({ areas: [USERS_AREA] });
    const before = globalThis.fetch;
    globalThis.fetch = server().fetcher;
    try {
      render(
        <Workbench
          areas={areas}
          texts={createTexts("en")}
          location={parseLocation(areas, "/workbench/sign-in-protection", "")}
          frame={{ managed: null, counts: {}, setCount: () => {}, reload: () => {} } as never}
          content={() => null}
        />,
      );
      expect(await screen.findByRole("heading", { name: "Failed tries" })).toBeTruthy();
    } finally {
      cleanup();
      globalThis.fetch = before;
    }
  });
});
