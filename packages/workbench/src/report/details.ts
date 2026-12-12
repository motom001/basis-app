/**
 * Technical details from the browser (#77). After Ablago (motom001/dms), path web/src/diagnose.ts.
 */
import type { ErrorInput } from "../errors/errors.js";
import { ERRORS_MAX, type TechnicalDetails } from "./report.js";

export interface DetailsSources {
  readonly app: TechnicalDetails["app"];
  readonly packages?: TechnicalDetails["packages"];
  /** Usually `createPageTrail().pages()`. */
  readonly pages?: readonly string[];
  /** Usually `installErrorReporter(…).recent()`. */
  readonly errors?: readonly ErrorInput[];
}

const browserName = (agent: string) => {
  const found = [
    ["Edg/", "Edge"],
    ["OPR/", "Opera"],
    ["Firefox/", "Firefox"],
    ["Chrome/", "Chrome"],
    ["Version/", "Safari"],
  ].find(([mark]) => agent.includes(mark as string));
  if (!found) return agent.slice(0, 80);
  const version = agent.split(found[0] as string)[1]?.split(/[ .;]/u)[0] ?? "";
  return `${found[1] as string} ${version}`.trim();
};
const deviceName = (agent: string) =>
  /iPhone|iPad/u.test(agent)
    ? "iOS"
    : /Android/u.test(agent)
      ? "Android"
      : /Mac OS X/u.test(agent)
        ? "macOS"
        : /Windows/u.test(agent)
          ? "Windows"
          : /Linux/u.test(agent)
            ? "Linux"
            : "unknown";

export function collectDetails(sources: DetailsSources): TechnicalDetails {
  const agent = typeof navigator === "undefined" ? "" : navigator.userAgent;
  const w = typeof window === "undefined" ? undefined : window;
  return {
    app: sources.app,
    packages: sources.packages ?? [],
    browser: browserName(agent),
    device: `${deviceName(agent)}${w && "ontouchstart" in w ? ", touch" : ""}`,
    screen: w
      ? `${String(w.screen.width)} × ${String(w.screen.height)} @${String(w.devicePixelRatio)}`
      : "–",
    window: w ? `${String(w.innerWidth)} × ${String(w.innerHeight)}` : "–",
    language: typeof navigator === "undefined" ? "–" : navigator.language,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    pages: sources.pages ?? [],
    errors: (sources.errors ?? []).slice(-ERRORS_MAX).map((e) => ({
      name: e.name,
      message: e.message,
      ...(e.area ? { area: e.area } : {}),
    })),
  };
}
