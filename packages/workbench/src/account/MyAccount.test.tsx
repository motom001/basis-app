import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { deviceName, refusal, readFontSize } from "./account.js";
import { demoAccountFetcher } from "./demo.js";
import { MyAccount } from "./MyAccount.js";

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.style.fontSize = "";
});

const click = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
};

describe("my account", () => {
  it("shows the sections with Security right above Interfaces, and the app's own", async () => {
    render(
      <MyAccount
        texts={createTexts("en")}
        fetcher={demoAccountFetcher()}
        sections={[{ id: "absence", title: "Absence", content: <p>Away from home</p> }]}
        about={{ name: "Demo House", version: "0.42.0", licence: "Apache-2.0" }}
      />,
    );
    expect(await screen.findByText("anna@demo.invalid")).toBeTruthy();
    const nav = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(nav).toEqual([
      "Account",
      "My rights",
      "Security",
      "Interfaces",
      "Display",
      "Absence",
      "About",
    ]);
    await click("Absence");
    expect(screen.getByText("Away from home")).toBeTruthy();
    await click("About");
    expect(screen.getByText("0.42.0")).toBeTruthy();
  });

  it("changes the e-mail address only with the current password and says why not", async () => {
    const calls: string[] = [];
    render(<MyAccount texts={createTexts("en")} fetcher={demoAccountFetcher(calls)} />);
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
        fetcher={demoAccountFetcher(calls)}
      />,
    );
    expect(
      await screen.findByText(/1 aktiver API-Schlüssel und 1 verbundene App dürfen/u),
    ).toBeTruthy();
    expect(screen.getByText("Laptop")).toBeTruthy();
    expect(screen.getByText("synchronisiert")).toBeTruthy();
    expect(screen.getByText(/noch 9 Wiederherstellungscodes/u)).toBeTruthy();
    expect(screen.getByText("Firefox auf Linux")).toBeTruthy();
    expect(screen.getByText("Safari auf iOS")).toBeTruthy();
    expect(screen.getByText("dieses Gerät")).toBeTruthy();
    await click("Safari auf iOS abmelden");
    expect(calls).toContain("DELETE /api/account/sessions/s2");
    await click("Neue Wiederherstellungscodes");
    expect(screen.getByText("demo-0009")).toBeTruthy();
    await click("Zu den Schnittstellen");
    expect(screen.getByRole("heading", { name: "Schnittstellen" })).toBeTruthy();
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
    expect(await screen.findByText("Heating controller")).toBeTruthy();
    expect(screen.getByText("1 of at most 10 keys.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("What is the key for?"), {
      target: { value: "Garden sensor" },
    });
    await click("Make a key");
    const link = screen.getByRole("link", { name: "Confirm it is you" });
    expect(link.getAttribute("href")).toBe("/signin/fresh?next=%2Faccount%3Fsection%3Dinterfaces");
    expect(screen.getByRole("link", { name: "Open the API documentation" })).toBeTruthy();
  });

  it("keeps the font size on this device", async () => {
    render(
      <MyAccount texts={createTexts("en")} section="display" fetcher={demoAccountFetcher()} />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Large" }));
    expect(readFontSize()).toBe("large");
    expect(document.documentElement.style.fontSize).toBe("112.5%");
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
