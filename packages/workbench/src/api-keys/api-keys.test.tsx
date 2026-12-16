import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { ApiKeyList, ApiKeyPage } from "./ApiKeysArea.js";
import { filterKeys, levelOf, useApiKeys } from "./apiKeys.js";
import { demoAllApiKeys } from "./demo.js";

afterEach(cleanup);

/** A made-up server: all keys for an admin, revoking refused once for a fresh sign-in when asked. */
function server(options: { fresh?: boolean } = {}) {
  let all = demoAllApiKeys();
  let fresh = options.fresh ?? false;
  const urls: string[] = [];
  const fetcher = (async (url: string, init?: RequestInit) => {
    urls.push(`${init?.method ?? "GET"} ${url}`);
    if (url === "/api/keys?all=1") return Response.json(all);
    if (url === "/api/keys/options")
      return Response.json({
        max: 10,
        levels: [
          { level: "read", title: "Lesen", help: "" },
          { level: "write", title: "Lesen und Schreiben", help: "" },
          { level: "tool", title: "Ein Werkzeug", help: "" },
        ],
        tools: [{ name: "weather.forecast", title: "Wettervorhersage", writes: false }],
      });
    if (init?.method === "DELETE") {
      if (fresh) {
        fresh = false;
        return Response.json({ code: "not-fresh" }, { status: 403 });
      }
      const id = decodeURIComponent(url.slice("/api/keys/".length));
      all = { ...all, keys: all.keys.filter((k) => k.id !== id) };
      return new Response(null, { status: 204 });
    }
    return new Response(null, { status: 404 });
  }) as typeof fetch;
  return { fetcher, urls };
}

const now = () => Date.parse("2026-12-12T09:00:00Z");

describe("API keys for admins (#319)", () => {
  it("lists every key with its owner and what it may do, newest use first", async () => {
    const { fetcher, urls } = server();
    const { result } = renderHook(() => useApiKeys({ fetcher }));
    await waitFor(() => expect(result.current.keys).toHaveLength(3));
    expect(urls).toContain("GET /api/keys?all=1");
    const texts = createTexts("de");
    render(
      <ApiKeyList view={result.current} texts={texts} hrefOf={(e) => `/k/${e ?? ""}`} now={now} />,
    );
    const titles = screen.getAllByRole("link").map((a) => a.textContent ?? "");
    expect(titles[0]).toContain("Dashboard");
    expect(screen.getByText("demo-ben · Ein Werkzeug: Wettervorhersage")).toBeTruthy();
    expect(screen.getByText("Abgelaufen")).toBeTruthy();
    expect(
      filterKeys(result.current.keys!, result.current.owners, "anna").map((k) => k.id),
    ).toEqual(["key-dashboard"]);
    expect(levelOf(result.current.keys![2]!, null)).toBe("write + passwords");
  });

  it("revokes a key after asking once more, and asks for a fresh sign-in when needed", async () => {
    const { fetcher, urls } = server({ fresh: true });
    const { result, rerender } = renderHook(() => useApiKeys({ fetcher }));
    await waitFor(() => expect(result.current.keys).toHaveLength(3));
    const texts = createTexts("de");
    const page = () => (
      <ApiKeyPage
        view={result.current}
        texts={texts}
        entry="key-scanner"
        here="/k/key-scanner"
        now={now}
      />
    );
    const { rerender: again } = render(page());
    expect(screen.getByText("demo-ben")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Widerrufen" }));
    fireEvent.click(screen.getByRole("button", { name: "„Office scanner“ jetzt widerrufen" }));
    await waitFor(() => expect(result.current.said).toBe("fresh"));
    rerender();
    again(page());
    expect(screen.getByRole("link", { name: "Neu anmelden" }).getAttribute("href")).toBe(
      "/signin/fresh?next=%2Fk%2Fkey-scanner",
    );
    fireEvent.click(screen.getByRole("button", { name: "Widerrufen" }));
    fireEvent.click(screen.getByRole("button", { name: "„Office scanner“ jetzt widerrufen" }));
    await waitFor(() => expect(result.current.keys).toHaveLength(2));
    expect(urls.filter((u) => u.startsWith("DELETE"))).toEqual([
      "DELETE /api/keys/key-scanner",
      "DELETE /api/keys/key-scanner",
    ]);
    again(page());
    expect(screen.getByText("Der Schlüssel ist widerrufen.")).toBeTruthy();
  });
});
