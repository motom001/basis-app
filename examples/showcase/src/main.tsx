/**
 * Start of the showcase (#166). This is the one file that differs from an app with a real server:
 * it puts the server parts into the tab, behind `fetch`, with `localStorage` as their store.
 * Everything below `<App>` is written as it would be against a real server.
 */
import "@basis-app/ui/tokens.css";
import "@basis-app/ui/parts.css";
import "@basis-app/ui/three-columns.css";
import "@basis-app/ui/app-bar.css";
import "@basis-app/ui/dialog.css";
import "@basis-app/ui/picker.css";
import "@basis-app/ui/cards.css";
import "@basis-app/ui/setup.css";
import "@basis-app/workbench/workbench.css";
import "@basis-app/workbench/account.css";
import "@basis-app/workbench/log.css";
import "@basis-app/workbench/versions.css";
import "@basis-app/workbench/health.css";
import "@basis-app/workbench/backup.css";
import "@basis-app/workbench/services.css";
import "@basis-app/workbench/ai-assistants.css";
import "@basis-app/workbench/tools.css";
import "@basis-app/workbench/calls.css";
import "@basis-app/workbench/api-keys.css";
import "@basis-app/workbench/rights.css";
import "@basis-app/workbench/errors.css";
import "@basis-app/workbench/report.css";
import "@basis-app/workbench/users.css";
import "@basis-app/workbench/approvals.css";
import "@basis-app/workbench/maintenance.css";
import "@basis-app/workbench/trusted-people.css";
import "@basis-app/workbench/discover.css";
import "@basis-app/workbench/packages.css";
import "@basis-app/workbench/assistant.css";
import "./showcase.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { browserReachability, signInFetch } from "@basis-app/ui";
import {
  collectDetails,
  createDiscover,
  createPageTrail,
  createRouter,
  installErrorReporter,
} from "@basis-app/workbench";
import { App } from "./app/App.js";
import { showcaseAreas } from "./app/areas.js";
import { findServer, installFetch } from "./browser/fetch.js";
import { createShowcaseServer, type ShowcaseBuild } from "./browser/server.js";
import { browserStore, forget } from "./browser/store.js";

declare const __SHOWCASE_BUILD__: ShowcaseBuild;

const base = import.meta.env.BASE_URL;
const build = __SHOWCASE_BUILD__;
const areas = showcaseAreas(base);
// Behind the image's server (#174) sign-in and accounts are real; on GitHub Pages there is none.
const toServer = signInFetch(window.fetch.bind(window));
const found = await findServer(toServer, base);
// Not signed in: `signInFetch` is on its way to the sign-in page already.
if (found === "sign-in") await new Promise(() => {});
const session = found === "sign-in" ? null : found;
const server = createShowcaseServer({
  areas,
  store: browserStore(),
  build,
  base,
  ...(session ? { accounts: toServer } : {}),
});
installFetch((request) => server.handle(request), session ? toServer : undefined);
server.log
  .module("system")
  .info("Showcase started in the browser", { version: build.version }, "showcase.log.started");
// A few made-up lines of the demo house, so the log shows its levels from the start (#406).
const packagesLog = server.log.module("packages");
packagesLog.info(
  "Package demo-weather started",
  { package: "demo-weather", version: "1.2.0" },
  "showcase.log.package",
);
packagesLog.warn(
  "Weather service answered slowly",
  { service: "weather.demo.invalid", ms: 4200 },
  "showcase.log.slow",
);
packagesLog.error(
  "Weather service did not answer in time",
  {
    service: "weather.demo.invalid",
    ms: 10000,
  },
  "showcase.log.silent",
);
server.log
  .module("accounts")
  .info("Signed in with a passkey", undefined, "workbench.log.action.signin.passkey");

// The work area (`rooms`, #181), the Workbench and "My account"; everything else leads into the Workbench.
const router = createRouter({
  base,
  startAt: (path) =>
    ["workbench", "rooms", "account"].some((page) => path.startsWith(`${base}${page}`)) ||
    path === `${base}setup`
      ? null
      : `${base}workbench`,
});
router.start();
const discover = createDiscover({ navigate: (path) => router.go(path) });
const reachability = browserReachability({ clientVersion: build.version });
const reporter = installErrorReporter({
  version: build.version,
  area: () => location.pathname.slice(base.length),
});

// The last pages go along with "Report an error", without ids.
const trail = createPageTrail();

const next = (version: string) => {
  const [major = "0", minor = "0"] = version.split(".");
  return `${major}.${String(Number(minor) + 1)}.0`;
};

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App
      areas={areas}
      router={router}
      discover={discover}
      reachability={reachability}
      version={build.version}
      onPage={trail.visit}
      reportDetails={() =>
        collectDetails({
          app: {
            name: "basis-app showcase",
            version: build.version,
            ...(build.commit ? { commit: build.commit } : {}),
          },
          pages: trail.pages(),
          errors: reporter.recent(),
        })
      }
      session={session}
      status={{
        down: () => {
          server.status.reachable = false;
        },
        up: () => {
          server.status.reachable = true;
        },
        newVersion: () => {
          server.status.reachable = true;
          server.status.version = next(build.version);
        },
        reload: () => {
          server.status.version = build.version;
          location.reload();
        },
      }}
      restart={() => {
        forget();
        location.assign(`${base}workbench`);
      }}
    />
  </StrictMode>,
);
