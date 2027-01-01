/**
 * After a jump from the search: brings the setting into view and lights it up for a moment. It is
 * found by its label, because that is what the search shows. From Ablago (motom001/dms), path
 * web/src/werkbank/suche/hervorheben.ts.
 */
const LABELS =
  'label, label > span, legend, dt, th, h2, h3, h4, [role="switch"], .ba-wb-field > span';
/** The page loads its values first: look this often, this far apart. */
const TRIES = 30;
const EVERY_MS = 150;
/** So long it waits for the page to change, in case "Discard changes?" has to be answered first. */
const WAIT_MS = 60_000;
const LIGHT_MS = 2400;

const plain = (text: string | null | undefined) =>
  (text ?? "").replace(/\s+/gu, " ").trim().toLowerCase();

function find(label: string): HTMLElement | undefined {
  const wanted = plain(label);
  const all = [
    ...(document.querySelector("main") ?? document.body).querySelectorAll<HTMLElement>(LABELS),
  ];
  return (
    all.find((element) => plain(element.textContent) === wanted) ??
    all.find((element) => plain(element.textContent).startsWith(wanted))
  );
}

function light(element: HTMLElement) {
  for (let d = element.closest("details"); d; d = d.parentElement?.closest("details") ?? null)
    d.open = true;
  const target = element.closest("label") ?? element;
  target.scrollIntoView?.({ block: "center" });
  if (typeof target.animate !== "function") return;
  // It fades quietly instead of blinking, which is fine with "less motion" too.
  const on = { backgroundColor: "var(--ba-warn-soft)", boxShadow: "0 0 0 6px var(--ba-warn-soft)" };
  const off = { backgroundColor: "transparent", boxShadow: "0 0 0 6px transparent" };
  target.animate([on, { ...on, offset: 0.7 }, off], LIGHT_MS);
}

let running: ReturnType<typeof setInterval> | undefined;

/** `href`: the page the setting is on, already on its way; `label`: how the setting is called there. */
export function markSetting(href: string, label: string): void {
  clearInterval(running);
  const { pathname } = new URL(href, location.href);
  const until = Date.now() + WAIT_MS;
  let tries = 0;
  running = setInterval(() => {
    if (location.pathname !== pathname) {
      if (Date.now() > until) clearInterval(running);
      return;
    }
    tries += 1;
    const element = find(label);
    if (element) light(element);
    if (element || tries > TRIES) clearInterval(running);
  }, EVERY_MS);
}
