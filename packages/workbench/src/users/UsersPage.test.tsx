import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useMemo } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { createAreaList } from "../areas.js";
import { createTexts } from "../texts/texts.js";
import { demoUsersHandler } from "./demo.js";
import { demoAiAssistants } from "../ai-assistants/demo.js";
import {
  ServiceAccountDetail,
  UserDetail,
  UserList,
  assistantEntry,
  isSystemEntry,
  useUsers,
} from "./UsersPage.js";
import { usersApi } from "./users.js";

afterEach(cleanup);

/** The made-up users; `absence: false` answers as a server without `absences` does. */
function api(absence: boolean) {
  const handler = demoUsersHandler({ now: () => Date.parse("2026-12-12T10:00:00Z") });
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const response =
      (await handler(new Request(new URL(String(input), "http://demo.invalid"), init))) ??
      new Response(null, { status: 404 });
    if (absence || !String(input).endsWith("/accounts")) return response;
    const body = (await response.json()) as { accounts: Record<string, unknown>[] };
    return Response.json({ accounts: body.accounts.map(({ absence: _, ...u }) => u) });
  }) as typeof fetch;
  return usersApi({ fetcher });
}

function Detail({
  absence,
  id = "demo-mo",
  signInAs,
}: {
  absence: boolean;
  id?: string;
  signInAs?: string;
}) {
  const users = useUsers(useMemo(() => api(absence), [absence]));
  return (
    <UserDetail
      texts={createTexts("en")}
      users={users}
      id={id}
      areas={createAreaList()}
      me="demo-lea"
      viewerManagesAll
      {...(signInAs ? { signInAs } : {})}
    />
  );
}

describe("user page (#174)", () => {
  it("shows the absence where the server serves it", async () => {
    render(<Detail absence />);
    expect(await screen.findAllByRole("button", { name: "Absence" })).toHaveLength(2);
  });

  it("leaves the absence out where the server has none (CustosHome)", async () => {
    render(<Detail absence={false} />);
    expect(await screen.findAllByRole("button", { name: "Sign-in and security" })).toHaveLength(2);
    expect(screen.queryByText("Absence")).toBeNull();
  });
});

/** The made-up users with the made-up AI assistants of `/api/assistants` (#318). */
function withAssistants() {
  const handler = demoUsersHandler({ now: () => Date.parse("2026-12-12T10:00:00Z") });
  let assistants = demoAiAssistants(Date.parse("2026-12-12T10:00:00Z"));
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://demo.invalid");
    if (url.pathname === "/api/assistants") return Response.json(assistants);
    if (url.pathname.startsWith("/api/assistants/") && init?.method === "DELETE") {
      const id = decodeURIComponent(url.pathname.slice("/api/assistants/".length));
      assistants = { ...assistants, assistants: assistants.assistants.filter((a) => a.id !== id) };
      return new Response(null, { status: 204 });
    }
    return (await handler(new Request(url, init))) ?? new Response(null, { status: 404 });
  }) as typeof fetch;
  return usersApi({ fetcher });
}

function AssistantView({ entry }: { entry?: string }) {
  const users = useUsers(useMemo(() => withAssistants(), []));
  const texts = createTexts("en");
  return (
    <>
      <UserList
        texts={texts}
        users={users}
        hrefOf={(e) => `#${e}`}
        {...(entry ? { current: entry } : {})}
      />
      {entry && isSystemEntry(entry) && (
        <ServiceAccountDetail
          texts={texts}
          users={users}
          entry={entry}
          hrefOf={(e) => `#${e}`}
          rightsHref="#rights"
        />
      )}
    </>
  );
}

describe("AI assistants as accounts (#318)", () => {
  it("lists every AI assistant as an account of the type AI assistant", async () => {
    render(<AssistantView />);
    const group = await screen.findByRole("button", { name: /AI assistants \(2\)/u });
    expect(screen.getByText("1 may also change")).toBeTruthy();
    fireEvent.click(group);
    expect(screen.getByRole("link", { name: /Claude Code/u }).getAttribute("href")).toBe(
      `#${assistantEntry("demo-claude-code-lea")}`,
    );
    expect(screen.getAllByText("AI assistant")).toHaveLength(2);
    expect(screen.getByText(/for Ada Demo/u)).toBeTruthy();
  });

  it("shows one like a person, with its person, its rights and Disconnect", async () => {
    const entry = assistantEntry("demo-claude-ada");
    expect(isSystemEntry(entry)).toBe(true);
    render(<AssistantView entry={entry} />);
    expect(await screen.findByRole("heading", { name: "Claude" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ada Demo" }).getAttribute("href")).toBe("#demo-ada");
    expect(screen.getByRole("link", { name: "Edit its rights" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Disconnect" })[0]!);
    expect(await screen.findByText("This AI assistant is no longer connected.")).toBeTruthy();
  });

  it("offers to sign in as a person, as a real form, never as an admin (#347)", async () => {
    render(<Detail absence id="demo-sam" signInAs="/signin/as" />);
    const access = await screen.findAllByRole("button", { name: "Access" });
    fireEvent.click(access[access.length - 1]!);
    const button = await screen.findByRole("button", { name: "Sign in as Sam Muster" });
    const form = button.closest("form")!;
    expect(form.getAttribute("method")).toBe("post");
    expect(form.getAttribute("action")).toBe("/signin/as");
    expect((form.querySelector('input[name="account"]') as HTMLInputElement).value).toBe(
      "demo-sam",
    );
    cleanup();
    render(<Detail absence id="demo-mo" signInAs="/signin/as" />);
    const again = await screen.findAllByRole("button", { name: "Access" });
    fireEvent.click(again[again.length - 1]!);
    expect(await screen.findByRole("button", { name: "Lock sign-in" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Sign in as/u })).toBeNull();
  });
});
