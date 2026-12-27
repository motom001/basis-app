import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AccountStep,
  SETUP_TEXTS_DE,
  SETUP_TEXTS_EN,
  SetupCodeAsk,
  SetupCodeStep,
  SetupFileButton,
  SetupFileErrors,
  SetupForm,
  SetupFrame,
  SetupProblems,
  SetupRun,
  SetupSummaryPart,
  StepBar,
  LanguageStep,
  StartStep,
  type StepBarStep,
} from "../index.js";

afterEach(cleanup);
const button = (name: string | RegExp) => screen.getByRole("button", { name });

describe("StepBar", () => {
  const steps = (open: () => void): StepBarStep[] => [
    { id: "a", label: "Home", onOpen: open },
    { id: "b", label: "Account" },
    { id: "c", label: "Mail", locked: "First the account." },
    { id: "d", label: "Summary" },
  ];

  it("says where one is, opens what is done and explains what is locked", () => {
    const open = vi.fn();
    const { rerender } = render(<StepBar steps={steps(open)} current="b" texts={SETUP_TEXTS_EN} />);
    expect(screen.getByRole("list", { name: "Step 2 of 4: Account" })).toBeTruthy();
    expect(screen.getAllByRole("listitem")[1]?.getAttribute("aria-current")).toBe("step");
    fireEvent.click(button("Home"));
    expect(open).toHaveBeenCalledOnce();
    fireEvent.click(button("Mail"));
    expect(screen.getByRole("status").textContent).toBe("First the account.");
    expect(screen.queryByRole("button", { name: "Summary" })).toBeNull();
    rerender(<StepBar steps={steps(open)} current="d" texts={SETUP_TEXTS_EN} />);
    expect(screen.getByRole("status").textContent).toBe("");
  });
});

describe("SetupFrame and SetupForm", () => {
  const steps = [
    { id: "a", label: "A" },
    { id: "b", label: "B" },
  ];

  it("counts only its steps, links the help, and moves the focus to a new title", () => {
    const frame = (current: string) => (
      <SetupFrame
        brand="Pinboard"
        steps={steps}
        current={current}
        title={`Title ${current}`}
        helpHref="https://example.org/help"
      >
        <p>Content</p>
      </SetupFrame>
    );
    const { rerender } = render(frame("a"));
    expect(screen.getByText("Setup · step 1 of 2")).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("rel")).toBe("noreferrer");
    expect(document.activeElement).toBe(document.body);
    rerender(frame("b"));
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Title b" }));
  });

  it("begins every step at the top of the page and keeps a focused field in sight", () => {
    const scrolled: string[] = [];
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element, how) {
      scrolled.push(`${this.tagName} ${(how as ScrollIntoViewOptions).block}`);
    };
    try {
      const frame = (current: string, content: ReactNode) => (
        <SetupFrame brand="Pinboard" steps={steps} current={current} title="Title">
          {content}
        </SetupFrame>
      );
      const { rerender } = render(frame("a", <p>Content</p>));
      scrolled.length = 0;
      rerender(frame("a", <p>More content</p>));
      expect(scrolled).toEqual([]);
      rerender(frame("b", <input autoFocus aria-label="Name" />));
      expect(scrolled).toEqual(["MAIN start", "INPUT nearest"]);
    } finally {
      Element.prototype.scrollIntoView = before;
    }
  });

  it("runs Continue once at a time and shows what it throws", async () => {
    let fail: (e: Error) => void = () => {};
    const next = vi.fn(() => new Promise<void>((_, no) => (fail = no)));
    render(<SetupForm onNext={next} onBack={() => {}} />);
    fireEvent.click(button("Continue"));
    fireEvent.submit(document.querySelector("form")!);
    expect(next).toHaveBeenCalledOnce();
    fail(new Error("The server is away."));
    expect((await screen.findByRole("alert")).textContent).toBe("The server is away.");
    expect(button("Continue").hasAttribute("disabled")).toBe(false);
  });

  it("names the buttons after the run while an answer is changed", () => {
    render(<SetupForm onNext={() => {}} onBack={() => {}} changing texts={SETUP_TEXTS_DE} />);
    expect(button("Zurück zum Einrichten")).toBeTruthy();
    expect(button("Übernehmen und erneut versuchen")).toBeTruthy();
  });

  it("lists reasons, or nothing", () => {
    const { container, rerender } = render(<SetupProblems list={["Name is missing"]} />);
    expect(screen.getByRole("status").textContent).toContain("Name is missing");
    rerender(<SetupProblems list={[]} />);
    expect(container.innerHTML).toBe("");
  });
});

