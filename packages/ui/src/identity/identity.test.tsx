import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signInFetch } from "../status/sign-in.js";
import { ConfirmIdentity, ConfirmLink, IDENTITY_TEXTS_DE } from "./ConfirmIdentity.js";
import { confirmingFetch } from "./identity.js";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

/** A server with one session: what it was asked to change, and whether the sign-in is recent. */
function server() {
  const s = {
    signedIn: true,
    fresh: false,
    account: "ada",
    ways: {} as Record<string, unknown>,
    changed: [] as string[],
    asked: 0,
    html: false,
  };
  const answer = async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const path = String(input);
    const post = init.method === "POST";
    if (path === "/signin/fresh") {
      if (s.html) return new Response("<html>", { headers: { "content-type": "text/html" } });
      if (!s.signedIn) return json({ error: "signed-out" }, 401);
      if (!post)
        return json({
          fresh: s.fresh,
          account: s.account,
          user: "ada@example.org",
          password: true,
          code: false,
          click: false,
          passkey: false,
          provider: null,
          ...s.ways,
        });
      if ((JSON.parse(String(init.body)) as { password: string }).password !== "right")
        return json({ error: "refused", message: "Das Passwort stimmt nicht." }, 401);
      s.fresh = true;
      return json({ fresh: true });
    }
    s.asked++;
    // The guard of the Workbench says it in a word, the routes of the server with the header.
    if (!s.signedIn && init.method === "PUT") return json({ error: "not-signed-in" }, 401);
    if (!s.signedIn) return json({ error: "x" }, 401, { "X-Sign-In": "/signin" });
    if (init.method === "PUT") {
      if (!s.fresh) return json({ code: "not-fresh" }, 403);
      s.changed.push(String(init.body));
    }
    return json({ ok: true });
  };
  return Object.assign(s, { answer });
}

describe("signing in again without leaving the page (#866)", () => {
  let s: ReturnType<typeof server>;
  const api = confirmingFetch();
  const put = (body: string) => api("/api/rights", { method: "PUT", body });
  beforeEach(() => {
    s = server();
    vi.stubGlobal("fetch", vi.fn(s.answer));
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const mount = (onOtherAccount = vi.fn()) => {
    render(<ConfirmIdentity texts={IDENTITY_TEXTS_DE} onOtherAccount={onOtherAccount} />);
    return onOtherAccount;
  };
  const confirm = (password: string) => {
    fireEvent.change(screen.getByLabelText("Passwort"), { target: { value: password } });
    fireEvent.click(screen.getByRole("button", { name: "Bestätigen" }));
  };

  it("sends the refused changes again once the person confirmed, in one window", async () => {
    mount();
    const both = Promise.all([put("a"), put("b")]);
    await screen.findByRole("dialog");
    expect(document.activeElement).toBe(screen.getByLabelText("Passwort"));
    expect(s.changed).toEqual([]);
    confirm("wrong");
    await screen.findByText("Das Passwort stimmt nicht.");
    confirm("right");
    expect((await both).map((r) => r.status)).toEqual([200, 200]);
    expect(s.changed).toEqual(["a", "b"]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("hands on the refusal when the person calls it off, and asks again the next time", async () => {
    mount();
    const first = put("a");
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    const answer = await first;
    expect(answer.status).toBe(403);
    expect(await answer.json()).toEqual({ code: "not-fresh" });
    void put("b");
    await screen.findByRole("dialog");
  });

  it("changes nothing without a window or with an older server", async () => {
    expect((await put("a")).status).toBe(403);
    s.html = true;
    mount();
    expect((await put("a")).status).toBe(403);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("leaves other refusals alone", async () => {
    mount();
    vi.mocked(fetch).mockResolvedValueOnce(json({ code: "forbidden" }, 403));
    expect((await api("/api/x")).status).toBe(403);
    vi.mocked(fetch).mockResolvedValueOnce(json({ error: "wrong" }, 401));
    expect((await api("/api/x")).status).toBe(401);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens the sign-in page in a small window when the sign-in has run out, and goes on", async () => {
    mount();
    await act(async () => {});
    s.signedIn = false;
    const close = vi.fn();
    const open = vi.fn(() => ({ close }) as unknown as Window);
    vi.stubGlobal("open", open);
    const change = put("a");
    await screen.findByText("Deine Anmeldung ist abgelaufen");
    fireEvent.click(screen.getByRole("button", { name: "Anmelden" }));
    expect(open).toHaveBeenCalledWith(
      "/signin?next=%2Fsignin%2Ffresh%2Fdone",
      "_blank",
      expect.stringContaining("popup"),
    );
    s.signedIn = true;
    s.fresh = true;
    fireEvent.focus(window);
    expect((await change).status).toBe(200);
    expect(s.changed).toEqual(["a"]);
    expect(close).toHaveBeenCalled();
  });

  it("sends nothing again when somebody else signed in", async () => {
    const other = mount();
    await act(async () => {});
    s.signedIn = false;
    vi.stubGlobal("open", () => ({ close: vi.fn() }));
    const change = put("a");
    fireEvent.click(await screen.findByRole("button", { name: "Anmelden" }));
    Object.assign(s, { signedIn: true, fresh: true, account: "ben" });
    fireEvent.focus(window);
    expect((await change).status).toBe(401);
    expect(s.changed).toEqual([]);
    expect(other).toHaveBeenCalledTimes(1);
  });

  it("keeps quiet in the background after 'Not now', but asks again for a change", async () => {
    mount();
    await act(async () => {});
    s.signedIn = false;
    const go = vi.fn();
    const both = signInFetch(undefined, { go, here: () => "/x" });
    const first = both("/api/list");
    fireEvent.click(await screen.findByRole("button", { name: "Jetzt nicht" }));
    expect((await first).status).toBe(401);
    expect((await api("/api/list")).status).toBe(401);
    expect((await both("/api/list")).status).toBe(401);
    expect(screen.queryByRole("dialog")).toBeNull();
    // The page stays: what was typed is still there.
    expect(go).not.toHaveBeenCalled();
    void both("/api/rights", { method: "PUT", body: "a" });
    await screen.findByRole("dialog");
  });

  it("opens from the link of a page, and takes the hint away afterwards", async () => {
    mount();
    const confirmed = vi.fn();
    render(
      <ConfirmLink href="/signin/fresh?next=%2Fx" onConfirmed={confirmed}>
        Neu anmelden
      </ConfirmLink>,
    );
    fireEvent.click(screen.getByText("Neu anmelden"));
    await screen.findByRole("dialog");
    confirm("right");
    await waitFor(() => expect(confirmed).toHaveBeenCalledTimes(1));
  });
});
