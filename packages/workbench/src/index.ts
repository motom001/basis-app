/** @basis-app/workbench in the browser (React API; Preact apps alias `react` to `preact/compat`). */
export {
  createAreaList,
  areaKey,
  groupKey,
  OVERVIEW,
  CUSTOMISE,
  DEFAULT_GROUPS,
  DEFAULT_LEVELS,
  type Area,
  type AreaDefinition,
  type AreaList,
  type AreaListOptions,
} from "./areas.js";
export {
  parseLocation,
  phoneStep,
  phoneBack,
  phoneAreasHref,
  PHONE_UP_TO,
  type WorkbenchLocation,
  type PhoneStep,
  type PhoneBack,
} from "./location.js";
export {
  createTexts,
  WORKBENCH_TEXTS,
  type Texts,
  type Dictionary,
  type TextValues,
} from "./texts/texts.js";
export { Workbench, type WorkbenchProps, type AreaContent } from "./web/Workbench.js";
export {
  Navigation,
  navigationGroups,
  type NavigationProps,
  type Notice,
} from "./web/Navigation.js";
export { PageHead, PhoneHead } from "./web/PageHead.js";
export {
  useFrame,
  fetchFrame,
  useWorkbench,
  WorkbenchContext,
  type FrameState,
  type WorkbenchContextValue,
} from "./web/frame.js";
export { useNarrow } from "./web/narrow.js";
export type { FrameAnswer } from "./server/handler.js";
export type { Counts } from "./server/counts.js";
export {
  arrange,
  byLevel,
  acceptable,
  checkAcceptance,
  noticesPerArea,
  LEVEL_ORDER,
  NOTICE_KEY,
  REASON_MAX,
  type Level,
  type Text,
  type OverviewNotice,
  type OverviewCard,
  type Acceptance,
  type Accepted,
  type Arranged,
  type LiftCause,
} from "./overview.js";
export {
  Overview,
  useOverview,
  overviewApi,
  type OverviewApi,
  type OverviewState,
} from "./web/Overview.js";
export type { OverviewAnswer } from "./server/overview.js";
export {
  readInstallation,
  readOwn,
  forEveryone,
  visibleFor,
  viewFrom,
  allVisible,
  type InstallationView,
  type OwnView,
  type ViewAnswer,
} from "./customise.js";
export {
  CustomisePage,
  HiddenNote,
  useView,
  viewApi,
  type ViewApi,
  type ViewState,
} from "./web/Customise.js";
export {
  ErrorList,
  ErrorDetail,
  ErrorsLead,
  type ErrorListProps,
  type ErrorDetailProps,
} from "./errors/ErrorsPage.js";
export { installErrorReporter, type Reporter, type ReporterOptions } from "./errors/reporter.js";
export {
  scrub,
  fingerprint,
  githubIssueUrl,
  errorIssue,
  type ErrorGroup,
  type ErrorInput,
  type ErrorSource,
  type IssueDraft,
} from "./errors/errors.js";
