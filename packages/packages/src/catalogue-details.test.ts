import { describe, expect, it } from "vitest";
import {
  readAccess,
  readBadges,
  readCountries,
  readHelp,
  readService,
  type CatalogueService,
} from "./catalogue-details.js";
import { readCatalogue } from "./catalogue.js";
import { demoCatalogue } from "./test-support.js";

const service: CatalogueService = {
  provider: "Example Weather",
  seat: "Germany",
  costs: ["allowance", "subscription"],
  costsText: { en: "25 requests a month are free, then 5 € a month" },
  prices: "https://example.org/prices",
  privacy: "https://example.org/privacy",
  imprint: "https://example.org/imprint",
  servers: "not_named",
  data: { en: "The place of the garden" },
  agreement: "not_needed",
};
const access = {
  network: ["https://example.org"],
  addresses: [{ key: "box", name: "Box", de: "Kasten" }],
  userAddresses: [{ key: "phone", name: "Phone" }],
  interfaces: ["mail"],
  publisher: "app.example",
};
const badges = {
  care: "orphaned",
  orphanedSince: "2026-11-01",
  app: "0.3.0",
  fits: false,
  tests: "failed",
  checked: "2026-12-01T00:00:00Z",
} as const;
const help = {
  types: [{ type: "cars:car", name: "Fetch details", fields: ["plate"] }],
  fullText: ["text/plain"],
  convert: ["image/heic"],
};

describe("details in the catalogue", () => {
  it("keeps what the English format says", () => {
    const c = demoCatalogue();
    const [garden, ...rest] = c.packages;
    const versions = garden!.versions.map((v) => ({ ...v, access, help, service }));
    const k = readCatalogue({
      ...c,
      packages: [{ ...garden, countries: ["DE", "AT"], badges, versions }, ...rest],
    });
    expect(k.packages[0]).toMatchObject({ countries: ["DE", "AT"], badges });
    const [withCode, withoutCode] = k.packages[0]!.versions;
    expect(withCode).toMatchObject({ code: true, access, help, service });
    // Access is about code.
    expect(withoutCode).toMatchObject({ code: false, help, service });
    expect(withoutCode).not.toHaveProperty("access");
    expect(k.packages[1]).not.toHaveProperty("badges");
  });

  it("reads Ablago's German names and words", () => {
    expect(
      readBadges({
        pflege: "verwaist",
        verwaistSeit: "2026-11-01",
        ablago: "0.3.0",
        passt: false,
        tests: "rot",
        geprueft: "2026-12-01T00:00:00Z",
      }),
    ).toEqual(badges);
    expect(readBadges({ pflege: "offiziell" })).toEqual({ care: "project" });
    expect(
      readAccess({
        netz: access.network,
        adressen: [{ schluessel: "box", name: "Box", de: "Kasten" }],
        adressenJeBenutzer: [{ schluessel: "phone", name: "Phone" }],
        schnittstellen: ["mail"],
        herausgeber: "app.example",
      }),
    ).toEqual(access);
    expect(
      readHelp({
        mappentypen: [{ typ: "cars:car", name: "Fetch details", felder: ["plate"] }],
        volltext: ["text/plain", "application/octet-stream"],
        umwandeln: ["image/heic"],
      }),
    ).toEqual(help);
    expect(
      readService({
        anbieter: service.provider,
        ort: service.seat,
        kosten: ["freikontingent", "abo"],
        kostenText: service.costsText,
        preise: service.prices,
        datenschutz: service.privacy,
        impressum: service.imprint,
        serverstandort: "nicht_genannt",
        daten: service.data,
        auftragsverarbeitung: "nicht_noetig",
      }),
    ).toEqual(service);
  });

  it("takes countries only as codes", () => {
    expect(readCountries(["DE", "DE", "AT"])).toEqual(["DE", "AT"]);
    for (const v of [undefined, "DE", [], ["de"], ["DE", 1], Array(51).fill("DE")])
      expect(readCountries(v)).toBeUndefined();
  });

  it("leaves out single badges and offers that are not valid", () => {
    expect(readBadges({ care: "toString", app: "0.3.0", tests: "maybe" })).toEqual({
      app: "0.3.0",
    });
    // Without the app version nobody knows what the tests were about.
    expect(readBadges({ fits: true, tests: "passed" })).toBeUndefined();
    expect(readBadges({ care: "community", orphanedSince: "2026-11-01" })).toEqual({
      care: "community",
    });
    expect(readHelp({ types: [{ type: "car", name: "x" }, null], fullText: [7, ""] })).toBe(
      undefined,
    );
  });

  it("drops the whole access when a part is not valid", () => {
    expect(readAccess({ network: [], addresses: [], interfaces: [] })).toEqual({
      network: [],
      addresses: [],
      interfaces: [],
    });
    for (const wrong of [
      { network: [1] },
      { addresses: [{ key: "box" }] },
      { userAddresses: "box" },
      { interfaces: undefined },
      { publisher: "xn--app.example" },
    ])
      expect(readAccess({ ...access, ...wrong })).toBeUndefined();
  });

  it("drops the whole service when a part is not valid", () => {
    const { prices: _, ...noPrices } = service;
    expect(readService(noPrices)).toBeUndefined();
    expect(readService({ ...noPrices, costs: ["free"] })).toMatchObject({ costs: ["free"] });
    for (const wrong of [
      { provider: "<b>Example</b>" },
      { seat: " " },
      { costs: ["free", "usage"] },
      { costs: ["cheap"] },
      { costsText: { english: "free" } },
      { privacy: "http://example.org" },
      { imprint: "https://user:secret@example.org" },
      { servers: "x".repeat(101) },
      { data: ["place"] },
      { agreement: "later" },
    ])
      expect(readService({ ...service, ...wrong })).toBeUndefined();
  });
});
