// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  Section,
  SectionJumps,
  sectionsMemory,
  useSections,
  type SectionsOptions,
  type SectionsState,
} from "./Sections.js";

type Key = "basics" | "rights" | "log" | "extra";
const NAMES: Record<Key, string> = {
  basics: "Basics",
  rights: "Rights",
  log: "Log",
  extra: "Extra",
};
const THREE: readonly Key[] = ["basics", "rights", "log"];
let state: SectionsState<Key>;

function Page({
  keys = THREE,
  open,
  bad,
  ...options
}: SectionsOptions<Key> & { keys?: readonly Key[]; open?: readonly Key[]; bad?: Key }) {
  state = useSections<Key>(keys, open, options);
  return (
    <>
      <SectionJumps
        state={state}
        names={NAMES}
        label="Sections"
        texts={{ collapseAll: "Collapse all", expandAll: "Expand all", problem: "has a problem" }}
        marked={(k) => k === bad}
        attributes={{ "data-tour": "jumps" }}
      />
      {keys.map((k) => (
        <Section
          key={k}
          id={k}
          state={state}
          title={NAMES[k]}
          help={<a href="#help">?</a>}
          summary={`${k} in short`}
          description={`About ${k}`}
          marked={k === bad}
          problem="Please check"
          attributes={{ "data-tour": k }}
        >
          <input aria-label={`${k} value`} />
          {k === "log" && <p id="last-entry">Last entry</p>}
        </Section>
      ))}
    </>
  );
}

const head = (name: string) =>
  document.querySelector<HTMLElement>(`#ba-section-${name}-head`) as HTMLElement;
const openOnes = () => THREE.filter((k) => head(k).getAttribute("aria-expanded") === "true");
const chip = (name: string) =>
  [...document.querySelectorAll<HTMLElement>(".ba-jumps__chip")].find((b) =>
    b.textContent?.startsWith(name),
  ) as HTMLElement;

const scrolled = vi.fn();
beforeEach(() => {
  vi.useFakeTimers();
  scrolled.mockClear();
  Element.prototype.scrollIntoView = function scroll(this: Element) {
    scrolled(this.id);
  };
  localStorage.clear();
  history.replaceState(null, "", "/");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const wait = () => {
  act(() => {
    vi.advanceTimersByTime(50);
  });
};

describe("Sections", () => {
  it("folds a section and keeps its content in the page", () => {
    render(<Page />);
    expect(openOnes()).toEqual(THREE);
    const input = screen.getByLabelText<HTMLInputElement>("basics value");
    fireEvent.change(input, { target: { value: "typed" } });
    fireEvent.click(head("basics"));
    expect(openOnes()).toEqual(["rights", "log"]);
    expect(screen.getByText("basics in short")).toBeTruthy();
    expect(input.isConnected && input.value).toBe("typed");
    expect(document.querySelector("#ba-section-basics-body")?.hasAttribute("hidden")).toBe(true);
  });

  it("a jump opens the section, scrolls there and puts the focus on its head", () => {
    render(<Page open={[]} />);
    fireEvent.click(chip("Rights"));
    wait();
    expect(openOnes()).toEqual(["rights"]);
    expect(scrolled).toHaveBeenCalledWith("ba-section-rights");
    expect(document.activeElement).toBe(head("rights"));
  });

  it("keeps the head clear of a bar that sticks", () => {
    render(<Page open={[]} />);
    const bar = document.querySelector<HTMLElement>("[data-section-jumps]")!;
    bar.style.position = "sticky";
    Object.defineProperty(bar, "offsetHeight", { value: 40 });
    fireEvent.click(chip("Log"));
    wait();
    expect(document.querySelector<HTMLElement>("#ba-section-log")?.style.scrollMarginTop).toBe(
      "48px",
    );
  });

  it("names a problem in words, on the chip and in the head", () => {
    render(<Page bad="rights" />);
    expect(screen.getAllByRole("img", { name: "has a problem" })).toHaveLength(1);
    expect(chip("Rights").textContent).toBe("Rights!");
    expect(head("rights").textContent).toBe("RightsPlease check");
    expect(head("basics").textContent).toBe("Basics");
  });

  it("shows few sections open, without a bar and without folding", () => {
    render(<Page keys={["basics", "rights"]} open={[]} foldFrom={3} />);
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(head("basics").tagName).toBe("SPAN");
    expect(document.querySelector("#ba-section-basics-body")?.hasAttribute("hidden")).toBe(false);
    expect(state.allOpen).toBe(true);
  });

  it("remembers per entry what is open", () => {
    const options = { open: [], memory: sectionsMemory("app.users.open", "7") };
    const { unmount } = render(<Page {...options} />);
    expect(openOnes()).toEqual([]);
    fireEvent.click(head("log"));
    unmount();
    render(<Page {...options} />);
    expect(openOnes()).toEqual(["log"]);
    cleanup();
    render(<Page open={[]} memory={sectionsMemory("app.users.open", "8")} />);
    expect(openOnes()).toEqual([]);
    cleanup();
    render(<Page {...options} alwaysOpen={["basics"]} />);
    expect(openOnes()).toEqual(["basics", "log"]);
  });

  it("remembers a limited number of entries and survives broken storage", () => {
    for (const id of ["a", "b", "c"]) sectionsMemory("p", id, 2).write(["x"]);
    expect(sectionsMemory("p", "a").read()).toBeNull();
    expect(sectionsMemory("p", "c").read()).toEqual(["x"]);
    localStorage.setItem("p", "{broken");
    expect(sectionsMemory("p", "c").read()).toBeNull();
    localStorage.setItem("p", "null");
    expect(sectionsMemory("p", "c").read()).toBeNull();
  });

  it("follows the anchor of the address, also to a place inside a section", () => {
    history.replaceState(null, "", "/#ba-section-rights");
    render(<Page open={[]} address={{ "last-entry": "log" }} />);
    wait();
    expect(openOnes()).toEqual(["rights"]);
    expect(scrolled).toHaveBeenLastCalledWith("ba-section-rights");
    history.replaceState(null, "", "/#last-entry");
    act(() => {
      dispatchEvent(new PopStateEvent("popstate"));
    });
    wait();
    expect(openOnes()).toEqual(["rights", "log"]);
    expect(scrolled).toHaveBeenLastCalledWith("last-entry");
  });

  it("leaves the address alone unless told, and bears a broken one", () => {
    history.replaceState(null, "", "/#ba-section-rights");
    render(<Page open={[]} />);
    expect(openOnes()).toEqual([]);
    cleanup();
    history.replaceState(null, "", "/#%E0%A4%A");
    render(<Page open={[]} address />);
    expect(openOnes()).toEqual([]);
  });

  it("opens a section that appears later only when told", () => {
    const four: readonly Key[] = [...THREE, "extra"];
    const { rerender } = render(<Page open={[]} openNew />);
    rerender(<Page keys={four} open={[]} openNew />);
    expect(head("extra").getAttribute("aria-expanded")).toBe("true");
    cleanup();
    const second = render(<Page open={[]} />);
    second.rerender(<Page keys={four} open={[]} />);
    expect(head("extra").getAttribute("aria-expanded")).toBe("false");
  });

  it("takes ids of the app and carries data attributes", () => {
    render(<Page idOf={(k) => k} />);
    expect(document.querySelector("#rights-head")).toBeTruthy();
    expect(document.querySelector('section[data-tour="rights"]')?.id).toBe("rights");
    expect(document.querySelector('nav[data-tour="jumps"]')).toBeTruthy();
  });
});
