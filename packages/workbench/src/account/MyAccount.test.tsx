import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTexts } from "../texts/texts.js";
import { deviceName, refusal, readFontSize } from "./account.js";
import { demoAccountFetcher } from "./demo.js";
import { MyAccount } from "./MyAccount.js";

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.style.fontSize = "";
});

const follow = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("link", { name }));
  });
};

const click = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
};

describe("my account", () => {
  // The demo account lives in December 2026 (its keys run out on fixed days): its clock stands still on the 12th.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.UTC(2026, 11, 12, 10));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("removes the picture and tells the app, and hides it where the server keeps none (#578)", async () => {
    const calls: string[] = [];
    const demo = demoAccountFetcher(calls);
    await demo("/api/account/picture", { method: "PUT", body: '{"picture":"AA=="}' });
    const told: (string | null | undefined)[] = [];
    const show = (fetcher: typeof fetch) =>
      render(
        <MyAccount
          texts={createTexts("en")}
          fetcher={fetcher}
          section="account"
          item="picture"
          onAccount={(a) => told.push(a.picture)}
        />,
      );
    show(demo);
    await screen.findByRole("button", { name: "Choose another picture" });
    await click("Remove picture");
    expect(calls).toContain("DELETE /api/account/picture");
    expect(await screen.findByText("The picture is removed.")).toBeTruthy();
    expect(told).toEqual(["data:image/png;base64,AA==", null]);
    cleanup();

    const before: typeof fetch = async (input, init) => {
      const answer = await demo(input, init);
      if (!String(input).endsWith("/api/account")) return answer;
      const { picture: _picture, ...older } = (await answer.json()) as Record<string, unknown>;
      return new Response(JSON.stringify(older));
    };
    show(before);
    await screen.findByText(/anna@demo\.invalid/u);
    expect(screen.queryByText("Picture")).toBeNull();
  });

  it("stands in three columns: groups, their items, the chosen item", async () => {
    const picked: string[] = [];
    render(
      <MyAccount
        texts={createTexts("en")}
        fetcher={demoAccountFetcher()}
        hrefOf={(g, i) => `/account/${g}${i ? `/${i}` : ""}`}
        onSection={(g, i) => picked.push(`${g}/${i ?? ""}`)}
        back={{ href: "/workbench", label: "Back to the Workbench" }}
        sections={[
          { id: "absence", title: "Absence", icon: "house", content: <p>Away from home</p> },
        ]}
        about={{ name: "Demo House", version: "0.42.0", licence: "Apache-2.0" }}
      />,
    );
    expect(await screen.findByText(/anna@demo\.invalid/u)).toBeTruthy();
    const links = within(screen.getByRole("navigation", { name: "My account" })).getAllByRole(
      "link",
    );
    expect(links.map((a) => a.textContent)).toEqual([
      "Account",
      "Security",
      "Interfaces",
      "Display",
      "Absence",
      "About",
    ]);
    // Every group with an icon in front (#415), the app's own section too.
    for (const a of links) expect(a.querySelector("svg.ba-icon")).not.toBeNull();
    // Without a choice: Account, its items in the middle, Name on the right.
    const items = within(screen.getByRole("list", { name: "Account" }))
      .getAllByRole("link")
      .map((a) => a.querySelector(".ba-entry__title")?.textContent);
    expect(items).toEqual(["Name", "Picture", "Language", "E-mail address", "My rights"]);
    expect(screen.getByRole("heading", { name: "Name" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Back to the Workbench/u }).getAttribute("href")).toBe(
      "/workbench",
    );

    await follow(/E-mail address/u);
    expect(screen.getByText("Now: anna@demo.invalid")).toBeTruthy();
    await follow("Security");
    expect(screen.getByRole("heading", { name: "Password" })).toBeTruthy();
    await follow("Absence");
    expect(screen.getByText("Away from home")).toBeTruthy();
    await follow("About");
    expect(screen.getByText("0.42.0")).toBeTruthy();
    expect(picked).toEqual(["account/email", "security/", "absence/", "about/"]);
  });

  it("keeps a password hint with the current password (#348)", async () => {
    const calls: string[] = [];
    render(
      <MyAccount
        texts={createTexts("en")}
        section="security"
        fetcher={demoAccountFetcher(calls)}
      />,
    );
    const hint = (await screen.findByLabelText("Password hint")) as HTMLInputElement;
    expect(hint.value).toBe("The song from the summer holiday");
    fireEvent.change(hint, { target: { value: "The dog's name" } });
    const current = screen.getAllByLabelText("Current password").at(-1)!;
    fireEvent.change(current, { target: { value: "wrong" } });
    await click("Save hint");
    expect(screen.getByText("The current password is not right.")).toBeTruthy();
    fireEvent.change(current, { target: { value: "right" } });
    await click("Save hint");
    expect(screen.getByText("The password hint is saved.")).toBeTruthy();
    expect(calls).toContain("PUT /api/account/password-hint");
  });

  it("leaves out what the app does not serve", async () => {
    render(
      <MyAccount
        texts={createTexts("en")}
        section="security"
        hide={["passkeys", "apps", "keys", "packages"]}
        fetcher={demoAccountFetcher()}
      />,
    );
    expect(await screen.findByRole("heading", { name: "Password" })).toBeTruthy();
    const nav = screen.getByRole("navigation", { name: "My account" });
    expect(within(nav).queryByText("Interfaces")).toBeNull();
    expect(screen.queryByText("Passkeys")).toBeNull();
  });

  it("opens an earlier section as an item of its group", async () => {
    render(<MyAccount texts={createTexts("de")} section="rights" fetcher={demoAccountFetcher()} />);
    expect(await screen.findByRole("heading", { name: "Meine Berechtigungen" })).toBeTruthy();
  });

  it("changes the e-mail address only with the current password and says why not", async () => {
    const calls: string[] = [];
    render(
      <MyAccount
        texts={createTexts("en")}
        section="account"
        item="email"
        fetcher={demoAccountFetcher(calls)}
      />,
    );
    await screen.findByText("Now: anna@demo.invalid");
    fireEvent.change(screen.getByLabelText("New e-mail address"), {
      target: { value: "anna.new@demo.invalid" },
    });
    fireEvent.change(screen.getByLabelText("Current password"), { target: { value: "wrong" } });
    await click("Change e-mail address");
    expect(screen.getByText("The password is not right.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Current password"), { target: { value: "right" } });
    await click("Change e-mail address");
    expect(screen.getByText("Your e-mail address is changed.")).toBeTruthy();
    expect(calls.filter((c) => c === "POST /api/account/email")).toHaveLength(2);
  });

  it("shows security in German: hint to the interfaces, passkeys, second factor and devices", async () => {
    const calls: string[] = [];
    render(
      <MyAccount
        texts={createTexts("de")}
        section="security"
        item="passkeys"
        fetcher={demoAccountFetcher(calls)}
      />,
    );
    expect(
      await screen.findByText(/2 aktive API-Schlüssel und 1 zugelassener KI-Assistent dürfen/u),
    ).toBeTruthy();
    expect(await screen.findByText("Laptop")).toBeTruthy();
    expect(screen.getByText("synchronisiert")).toBeTruthy();
    await click(/Zweiter Faktor/u);
    expect(screen.getByText(/noch 9 Wiederherstellungscodes/u)).toBeTruthy();
    await click("Neue Wiederherstellungscodes");
    expect(screen.getByText("demo-0009")).toBeTruthy();
    await click(/Meine Geräte/u);
    expect(await screen.findByText("Firefox auf Linux")).toBeTruthy();
    expect(screen.getByText("Safari auf iOS")).toBeTruthy();
    expect(screen.getByText("dieses Gerät")).toBeTruthy();
    await click("Safari auf iOS abmelden");
    expect(calls).toContain("DELETE /api/account/sessions/s2");
    await click("Zu den Schnittstellen");
    expect(screen.getByRole("heading", { name: "Zugelassene KI-Assistenten" })).toBeTruthy();
  });

  it("lists connected apps and keys, and leads to a fresh sign-in before making a key", async () => {
    render(
      <MyAccount
        texts={createTexts("en")}
        section="interfaces"
        apiDocs="/api/docs"
        here={() => "/account?section=interfaces"}
        fetcher={demoAccountFetcher()}
      />,
    );
    expect(await screen.findByText("Demo assistant")).toBeTruthy();
    await click(/API keys/u);
    expect(await screen.findByText("Heating controller")).toBeTruthy();
    expect(screen.getByText("2 of at most 10 keys.")).toBeTruthy();
    // The extra right a key was given (#349).
    expect(screen.getByText("Read + Read passwords")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("What is the key for?"), {
      target: { value: "Garden sensor" },
    });
    await click("Make a key");
    const link = screen.getByRole("link", { name: "Confirm it is you" });
    expect(link.getAttribute("href")).toBe("/signin/fresh?next=%2Faccount%3Fsection%3Dinterfaces");
    expect(screen.getByRole("link", { name: "Open the API documentation" })).toBeTruthy();
  });

  it("connects a package of one's own under Interfaces and shows a field's problem there (#396)", async () => {
    const calls: string[] = [];
    render(
      <MyAccount
        texts={createTexts("de")}
        section="interfaces"
        fetcher={demoAccountFetcher(calls)}
      />,
    );
    expect(await screen.findByRole("button", { name: /Kalender \(CalDAV\)/u })).toBeTruthy();
    await click(/Kalender \(CalDAV\)/u);
    expect(screen.getByRole("heading", { name: "Kalender (CalDAV)" })).toBeTruthy();
    expect(screen.getByText("Nicht verbunden")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Kalenderadresse *"), {
      target: { value: "http://192.0.2.10/dav/" },
    });
    await click("Verbinden");
    expect(screen.getByLabelText("Kalenderadresse *").getAttribute("aria-invalid")).toBe("true");
    fireEvent.change(screen.getByLabelText("Kalenderadresse *"), {
      target: { value: "https://calendar.demo.invalid/dav/" },
    });
    fireEvent.change(screen.getByLabelText("Benutzername *"), { target: { value: "demo" } });
    fireEvent.change(screen.getByLabelText("App-Passwort *"), { target: { value: "demo-secret" } });
    await click("Verbinden");
    expect(screen.getByText("Gespeichert.")).toBeTruthy();
    expect(calls.filter((c) => c.startsWith("PUT"))).toEqual([
      "PUT /api/account/packages/calendar",
      "PUT /api/account/packages/calendar",
    ]);
    await click("Trennen");
    await click("Trennen");
    expect(screen.getByText("Getrennt. Deine Angaben sind gelöscht.")).toBeTruthy();
  });

  it("gives a new key an extra right the level allows (#349)", async () => {
    const posted: string[] = [];
    const demo = demoAccountFetcher();
    render(
      <MyAccount
        texts={createTexts("en")}
        section="interfaces"
        item="keys"
        fetcher={async (input, init) => {
          if (init?.method === "POST") posted.push(String(init.body));
          return demo(input, init);
        }}
      />,
    );
    const box = await screen.findByRole("checkbox", { name: /Read passwords/u });
    fireEvent.change(screen.getByLabelText("What is the key for?"), {
      target: { value: "Allowed" },
    });
    fireEvent.click(box);
    // A level that does not allow it hides it.
    fireEvent.change(screen.getByLabelText("What it may do"), { target: { value: "tool" } });
    expect(screen.queryByRole("checkbox", { name: /Read passwords/u })).toBeNull();
    fireEvent.change(screen.getByLabelText("What it may do"), { target: { value: "read" } });
    await click("Make a key");
    expect(JSON.parse(posted[0]!)).toMatchObject({ level: "read", extras: ["passwords"] });
  });

  it("keeps the font size on this device", async () => {
    render(
      <MyAccount texts={createTexts("en")} section="display" fetcher={demoAccountFetcher()} />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Large" }));
    expect(readFontSize()).toBe("large");
    expect(document.documentElement.style.fontSize).toBe("112.5%");
    await click(/Columns/u);
    await click("Reset columns");
    expect(screen.getByText(/Columns reset/u)).toBeTruthy();
  });
});

describe("account helpers", () => {
  it("reads both forms of refusal", () => {
    expect(refusal(403, { error: "Please confirm.", code: "not-fresh" }).notFresh).toBe(true);
    const passkey = refusal(403, { error: "not-fresh", message: "Please confirm." });
    expect([passkey.message, passkey.notFresh]).toEqual(["Please confirm.", true]);
  });

  it("names devices", () => {
    expect(
      deviceName("Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36 Edg/140.0"),
    ).toEqual({
      browser: "Edge",
      system: "Windows",
    });
  });
});
