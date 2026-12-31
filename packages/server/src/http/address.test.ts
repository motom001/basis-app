import { describe, expect, it } from "vitest";
import { Gateways, isLocalClient } from "./address.js";

describe("isLocalClient", () => {
  it("knows home addresses, but never a gateway of the server's own networks", () => {
    const gateways = new Gateways(() => ["172.17.0.1"]);
    expect(isLocalClient("192.168.1.20", gateways)).toBe(true);
    expect(isLocalClient("::ffff:10.0.0.5", gateways)).toBe(true);
    expect(isLocalClient("127.0.0.1", gateways)).toBe(true);
    expect(isLocalClient("fd00::1", gateways)).toBe(true);
    expect(isLocalClient("fe80::1%eth0", gateways)).toBe(true);
    expect(isLocalClient(`10.0.0.1${"%".repeat(50_000)}`, gateways)).toBe(true);
    expect(isLocalClient("172.17.0.1", gateways)).toBe(false);
    expect(isLocalClient("203.0.113.9", gateways)).toBe(false);
    expect(isLocalClient("", gateways)).toBe(false);
  });
});
