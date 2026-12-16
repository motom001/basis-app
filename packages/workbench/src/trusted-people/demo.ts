import type { TrustedPeopleState, TrustedPersonView } from "./TrustedPeople.js";

/** Made-up trusted people of the demo house (#350): no real names or addresses. */
export function demoTrustedPeople(german = false): TrustedPeopleState {
  const people: TrustedPersonView[] = [
    {
      id: "trusted-kim",
      name: "Kim Beispiel",
      email: "kim@demo.invalid",
      note: german ? "Schwester, wohnt im Nachbarort" : "Sister, lives in the next village",
      mail: "sent",
      mailAt: Date.UTC(2026, 10, 3, 10),
    },
    {
      id: "trusted-alex",
      name: "Alex Muster",
      email: "alex@demo.invalid",
      note: german ? "Hat einen Hausschlüssel" : "Has a key to the house",
      mail: "waiting",
      mailAt: null,
    },
  ];
  return { people, max: 10, sending: false, sheetOutdated: true };
}

/**
 * Answers `GET`/`POST {api}` and `PUT`/`DELETE {api}/:id` like `encryptionRoutes` with `trustedPeople`, in memory:
 * a change is kept until the page is loaded again, and no mail goes out.
 */
export function demoTrustedPeopleFetcher(
  german = false,
  api = "/api/encryption/trusted-people",
): typeof fetch {
  let state = demoTrustedPeople(german);
  let next = 1;
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  return async (input, init) => {
    const url = new URL(String(input), "https://demo.invalid");
    const method = (init?.method ?? "GET").toUpperCase();
    const id = url.pathname.startsWith(`${api}/`)
      ? decodeURIComponent(url.pathname.slice(api.length + 1))
      : null;
    if (method === "GET") return json(state);
    if (method === "DELETE" && id) {
      state = { ...state, people: state.people.filter((p) => p.id !== id), sheetOutdated: true };
      return json({ mail: "none" });
    }
    const body = JSON.parse(String(init?.body ?? "{}")) as Partial<TrustedPersonView>;
    const values = {
      name: String(body.name ?? "").trim(),
      email: String(body.email ?? "").trim(),
      note: String(body.note ?? "").trim(),
    };
    if (method === "POST") {
      const person: TrustedPersonView = {
        ...values,
        id: `trusted-new-${next++}`,
        mail: "waiting",
        mailAt: null,
      };
      state = { ...state, people: [...state.people, person], sheetOutdated: true };
      return json({ person, mail: "waiting" }, 201);
    }
    if (method === "PUT" && id) {
      const people = state.people.map((p) => (p.id === id ? { ...p, ...values } : p));
      state = { ...state, people, sheetOutdated: true };
      return json({ person: people.find((p) => p.id === id), mail: "none" });
    }
    return json({ error: "not-found" }, 404);
  };
}
