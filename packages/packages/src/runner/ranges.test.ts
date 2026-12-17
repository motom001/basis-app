import { describe, expect, it } from "vitest";
import { checkRange, checkRanges, rangeEntries } from "./ranges.js";

describe("ranges of the home network", () => {
  it("says what a range means: written plainly, hosts from–to, how many and the mask", () => {
    expect(checkRange("192.168.10.0/24")).toEqual({
      ok: true,
      entry: "192.168.10.0/24",
      cidr: "192.168.10.0/24",
      first: "192.168.10.1",
      last: "192.168.10.254",
      hosts: "254",
      mask: "255.255.255.0",
    });
    expect(checkRange("192.168.0.0/16")).toMatchObject({
      first: "192.168.0.1",
      last: "192.168.255.254",
      hosts: "65534",
      mask: "255.255.0.0",
    });
    // Host bits are cleared.
    expect(checkRange("192.168.1.77/24")).toMatchObject({ cidr: "192.168.1.0/24" });
    expect(checkRange("10.0.0.5/32")).toMatchObject({
      first: "10.0.0.5",
      last: "10.0.0.5",
      hosts: "1",
    });
    expect(checkRange("172.20.0.0/31")).toMatchObject({ hosts: "2" });
    expect(checkRange("fd00:1::/64")).toMatchObject({
      ok: true,
      cidr: "fd00:1::/64",
      first: "fd00:1::",
      last: "fd00:1::ffff:ffff:ffff:ffff",
      hosts: "18446744073709551616",
    });
  });

  it("refuses a range wider than its private block and says what was meant", () => {
    expect(checkRange("192.168.0.0/8")).toEqual({
      ok: false,
      entry: "192.168.0.0/8",
      problem: "wide",
      block: "192.168.0.0/16",
      meant: "192.168.0.0/16",
    });
    expect(checkRange("172.16.0.0/8")).toMatchObject({ problem: "wide", meant: "172.16.0.0/12" });
    expect(checkRange("fd00::/6")).toMatchObject({ problem: "wide", meant: "fc00::/7" });
    expect(checkRange("10.0.0.0/8")).toMatchObject({ ok: true, hosts: "16777214" });
  });

  it("refuses public ranges and what is no range", () => {
    expect(checkRange("8.8.8.0/24")).toMatchObject({ ok: false, problem: "public" });
    expect(checkRange("192.169.0.0/16")).toMatchObject({ ok: false, problem: "public" });
    expect(checkRange("2001:db8::/32")).toMatchObject({ ok: false, problem: "public" });
    for (const bad of [
      "192.168.1.0",
      "192.168.1.0/33",
      "192.168.300.0/24",
      "nas.home.example",
      "fd00:::1/64",
    ])
      expect(checkRange(bad)).toMatchObject({ ok: false, problem: "syntax" });
  });

  it("splits a setting at commas, semicolons, spaces and new lines", () => {
    expect(rangeEntries(" 192.168.10.0/24,192.168.21.0/24;\n fd00::/8 ")).toEqual([
      "192.168.10.0/24",
      "192.168.21.0/24",
      "fd00::/8",
    ]);
    expect(checkRanges("192.168.10.0/24, 192.168.0.0/8").map((r) => r.ok)).toEqual([true, false]);
  });
});
