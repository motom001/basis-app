import { act, cleanup, render, screen } from "@testing-library/react";
import { createRouter } from "./router.js";

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  history.replaceState(null, "", "/");
});

const click = (href: string, init: MouseEventInit = {}) => {
  const link = document.createElement("a");
  link.href = href;
  document.body.append(link);
  const event = new MouseEvent("click", { bubbles: true, cancelable: true, ...init });
  // jsdom cannot open pages; what the router leaves alone ends here.
  const stop = (e: Event) => {
    left = !e.defaultPrevented;
    e.preventDefault();
  };
  let left = false;
  window.addEventListener("click", stop, { once: true });
  act(() => void link.dispatchEvent(event));
  return left ? "browser" : "router";
};

describe("createRouter", () => {
  it("takes clicks on the app's links and leaves the others to the browser", () => {
    const router = createRouter({ owns: (path) => path.startsWith("/workbench") });
    const stop = router.start();
    const Where = () => <p>{router.useLocation().pathname}</p>;
    render(<Where />);
    expect(click("/workbench/notes")).toBe("router");
    expect(location.pathname).toBe("/workbench/notes");
    expect(screen.getByText("/workbench/notes")).toBeTruthy();
    expect(click("/account")).toBe("browser");
    expect(click("https://example.org/workbench")).toBe("browser");
    expect(click("/workbench/log", { ctrlKey: true })).toBe("browser");
    expect(location.pathname).toBe("/workbench/notes");
    stop();
    expect(click("/workbench/log")).toBe("browser");
  });

  it("starts at another page when the address is none, and stays below its base", () => {
    history.replaceState(null, "", "/app/");
    const router = createRouter({
      base: "/app/",
      startAt: (path) => (path === "/app/" ? "/app/workbench" : null),
    });
    const stop = router.start();
    expect(location.pathname).toBe("/app/workbench");
    expect(click("/other")).toBe("browser");
    stop();
  });
});
