/**
 * @basis-app/packages: the package manager on the server (ADR 0002). Catalogues, signatures and publishers come
 * first; install, update, remove, the offline bundle and the WebAssembly runner follow.
 */
export type {
  Actor,
  AppInfo,
  ContentKind,
  Contents,
  Logger,
  LogFields,
  LogSay,
  ProjectKey,
  Rights,
  Store,
  Texts,
} from "./ports.js";
export { PackageError } from "./errors.js";
export * from "./ids.js";
export * from "./versions.js";
export * from "./catalogue.js";
export * from "./catalogue-details.js";
export * from "./signature.js";
export * from "./fetch.js";
export * from "./publisher.js";
export * from "./catalogues.js";
export * from "./suggest.js";
export { packageTexts, TEXTS_DE, TEXTS_EN } from "./texts.js";
export { memoryLogger, memoryStore, type LogLine } from "./memory.js";
export {
  checkModule,
  loadModule,
  ModuleError,
  PAGE,
  HOST_FUNCTIONS,
  DMS_HOST_FUNCTIONS,
  type HostFunction,
  type ModuleCheck,
} from "./runner/module.js";
export {
  runInWorker,
  DEFAULT_LIMITS,
  type CallOptions,
  type CallResult,
  type HostAnswer,
  type HostRequest,
  type Limits,
  type RunnerHost,
} from "./runner/run.js";
export {
  defaultEngine,
  LocalEngine,
  ProcessEngine,
  type CallEngine,
  type EngineCall,
  type ProcessEngineOptions,
} from "./runner/engine.js";
export type { ApiRequest, RunnerApp, ServiceAccounts } from "./ports.js";
export {
  readCode,
  rightsPoints,
  needsConfirmation,
  hasNetwork,
  publicAddresses,
  CODE_MAX,
  TEST_TYPES_MAX,
  fileTypeFits,
  type PackageTest,
  type PackageCode,
  type RightsPoint,
  type CodeProblem,
} from "./runner/code.js";
export { packageHost, dataKey, type HostOptions } from "./runner/host.js";
export {
  netTarget,
  userTarget,
  type NetTarget,
  packageNetwork,
  probeCertificate,
  normalFingerprint,
  certificateNames,
  namesCover,
  CertificateChanged,
  type CertificateInfo,
  type TrustedName,
  NET_MAX,
  type NetworkGrant,
  type NetLogEntry,
} from "./runner/network.js";
export { type NetRaw, type RawBody, RAW_BODY_MAX, RAW_MAX, rawMasker } from "./runner/raw.js";
export { addressKind, addressAllowed, type AddressKind } from "./runner/addresses.js";
export { publicSuffix, registrableDomain } from "./runner/public-suffix.js";
export {
  Bundler,
  BUNDLE_TIMES,
  REASONS_MAX,
  type BundleTimes,
  type Timers,
} from "./runner/bundler.js";
export {
  PackageRunner,
  type ConnectionCheck,
  HISTORY_LINES,
  HISTORY_DAYS,
  historyKey,
  switchedOffKey,
  REFUSAL_LIMIT,
  REFUSAL_MINUTES,
  type SwitchedOff,
  type PackageUsage,
  type TestFile,
  type TestResult,
  TEST_FILE_MAX,
  type RunnablePackage,
  type RunnableInstance,
  withInstance,
  type PackageState,
  type HistoryLine,
  type RunnerOptions,
  type CallInput,
} from "./runner/manager.js";
export {
  readZip,
  writeZip,
  zipNames,
  ZipError,
  PACKAGE_ZIP_LIMITS,
  type ZipLimits,
  type ZipPart,
} from "./zip.js";
export * from "./bundle.js";
export {
  readManifest,
  parseManifestText,
  BUILT_IN_KINDS,
  LICENCES,
  type Manifest,
  type ManifestProblem,
} from "./manifest.js";
export {
  PackageManager,
  settingsKey,
  instancesKey,
  DEFAULT_INSTANCE,
  INSTANCES_MAX,
  INSTANCE_ID,
  allowsInstances,
  needsSettings,
  instanceIdOf,
  perUser,
  userInstanceId,
  homeHostsKey,
  HOME_HOSTS_MAX,
  type ConnectedUser,
  type PackageInstance,
  type PackageSettings,
  type PairingDevice,
  type PairingResult,
  type KnownNetwork,
  NETWORKS_MAX,
  type AddressCertificate,
  CERTIFICATES_KEY,
  type TrustedCertificate,
  type TrustedCertificateEntry,
  type CertificateUse,
  INSTALLED_KEY,
  HISTORY_KEY,
  HISTORY_MAX,
  PLAN_TTL_MS,
  missingTextLanguages,
  contentsKey,
  readmeKey,
  type PackageReadme,
  moduleKey,
  type ManagerOptions,
  type InstallRequest,
  type Confirmations,
} from "./manager/manager.js";
export { checkArchive, ArchiveError, type CheckedPackage } from "./manager/archive.js";
export type * from "./manager/types.js";
export type { Blobs, ContentChange, PackageRef } from "./ports.js";
export { memoryBlobs } from "./memory.js";
export {
  PackageUpdates,
  updatesFor,
  UPDATE_SETTINGS_KEY,
  UPDATES_FOUND_KEY,
  DAY_MS,
  type UpdateSettings,
  type UpdateSearch,
  type UpdatesOptions,
} from "./manager/updates.js";
export {
  SETTING_TYPES,
  SETTINGS_MAX,
  readSettings,
  checkSettings,
  checkValue,
  settingDefaults,
  type SettingType,
  type SettingField,
  type SettingOption,
  type SettingValue,
  type SettingProblem,
} from "./runner/settings.js";
export { type PackagePairing, type PairingInfo, readPairing } from "./runner/pairing.js";
export {
  LOOKUP_MAX,
  readLookup,
  type LookupColumn,
  type LookupEntry,
  type LookupResult,
} from "./runner/lookup.js";
export {
  checkRange,
  checkRanges,
  rangeEntries,
  type RangeCheck,
  type RangeInfo,
  type RangeProblem,
} from "./runner/ranges.js";
export {
  readTools,
  toolAnswer,
  toolRightsProblems,
  toolSync,
  ToolFailed,
  TOOLS_MAX,
  TOOL_SCHEMA_MAX,
  type PackageTool,
  type ToolAnswer,
  type ToolInputSchema,
  type AssistantLevel,
  type ToolLevel,
  type ToolRight,
  type ToolRights,
  type ToolTarget,
} from "./runner/tools.js";
export type { PackageToolHandle, CallStep } from "./runner/manager.js";
