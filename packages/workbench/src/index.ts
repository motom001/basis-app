/** @basis-app/workbench in the browser (React API; Preact apps alias `react` to `preact/compat`). */
export {
  createRouter,
  usePageBelow,
  type Router,
  type RouterOptions,
  type Where,
} from "./web/router.js";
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
  type OverviewCount,
} from "./areas.js";
export {
  ERRORS_AREA,
  LOG_AREA,
  STANDARD_AREAS,
  standardAreas,
  VERSIONS_AREA,
  type StandardArea,
  type StandardShow,
} from "./standard.js";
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
export { WorkArea, type WorkAreaProps } from "./web/WorkArea.js";
export {
  Navigation,
  navigationGroups,
  type NavigationProps,
  type NavigationParts,
  type Notice,
  type JobMark,
  type Shown,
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
export type { Counts, CountValue } from "./server/counts.js";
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
  type OverviewSuggestion,
  type ShownSuggestion,
  type Acceptance,
  type Accepted,
  type Arranged,
  type LiftCause,
} from "./overview.js";
export {
  Overview,
  OverviewNotices,
  AcceptedNotices,
  useOverview,
  OverviewLoadError,
  type OverviewProblem,
  overviewApi,
  type OverviewApi,
  type OverviewState,
  type NoticeOptions,
  type NoticeView,
} from "./web/Overview.js";
export type { OverviewAnswer } from "./server/overview.js";
export {
  readInstallation,
  readOwn,
  forEveryone,
  visibleFor,
  viewFrom,
  allVisible,
  navigationOrder,
  storedOrder,
  type NavigationOrder,
  type StoredOrder,
  type InstallationView,
  type OwnView,
  type ViewAnswer,
} from "./customise.js";
export {
  CustomisePage,
  CustomiseForm,
  type CustomiseFormProps,
  type CustomiseSaveBar,
  HiddenAreas,
  HiddenNote,
  useView,
  viewApi,
  type ViewApi,
  type ViewState,
} from "./web/Customise.js";
export { manualHref, safeLink, type HelpInfo, type HelpMode } from "./help.js";
export { SupportLink, WorkbenchFoot, HelpSetting, helpApi } from "./web/Foot.js";
export {
  BASES,
  BRAND,
  BUILT_IN_DESIGNS,
  DESIGNS,
  DESIGNS_AREA,
  contrast,
  designCss,
  isColour,
  mix,
  palette,
  readable,
  type Base,
  type Brand,
  type AppBrand,
  type Design,
  type DesignInput,
  type DesignSummary,
} from "./designs.js";
export {
  applyDesign,
  rescue,
  lookApi,
  useLook,
  BrandMark,
  brandTitle,
  designsApi,
  useDesigns,
  designName,
  Swatches,
  DesignList,
  DesignEditor,
  MyDesign,
  DesignRequestError,
  type Look,
  type LookApi,
  type DesignsApi,
  type DesignsState,
  type DesignListAnswer,
} from "./web/Designs.js";
export {
  REGION,
  REGION_AREA,
  DEFAULT_REGION,
  DEFAULT_FORMATS,
  DEFAULT_TIME_ZONE,
  TIME_ZONES,
  DATE_FORMATS,
  TIME_FORMATS,
  NUMBER_FORMATS,
  CURRENCY_POSITIONS,
  PHONE_FORMATS,
  WEEK_STARTS,
  isTimeZone,
  readRegion,
  readFormats,
  regionFormat,
  type Region,
  type Formats,
  type RegionFormat,
  type WeekStart,
} from "./region.js";
export {
  GERMANY,
  BUILT_IN_HOLIDAYS,
  easterSunday,
  holidaysOf,
  holidaySource,
  checkHolidayRules,
  localName,
  type HolidayRules,
  type HolidayRule,
  type HolidaySource,
  type LocalName,
} from "./holidays.js";
export type { RegionAnswer } from "./server/region.js";
export {
  regionApi,
  useRegion,
  useRegionFormat,
  RegionPage,
  type RegionApi,
  type RegionState,
} from "./web/Region.js";
export { HealthPage, type HealthPageProps } from "./health/HealthPage.js";
export {
  HEALTH_AREA,
  sustainedHigh,
  toBytes,
  checkStorageSettings,
  STORAGE_DEFAULT,
  type HealthAnswer,
  type LoadState,
  type Sample,
  type StorageState,
  type StorageSettings,
  type FolderState,
  type ProcessList,
  type ProcessState,
  type WorkerState,
  type SlowQuery,
} from "./health/health.js";
export { ServicesPage, type ServicesPageProps } from "./services/ServicesPage.js";
// AI assistants: connect them and see, disconnect the approved ones (#280)
export {
  AiAssistantsPage,
  onlyLocal,
  serverName as aiServerName,
  type AiAssistantsPageProps,
  type AiAssistantsAnswer,
  type ApprovedAiAssistant,
  type AiSystem,
  useAiAssistants,
  type AiAssistantsView,
  type UseAiAssistantsOptions,
} from "./ai-assistants/AiAssistantsPage.js";
// In three columns, tidy like Users (#324)
export {
  AiAssistantList,
  AiAssistantPage,
  NEW_AI_ASSISTANT,
  type AiAssistantListProps,
  type AiAssistantPageProps,
} from "./ai-assistants/AiAssistantsArea.js";
// Tools: every tool of the packages, to look through and call over the REST API (ADR 0005)
export { ToolList, ToolPage } from "./tools/ToolsPage.js";
export { CallList, CallPage } from "./calls/CallsPage.js";
export { CALL_LOG_AREA, CallsSettingsPage } from "./calls/CallsSettings.js";
export { BlockCall, rightsColumnOf } from "./calls/BlockCall.js";
export { ApiKeyList, ApiKeyPage } from "./api-keys/ApiKeysArea.js";
export {
  expired as apiKeyExpired,
  filterKeys as filterApiKeys,
  levelOf as apiKeyLevelOf,
  useApiKeys,
  type AdminApiKey,
  type AllApiKeysAnswer,
  type ApiKeysView,
} from "./api-keys/apiKeys.js";
export { RightsSummary } from "./ai-assistants/RightsSummary.js";
export { useCalls } from "./calls/useCalls.js";
export {
  callOf,
  callerKey,
  callerKindOf,
  callsOfHref,
  callsWithResultHref,
  filterCalls,
  toolParts,
  type CallEntry,
  type CallerKind,
  type CallFilter,
  type CallLogLine,
  type CallResult as ToolCallResult,
  type CallsAnswer,
  type CallRaw,
  type CallsSettings,
  type CallsSettingsAnswer,
  type CallStepLine,
  type CallsFound,
  type CallsSearched,
  type CallsView,
} from "./calls/calls.js";
export {
  callUrl as toolCallUrl,
  curlOf as toolCurlOf,
  levelOf as toolLevelOf,
  operationsOf as toolOperationsOf,
  useTools,
  valuesOf as toolValuesOf,
  type OpenApiDocument,
  type ToolField,
  type ToolOperation,
  type ToolsView,
  type Viewers as ToolViewers,
} from "./tools/tools.js";
export {
  figures,
  percentile,
  type Call,
  type CallResult,
  type KeptCall,
  type ServiceLine,
  type ServicesAnswer,
} from "./services/services.js";
export { VersionsPage, type VersionsPageProps } from "./versions/VersionsPage.js";
export {
  usePackages,
  useRows as usePackageRows,
  PackageList,
  PackagePage,
  PackageRequestError,
  type UsePackagesOptions,
  type PackagesView,
  type PackageListProps,
  type PackagePageProps,
} from "./packages/PackagesPage.js";
export {
  CONNECTIONS_AREA,
  NEW_CONNECTION,
  useConnections,
  ConnectionList,
  ConnectionPage,
  ConnectionMark,
  connectionParts,
  connectionEntry,
  connectionOf,
  connectionPresetOf,
  connectionPresetQuery,
  suggestedConnectionName,
  type ConnectionPreset,
  type ConnectionsView,
} from "./packages/ConnectionsPage.js";
export { ConnectionWizard, type ConnectionWizardProps } from "./packages/ConnectionWizard.js";
export {
  PACKAGE_PAGES,
  isPackagePage,
  offeredPackages,
  packageRows,
  type PackagesAnswer,
  type PackageItemAnswer,
  type InstancesAnswer,
  type ConnectionState,
  connectionState,
  type PackageRow,
  type PackagePage as PackageSidePage,
  type PackageStateLine,
  type Offered,
  type StoredDataEntry,
} from "./packages/packages.js";
export {
  compareVersions,
  compareComponents,
  summarise,
  supportSummary,
  componentsToCsv,
  componentsFromCsv,
  checkLicences,
  componentGraph,
  componentRef,
  partOf,
  type ComponentGraph,
  type ComponentPart,
  type LicenceCount,
  type BuildInfo,
  type RuntimeInfo,
  type InstalledPackage,
  type Component,
  type ComponentChanges,
  type ComponentsSummary,
  type Comparison,
  type CheckStatus,
  type LicencePolicy,
  type LicenceProblem,
  type VersionsAnswer,
} from "./versions/versions.js";
export {
  ErrorList,
  ErrorDetail,
  ErrorsLead,
  type ErrorListProps,
  type ErrorDetailProps,
} from "./errors/ErrorsPage.js";
export { installErrorReporter, type Reporter, type ReporterOptions } from "./errors/reporter.js";
export { COUNTS_CHANGED, countsChanged, countsChangedOnChange } from "./web/changed.js";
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
export {
  LANGUAGES,
  LANGUAGES_AREA,
  SOURCE_LANGUAGE,
  BUILT_IN_LANGUAGES,
  BUILT_IN_LOCALES,
  DEFAULT_LANGUAGES,
  readLanguageSetting,
  languageFor,
  languageName,
  checkPackTexts,
  coverage,
  placeholders,
  withoutPlural,
  type LanguageSetting,
  type LanguagePack,
  type Coverage,
} from "./languages.js";
export type {
  LanguagesAnswer,
  LanguageLook,
  LanguageEntry,
  PackTexts,
} from "./server/languages.js";
export {
  languagesApi,
  useLanguages,
  LanguagesPage,
  languageApi,
  useLanguage,
  MyLanguage,
  LanguageRequestError,
  type LanguagesApi,
  type LanguagesState,
  type LanguageApi,
  type AskRemove,
} from "./web/Languages.js";
export type { AskButton, AskFirst } from "./web/ask.js";
export {
  ReportProblem,
  MyReports,
  ReportList,
  ReportDetail,
  type ReportProblemProps,
  type MyReportsProps,
  type ReportListProps,
  type ReportDetailProps,
} from "./report/ReportPage.js";
export { ReportDialog } from "./report/ReportDialog.js";
export { errorsArea, type ErrorsAreaProps } from "./report/errorsArea.js";
export { collectDetails, type DetailsSources } from "./report/details.js";
export {
  createPageTrail,
  cleanPath,
  reportIssue,
  reportText,
  type PageTrail,
  type Report,
  type MyReport,
  type TechnicalDetails,
} from "./report/report.js";
export {
  useLog,
  LogList,
  LogDetail,
  moduleName,
  type LogView,
  type LogListProps,
  type LogDetailProps,
  type LogFilterState,
  type UseLogOptions,
} from "./log/LogPage.js";
export { LoggingPage, type LoggingPageProps } from "./log/LoggingPage.js";
export { LOGGING_AREA } from "./log/area.js";
export type { LogSettings, LogSettingsAnswer } from "./log/settings.js";
export {
  LEVELS,
  BASE_MODULES,
  type Level as LogLevel,
  entryTitle,
  type LogEntry,
  type LogAnswer,
  type DebugState,
} from "./log/log.js";
export {
  TimingPanel,
  DeveloperModeSwitch,
  type TimingPanelProps,
  type DeveloperModeSwitchProps,
} from "./timing/TimingPanel.js";
export {
  createMeasurement,
  type Measurement,
  type MeasurementOptions,
  type PageTiming,
} from "./timing/measurement.js";
export { readServerTiming, timingText, type RequestTiming } from "./timing/timing.js";
export {
  TOURS,
  TIPS,
  TOURS_AREA,
  TIPS_AREA,
  OWN,
  OFFER_DAYS,
  localise,
  speaks,
  tourFor,
  tipFits,
  tipOfTheDay,
  tipAction,
  isNew,
  type Origin,
  type Audience,
  type TourStart,
  type Localised,
  type Anchor,
  type Tour,
  type TourStep,
  type Tip,
  type TipData,
  type TipAction,
  type TipMemory,
  type ShownTour,
  type ShownStep,
  type ShownTip,
  type DiscoverState,
  type WorkbenchTour,
  type WorkbenchTip,
  type ToursAnswer,
  type TipsAnswer,
  type TourCheck,
  type LineError,
} from "./discover/discover.js";
export {
  createDiscover,
  useDiscover,
  useRunning,
  anchor,
  findAnchor,
  waitForAnchor,
  onAnchorWanted,
  highlight,
  ANCHOR_ATTRIBUTE,
  type Discover,
  type DiscoverOptions,
  type Running,
} from "./discover/state.js";
export { TourPlayer, lightFor, type TourPlayerProps } from "./discover/TourPlayer.js";
export {
  TipOfTheDay,
  DiscoverPage,
  useFirstVisit,
  type TipOfTheDayProps,
  type DiscoverPageProps,
} from "./discover/TipOfTheDay.js";
export {
  DiscoverTools,
  tryTour,
  tryTip,
  pickAnchor,
  pickedAnchor,
  type DiscoverToolsProps,
} from "./discover/tools.js";
export {
  TourList,
  TourDetail,
  NEW_TOUR,
  type TourListProps,
  type TourDetailProps,
} from "./discover/ToursPage.js";
export {
  TipList,
  TipDetail,
  NEW_TIP,
  type TipListProps,
  type TipDetailProps,
} from "./discover/TipsPage.js";
export { AnchorHelp } from "./discover/AnchorHelp.js";
// assistant at the bottom right (#180)
export {
  Assistant,
  Figure as AssistantFigure,
  mkdocsManual,
  type AssistantAnswer,
  type AssistantAsk,
  type AssistantExchange,
  type AssistantManual,
  type AssistantProps,
  type AssistantSource,
  type AssistantTab,
} from "./assistant/Assistant.js";
export {
  folded as foldForSearch,
  headingAnchor,
  manualFromMarkdown,
  manualFromMkdocs,
  searchManual,
  type ManualHit,
  type ManualSection,
  type TextPart,
} from "./assistant/manual.js";
export { AboutDialog, type AboutApp } from "./account/AboutDialog.js";
export { MyAccountDialog } from "./account/MyAccountDialog.js";
export { MyAccount, type MyAccountProps, type AccountExtraSection } from "./account/MyAccount.js";
export {
  ACCOUNT_SECTIONS,
  DEFAULT_ACCOUNT_API,
  FONT_SIZES,
  AccountRequestError,
  applyFontSize,
  readFontSize,
  saveFontSize,
  deviceName,
  type AccountAnswer,
  type AccountApi,
  type AccountSection,
  type FontSize,
  type OwnAccount,
  type SessionLine,
  type ConnectedApp,
  type PasskeyLine,
  type ApiKeyLine,
} from "./account/account.js";
export { RIGHTS_AREA, RightsPage, type RightsPageProps } from "./rights/RightsPage.js";
export {
  markOf as rightsMarkOf,
  visibleRows as rightsVisibleRows,
  type Grant as RightsGrant,
  type Level as RightsLevel,
  type Mark as RightsMark,
  type MatrixColumn as RightsMatrixColumn,
  type MatrixRow as RightsMatrixRow,
  type Right,
  type RightsAnswer,
  type TableCell as RightsTableCell,
  type TableChange as RightsTableChange,
} from "./rights/matrix.js";

