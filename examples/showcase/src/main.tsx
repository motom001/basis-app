/**
 * Start of the showcase (#166). This is the one file that differs from an app with a real server:
 * it puts the server parts into the tab, behind `fetch`, with `localStorage` as their store.
 * Everything below `<App>` is written as it would be against a real server.
 */
import "@basis-app/ui/tokens.css";
import "@basis-app/ui/parts.css";
import "@basis-app/ui/three-columns.css";
import "@basis-app/ui/app-bar.css";
import "@basis-app/workbench/workbench.css";
import "@basis-app/workbench/log.css";
import "@basis-app/workbench/versions.css";
import "@basis-app/workbench/health.css";
import "@basis-app/workbench/backup.css";
import "@basis-app/workbench/services.css";
import "@basis-app/workbench/errors.css";
import "@basis-app/workbench/users.css";
import "@basis-app/workbench/discover.css";
import "@basis-app/workbench/packages.css";
import "@basis-app/workbench/assistant.css";
import "./showcase.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { browserReachability } from "@basis-app/ui";
import { createDiscover, installErrorReporter } from "@basis-app/workbench";
import { App } from "./app/App.js";
import { showcaseAreas } from "./app/areas.js";
import { createRouter } from "./app/router.js";
import { installFetch } from "./browser/fetch.js";
import { createShowcaseServer, type ShowcaseBuild } from "./browser/server.js";
import { browserStore, forget } from "./browser/store.js";

declare const __SHOWCASE_BUILD__: ShowcaseBuild;

const base = import.meta.env.BASE_URL;
const build = __SHOWCASE_BUILD__;
const areas = showcaseAreas(base);
const server = createShowcaseServer({ areas, store: browserStore(), build, base });
installFetch((request) => server.handle(request));
server.log.module("system").info("Showcase started in the browser", { version: build.version });

const router = createRouter(base);
router.start();
const discover = createDiscover({ navigate: (path) => router.go(path) });
const reachability = browserReachability({ clientVersion: build.version });
installErrorReporter({
  version: build.version,
  area: () => location.pathname.slice(base.length),
});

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
