/** "Report an error" in the menu under the person's name: what goes along with the text. */
import { collectDetails, createPageTrail, installErrorReporter } from "@basis-app/workbench";
import { APP } from "../shared/app.ts";
import { version } from "./version.ts";

/** Errors of the page go to the Workbench by themselves. */
const reporter = installErrorReporter({ version, area: () => location.pathname.slice(1) });

/** The last pages, without ids; the person sees them before sending. */
export const trail = createPageTrail();

export const reportDetails = () =>
  collectDetails({
    app: { name: APP.name, version },
    pages: trail.pages(),
    errors: reporter.recent(),
  });