// users and system accounts (#174)
export {
  ACTIVE_MINUTES,
  NO_ABSENCE,
  SIGN_IN_PROTECTION_AREA,
  USERS_AREA,
  UsersProblem,
  activeNow as userActiveNow,
  awayOn,
  deviceOf,
  managesAll,
  mayManage,
  userState,
  usersApi,
  type Absence,
  type AssistantAccountRow,
  type IssuedLink,
  type ServiceAccountRow,
  type ServiceAccountsAnswer,
  type SessionLine as UserSessionLine,
  type UserChange,
  type UserRow,
  type UsersApi,
  type UserState,
} from "./users/users.js";
export {
  NewUser,
  ServiceAccountDetail,
  UserDetail,
  UserList,
  UsersLead,
  assistantEntry,
  isAssistantEntry,
  isSystemEntry,
  systemEntry,
  useUsers,
  type ServiceAccountDetailProps,
  type UserDetailProps,
  type UserListProps,
  type UsersState,
} from "./users/UsersPage.js";
export { SetUpNotice, type SetUpNoticeProps } from "./users/SetUpNotice.js";
export {
  SignInProtection,
  type Requirement as SignInRequirement,
  type SignInProtectionProps,
} from "./users/SignInProtection.js";
export {
  SignInProtectionPage,
  SignInProvider,
  type LockedSignIn,
  type SignInProtectionAnswer,
  type SignInProtectionPageProps,
  type SignInProviderProps,
} from "./users/SignInProtectionPage.js";
export {
  PasswordOffSetting,
  type PasswordOffAnswer,
  type PasswordOffSettingProps,
} from "./users/PasswordOffSetting.js";
// backup page (#200)
export {
  BackupPage,
  useBackup,
  type BackupPageProps,
  type BackupState,
} from "./backup/BackupPage.js";
export type { BackupOnOff, BackupOnOffView } from "./backup/OnOff.js";
export type { BackupSaveBar, BackupSaving } from "./backup/SaveSlot.js";
export type { BackupListSlots } from "./backup/BackupList.js";
export type {
  BackupSectionId,
  BackupSectionProps,
  BackupSectionView,
} from "./backup/BackupSection.js";
export { backupApi, BackupRequestError, type BackupApi } from "./backup/api.js";
export {
  backupNotices,
  backupCard,
  deleteQuestion as backupDeleteQuestion,
  projection as backupProjection,
  REASON_MAX as BACKUP_REASON_MAX,
  type BackupAnswer,
  type BackupEntry,
  type BackupMetadata,
  type BackupPlan,
  type BackupRun,
  type BackupStatus,
  type BackupStorage,
  type BackupNoticeOptions,
  type Comparison as BackupComparison,
  type RestoreRun as BackupRestoreRun,
  type TestPlan as BackupTestPlan,
  type ServerText as BackupServerText,
} from "./backup/backup.js";
// backup page: off-site copy (#201) and the key from the emergency sheet (#202)
export {
  offsiteApi as backupOffsiteApi,
  offsiteNotices as backupOffsiteNotices,
  type OffsiteApi as BackupOffsiteApi,
  type OffsiteAnswer as BackupOffsiteAnswer,
  type OffsiteStatus as BackupOffsiteStatus,
  type OffsiteTarget as BackupOffsiteTarget,
  type OffsiteTargetInput as BackupOffsiteTargetInput,
  type CopyState as BackupCopyState,
  type FetchRun as BackupFetchRun,
  type RemoteBackup as BackupRemoteBackup,
} from "./backup/offsite.js";
export {
  defaultKeyChoice as backupDefaultKeyChoice,
  type KeyCheck as BackupKeyCheck,
  type RestoreKeyChoice as BackupRestoreKeyChoice,
  type RestoreKeyOutcome as BackupRestoreKeyOutcome,
  type RestoreSummary as BackupRestoreSummary,
} from "./backup/backup.js";
// what waits for a person's yes, and their notifications (#561)
export { ApprovalsPage, type ApprovalsPageProps } from "./approvals/ApprovalsPage.js";
export {
  APPROVALS_AREA,
  type ActiveRelease,
  type ApprovalsAnswer,
  type PushAnswer,
  type PushDeviceView,
  type WaitingApproval,
} from "./approvals/approvals.js";
export {
  browserPush,
  type PushBrowser,
  type PushState,
  type PushSupport,
  rememberPushDevice,
  renewPush,
  switchPushOn,
} from "./approvals/push.js";
// maintenance mode (#557)
export { MaintenancePage, type MaintenancePageProps } from "./maintenance/MaintenancePage.js";
export {
  MAINTENANCE_AREA,
  type MaintenanceAnswer,
  type MaintenanceSession,
} from "./maintenance/maintenance.js";
// trusted people on the emergency sheet (#350)
export {
  TrustedPeople,
  type TrustedPeopleProps,
  type TrustedPeopleState,
  type TrustedPersonView,
} from "./trusted-people/TrustedPeople.js";
export {
  STANDARD_SETTINGS,
  searchedWords,
  searchWorkbench,
  type SearchEntry,
  type SearchGroup,
  type SearchHit,
} from "./search.js";
export type { SearchAnswer, SearchManualAnswer } from "./server/search.js";
export { useWorkbenchSearch } from "./web/search.js";
