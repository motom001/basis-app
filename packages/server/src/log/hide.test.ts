import { describe, expect, it } from "vitest";
import { HIDDEN, hideSecrets, hideSecretsInText, looksLikeKey } from "./hide.js";

/** Made-up keys of 32 hex digits, built here so that none looks like a real one to a scanner. */
const key = (n: number) => `0${n}`.repeat(16);

describe("hideSecrets", () => {
  it("hides the network keys of Z-Wave however deep they are, and keeps the rest", () => {
    const state = {
      inclusion: false,
      networkKeys: { S0: key(1), S2: { Authenticated: [key(2)] } },
      a: [{ b: { c: [{ expandedNetworkKeys: [key(3)], homeId: "demo" }] } }],
    };
    expect(hideSecrets(state)).toEqual({
      inclusion: false,
      networkKeys: { S0: HIDDEN, S2: { Authenticated: [HIDDEN] } },
      a: [{ b: { c: [{ expandedNetworkKeys: [HIDDEN], homeId: "demo" }] } }],
    });
    let deep: unknown = { networkKey: key(4) };
    for (let i = 0; i < 200; i++) deep = { deep };
    expect(JSON.stringify(hideSecrets(deep))).not.toContain(key(4));
  });

  it("hides by name, by pair and bytes of a key", () => {
    expect(
      hideSecrets({
        password: "a b",
        psk: "x",
        clientSecret: "y",
        network_key: [1, 2],
        s2_legacy_key: key(1),
        settings: [{ name: "Wi-Fi password", value: "z" }],
      }),
    ).toEqual({
      password: HIDDEN,
      psk: HIDDEN,
      clientSecret: HIDDEN,
      network_key: [HIDDEN, HIDDEN],
      s2_legacy_key: HIDDEN,
      settings: [{ name: "Wi-Fi password", value: HIDDEN }],
    });
  });

  it("leaves names of fields, words and what only says whether there is a secret", () => {
    const fine = {
      key: "color",
      translation_key: "battery_low",
      tokens: ["temperature", { id: "homey:device:1/onoff" }],
      password: true,
      hasPassword: "yes",
      passwordSet: "not set",
      publicKey: key(1),
      session: 3,
      maxTokens: 4096,
      keyId: "3f0c1a52-1111-4222-8333-444455556666",
      token: "",
    };
    expect(hideSecrets(fine)).toEqual(fine);
  });
});

