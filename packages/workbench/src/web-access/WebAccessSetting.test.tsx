import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { WebAccessSetting } from "./WebAccessSetting.js";

afterEach(cleanup);

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("web interface from the local network only (#301)", () => {
  it("switches to the local network from inside it", async () => {
    let mode = "everywhere";
    const calls: string[] = [];
    render(
      <WebAccessSetting
        texts={createTexts("en")}
        fetcher={async (_url, init) => {
          calls.push(`${init?.method ?? "GET"} ${String(init?.body ?? "")}`);
          if (init?.method === "PUT")
            mode = (JSON.parse(String(init.body)) as { mode: string }).mode;
          return answer({ mode, local: true });
        }}
      />,
    );
    const local = await screen.findByRole("radio", { name: /Only in the local network/u });
    await act(async () => {
      fireEvent.click(local);
    });
    expect(calls).toContain('PUT {"mode":"local"}');
    expect((local as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText(/now works from home only/u)).toBeTruthy();
  });

  it("does not offer the local network from outside, in German", async () => {
    render(
      <WebAccessSetting
        texts={createTexts("de")}
        fetcher={async () => answer({ mode: "everywhere", local: false })}
      />,
    );
    const local = await screen.findByRole("radio", { name: /Nur im lokalen Netz/u });
    expect((local as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText(/Du würdest dich selbst aussperren/u)).toBeTruthy();
  });

  it("asks for a fresh sign-in", async () => {
    render(
      <WebAccessSetting
        texts={createTexts("en")}
        fetcher={async (_url, init) =>
          init?.method === "PUT"
            ? answer({ error: "x", code: "not-fresh" }, 403)
            : answer({ mode: "local", local: true })
        }
      />,
    );
    const everywhere = await screen.findByRole("radio", { name: /From everywhere/u });
    await act(async () => {
      fireEvent.click(everywhere);
    });
    expect(screen.getByRole("link", { name: "Sign in again" })).toBeTruthy();
  });
});
