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
export { SILENT, type Rights, type Areas, type Logger, type CountSource } from "./ports.js";
