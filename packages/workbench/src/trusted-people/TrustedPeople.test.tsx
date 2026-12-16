import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { TrustedPeople, type TrustedPersonView } from "./TrustedPeople.js";

afterEach(cleanup);

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const kim: TrustedPersonView = {
  id: "t1",
  name: "Kim Beispiel",
  email: "kim@example.org",
  note: "Sister, lives nearby",
  mail: "sent",
  mailAt: Date.UTC(2026, 0, 5),
};

describe("trusted people on the emergency sheet (#350)", () => {
  it("lists the people with their mail and adds one", async () => {
    let people: TrustedPersonView[] = [kim];
    const calls: string[] = [];
    render(
      <TrustedPeople
        texts={createTexts("en")}
        fetcher={async (url, init) => {
          calls.push(`${init?.method ?? "GET"} ${String(url)} ${String(init?.body ?? "")}`);
          if (init?.method === "POST") {
            const input = JSON.parse(String(init.body)) as TrustedPersonView;
            people = [...people, { ...input, id: "t2", mail: "waiting", mailAt: null }];
            return answer({ person: people[1], mail: "waiting" }, 201);
          }
          return answer({ people, max: 10, sending: false, sheetOutdated: people.length > 1 });
        }}
      />,
    );
    expect(await screen.findByText("Kim Beispiel")).toBeTruthy();
    expect(screen.getByText("Sister, lives nearby")).toBeTruthy();
    expect(screen.getByText(/Mail sent on/u)).toBeTruthy();
    expect(screen.getByText("1 of 10")).toBeTruthy();
    expect(screen.getByText(/E-mail sending is not set up yet/u)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Add trusted person/u }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Alex Muster" } });
    fireEvent.change(screen.getByLabelText("E-mail address"), {
      target: { value: "alex@example.org" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(calls).toContain(
      'POST /api/encryption/trusted-people {"name":"Alex Muster","email":"alex@example.org","note":""}',
    );
    expect(await screen.findByText("Alex Muster")).toBeTruthy();
    expect(screen.getByText(/goes out once e-mail sending is set up/u)).toBeTruthy();
    expect(screen.getByText(/Mail waits for e-mail sending/u)).toBeTruthy();
    const sheet = screen.getByRole("link", { name: "Download emergency sheet" });
    expect(sheet.getAttribute("href")).toBe("/api/encryption/sheet");
  });

  it("changes and removes, in German", async () => {
    let people: TrustedPersonView[] = [kim];
    const calls: string[] = [];
    const asked: string[] = [];
    render(
      <TrustedPeople
        texts={createTexts("de")}
        ask={(q) => {
          asked.push(q);
          return true;
        }}
        fetcher={async (url, init) => {
          const method = init?.method ?? "GET";
          calls.push(`${method} ${String(url)}`);
          if (method === "PUT") {
            const input = JSON.parse(String(init!.body)) as TrustedPersonView;
            people = [{ ...kim, ...input }];
            return answer({ person: people[0], mail: "none" });
          }
          if (method === "DELETE") {
            people = [];
            return answer({ mail: "sent" });
          }
          return answer({ people, max: 10, sending: true, sheetOutdated: false });
        }}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Ändern" }));
    expect(screen.getByText("Kim Beispiel ändern")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Notiz für das Blatt/u), {
      target: { value: "Schwester" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    });
    expect(calls).toContain("PUT /api/encryption/trusted-people/t1");
    expect(await screen.findByText("Schwester")).toBeTruthy();
    expect(screen.getByText("Gespeichert.")).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Entfernen" }));
    });
    expect(asked).toEqual(["Kim Beispiel als Vertrauensperson entfernen?"]);
    expect(calls).toContain("DELETE /api/encryption/trusted-people/t1");
    expect(await screen.findByText("Noch keine Vertrauenspersonen.")).toBeTruthy();
    expect(screen.getByText("Entfernt, kurze Mitteilung verschickt.")).toBeTruthy();
  });

  it("asks for a fresh sign-in and shows the server's refusal", async () => {
    let refusal = { error: "freshSignIn", message: "x" };
    render(
      <TrustedPeople
        texts={createTexts("en")}
        freshHref="/signin/again"
        fetcher={async (_url, init) =>
          init?.method === "POST"
            ? answer(refusal, refusal.error === "freshSignIn" ? 403 : 400)
            : answer({ people: [], max: 10, sending: true, sheetOutdated: false })
        }
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: /Add trusted person/u }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Alex Muster" } });
    fireEvent.change(screen.getByLabelText("E-mail address"), {
      target: { value: "alex@example.org" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(screen.getByText(/Please confirm it is you first/u)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign in again" }).getAttribute("href")).toMatch(
      /^\/signin\/again\?next=/u,
    );

    refusal = { error: "trustedLinkLike", message: "No links, please." };
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(screen.getByText("No links, please.")).toBeTruthy();
  });

  it("offers no adding when the list is full", async () => {
    const full = Array.from({ length: 10 }, (_, i) => ({ ...kim, id: `t${i}` }));
    render(
      <TrustedPeople
        texts={createTexts("en")}
        fetcher={async () => answer({ people: full, max: 10, sending: true, sheetOutdated: false })}
      />,
    );
    expect(await screen.findByText("10 of 10")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Add trusted person/u })).toBeNull();
  });
});
