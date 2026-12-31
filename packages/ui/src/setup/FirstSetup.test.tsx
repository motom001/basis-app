import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FirstSetup, SETUP_TEXTS_DE as DE, SETUP_TEXTS_EN as EN } from "../index.js";

const PASSWORD = "a made-up password 42";
const button = (name: string) => screen.getByRole("button", { name });
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const answer = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

describe("FirstSetup (#665)", () => {
  let open = true;
  const post = vi.fn<(body: unknown) => Promise<Response>>();
  const go = vi.fn();
  const done = vi.fn(() => Promise.resolve());

  beforeEach(() => {
    open = true;
    sessionStorage.clear();
    vi.stubGlobal("fetch", (_: string, init?: RequestInit) =>
      init?.method === "POST"
        ? post(JSON.parse(String(init.body)))
        : answer({ open, minLength: 10 }),
    );
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  const show = () =>
    render(
      <FirstSetup brand="Pantry" storageKey="pantry:setup" language="en" go={go} onDone={done} />,
    );
  const toSummary = (words = EN) => {
    fireEvent.click(button(EN.next));
    type(words.name, "Ada");
    type(words.email, "ada@example.org");
    type(words.password, PASSWORD);
    type(words.repeat, PASSWORD);
    fireEvent.click(button(words.next));
  };

  it("leads from the language over the account to the app, in the chosen language", async () => {
    post.mockImplementation(() => answer({ ok: true }, 201));
    show();
    expect(screen.getByText(EN.first)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Deutsch"));
    toSummary(DE);
    await screen.findByRole("heading", { name: DE.summary });
    expect(post).not.toHaveBeenCalled();
    fireEvent.click(button(DE.setUp));
    await screen.findByRole("heading", { name: DE.firstDone });
    expect(post).toHaveBeenCalledWith({
      name: "Ada",
      email: "ada@example.org",
      password: PASSWORD,
      locale: "de",
    });
    expect(done).toHaveBeenCalledWith("de");
    fireEvent.click(button(DE.firstOpen));
    await waitFor(() => expect(go).toHaveBeenCalledWith("/"));
    expect(sessionStorage.length).toBe(0);
  });

  it("says why the server refuses, leads back to the account and never keeps the password", async () => {
    post.mockImplementation(() => answer({ error: "common" }, 422));
    show();
    toSummary();
    fireEvent.click(await screen.findByRole("button", { name: EN.setUp }));
    expect(await screen.findByText(EN.firstProblem.common)).toBeTruthy();
    expect(sessionStorage.getItem("pantry:setup")).not.toContain(PASSWORD);
    fireEvent.click(button(EN.change));
    expect(screen.getByLabelText<HTMLInputElement>(EN.name).value).toBe("Ada");
  });

  it("says when somebody else was faster, also on a page opened too late", async () => {
    post.mockImplementation(() => answer({ error: "done" }, 409));
    show();
    toSummary();
    fireEvent.click(await screen.findByRole("button", { name: EN.setUp }));
    fireEvent.click(await screen.findByRole("button", { name: EN.firstSignIn }));
    await waitFor(() => expect(go).toHaveBeenCalledWith("/signin"));
    cleanup();
    open = false;
    show();
    expect(await screen.findByRole("heading", { name: EN.firstClosed })).toBeTruthy();
  });
});