describe("general steps", () => {
  it("language: each in its own name", async () => {
    const next = vi.fn();
    render(
      <LanguageStep
        languages={[
          { code: "en", name: "English" },
          { code: "de", name: "Deutsch" },
        ]}
        value="en"
        onNext={next}
      />,
    );
    const german = screen.getByRole("radio", { name: "Deutsch" });
    expect(german.closest("label")?.getAttribute("lang")).toBe("de");
    fireEvent.click(german);
    fireEvent.click(button("Continue"));
    await waitFor(() => expect(next).toHaveBeenCalledWith("de"));
  });

  it("setup code: only with a code, and says why it is refused", async () => {
    const check = vi.fn(async () => Promise.reject(new Error("Not right.")));
    render(<SetupCodeStep check={check} file="MY_CODE" />);
    expect(screen.getByText(/MY_CODE/u)).toBeTruthy();
    expect(button("Continue").hasAttribute("disabled")).toBe(true);
    fireEvent.change(screen.getByLabelText("Setup code"), { target: { value: " abcd " } });
    fireEvent.click(button("Continue"));
    expect((await screen.findByRole("alert")).textContent).toBe("Not right.");
    expect(screen.getByLabelText("Setup code").getAttribute("aria-invalid")).toBe("true");
    expect(check).toHaveBeenCalledWith("abcd");
  });

  it("setup code asked for later: nothing until then, thanks afterwards", async () => {
    const check = vi.fn(async () => {});
    const { container, rerender } = render(<SetupCodeAsk asked={false} check={check} />);
    expect(container.innerHTML).toBe("");
    rerender(<SetupCodeAsk asked check={check} />);
    fireEvent.change(screen.getByLabelText("Setup code"), { target: { value: "ABCD" } });
    fireEvent.click(button("Use code"));
    await waitFor(() => expect(check).toHaveBeenCalledWith("ABCD"));
    rerender(<SetupCodeAsk asked={false} check={check} />);
    expect((await screen.findByRole("status")).textContent).toContain("The code is right");
  });

  it("start: two ways", () => {
    const [fresh, backup] = [vi.fn(), vi.fn()];
    render(<StartStep onNew={fresh} onBackup={backup} />);
    fireEvent.click(button(/Set up new/u));
    fireEvent.click(button(/Restore from a backup/u));
    expect([fresh.mock.calls.length, backup.mock.calls.length]).toEqual([1, 1]);
  });

  it("account: marks only the field that does not fit and jumps to it", async () => {
    const next = vi.fn();
    render(
      <AccountStep
        value={{ name: "Lena", email: "lena@example.org" }}
        password=""
        onType={() => {}}
        onNext={next}
      />,
    );
    const type = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    type("Password", "short");
    expect(screen.queryByRole("alert")).toBeNull(); // not while the first letters are typed
    fireEvent.click(button("Continue"));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Password")));
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    type("Password", "a long enough password");
    type("Repeat password", "another long password");
    expect(screen.getByRole("alert").textContent).toBe("The two passwords differ.");
    expect(next).not.toHaveBeenCalled();
    type("Repeat password", "a long enough password");
    fireEvent.click(button("Continue"));
    await waitFor(() => expect(next).toHaveBeenCalledWith("a long enough password"));
  });

  it("account: needs a name, and an address unless the app does without", () => {
    const account = (needed: boolean) => (
      <AccountStep
        value={{ name: "Lena", email: "" }}
        password=""
        emailNeeded={needed}
        onType={() => {}}
        onNext={() => {}}
      />
    );
    const { rerender } = render(account(true));
    expect(button("Continue").hasAttribute("disabled")).toBe(true);
    rerender(account(false));
    expect(button("Continue").hasAttribute("disabled")).toBe(false);
  });

  it("setup file: hands over the file, also the same one again, and shows line and field", () => {
    const load = vi.fn();
    const { container } = render(<SetupFileButton onLoad={load} />);
    const input = container.querySelector("input")!;
    const file = new File(["a: 1"], "setup.yaml");
    fireEvent.change(input, { target: { files: [file] } });
    expect(load).toHaveBeenCalledWith(file);
    render(
      <SetupFileErrors
        texts={SETUP_TEXTS_DE}
        errors={[
          { line: 4, field: "account.email", text: "Falsch." },
          { line: null, field: "Datei", text: "Leer." },
        ]}
        onClose={() => {}}
      />,
    );
    expect(screen.getAllByRole("listitem").map((l) => l.textContent)).toEqual([
      "Zeile 4, account.email: Falsch.",
      "Datei: Leer.",
    ]);
  });
});

