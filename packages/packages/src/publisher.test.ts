// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  addonPublisher,
  defaultPublisher,
  incomingPublisher,
  otherPublisher,
  publisherFits,
  publisherOf,
  type OriginCheck,
} from "./publisher.js";

const c = {
  appPublisher: "app.example",
  officialUrl: "https://catalogue.example.org/catalogue.json",
};
const official = { kind: "catalogue", url: c.officialUrl } as const;
const signed: OriginCheck = { kind: "project", official: true, confirm: false };
const unsigned: OriginCheck = { kind: "unsigned", official: false, confirm: true };

describe("publisher", () => {
  it("gives the app's publisher only to the signed official catalogue", () => {
    expect(defaultPublisher(c, official, signed)).toBe("app.example");
    expect(defaultPublisher(c, official, unsigned)).toBeNull();
    expect(defaultPublisher(c, official)).toBe("app.example");
    expect(
      defaultPublisher(c, { kind: "catalogue", url: "https://other.example.org/c.json" }),
    ).toBeNull();
  });

  it("refuses the app's publisher from anywhere else", () => {
    expect(incomingPublisher(c, "app.example", { origin: official, check: unsigned })).toEqual({
      key: "publisher.appOnlyOfficial",
      values: { publisher: "app.example" },
    });
    expect(incomingPublisher(c, undefined, { origin: official, check: signed })).toEqual({
      publisher: "app.example",
      checked: true,
    });
    expect(incomingPublisher(c, "org.demo", { check: unsigned })).toEqual({
      publisher: "org.demo",
      checked: false,
    });
  });

  it("never replaces an installed package by one of another publisher", () => {
    const installed = { id: "garden", name: "Garden", origin: official, publisher: "org.demo" };
    expect(otherPublisher(c, "org.demo", installed)).toBeNull();
    expect(otherPublisher(c, "org.foreign", installed)?.key).toBe("publisher.other");
    // Unknown before (installed without a valid signature): the source decides.
    const unknown = { ...installed, publisher: null, publisherChecked: false };
    expect(otherPublisher(c, "org.foreign", unknown)).toBeNull();
  });

  it("works out the publisher of older installs from their origin", () => {
    expect(publisherOf(c, { id: "a", name: "A", origin: official })).toBe("app.example");
    const upload = { kind: "upload", by: null, at: "" } as const;
    expect(publisherOf(c, { id: "a", name: "A", origin: upload })).toBeNull();
  });

  it("lets the app's packages satisfy dependencies of any publisher", () => {
    expect(publisherFits(c, { id: "a", name: "A", origin: official }, "org.demo")).toBe(true);
    expect(
      publisherFits(c, { id: "a", name: "A", origin: official, publisher: "org.x" }, "org.demo"),
    ).toBe(false);
  });

  it("makes add-ons share the publisher of their main package", () => {
    expect(addonPublisher("garden.herbs", "org.demo", "org.demo")).toBeNull();
    expect(addonPublisher("garden.herbs", "org.foreign", "org.demo")?.key).toBe("publisher.addon");
    expect(addonPublisher("garden", "org.foreign", "org.demo")).toBeNull();
  });
});
