import { describe, expect, it, vi } from "vitest";
import { Reachability, watchedFetch } from "./reachability.js";
import { signInFetch, signInTarget, signInUrl } from "./sign-in.js";

const signedOut = () =>
  new Response(JSON.stringify({ error: "Please sign in.", code: "sign-in" }), {
    status: 401,
    headers: { "content-type": "application/json", "X-Sign-In": "/signin" },
  });

describe("signed out while a page is open (#183)", () => {
  it("reads only the server's marker, and only paths on this site", () => {
    expect(signInTarget(signedOut())).toBe("/signin");
    expect(signInTarget(new Response(null, { status: 401 }))).toBeNull();
    expect(
      signInTarget(new Response(null, { status: 403, headers: { "X-Sign-In": "/signin" } })),
    ).toBeNull();
    expect(
      signInTarget(new Response(null, { status: 401, headers: { "X-Sign-In": "//evil.example" } })),
    ).toBeNull();
    expect(
      signInTarget(
        new Response(null, { status: 401, headers: { "X-Sign-In": "https://evil.example" } }),
      ),
    ).toBeNull();
  });

  it("goes to the sign-in page once, with the current address as next", async () => {
    const go = vi.fn();
    const onSignedOut = vi.fn();
    const api = signInFetch(async () => signedOut(), {
      here: () => "/workbench/accounts?q=lea#detail",
      go,
      onSignedOut,
    });
    const [a, b] = await Promise.all([api("/api/accounts"), api("/api/log")]);
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(go).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledWith("/signin?next=%2Fworkbench%2Faccounts%3Fq%3Dlea%23detail");
    expect(onSignedOut).toHaveBeenCalledOnce();
  });

  it("takes the sign-in path of pages mounted under a path", async () => {
    const go = vi.fn();
    const api = signInFetch(async () => signedOut(), {
      here: () => "/app",
      go,
      signInPath: "/auth/signin",
    });
    await api("/api/x");
    expect(go).toHaveBeenCalledWith("/auth/signin?next=%2Fapp");
  });

  it("never loops on the sign-in page and lets other answers through", async () => {
    expect(signInUrl("/signin", "/signin?next=%2F")).toBeNull();
    const go = vi.fn();
    const ok = signInFetch(async () => new Response("{}", { status: 200 }), {
      here: () => "/",
      go,
    });
    expect((await ok("/api/x")).status).toBe(200);
    const wrong = signInFetch(async () => new Response(null, { status: 401 }), {
      here: () => "/",
      go,
    });
    expect((await wrong("/api/passkeys/second-step")).status).toBe(401);
    expect(go).not.toHaveBeenCalled();
  });

  it("leaves outages to the connection bar", async () => {
    const go = vi.fn();
    const r = new Reachability({
      status: async () => null,
      now: () => 0,
      later: () => 0,
      cancel: () => {},
    });
    const api = signInFetch(
      watchedFetch(r, async () => {
        throw new TypeError("Failed to fetch");
      }),
      { here: () => "/", go },
    );
    await expect(api("/api/accounts")).rejects.toThrow("Failed to fetch");
    expect(r.state.stage).toBe("down");
    expect(go).not.toHaveBeenCalled();
  });
});