describe("hideSecretsInText", () => {
  it("hides in name: value lines, and everything indented below such a name", () => {
    expect(
      hideSecretsInText(
        [
          "GET /api/manager/zwave/state:",
          "zw_state: ",
          "  inclusion: no",
          "  networkKeys: ",
          `    S0: ${key(1)}`,
          "    more: ",
          `      - ${key(2)}`,
          `  expandedNetworkKeys: ${key(3)}, ${key(4)}`,
          "  homeId: demo",
          "- name: Guests",
          "  password: two words",
          "  enabled: yes",
          "keys:",
          `- ${key(5)}`,
          "- color",
        ].join("\n"),
      ),
    ).toBe(
      [
        "GET /api/manager/zwave/state:",
        "zw_state: ",
        "  inclusion: no",
        "  networkKeys: ",
        `    S0: ${HIDDEN}`,
        "    more: ",
        `      - ${HIDDEN}`,
        `  expandedNetworkKeys: ${HIDDEN}`,
        "  homeId: demo",
        "- name: Guests",
        `  password: ${HIDDEN}`,
        "  enabled: yes",
        "keys:",
        `- ${HIDDEN}`,
        "- color",
      ].join("\n"),
    );
  });

  it("hides in JSON: whole, after a line of text, and cut", () => {
    const json = JSON.stringify({ a: { networkKeys: { S0: key(1) } }, b: 2 });
    expect(JSON.parse(hideSecretsInText(json))).toEqual({
      a: { networkKeys: { S0: HIDDEN } },
      b: 2,
    });
    expect(hideSecretsInText(`Answer:\n${json}`)).toBe(
      `Answer:\n{"a":{"networkKeys":"${HIDDEN}"},"b":2}`,
    );
    expect(hideSecretsInText(`x ${json.slice(0, 45)}`)).not.toContain("0101");
    expect(hideSecretsInText('x {"keys":["color"],"password":"a\\"b","n":1}')).toBe(
      `x {"keys":["color"],"password":"${HIDDEN}","n":1}`,
    );
  });

  it("hides in assignments, addresses, headers, private keys and one-line lists", () => {
    const pem = (x: string) => `-----${x} PRIVATE KEY-----`;
    expect(hideSecretsInText("DB_PASSWORD=made-up")).toBe(`DB_PASSWORD=${HIDDEN}`);
    expect(hideSecretsInText("rtsp://cam:made-up@192.0.2.1/x?password=a&n=1")).toBe(
      `rtsp://cam:${HIDDEN}@192.0.2.1/x?password=${HIDDEN}&n=1`,
    );
    expect(hideSecretsInText("sent Bearer made-up-made-up-made-up")).toBe(`sent Bearer ${HIDDEN}`);
    expect(hideSecretsInText(`a\n${pem("BEGIN")}\nabc\n${pem("END")}\nb`)).toBe(`a\n${HIDDEN}\nb`);
    expect(hideSecretsInText("- Guests, password: made-up, 5 GHz")).toBe(
      `- Guests, password: ${HIDDEN}, 5 GHz`,
    );
  });

  it("leaves every other answer exactly as it is", () => {
    for (const fine of [
      '{ "a":1,\n "key": "color" }',
      "- light: Kitchen (homey:d-lamp), on, level 40 %\n",
      "Weather is above (Weather) [homey:x] args: value (number); tokens: temperature, wind",
      "password: (hidden)\npassword: <hidden>\npassword: !secret wifi\npassword: ${wifi_code}",
      "password: ${wifi_code} # from above",
      "http://192.0.2.21/cgi?user=admin&password=***#header=***",
      '- password: {"text":{}}, now "(hidden)"',
      "wifi_password: yes\npin: GPIO4\nport: 443",
      "  password: form.password.value,\n  token: getToken(),",
      "rtsp://<user>:<password>@192.0.2.1:554/x",
      "The address does not accept the user name or password (401). Check it: Settings.",
      "Names in secrets.yaml: wifi_password, wifi_ssid",
      "at 10:15: door open\nhttps://example.org:8080/a?page=2",
    ])
      expect(hideSecretsInText(fine)).toBe(fine);
  });

  it("is safe to run twice, and quick on a long answer", () => {
    const once = hideSecretsInText(`networkKeys:\n  S0: ${key(1)}\n{"psk":"x"}`);
    expect(hideSecretsInText(once)).toBe(once);
    const long = 50_000;
    const started = Date.now();
    for (const slow of [
      `password: ${"\t".repeat(long)}x`,
      `password: x${"\t#".repeat(long)}`,
      `- ${"\t".repeat(long)}x`,
      `networkKeys:\n  -${"\t".repeat(long)}x`,
      `password: $${".$".repeat(long)}`,
      `${"a=".repeat(long)}${"://".repeat(long)}${"Bearer ".repeat(long)}`,
      `x ${'"keys":['.repeat(2000)}`,
    ])
      hideSecretsInText(slow);
    hideSecretsInText(`${"a ".repeat(100_000)}\n${"k: v, ".repeat(20_000)}\n${"(".repeat(50_000)}`);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("knows a real key from an id and a word", () => {
    expect(looksLikeKey(key(1))).toBe(true);
    expect(looksLikeKey("01 ".repeat(16))).toBe(true);
    expect(looksLikeKey("3f0c1a52-1111-4222-8333-444455556666")).toBe(false);
    expect(looksLikeKey("network_settings_of_the_stick")).toBe(false);
  });
});
