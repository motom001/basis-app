import { ErrorDetail, ErrorList, ErrorsLead } from "../errors/ErrorsPage.js";
import type { Texts } from "../texts/texts.js";
import type { AreaContent } from "../web/Workbench.js";
import { ReportDetail, ReportList } from "./ReportPage.js";

const REPORT = "report-";

export interface ErrorsAreaProps {
  readonly texts: Texts;
  /** The chosen entry from the address: the id of an error, or "report-" and the id of a report. */
  readonly entry: string | undefined;
  readonly narrow?: boolean;
  /** The app, for the issue: name, version and its repository on GitHub ("owner/name"). */
  readonly app: { readonly name: string; readonly version: string; readonly repository?: string };
  /** Issue template of the app's repository, e.g. "bug.yml". */
  readonly template?: string;
  /** Where an entry's page is, usually `(entry) => areas.href("errors", entry)`. */
  readonly hrefOf: (entry: string) => string;
  /** After removing an entry: back to the list. */
  readonly onRemoved: () => void;
  /** Names for account ids; otherwise the id is shown. */
  readonly nameOf?: (account: string) => string;
  readonly api?: string;
  readonly fetcher?: typeof fetch;
}

/**
 * The area "Reported errors" as a whole: what people sent with "Report an error" on top, below it what the
 * app caught by itself. Needs `createReportsServer` and `createErrorsServer` on the server, and
 * `ReportDialog` in the menu under the person's name, where the reports come from.
 */
export function errorsArea({
  texts,
  entry,
  narrow = false,
  app,
  template,
  hrefOf,
  onRemoved,
  nameOf,
  api,
  fetcher,
}: ErrorsAreaProps): AreaContent {
  const shared = { texts, ...(api ? { api } : {}), ...(fetcher ? { fetcher } : {}) };
  const page = { ...shared, narrow, onRemoved, ...(template ? { template } : {}) };
  const names = nameOf ? { nameOf } : {};
  const report = entry?.startsWith(REPORT) ? entry.slice(REPORT.length) : undefined;
  return {
    list: (
      <>
        <ReportList
          {...shared}
          {...names}
          {...(report ? { current: report } : {})}
          hrefOf={(id) => hrefOf(REPORT + id)}
        />
        <ErrorList
          {...shared}
          title={texts.t("workbench.errors.caught")}
          {...(entry && !report ? { current: entry } : {})}
          hrefOf={hrefOf}
        />
      </>
    ),
    page: report ? (
      <ReportDetail
        key={report}
        {...page}
        {...names}
        id={report}
        {...(app.repository ? { repository: app.repository } : {})}
      />
    ) : entry ? (
      <ErrorDetail {...page} id={entry} app={app} />
    ) : (
      <ErrorsLead texts={texts} narrow={narrow} reports />
    ),
  };
}
