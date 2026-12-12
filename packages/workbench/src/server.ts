/** @basis-app/workbench on the server: Web `Request` → `Response`, no framework. */
export {
  createWorkbenchServer,
  type WorkbenchServer,
  type WorkbenchServerOptions,
  type FrameAnswer,
} from "./server/handler.js";
export { workbenchCounts, type Counts } from "./server/counts.js";
export {
  rule,
  pageRule,
  areasOfRoute,
  mayUseRoute,
  unboundRoutes,
  areasWithoutRoute,
  unknownAreasInRules,
  EVERYONE,
  FULL_ADMIN,
  type Method,
  type RouteRule,
} from "./server/routes.js";
export {
  createAreaList,
  OVERVIEW,
  CUSTOMISE,
  DEFAULT_GROUPS,
  DEFAULT_LEVELS,
  type Area,
  type AreaDefinition,
  type AreaList,
} from "./areas.js";
export { createTexts, WORKBENCH_TEXTS, type Texts } from "./texts/texts.js";
export {
  SILENT,
  memoryStore,
  type Rights,
  type Areas,
  type Logger,
  type CountSource,
  type Store,
  type AppInfo,
  type OverviewSource,
} from "./ports.js";
export { createOverview, OverviewError, type OverviewAnswer } from "./server/overview.js";
export type { OverviewNotice, OverviewCard, Accepted, Acceptance, Level } from "./overview.js";
export { createViews, ViewError } from "./server/customise.js";
export type { InstallationView, OwnView, ViewAnswer } from "./customise.js";
export { manualHref, safeLink, type HelpInfo, type HelpMode } from "./help.js";
export {
  BASES,
  BUILT_IN_DESIGNS,
  DESIGNS,
  DESIGNS_AREA,
  checkLogo,
  cleanDesign,
  designCss,
  isSvg,
  palette,
  type Base,
  type Brand,
  type Design,
  type DesignInput,
} from "./designs.js";
export { createDesigns, DesignError, type Look, type DesignList } from "./server/designs.js";
export {
  REGION,
  REGION_AREA,
  DEFAULT_REGION,
  readRegion,
  regionFormat,
  isTimeZone,
  type Region,
  type Formats,
  type RegionFormat,
} from "./region.js";
export {
  GERMANY,
  BUILT_IN_HOLIDAYS,
  easterSunday,
  holidaysOf,
  holidaySource,
  checkHolidayRules,
  type HolidayRules,
  type HolidaySource,
} from "./holidays.js";
export { createRegions, RegionError, type RegionAnswer } from "./server/region.js";
