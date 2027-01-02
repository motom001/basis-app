import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTexts } from "../texts/texts.js";
import { useConnections } from "./ConnectionsPage.js";
import { ConnectionWizard, type ConnectionWizardProps } from "./ConnectionWizard.js";
import { DEMO_PLAN, demoPackagesFetcher } from "./demo.js";
import { usePackages } from "./PackagesPage.js";
import type { ConnectionCheck, PackageSettings } from "./packages.js";
import { judgeTest } from "./test-verdict.js";

afterEach(cleanup);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** The demo server with the wallbox; a test fails with 401 until a password was saved. */
function server(check?: () => ConnectionCheck) {
  const calls: string[] = [];
  const demo = demoPackagesFetcher(calls);
  let signedIn = false;
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    const body = String(init?.body ?? "");
    if (init?.method === "PUT" && body.includes('"password":"secret"')) signedIn = true;
    if (url.endsWith("/plan")) {
      calls.push("POST plan");
      return json({ ...DEMO_PLAN, items: [{ ...DEMO_PLAN.items[0], id: "wallbox" }] });
    }
    if (url.endsWith("/run")) {
      calls.push("POST run");
      return json({ packages: [{ id: "wallbox", name: "Demo wallbox", ok: true }] });
    }
    if (url.endsWith("/check")) {
      calls.push("POST check");
      const net = (status: number) => [{ method: "GET", host: "192.0.2.7", status, count: 1 }];
      return json(
        check?.() ??
          (signedIn
            ? { ok: true, ms: 84, tool: "status", net: net(200) }
            : { ok: false, ms: 20, tool: "status", error: "HTTP 401", net: net(401) }),
      );
    }
    return demo(input, init);
  };
  return { calls, fetcher };
}

function Wizard({ fetcher, ...props }: { fetcher: typeof fetch } & Partial<ConnectionWizardProps>) {
  const view = usePackages({ fetcher });
  const connections = useConnections(view);
  return (
    <ConnectionWizard
      view={view}
      connections={connections}
      texts={createTexts("en")}
      package={{ id: "wallbox", name: "Demo wallbox", installed: true }}
      values={{ address: "http://192.0.2.7" }}
      found="192.0.2.7"
      onClose={() => undefined}
      onOpen={() => undefined}
      {...props}
    />
  );
}

const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const press = async (name: string) => {
  await waitFor(() => expect(button(name).disabled).toBe(false));
  fireEvent.click(button(name));
};
const INSTANCE = "/item/wallbox/instances/demo_wallbox_192_0_2_7";

