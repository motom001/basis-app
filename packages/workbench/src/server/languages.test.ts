import { describe, expect, it } from "vitest";
import { demoAreaList } from "../demo/demo.js";
import { memoryStore, type Rights } from "../ports.js";
import type { LanguagePack } from "../languages.js";
import { createWorkbenchServer } from "./handler.js";
import type { LanguageLook, LanguagesAnswer, PackTexts } from "./languages.js";

const rights: Rights = {
  async managedAreas(request) {
    const areas = request.headers.get("x-areas");
    if (areas === null) return false;
    return areas === "all" ? null : areas.split(",").filter(Boolean);
  },
  async actor(request) {
    return request.headers.get("x-person") ?? "unknown";
  },
  async person(request) {
    return request.headers.get("x-person");
  },
};

const french: LanguagePack = {
  language: "fr",
  locale: "fr-FR",
  madeFor: "0.6.0",
  machine: true,
  pack: { id: "language-fr", name: "Français", version: "1.0.0" },
  texts: {
    "workbench.overview.reload": "Recharger",
    "workbench.gone.key": "Disparu",
    "workbench.overview.checked-at": "Vérifié à {time} {extra}",
  },
};

const setup = () => {
  const server = createWorkbenchServer({
    areas: demoAreaList(),
    rights,
    store: memoryStore(),
    languages: { packs: async () => [french] },
  });
  const call = async (
    method: string,
    path: string,
    {
      areas = "languages",
      person = "sam",
      body,
      accept,
    }: { areas?: string | null; person?: string | null; body?: unknown; accept?: string } = {},
  ) => {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (areas !== null) headers["x-areas"] = areas;
    if (person !== null) headers["x-person"] = person;
    if (accept) headers["accept-language"] = accept;
    const response = (await server.handle(
      new Request(`http://demo.invalid${path}`, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    )) as Response;
    return { status: response.status, body: (await response.json()) as unknown };
  };
  return { server, call };
};

describe("languages on the server", () => {
  it("lists built-in languages and packs with coverage and dropped texts", async () => {
    const { call } = setup();
    const { body } = await call("GET", "/api/workbench/languages?lang=en");
    const answer = body as LanguagesAnswer;
    expect(answer.setting).toEqual({ installation: "de", allowed: ["de", "en"] });
    expect(answer.languages.map((l) => [l.code, l.name, l.builtIn])).toEqual([
      ["de", "German", true],
      ["en", "English", true],
      ["fr", "French", false],
    ]);
    const fr = answer.languages[2];
    expect(fr?.pack).toMatchObject({
      id: "language-fr",
      machine: true,
      madeFor: "0.6.0",
      dropped: 2,
    });
    expect(fr?.pack?.coverage.present).toBe(1);
  });

  it("is only for people with the area languages", async () => {
    const { call } = setup();
    expect((await call("GET", "/api/workbench/languages", { areas: "log" })).status).toBe(403);
  });

  it("saves, refuses unknown languages, and asks before taking a chosen one away", async () => {
    const { call, server } = setup();
    expect(
      (
        await call("PUT", "/api/workbench/languages", {
          body: { installation: "xx", allowed: ["de"] },
        })
      ).status,
    ).toBe(422);
    expect(
      (
        await call("PUT", "/api/workbench/languages", {
          body: { installation: "fr", allowed: ["de"] },
        })
      ).status,
    ).toBe(422);
    const saved = await call("PUT", "/api/workbench/languages", {
      body: { installation: "de", allowed: ["de", "en", "fr"] },
    });
    expect((saved.body as LanguagesAnswer).setting.allowed).toEqual(["de", "en", "fr"]);
    // Alex chooses French.
    expect(
      (
        await call("PUT", "/api/look/language", {
          areas: null,
          person: "alex",
          body: { language: "fr" },
        })
      ).status,
    ).toBe(200);
    const asked = await call("PUT", "/api/workbench/languages", {
      body: { installation: "de", allowed: ["de", "en"] },
    });
    expect(asked).toEqual({ status: 409, body: { error: "people-chose", people: { fr: 1 } } });
    const confirmed = await call("PUT", "/api/workbench/languages", {
      body: { installation: "de", allowed: ["de", "en"], confirm: true },
    });
    expect(confirmed.status).toBe(200);
    expect(await server.languages()).toEqual({ installation: "de", allowed: ["de", "en"] });
    // Alex's choice is kept, but German holds now.
    const look = (await call("GET", "/api/look/language", { areas: null, person: "alex" }))
      .body as LanguageLook;
    expect(look).toMatchObject({ language: "de", mine: "fr" });
  });

  it("gives every page its language: choice, then browser, then installation", async () => {
    const { call, server } = setup();
    const anonymous = (
      await call("GET", "/api/look/language", {
        areas: null,
        person: null,
        accept: "en-US,en;q=0.9",
      })
    ).body as LanguageLook;
    expect(anonymous).toMatchObject({ language: "en", locale: "en-GB", installation: "de" });
    expect(anonymous).not.toHaveProperty("mine");
    expect(
      (
        await call("PUT", "/api/look/language", {
          areas: null,
          person: null,
          body: { language: "en" },
        })
      ).status,
    ).toBe(401);
    expect(
      (await call("PUT", "/api/look/language", { areas: null, body: { language: "fr" } })).status,
    ).toBe(422);
    await call("PUT", "/api/look/language", { areas: null, body: { language: "en" } });
    const request = new Request("http://demo.invalid/", { headers: { "x-person": "sam" } });
    expect(await server.language(request)).toBe("en");
  });

  it("serves the checked texts of a pack language", async () => {
    const { call } = setup();
    const { body } = await call("GET", "/api/look/texts/fr", { areas: null, person: null });
    expect(body).toEqual({
      language: "fr",
      locale: "fr-FR",
      machine: true,
      texts: { "workbench.overview.reload": "Recharger" },
    } satisfies PackTexts);
    expect((await call("GET", "/api/look/texts/de", { areas: null })).status).toBe(404);
  });
});
