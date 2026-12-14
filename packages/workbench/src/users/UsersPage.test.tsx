import { cleanup, render, screen } from "@testing-library/react";
import { useMemo } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { createAreaList } from "../areas.js";
import { createTexts } from "../texts/texts.js";
import { demoUsersHandler } from "./demo.js";
import { UserDetail, useUsers } from "./UsersPage.js";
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

function Detail({ absence }: { absence: boolean }) {
  const users = useUsers(useMemo(() => api(absence), [absence]));
  return (
    <UserDetail
      texts={createTexts("en")}
      users={users}
      id="demo-mo"
      areas={createAreaList()}
      me="demo-lea"
      viewerManagesAll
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