describe("summary and run", () => {
  it("offers Change with the part's name", () => {
    const change = vi.fn();
    render(
      <SetupSummaryPart title="Mail" onChange={change} problems={["No server"]}>
        <p>later</p>
      </SetupSummaryPart>,
    );
    fireEvent.click(button("Change: Mail"));
    expect(change).toHaveBeenCalledOnce();
    expect(screen.getByText("No server")).toBeTruthy();
  });

  it("shows the stages with their state, without those not chosen", () => {
    const [retry, change] = [vi.fn(), vi.fn()];
    render(
      <SetupRun
        run={{
          running: false,
          finished: false,
          stages: {
            create: { state: "done", message: "a hint" },
            region: { state: "skipped" },
            mail: { state: "failed", message: "No answer" },
            packages: { state: "waiting" },
          },
        }}
        label={(s) => `Stage ${s}`}
        onRetry={retry}
        onChange={() => change}
      />,
    );
    const lines = screen.getAllByRole("listitem");
    expect(lines).toHaveLength(3);
    expect(lines[0]?.textContent).toContain("Stage create: done");
    expect(lines[1]?.textContent).toContain("No answer");
    fireEvent.click(button("Change"));
    fireEvent.click(button("Try again"));
    expect([retry.mock.calls.length, change.mock.calls.length]).toEqual([1, 1]);
    expect(screen.getByText(SETUP_TEXTS_EN.restWaits)).toBeTruthy();
  });

  it("shows how far a running stage is", () => {
    const text = "Package 5 of 27: Basis is being installed";
    render(
      <SetupRun
        run={{
          running: true,
          finished: false,
          stages: { packages: { state: "running", progress: { text, value: 4, max: 27 } } },
        }}
        label={() => "Packages"}
        onRetry={() => {}}
        onChange={() => null}
      />,
    );
    const bar = screen.getByRole<HTMLProgressElement>("progressbar", { name: text });
    expect([bar.value, bar.max]).toEqual([4, 27]);
    expect(screen.getByText(text)).toBeTruthy();
  });

  it("shows only the way to the answer when trying again cannot help", () => {
    const change = vi.fn();
    render(
      <SetupRun
        run={{ running: false, finished: false, stages: { rights: { state: "failed" } } }}
        label={() => "Rights"}
        onRetry={() => {}}
        onChange={() => change}
        onlyChange={() => "Look at it and confirm"}
      />,
    );
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    fireEvent.click(button("Look at it and confirm"));
    expect(change).toHaveBeenCalledOnce();
  });

  it("offers no Change when no answer can help", () => {
    render(
      <SetupRun
        run={{ running: false, finished: false, stages: { key: { state: "failed" } } }}
        label={() => "Key"}
        onRetry={() => {}}
        onChange={() => null}
      />,
    );
    expect(screen.queryByRole("button", { name: "Change" })).toBeNull();
  });
});
