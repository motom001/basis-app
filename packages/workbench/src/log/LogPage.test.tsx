import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTexts } from "../texts/texts.js";
import { DEMO_LOG_ANSWER } from "./demo.js";
import { LogDetail, LogList, useLog, type LogView } from "./LogPage.js";

afterEach(cleanup);
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function Both({
  id,
  fetcher,
  copy,
  language = "en",
}: {
  id?: string;
  language?: string;
  fetcher: typeof fetch;
  copy?: (t: string) => void;
}) {
  const log: LogView = useLog({ fetcher, every: 60_000 });
  const texts = createTexts(language);
  return (
    <>
      <LogList
        log={log}
        texts={texts}
        hrefOf={(x) => `/workbench/log/${x}`}
        {...(id ? { current: id } : {})}
      />
      <LogDetail
        log={log}
        texts={texts}
        audit
        {...(id ? { id } : {})}
        clipboard={{
          writeText: async (t) => {
            copy?.(t);
          },
        }}
      />
    </>
  );
}

describe("log pages", () => {
  it("lists entries with filters and switches the debug mode off", async () => {
    const urls: string[] = [];
    render(
      <Both
        fetcher={async (url, init) => {
          urls.push(`${init?.method ?? "GET"} ${String(url)}`);
          if (init?.method === "PUT")
            return answer({ ...DEMO_LOG_ANSWER.debug, on: false, until: null, source: null });
          return answer(DEMO_LOG_ANSWER);
        }}
      />,
    );
    expect(await screen.findByText("Weather service did not answer in time")).toBeTruthy();
    expect(screen.getByText(/Switched on by demo-admin/u)).toBeTruthy();
    expect(screen.getByRole("option", { name: "Mail (no entries)" })).toBeTruthy();
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Level"), { target: { value: "warn" } });
    });
    expect(urls.some((u) => u.includes("level=warn"))).toBe(true);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Switch off" }));
    });
    expect(urls).toContain("PUT /api/workbench/log/debug");
    expect(screen.getByRole("button", { name: "Switch on for 24 hours" })).toBeTruthy();
  });

  it("shows lines in the person's language, copies them in English and searches as shown", async () => {
    const urls: string[] = [];
    let copied = "";
    render(
      <Both
        id="410"
        language="de"
        copy={(x) => (copied = x)}
        fetcher={async (url) => {
          urls.push(String(url));
          return answer(DEMO_LOG_ANSWER);
        }}
      />,
    );
    // In the list and as the title of the chosen entry.
    expect(await screen.findAllByText("Anmeldung mit Passkey")).toHaveLength(2);
    expect(screen.getByText("Slow query")).toBeTruthy();
    expect(urls.filter((u) => u.includes("/log?"))).toHaveLength(1);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Eintrag kopieren" }));
    });
    expect(copied).toContain("Signed in with a passkey");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "anmeldung" } });
    await vi.waitFor(() => {
      expect(urls.at(-1)).toContain("search=anmeldung&language=de");
    });
  });

  it("shows an entry, copies it and follows its request", async () => {
    const urls: string[] = [];
    let copied = "";
    render(
      <Both
        id="412"
        copy={(t) => (copied = t)}
        fetcher={async (url) => {
          urls.push(String(url));
          return answer(DEMO_LOG_ANSWER);
        }}
      />,
    );
    expect(await screen.findByText("package:demo-weather", { selector: "dd *, dd" })).toBeTruthy();
    expect(screen.getByText(/TimeoutError/u)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy entry" }));
    });
    expect(copied).toContain("ERROR [packages] Weather service did not answer in time");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "All entries of this request" }));
    });
    expect(urls.some((u) => u.includes("request=q-7f3a"))).toBe(true);
  });
});
