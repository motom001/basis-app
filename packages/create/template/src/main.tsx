import "@basis-app/ui/tokens.css";
import "@basis-app/ui/parts.css";
import "@basis-app/ui/three-columns.css";
import "@basis-app/ui/app-bar.css";
import "@basis-app/ui/dialog.css";
import "@basis-app/ui/setup.css";
import "@basis-app/workbench/workbench.css";
import "@basis-app/workbench/users.css";
import "@basis-app/workbench/log.css";
import "@basis-app/workbench/errors.css";
import "@basis-app/workbench/maintenance.css";
import "@basis-app/workbench/versions.css";
import "@basis-app/workbench/health.css";
import "@basis-app/workbench/account.css";
import "./app.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { browserReachability, signInFetch, watchedFetch, watchPage } from "@basis-app/ui";
import {
  applyFontSize,
  createRouter,
  installErrorReporter,
  readFontSize,
} from "@basis-app/workbench";
import { isAccountPage } from "../shared/account.ts";
import { APP, STORAGE_PREFIX } from "../shared/app.ts";
import { SETUP } from "../shared/setup.ts";
import { isWorkPage } from "../shared/work.ts";
import { App, type Me } from "./App.tsx";
import { Setup } from "./Setup.tsx";
import { version } from "./version.ts";

// Every request of the page: a lost connection shows the bar on top, a lost sign-in the sign-in page.
const reachability = browserReachability({ clientVersion: version });
window.fetch = signInFetch(watchedFetch(reachability, window.fetch.bind(window)));
watchPage(reachability);
installErrorReporter({ version, area: () => location.pathname.slice(1) });

// The font size chosen under "My account" on this device.
applyFontSize(readFontSize(STORAGE_PREFIX));

const root = createRoot(document.getElementById("root") as HTMLElement);
if (location.pathname === SETUP) {
  document.title = APP.name;
  root.render(
    <StrictMode>
      <Setup />
    </StrictMode>,
  );
} else await openApp();

async function openApp() {
  // The work area, the Workbench and "My account" are pages in the browser; sign-in comes from the server.
  const router = createRouter({
    owns: (path) => isWorkPage(path) || /^\/workbench(\/|$)/u.test(path) || isAccountPage(path),
  });
  router.start();

  const answer = await fetch("/api/account", { headers: { accept: "application/json" } });
  // Not signed in: `signInFetch` is on its way to the sign-in page already.
  if (!answer.ok) return;
  const me = (await answer.json()) as Me;
  root.render(
    <StrictMode>
      <App router={router} reachability={reachability} me={me} />
    </StrictMode>,
  );
}