describe("ConnectionWizard", () => {
  it("installs, sets up, tests and shows the connection", async () => {
    const { calls, fetcher } = server();
    const onChange = vi.fn();
    const onOpen = vi.fn();
    render(
      <Wizard
        fetcher={fetcher}
        package={{ id: "wallbox", name: "Demo wallbox", installed: false }}
        onChange={onChange}
        onOpen={onOpen}
      />,
    );
    const steps = screen.getByRole("list", { name: "Step 1 of 3: Install package" });
    expect(
      within(steps)
        .getAllByRole("listitem")
        .map((l) => l.textContent),
    ).toEqual(["1Install package", "2Set up connection", "3Test connection"]);
    await press("Install and continue");
    expect(await screen.findByDisplayValue("http://192.0.2.7")).toBeTruthy();
    expect(screen.getByDisplayValue("Demo wallbox @ 192.0.2.7")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
    await press("Test");
    expect(await screen.findByText("Demo wallbox answered in 84 ms.")).toBeTruthy();
    expect(screen.getByText("Done: Demo wallbox is connected")).toBeTruthy();
    expect(onChange).toHaveBeenCalled();
    fireEvent.click(button("Open connection"));
    expect(onOpen).toHaveBeenCalledWith("wallbox:demo_wallbox_192_0_2_7");
    expect(calls.some((c) => c.startsWith("DELETE"))).toBe(false);
  });

  it("marks user and password when the device asks for a sign-in, and keeps what was typed", async () => {
    const { calls, fetcher } = server();
    render(<Wizard fetcher={fetcher} />);
    await screen.findByDisplayValue("http://192.0.2.7");
    await press("Test");
    expect(await screen.findByText("Sign-in failed")).toBeTruthy();
    expect(screen.getByText(/Missing: User, Password/u)).toBeTruthy();
    await press("Back");
    expect(await screen.findByDisplayValue("http://192.0.2.7")).toBeTruthy();
    const user = screen.getByLabelText("User");
    const password = screen.getByLabelText("Password");
    expect(user.getAttribute("aria-invalid")).toBe("true");
    expect(password.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByLabelText("Address *").getAttribute("aria-invalid")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(user));
    fireEvent.change(password, { target: { value: "secret" } });
    expect(password.getAttribute("aria-invalid")).toBeNull();
    await press("Test");
    expect(await screen.findByText("Demo wallbox answered in 84 ms.")).toBeTruthy();
    // One connection all the way, not a new one per try.
    expect(
      calls.filter((c) => c.endsWith("/item/wallbox/instances") && c.startsWith("POST")).length,
    ).toBe(1);
  });

  it("drops the connection when the window is closed before the test worked", async () => {
    const { calls, fetcher } = server();
    const onClose = vi.fn();
    render(<Wizard fetcher={fetcher} onClose={onClose} />);
    await screen.findByDisplayValue("http://192.0.2.7");
    await press("Test");
    await screen.findByText("Sign-in failed");
    await press("Close");
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.filter((c) => c.startsWith("DELETE"))).toEqual([
      `DELETE /api/workbench/packages${INSTANCE}`,
    ]);
  });

  it("keeps it with “Save anyway”", async () => {
    const { calls, fetcher } = server(() => ({
      ok: false,
      ms: 3000,
      tool: "status",
      error: "192.0.2.7 did not answer within 3 s",
    }));
    const onClose = vi.fn();
    render(<Wizard fetcher={fetcher} onClose={onClose} />);
    await screen.findByDisplayValue("http://192.0.2.7");
    await press("Test");
    expect(await screen.findByText("No connection")).toBeTruthy();
    await press("Save anyway");
    expect(await screen.findByText("Saved: Demo wallbox")).toBeTruthy();
    await press("Done");
    expect(onClose).toHaveBeenCalled();
    expect(calls.some((c) => c.startsWith("DELETE"))).toBe(false);
  });

  it("goes back to the installed package without installing it again", async () => {
    const { calls, fetcher } = server();
    render(
      <Wizard
        fetcher={fetcher}
        package={{ id: "wallbox", name: "Demo wallbox", installed: false }}
      />,
    );
    await press("Install and continue");
    await screen.findByDisplayValue("http://192.0.2.7");
    await press("Back");
    expect(await screen.findByText("Demo wallbox is installed.")).toBeTruthy();
    await press("Continue");
    expect(await screen.findByDisplayValue("http://192.0.2.7")).toBeTruthy();
    expect(calls.filter((c) => c === "POST run").length).toBe(1);
  });
});

describe("judgeTest", () => {
  const settings = {
    fields: [
      { key: "address", name: "Address", type: "address" },
      { key: "username", name: "User", type: "text" },
      { key: "password", name: "Password", type: "secret" },
      { key: "room", name: "Room", type: "text" },
    ],
    values: { address: "http://192.0.2.7", username: "sam" },
    secretsSet: ["password"],
    saved: null,
    by: null,
    pins: {},
  } as unknown as PackageSettings;
  const failed = (c: Partial<ConnectionCheck>): ConnectionCheck => ({
    ok: false,
    ms: 1,
    tool: "x",
    ...c,
  });
  const net = (status: number | null) => [{ method: "GET", host: "192.0.2.7", status, count: 1 }];

  it("names both fields as wrong when both are filled in", () => {
    expect(judgeTest(failed({ error: "no", net: net(401) }), settings)).toEqual({
      kind: "signin",
      reached: "192.0.2.7",
      fields: ["username", "password"],
      mark: "wrong",
    });
  });

  it("marks the address when nothing answered", () => {
    const v = judgeTest(failed({ error: "login page timed out", net: net(null) }), settings);
    expect([v.kind, v.fields, v.reached]).toEqual(["silent", ["address"], null]);
  });

  it("reads a refused sign-in from the words where there is no status", () => {
    expect(judgeTest(failed({ error: "asks for a sign-in", net: net(null) }), settings).kind).toBe(
      "signin",
    );
  });

  it("marks nothing for any other error", () => {
    expect(judgeTest(failed({ error: "HTTP 500", net: net(500) }), settings).fields).toEqual([]);
  });
});
