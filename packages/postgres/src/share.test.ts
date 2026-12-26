import {
  connectionCount,
  defaultConnections,
  LEADER_MIN,
  poolSize,
  shareConnections,
  shareOf,
} from "./share.js";

// From Ablago (motom001/dms), paths server/test/prozesse.test.ts, ueberlast.test.ts and pool-verklemmung.test.ts.
describe("connections of an app", () => {
  it("defaults to 10, plus 4 for each further process", () => {
    expect([1, 2, 4].map(defaultConnections)).toEqual([10, 14, 22]);
    expect(connectionCount(undefined)).toEqual({ max: 10, from: "default" });
    expect(connectionCount("", 4)).toEqual({ max: 22, from: "default" });
  });

  it("takes a setting from 2 to 100 for all processes together and names a wrong one", () => {
    expect(connectionCount(" 20 ", 4)).toEqual({ max: 20, from: "setting" });
    expect(connectionCount("100")).toEqual({ max: 100, from: "setting" });
    for (const wrong of ["1", "101", "2.5", "many"])
      expect(connectionCount(wrong)).toEqual({ max: 10, from: "default", invalid: wrong });
  });

  it.each([
    [10, 1, 20, { total: 10, leader: 10, others: 0, raised: false, cut: false }],
    [10, 1, null, { total: 10, leader: 10, others: 0, raised: false, cut: false }],
    [14, 2, 100, { total: 14, leader: 9, others: 5, raised: false, cut: false }],
    [22, 4, 100, { total: 22, leader: 10, others: 4, raised: false, cut: false }],
    [12, 4, 100, { total: 12, leader: 6, others: 2, raised: false, cut: false }],
    [10, 4, 100, { total: 12, leader: 6, others: 2, raised: true, cut: false }],
    [100, 4, 50, { total: 40, leader: 13, others: 9, raised: false, cut: true }],
  ])("splits %i between %i processes (at most %s)", (wanted, processes, allowed, expected) => {
    expect(shareConnections(wanted, processes, allowed)).toEqual(expected);
  });

  it("never loses a connection, and the leader always has enough", () => {
    for (const processes of [1, 2, 3, 4, 8, 16])
      for (const wanted of [2, 10, 13, 22, 40, 100]) {
        const share = shareConnections(wanted, processes, 200);
        expect(share.leader + (processes - 1) * share.others).toBe(share.total);
        expect(shareOf(share, 1)).toBe(share.leader);
        if (processes === 1) continue;
        expect(share.leader).toBeGreaterThanOrEqual(LEADER_MIN);
        expect(share.others).toBeGreaterThanOrEqual(2);
        expect(shareOf(share, 2)).toBe(share.others);
      }
  });

  it("keeps the leader's connection for locks out of its pool", () => {
    expect([poolSize(10, true), poolSize(10, false), poolSize(1, true)]).toEqual([9, 10, 1]);
  });
});
