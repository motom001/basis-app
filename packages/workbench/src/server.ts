/** @basis-app/workbench on the server: Web `Request` → `Response`, no framework. */
export {
  createWorkbenchServer,
  type WorkbenchServer,
  type WorkbenchServerOptions,
  type FrameAnswer,
} from "./server/handler.js";
export { workbenchCounts, type Counts, type CountValue } from "./server/counts.js";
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
  type OverviewCount,
} from "./areas.js";
export { createTexts, WORKBENCH_TEXTS, type Texts } from "./texts/texts.js";
export {
  SILENT,
  memoryStore,
  type Rights,
  type Areas,
  type Logger,
  type LogMessage,
  type CountSource,
  type Store,
  type AppInfo,
  type OverviewSource,
} from "./ports.js";
export {
  createOverview,
  OverviewError,
  SUGGESTIONS_SHOWN,
  type OverviewAnswer,
} from "./server/overview.js";
export type {
  OverviewNotice,
  OverviewCard,
  OverviewSuggestion,
  ShownSuggestion,
  Accepted,
  Acceptance,
  Level,
} from "./overview.js";
export type {
  ManualSource,
  SearchAnswer,
  SearchManualAnswer,
  WorkbenchSearch,
  WorkbenchSearchSource,
} from "./server/search.js";
export type { SearchEntry } from "./search.js";
export { manualFolder, manualIndex } from "./server/manual.js";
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
  type AppBrand,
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
export {
  createHealthServer,
  type HealthServer,
  type HealthServerOptions,
  type HealthNotice,
} from "./health/server.js";
export {
  createLoadSampler,
  readCgroup,
  readNetwork,
  readPss,
  readServerCpu,
  readServerMemory,
  type LoadSampler,
  type LoadOptions,
} from "./health/load.js";
export {
  createSystemHealth,
  type SystemHealth,
  type SystemHealthOptions,
} from "./health/system.js";
export { mountedFolders, readMounts } from "./health/mounts.js";
export {
  createStorageWatch,
  type Folder,
  type StorageWatch,
  type SettingsStore,
} from "./health/storage.js";
export { createWorkerBoard, QueueFull, type WorkerBoard, type Queue } from "./health/workers.js";
export type { HealthAnswer, WorkerState, SlowQuery } from "./health/health.js";
export {
  createServicesServer,
  type ServicesServer,
  type ServicesServerOptions,
  type ServicesNotice,
} from "./services/server.js";
export {
  createServiceMeter,
  type ServiceMeter,
  type MeterOptions,
  type Probe,
  type CallKind,
} from "./services/meter.js";
export {
  memoryCallStore,
  sqliteCallStore,
  type CallStore,
  type SqliteDatabase,
} from "./services/store.js";
export type { Call, KeptCall, ServicesAnswer } from "./services/services.js";
export {
  createVersionsServer,
  installedVersion,
  newerVersionCounter,
  readRuntime,
  type VersionsServer,
  type VersionsServerOptions,
} from "./versions/server.js";
export {
  apkComponents,
  apkFromDatabase,
  apkFromList,
  bundledComponents,
  componentsFromFile,
  installedComponents,
  licenceOf,
  runtimeComponent,
  sourceOf,
  type BundledEntry,
  type InstalledOptions,
} from "./versions/inventory.js";
export {
  checkForUpdates,
  fetchJson,
  type FetchJson,
  type LatestVersion,
} from "./versions/check.js";
export {
  channelOf,
  registryLatestVersion,
  type RegistryVersionOptions,
} from "./versions/registry.js";
export {
  APP_REF,
  IMAGE_REF,
  checkLicences,
  componentGraph,
  componentRef,
  partOf,
  componentsFromCsv,
  componentsToCsv,
  type BuildInfo,
  type Component,
  type LicencePolicy,
  type VersionsAnswer,
} from "./versions/versions.js";
export {
  createErrorsServer,
  type ErrorsServer,
  type ErrorsServerOptions,
  type ErrorsCard,
} from "./errors/server.js";
export { memoryErrorStore, sqliteErrorStore, type ErrorStore } from "./errors/store.js";
export type { ErrorGroup, ErrorInput } from "./errors/errors.js";
export {
  LANGUAGES,
  LANGUAGES_AREA,
  SOURCE_LANGUAGE,
  BUILT_IN_LANGUAGES,
  BUILT_IN_LOCALES,
  readLanguageSetting,
  languageFor,
  checkPackTexts,
  coverage,
  type LanguageSetting,
  type LanguagePack,
  type Coverage,
} from "./languages.js";
export {
  createLanguages,
  LanguageError,
  type LanguagesAnswer,
  type LanguageLook,
  type PackTexts,
} from "./server/languages.js";
export {
  createReportsServer,
  type ReportsServer,
  type ReportsServerOptions,
} from "./report/server.js";
export { memoryReportStore, sqliteReportStore, type ReportStore } from "./report/store.js";
export type { Report, MyReport, TechnicalDetails } from "./report/report.js";
export {
  createLog,
  type Log,
  type LogOptions,
  type LogContext,
  type ModuleLogger,
} from "./log/logger.js";
export { syncDebug, switchDebug } from "./log/debug.js";
export {
  startLog,
  logRequests,
  auditToLog,
  pathForLog,
  type AuditEvent,
  type LogRequestsOptions,
  type RunningLog,
  type StartLogOptions,
} from "./log/start.js";
export { createLogFiles, type LogFiles, type LogFilesOptions } from "./log/files.js";
export { createSyslogSender, type LogSender, type SyslogOptions } from "./log/syslog.js";
export type {
  LogServerTarget,
  LogSettings,
  LogSettingsAnswer,
  LogTrouble,
} from "./log/settings.js";
export {
  createLogServer,
  serveLog,
  logAnswer,
  type LogServer,
  type LogServerOptions,
  type LogCluster,
  type AuditLine,
} from "./log/server.js";
export {
  createCallsServer,
  CALLS_MAX,
  type CallsServer,
  type CallsServerOptions,
  type CallsRequestLog,
} from "./calls/server.js";
export {
  LEVELS,
  withoutSecrets,
  type Level as LogLevel,
  type LogEntry,
  type LogFilter,
} from "./log/log.js";
export {
  createTimer,
  timedStore,
  developerMode,
  type Timer,
  type TimerOptions,
} from "./timing/measure.js";
export {
  createTimingServer,
  type TimingServer,
  type TimingServerOptions,
} from "./timing/server.js";
export { serverTimingHeader, type ServerPhases } from "./timing/timing.js";
export {
  createDiscoverServer,
  packageSources,
  DISCOVER_KEY,
  type DiscoverServer,
  type DiscoverServerOptions,
  type PackageSource,
  type PackageManagerLike,
} from "./discover/server.js";
export { readTours, readTips, checkTourFile, tourYaml } from "./discover/check.js";
export {
  TOURS,
  TIPS,
  TOURS_AREA,
  TIPS_AREA,
  type Anchor as DiscoverAnchor,
  type DiscoverState,
} from "./discover/discover.js";
export { DEMO_ANCHORS, DEMO_APP_TOURS, DEMO_APP_TIPS, DEMO_PACKAGE } from "./discover/demo.js";
export {
  createPackagesServer,
  UPLOAD_MAX,
  type PackagesServer,
  type PackagesServerOptions,
} from "./packages/server.js";
export type {
  PackagesAnswer,
  PackageItemAnswer,
  PackageUsersAnswer,
  StoredDataEntry,
} from "./packages/packages.js";
// packages of users' own connections in "My account" (#396)
export {
  accountPackagesRoutes,
  type AccountPackagesOptions,
  type UserPackage,
} from "./account/packages-server.js";
// backup page (#200)
export {
  createBackupServer,
  type BackupServer,
  type BackupOverviewOptions,
} from "./backup/server.js";
export type { BackupStatus, BackupStorage } from "./backup/backup.js";
// backup page: off-site copy (#201)
export type { OffsiteStatus as BackupOffsiteStatus } from "./backup/offsite.js";
