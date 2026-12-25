import { applyExceptions, findPersonalData, masked, validIban } from "./personal-data.mjs";

/** Put together here, so that this file holds no finding itself. */
const join = (...parts) => parts.join("");
const kinds = (text) => findPersonalData(text).map((f) => f.kind);

describe("personal data", () => {
  it("finds phone numbers in the usual notations", () => {
    for (const number of [
      join("+49 351 ", "4867205"),
      join("+49 (0)351 ", "4867205"),
      join("0351 / ", "48 67 205"),
      join("0049351", "4867205"),
      join("+4366", "48672059"),
    ])
      expect(kinds(`Call ${number}.`), number).toEqual(["phone number"]);
  });

  it("lets numbers pass that belong to nobody", () => {
    for (const text of [
      "+49 351 1234567",
      "030 23125 042",
      "+49 171 39200 17",
      "0176 040690 55",
      "+1 212 555 0123",
      "+49 351 0000000",
    ])
      expect(kinds(text), text).toEqual([]);
  });

  it("takes dates, versions, addresses and ids for what they are", () => {
    for (const text of [
      "2026-12-25 16:00",
      "192.168.178.20",
      "v1.20.300-next.202612251114",
      "0123-456",
      "id 7f3a0351-4867-2059-aaaa-0351486720ff",
      "+120 -45 +300",
      "migrations 094/097/098",
      "migrations 094/098/101/120",
    ])
      expect(kinds(text), text).toEqual([]);
  });

  it("finds IBANs with right check digits, but not the examples of the banks", () => {
    const iban = join("DE", "61", "5001 0517 ", "0648 ", "4898 91");
    expect(validIban("DE89370400440532013000")).toBe(true);
    expect(validIban("DE88370400440532013000")).toBe(false);
    expect(kinds("DE89 3704 0044 0532 0130 00")).toEqual([]);
    expect(kinds("DE88 3704 0044 0532 0130 00")).toEqual([]);
    const right = [...Array(97).keys()]
      .map((n) => iban.replace("61", String(n + 2).padStart(2, "0")))
      .find((i) => validIban(i.replaceAll(" ", "")));
    expect(kinds(`To ${right}`)).toContain("IBAN");
  });

  it("does not take the user and password of a URL for an e-mail address", () => {
    expect(kinds(join("https://user:pw", "@", "caldav.icloud.com/"))).toEqual([]);
    expect(kinds(join("https://x-access-token:$APP_TOKEN", "@", "github.com/a/b"))).toEqual([]);
    expect(kinds(join("see https://posteo.de/ or jo.doe", "@", "posteo.de"))).toEqual([
      "e-mail address",
    ]);
  });

  it("finds e-mail addresses, but not reserved domains, machines or code", () => {
    expect(kinds(join("jo.doe", "@", "posteo.de"))).toEqual(["e-mail address"]);
    for (const text of [
      "anna@example.org",
      "anna@mail.example.com",
      "a@deleted.invalid",
      "noreply@github.com",
      "git@github.com:motom001/basis-app.git",
      "1+x@users.noreply.github.com",
      "door@garage.status",
      "@basis-app/ui",
    ])
      expect(kinds(text), text).toEqual([]);
  });

  it("finds a street with postcode and town, also over two lines", () => {
    const street = join("Lindenstraße", " 14");
    expect(kinds(`${street}, 01097 Dresden`)).toEqual(["postal address"]);
    expect(kinds(`x\n${street}\n01097 Dresden`)).toEqual(["postal address"]);
    expect(kinds(`${street}`)).toEqual([]);
    expect(kinds("Musterstraße 1, 12345 Musterstadt")).toEqual([]);
  });

  it("names the line and never the whole finding", () => {
    const [found] = findPersonalData(`a\nb\n${join("jo.doe", "@", "posteo.de")}`);
    expect(found.line).toBe(3);
    expect(masked(found.text)).toBe("jo.…de");
  });

  it("stays fast on long lines", () => {
    const start = performance.now();
    for (const piece of ["0351 ", "+49 ", "a.", "DE89 ", "Aa-", "x@a.", "Aweg 1 "])
      findPersonalData(piece.repeat(100_000));
    expect(performance.now() - start).toBeLessThan(5000);
  });
});

describe("exceptions", () => {
  const finding = { kind: "phone number", text: "1", file: "a.ts", line: 1 };

  it("apply by text or by file and kind, and need a reason", () => {
    const by = (e) => applyExceptions([finding], [e]);
    expect(by({ text: "1", reason: "made up" }).open).toEqual([]);
    expect(by({ text: "1", file: "b.ts", reason: "made up" }).open).toHaveLength(1);
    expect(by({ file: "a.ts", kind: "phone number", reason: "made up" }).open).toEqual([]);
    expect(by({ file: "a.ts", kind: "IBAN", reason: "made up" }).open).toHaveLength(1);
    for (const e of [{ text: "1" }, { file: "a.ts", reason: "all" }]) {
      expect(by(e).broken).toEqual([e]);
      expect(by(e).open).toHaveLength(1);
    }
  });

  it("are named when nobody needs them any more", () => {
    const old = { text: "2", reason: "made up" };
    expect(applyExceptions([finding], [old]).unused).toEqual([old]);
  });
});
