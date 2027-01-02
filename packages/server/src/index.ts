export { memoryStore } from "./store/memory.js";
export { sqliteStore, type SqliteStoreOptions } from "./store/sqlite.js";
export { reopenableStore, StoreClosed, type ReopenableStore } from "./store/reopenable.js";
export {
  type Account,
  type AccountPatch,
  type AccountRepo,
  type LogEntry,
  type LogInput,
  type LogQuery,
  type LogRepo,
  type LogResult,
  type NewAccount,
  type OAuthAuthMethod,
  type OAuthClient,
  type OAuthClientSource,
  type OAuthGrant,
  type OAuthRepo,
  type OAuthTokens,
  type PasswordRepo,
  type PendingRepo,
  type PendingSignIn,
  type RecoveryRepo,
  type Role,
  type SettingsRepo,
  type ShortEntry,
  type ShortState,
  type TotpRecord,
  type TotpRepo,
  type Session,
  type SessionRepo,
  type StoredPassword,
  type Store,
  StoreConflict,
  type Via,
  normalizeEmail,
} from "./store/types.js";
export { type Clock, systemClock } from "./clock.js";
export { AuditLog } from "./log/audit.js";
export {
  maskSecrets,
  memoryRequestDetails,
  REQUEST_LOG_DEFAULTS,
  REQUEST_LOG_LIMITS,
  RequestLog,
  type RequestCall,
  type RequestDetails,
  type RequestDetailsRepo,
  type RequestLogOptions,
  type RequestLogSettings,
} from "./log/requests.js";
export { HIDDEN, hideSecrets, hideSecretsInText } from "./log/hide.js";
export { sqliteRequestDetails } from "./store/requests-sqlite.js";
export { Forbidden, NotFresh, Refused, type RefusalCode } from "./errors.js";
export {
  Accounts,
  SignedInAs,
  endFreshness,
  refuseSignedInAs,
  requireFresh,
  type Actor,
  type SignedInBy,
  type NewAccountInput,
  type AccountChange,
} from "./accounts/accounts.js";
export { verifyChain } from "./log/chain.js";
export {
  HashBusy,
  hashPassword,
  verifyPassword,
  setTestParameters as setPasswordTestParameters,
} from "./signin/password-hash.js";
export {
  MAX_LENGTH as PASSWORD_MAX_LENGTH,
  MIN_LENGTH as PASSWORD_MIN_LENGTH,
  type PasswordProblem,
} from "./signin/password-policy.js";
export { PasswordSignIn, WeakPassword, type PasswordResult } from "./signin/signin.js";
export {
  SIGN_IN_AS_PREFIX,
  Sessions,
  shortenAddress,
  type RequestContext,
  type SessionOptions,
  type SignInAsRecord,
} from "./signin/sessions.js";
export {
  SIGN_IN_AS_MS,
  SignInAs,
  type SignInAsNotice,
  type SignInAsOptions,
} from "./signin/sign-in-as.js";
export { loadServerKey, seal, unseal, type ServerKey } from "./seal.js";
export {
  SecondFactor,
  type Requirement,
  type RequirementGroup,
  type RequirementState,
  type SecondFactorStatus,
  type SetupStart,
} from "./signin/second-factor.js";
export { SignInFlow, type SignInStep } from "./signin/flow.js";
// the password switched off on purpose, and the password hint (#348)
export {
  PASSWORD_HINT_MAX,
  PasswordOff,
  cleanHint,
  hintRevealsPassword,
  type PasswordOffOptions,
  type PasswordOffStatus,
} from "./signin/password-off.js";
export {
  ACCOUNT_OVERALL,
  Blocked,
  GUARD_DEFAULTS,
  SignInGuard,
  addressKey,
  type ActiveBlock,
  type Attempt,
  type BlockKind,
  type GuardEvents,
  type GuardSettings,
  type Limit,
  type Report,
} from "./signin/guard.js";
export { hashToken, newId, newToken, sameSecret } from "./secrets.js";

// recycle-bin (#34)
export {
  DEFAULT_RETENTION_DAYS,
  MAX_RETENTION_DAYS,
  RecycleBin,
  type BatchResult,
  type ListOptions,
  type PurgeWay,
  type RecycleBinItem,
  type RecycleBinOptions,
} from "./recycle-bin/recycle-bin.js";
export {
  memoryRecycleBinRepo,
  type RecycleBinQuery,
  type RecycleBinRepo,
} from "./recycle-bin/repo.js";
export { RECYCLE_BIN_MIGRATION, sqliteRecycleBinRepo } from "./recycle-bin/sqlite.js";
export { recycleBinRoutes, type RecycleBinRoutesOptions } from "./recycle-bin/routes.js";
export { memorySettings as memoryRecycleBinSettings } from "./recycle-bin/settings.js";
export { text as recycleBinText, texts as recycleBinTexts } from "./recycle-bin/texts.js";
export {
  RecycleBinError,
  type Actor as RecycleBinActor,
  type Clock as RecycleBinClock,
  type ItemKind,
  type ItemRef,
  type LogPort,
  type RecycleBinEntry,
  type SettingsPort,
} from "./recycle-bin/types.js";
// backup (#33)
export { Backups, type BackupsOptions } from "./backup/backups.js";
export {
  Restorer,
  type Comparison,
  type RestoreRun,
  type RestoreSummary,
  type Step as RestoreStep,
} from "./backup/restore.js";
export {
  folderSource,
  sqliteSource,
  type BackupItem,
  type BackupSource,
  type FolderSourceOptions,
  type RestoreHandle,
  type SourceDump,
  type SqliteSourceOptions,
  type StagedSource,
} from "./backup/sources.js";
export {
  BackupError,
  memorySettings as memoryBackupSettings,
  type Actor as BackupActor,
  type AdminNotice,
  type EventLog as BackupEventLog,
  type HeldLock,
  type LocalizedText,
  type Message as BackupMessage,
  type OffsiteHook,
  type Settings as BackupSettings,
} from "./backup/ports.js";
export {
  PLAN_DEFAULT,
  PLAN_NEW,
  TEST_PLAN_DEFAULT,
  keep as backupsToKeep,
  type CheckResult,
  type Kind as BackupKind,
  type ListEntry as BackupListEntry,
  type Metadata as BackupMetadata,
  type Plan as BackupPlan,
  type TestPlan as BackupTestPlan,
} from "./backup/plan.js";
export {
  BASIS_FORMAT as BACKUP_FORMAT,
  type BackupFormat,
  type RawEntry as RawBackupEntry,
} from "./backup/file-format.js";
export {
  fingerprint as keyFingerprint,
  keyFromText,
  type FileHeader as BackupFileHeader,
} from "./backup/format.js";
export {
  type EnvelopeOptions as BackupEnvelopeOptions,
  type SpaceNeeded,
} from "./backup/envelope.js";
export { backupRoutes, type BackupRoutesOptions } from "./backup/http.js";
export { checkBackup, listBackups, startBackup } from "./backup/cli.js";
export { texts as backupTexts, text as backupText } from "./backup/texts.js";
// mail (#35)
export {
  checkPublicUrl,
  cleanSettings as cleanMailSettings,
  defaultDiscovery as defaultMailDiscovery,
  discoverMailServer,
  domainOf,
  explainMailError,
  fromAutoconfig,
  isLocalhost,
  letter,
  MAIL_PROVIDERS,
  MAIL_SECURITY,
  MAIL_SETTINGS_KEYS,
  MailError,
  mailRoutes,
  MailService,
  memorySettings as memoryMailSettings,
  OAUTH_SENDING_SERVERS,
  providerForAddress,
  providerForMx,
  providerForServer,
  senderName,
  senderSuggestion,
  sendToAdmins,
  text as mailText,
  texts as mailTexts,
  type Actor as MailActor,
  type DiscoveredServer,
  type Discovery as MailDiscovery,
  type DiscoveryDeps as MailDiscoveryDeps,
  type EventLog as MailEventLog,
  type MailAttachment,
  type Mailer,
  type MailMessage,
  type MailOAuth,
  type MailProbe,
  type MailProvider,
  type MailRoutesOptions,
  type MailSecurity,
  type MailServiceOptions,
  type MailSettings,
  type MailSettingsView,
  type MailTransport,
  type OAuthMailProvider,
  type OutgoingMail,
  type Recipient as MailRecipient,
  type Secrets as MailSecrets,
  type Settings as MailSettingsPort,
  type TransportConfig as MailTransportConfig,
} from "./mail/index.js";
// maintenance (#36)
export {
  DEFAULT_LEAD_MINUTES as MAINTENANCE_DEFAULT_LEAD_MINUTES,
  DEFAULT_RETRY_AFTER_SECONDS as MAINTENANCE_DEFAULT_RETRY_AFTER_SECONDS,
  MAX_LEAD_MINUTES as MAINTENANCE_MAX_LEAD_MINUTES,
  MAX_TEXT_LENGTH as MAINTENANCE_MAX_TEXT_LENGTH,
  Maintenance,
  MaintenanceError,
  SETTINGS_KEY as MAINTENANCE_SETTINGS_KEY,
  DEFAULT_API_PREFIXES as MAINTENANCE_DEFAULT_API_PREFIXES,
  maintenanceResponse,
  type Actor as MaintenanceActor,
  type EventLog as MaintenanceEventLog,
  type MaintenanceOptions,
  type MaintenanceState,
  type MaintenanceStatus,
  type Pausable,
  type Settings as MaintenanceSettings,
  type Stage as MaintenanceStage,
  type SwitchOnInput as MaintenanceSwitchOnInput,
} from "./maintenance/maintenance.js";
export {
  maintenanceRoutes,
  type MaintenanceAnswer,
  type MaintenanceRoutesOptions,
  type MaintenanceSession,
} from "./maintenance/routes.js";
export {
  createMaintenance,
  type MaintenanceService,
  type MaintenanceServiceOptions,
} from "./maintenance/service.js";
export { maintenanceSessions } from "./maintenance/sessions.js";
export {
  text as maintenanceText,
  texts as maintenanceTexts,
  type Locale as MaintenanceLocale,
} from "./maintenance/texts.js";
export {
  ACCESS_MS as OAUTH_ACCESS_MS,
  MCP_SCOPES,
  OAuthError,
  OAuthServer,
  REFRESH_MS as OAUTH_REFRESH_MS,
  cleanAppName,
  type Connection,
  type ConsentInfo,
  type PairingState,
  PAIRING_SECONDS,
  PAIRING_MAX_SECONDS,
  type OAuthAccess,
  type OAuthOptions,
  type ScopeInfo,
  type TokenAnswer,
} from "./oauth/server.js";
export { basicAuth, bearerOf, insufficientScope, oauthRoutes, unauthorized } from "./oauth/http.js";
export {
  CLAUDE_CALLBACK,
  goodRedirect,
  redirectAllowed,
  redirectMatches,
} from "./oauth/redirects.js";
export { fetchDocument, isDocumentId, type FetchDocument } from "./oauth/client-document.js";
export {
  Gateways,
  clientAddress,
  isPrivate,
  normalizeAddress,
  parseTrust,
  requestOrigin,
  type ProxyTrust,
  isLocalClient,
} from "./http/address.js";
export { fromThisSite } from "./http/from-site.js";
export {
  chain,
  fromNode,
  nodeListener,
  toNode,
  type Handler,
  type NodeOptions,
  type RequestInfo,
} from "./http/node.js";
export { frameHeaders, siteFiles, type SiteFilesOptions } from "./http/site-files.js";
export {
  freshSignIn,
  pageAssets,
  pageRoutes,
  sessionOf,
  type FreshWays,
  type PageOptions,
} from "./pages/routes.js";
// The look of the server's pages for an app's own simple pages, such as a setup page (#243).
export {
  PAGES_CSS,
  Safe,
  brandLogo,
  button,
  escape,
  html,
  layout,
  notice,
  type Brand,
  type LayoutOptions,
} from "./pages/html.js";
export { CSP as PAGE_CSP, page } from "./pages/respond.js";
export { pickLocale, text, type Locale, type TextKey } from "./pages/texts.js";
export {
  LEVELS,
  Rights,
  defaultScopeCap,
  type Decision,
  type Level,
  type RightsOptions,
  type Through,
  type ToolInfo,
  type GroupInfo,
  type RightsColumn,
  type RightsMatrix,
  type MatrixRow,
  type MatrixCell,
  columnKey,
  columnOf,
  columnOfApp,
  lookUp as lookUpLevel,
  rowPath,
  READ_RIGHTS,
  READ_TESTS,
  MATRIX_RULE_NAMES,
  systemOf,
  type ReadRight,
  type ReadContext,
  hasExtra,
  needsOf,
  type Offer,
  type ColumnLimits,
  type ClosedRow,
  type TableCell,
  type TableChange,
} from "./rights/rights.js";
export {
  type Grant,
  type Grants,
  type NeededRights,
  RIGHTS,
  type Right,
  type RightsByInput,
} from "./rights/grants.js";
export {
  rightsRoutes,
  type RightsRoutesOptions,
  type MatrixColumn,
  type RulesKey,
} from "./rights/routes.js";
// REST API with OpenAPI from the MCP tools (ADR 0005)
export {
  inputOf as restInputOf,
  openApiDocument,
  restOperations,
  restPathOf,
  type RestOperation,
  type RestViewer,
} from "./rest/openapi.js";
export { restCallers, restRoutes, type RestCaller, type RestRoutesOptions } from "./rest/routes.js";
export {
  assistantsRoutes,
  type AssistantsRoutesOptions,
  type ApprovedAssistant,
  type AssistantsAnswer,
} from "./oauth/assistants-routes.js";
export {
  CONFIRM_MS,
  Confirmations,
  type GuardedCall,
  type GuardedResult,
  LOGGED_TEXT_MAX,
  PreviewRefused,
  previewRefused,
  type ToolStep,
  type RawRequest,
  type RawRequestBody,
  TOOL_STEPS_MAX,
  ToolRunFailed,
} from "./rights/confirm.js";
export {
  RESCUE_HEADER,
  RESCUE_KEYWORD,
  RESCUE_MINUTES,
  Rescue,
  type RescueCheck,
  type RescueEvent,
  type RescueLink,
  type RescueOptions,
} from "./rescue/rescue.js";
// oidc (#39)
export {
  OIDC_DEFAULTS,
  Oidc,
  failureCode as oidcFailureCode,
  memorySettings as memoryOidcSettings,
  serverKeySecrets,
  type FetchPort as OidcFetchPort,
  type OidcInput,
  type OidcOptions,
  type OidcSettings,
  type OidcView,
  type SecretsPort,
  type SettingsPort as OidcSettingsPort,
} from "./oidc/oidc.js";
export {
  OidcError,
  checkIssuer as checkOidcIssuer,
  identityFrom as oidcIdentityFrom,
  verifyIdToken,
  type FailureCode as OidcFailureCode,
  type JsonWebKey as OidcJsonWebKey,
  type ProviderIdentity,
  type TokenCheck,
} from "./oidc/id-token.js";
export { PRESETS as OIDC_PRESETS, type ProviderPreset } from "./oidc/presets.js";
export {
  CALLBACK_PATH as OIDC_CALLBACK_PATH,
  SIGNOUT_PATH as OIDC_SIGNOUT_PATH,
  START_PATH as OIDC_START_PATH,
  oidcRoutes,
  type OidcRoutesOptions,
} from "./oidc/routes.js";
export { text as oidcText, texts as oidcTexts } from "./oidc/texts.js";
export {
  INVITE_MS as PASSWORD_INVITE_MS,
  PasswordLinks,
  QR_MS as PASSWORD_LINK_QR_MS,
  RESET_MS as PASSWORD_RESET_MS,
  type IssuedLink,
  type LinkMail,
  type LinkNotice,
  type LinkPurpose,
  type PasswordLinkOptions,
} from "./signin/links.js";

// api-keys (#45)
export {
  API_KEY_LEVELS,
  API_KEY_PREFIX,
  API_KEY_TOUCH_MS,
  ApiKeyError,
  ApiKeys,
  MAX_API_KEYS,
  apiKeyApp,
  apiKeyRefusal,
  authenticateApiKey,
  extraTitles as apiKeyExtraTitles,
  levelTitle as apiKeyLevelTitle,
  noticeText as apiKeyNoticeText,
  type ApiKeyAccess,
  type ApiKeyChange,
  type ApiKeyDenied,
  type ApiKeyEventLog,
  type ApiKeyExtra,
  type ApiKeyNotice,
  type ApiKeysOptions,
  type NarrowTool,
  type NewApiKeyInput,
} from "./api-keys/api-keys.js";
export { apiKeyRoutes, type ApiKeyRoutesOptions } from "./api-keys/routes.js";
export { text as apiKeyText, texts as apiKeyTexts, type ApiKeyTextKey } from "./api-keys/texts.js";
export type { ApiKey, ApiKeyLevel, ApiKeyPatch, ApiKeyRepo } from "./store/types.js";

// take over accounts from an app's own store (#346)
export {
  ImportRefused,
  importAccounts,
  type ImportCounts,
  type ImportData,
  type ImportOptions,
  type ImportProblem,
  type ImportReport,
  type ImportedAccount,
  type ImportedApiKey,
  type ImportedPasskey,
} from "./import/import.js";
export type { ImportBatch, ImportRepo } from "./store/types.js";
// admin-mode (#43)
export {
  ADMIN_MODE_MINUTES,
  AdminMode,
  AdminModeRefused,
  type AdminModeLog,
  type AdminModeOptions,
  type AdminModeStatus,
  type OtherAdmin,
  type SwitchOnHow,
} from "./admin-mode/admin-mode.js";
export { adminModeRoutes, type AdminModeRoutesOptions } from "./admin-mode/routes.js";
export {
  localeOf as adminModeLocaleOf,
  text as adminModeText,
  texts as adminModeTexts,
  type Locale as AdminModeLocale,
  type TextKey as AdminModeTextKey,
} from "./admin-mode/texts.js";
// passkeys (#44)
export {
  PASSKEYS_MAX,
  PASSKEY_ANSWER_MAX,
  PASSKEY_CHALLENGE_MS,
  PASSKEY_NAME_MAX,
  PASSKEY_OPEN_PER_ADDRESS,
  PASSKEY_OPEN_TOTAL,
  PasskeyRefused,
  Passkeys,
  cleanPasskeyName,
  memorySettings as memoryPasskeySettings,
  resetPasskeysAsSystem,
  type PasskeyChallenge,
  type PasskeyOptions,
  type PasskeyReason,
  type PasskeySettings,
  type PasskeyView,
} from "./passkeys/passkeys.js";
export { relyingParty, type RelyingParty } from "./passkeys/relying-party.js";
export {
  PASSKEY_SCRIPT_PATH,
  passkeyRoutes,
  type PasskeyRoutesOptions,
} from "./passkeys/routes.js";
export {
  text as passkeyText,
  texts as passkeyTexts,
  type Locale as PasskeyLocale,
  type TextKey as PasskeyTextKey,
} from "./passkeys/texts.js";
export type { PasskeyAnswer, PasskeyPurpose, PasskeyStep } from "./signin/flow.js";
export type { PasskeyRepo, StoredPasskey } from "./store/types.js";
export { sessionCookieFor } from "./pages/routes.js";
// encryption (#71)
export {
  Encryption,
  EncryptionError,
  type EncryptionOptions,
  type EncryptionStatus,
  type KeyChange,
  type KeyState,
  type SheetRecord,
} from "./encryption/encryption.js";
export {
  SecretKinds,
  isSealed,
  type KindCount,
  type ResealedSecret,
  type SecretIssue,
  type SecretKind,
  type StoredSecret,
} from "./encryption/kinds.js";
export {
  MAIL_PASSWORD_PURPOSE,
  SECOND_FACTOR_PURPOSE,
  mailPasswordKind,
  mailSecrets,
  secondFactorKind,
  settingsFieldKind,
} from "./encryption/builtin-kinds.js";
export {
  EMERGENCY_REPORT_FAILURES,
  EMERGENCY_WAIT_SECONDS,
  EmergencyAccess,
  emergencyAccounts,
  isHomeNetwork,
  type EmergencyAccount,
  type EmergencyAccounts,
  type EmergencyEvent,
  type EmergencyOptions,
  type EmergencySetting,
  type EmergencyUse,
} from "./encryption/emergency.js";
export {
  deriveKey as deriveServerKey,
  keyToText,
  ownVolume,
  readKeyFile,
} from "./encryption/key-file.js";
export {
  ENCRYPTION_KEYS,
  memorySettings as memoryEncryptionSettings,
  type EventLog as EncryptionEventLog,
  type Label as EncryptionLabel,
  type Settings as EncryptionSettings,
} from "./encryption/ports.js";
export { encryptionRoutes, type EncryptionRoutesOptions } from "./encryption/routes.js";
export {
  TRUSTED_MAILS_PER_DAY,
  TRUSTED_PEOPLE_MAX,
  TrustedPeople,
  TrustedPeopleError,
  checkTrustedPerson,
  trustedMail,
  type TrustedMail,
  type TrustedMailResult,
  type TrustedPeopleOptions,
  type TrustedPerson,
} from "./encryption/trusted-people.js";
export {
  EMERGENCY_CODE_LENGTH,
  newEmergencyCode,
  normalizeEmergencyCode,
  sheetPdf,
  type SheetData,
} from "./encryption/sheet.js";
export { textPdf, type PdfBlock } from "./encryption/pdf.js";
export { text as encryptionText, texts as encryptionTexts } from "./encryption/texts.js";

// sso (#32)
export {
  ID_TOKEN_MS,
  IdentityProvider,
  OPENID_SCOPE,
  type HomeAppView,
  type IdentityProviderOptions,
  type PersonClaims,
} from "./sso/provider.js";
export {
  SigningKeys,
  signingKeyKind,
  thumbprint as jwkThumbprint,
  type KeyRing,
  type PublicJwk,
  type StoredSigningKey,
} from "./sso/keys.js";
export {
  SIGNING_KEY_PURPOSE,
  SSO_KEYS,
  memorySettings as memorySsoSettings,
  serverKeySecrets as ssoSecrets,
  type EventLog as SsoEventLog,
  type SecretsPort as SsoSecretsPort,
  type SettingsPort as SsoSettings,
} from "./sso/ports.js";
export { ssoRoutes, type SsoRoutesOptions } from "./sso/routes.js";
export { text as ssoText, texts as ssoTexts } from "./sso/texts.js";
export { readForm as readOAuthForm } from "./oauth/http.js";
// provider sign-in on the sign-in pages (#39)
export type { PasswordStepOptions } from "./signin/flow.js";
export { afterSignOut as oidcAfterSignOut } from "./oidc/routes.js";
// service-accounts (#72)
export {
  type NewServiceAccount,
  type ServiceAccount,
  type ServiceAccountOwner,
  type ServiceAccountPatch,
  type ServiceAccountRepo,
} from "./store/types.js";
export {
  SERVICE_ROLE,
  ServiceAccounts,
  isServiceActor,
  serviceAccountId,
  serviceAccountsSummary,
  type RunnerServiceAccounts,
  type ServiceAccountView,
  type ServiceAccountsOptions,
  type ServiceAccountsSummary,
  type ServiceApiCall,
  type ServiceApiRequest,
} from "./service-accounts/service-accounts.js";
export { compareServiceAccounts, memoryServiceAccountRepo } from "./service-accounts/memory.js";
export { SERVICE_ACCOUNTS_MIGRATION, sqliteServiceAccountRepo } from "./service-accounts/sqlite.js";
export {
  serviceAccountRoutes,
  type ServiceAccountRoutesOptions,
} from "./service-accounts/routes.js";
export {
  text as serviceAccountText,
  texts as serviceAccountTexts,
} from "./service-accounts/texts.js";
// startup (#155)
export {
  DEFAULT_STEPS as STARTUP_DEFAULT_STEPS,
  FAILED_RELOAD_SECONDS as STARTUP_FAILED_RELOAD_SECONDS,
  RELOAD_SECONDS as STARTUP_RELOAD_SECONDS,
  RETRY_AFTER_SECONDS as STARTUP_RETRY_AFTER_SECONDS,
  Startup,
  type StartupOptions,
  type StartupState,
  type StartupStatus,
  type StartupStep,
} from "./startup/startup.js";
export {
  listenEarly,
  type EarlyServer,
  type ListenEarlyOptions,
  type NodeRequestListener,
} from "./startup/early.js";
export {
  NODE_IMAGE_USER,
  cannotLeaveRoot,
  dropRoot,
  checkDataWritable,
  chooseDataOwner,
  dataNotWritable,
  handOverData,
  socketGroups,
  startAsDataOwner,
  type DataOwner,
  type ProcessUser,
  type StartAsDataOwnerOptions,
} from "./startup/data-owner.js";
export { startContainer, type StartContainerOptions } from "./startup/container-start.js";
export { takeHomeAssistantOptions, type HomeAssistantOptions } from "./startup/home-assistant.js";
export {
  START_PROBLEMS_HELP,
  StartProblem,
  folderFacts,
  isStartProblem,
  problemText,
  problemTexts,
  startProblemOf,
  type StartProblemCode,
  type StartProblemFacts,
  type StartProblemText,
} from "./startup/problems.js";
// the first start: whoever opens the fresh app sets it up (#665)
export {
  FirstSetup,
  firstSetupRoutes,
  type FirstAdmin,
  type FirstSetupOptions,
  type FirstSetupProblem,
  type FirstSetupRoutesOptions,
} from "./setup/first-setup.js";
// the setup code, for an app that wants to ask for one, from Ablago
export {
  SETUP_CODE_FILE,
  SetupCode,
  newSetupCode,
  ownSetupCode,
  setupCodeWindow,
  type OwnSetupCodeProblem,
  type SetupCodeCheck,
  type SetupCodeMode,
  type SetupCodeOptions,
} from "./startup/setup-code.js";
export {
  localeOf as startupLocaleOf,
  text as startupText,
  texts as startupTexts,
  type Locale as StartupLocale,
  type TextKey as StartupTextKey,
} from "./startup/texts.js";
export {
  ACTIVE_MINUTES,
  accountRoutes,
  type AccountRoutesOptions,
  type SessionView,
} from "./account/routes.js";
export { AdminAreas, cleanAreas, type AdminAreasValue } from "./accounts/admin-areas.js";
export {
  Absences,
  DEPUTY_STEPS,
  NO_ABSENCE,
  absenceApplies,
  type Absence,
} from "./accounts/absence.js";
export {
  AccountPictures,
  PICTURE_MAX_BYTES,
  PICTURE_MAX_EDGE,
  type Picture,
  type PictureType,
} from "./accounts/picture.js";
export { logRoutes, type LogRoutesOptions } from "./log/routes.js";
export {
  LogRetention,
  MAX_RETENTION_DAYS as LOG_MAX_RETENTION_DAYS,
  MIN_RETENTION_DAYS as LOG_MIN_RETENTION_DAYS,
} from "./log/retention.js";
export {
  McpTools,
  mcpNameOf,
  instancePath,
  rightsNamesOf,
  type McpTool,
  type McpToolContext,
  type McpToolResult,
  type ObjectSchema,
} from "./mcp/tools.js";
export { mcpRoutes, type McpRoutesOptions } from "./mcp/routes.js";
export { SIGN_IN_HEADER, SIGN_IN_PATH, signInHeaders, signInRedirect } from "./http/sign-in.js";
// backup-offsite (#201)
export {
  Offsite,
  OFFSITE_DEFAULT,
  OFFSITE_KEYS,
  RETRY_MINUTES as OFFSITE_RETRY_MINUTES,
  type FetchRun as OffsiteFetchRun,
  type OffsiteConfig,
  type OffsiteConfigView,
  type OffsiteOptions,
  type RemoteBackup as OffsiteRemoteBackup,
} from "./backup/offsite/offsite.js";
export {
  OffsiteError,
  cleanSlim as cleanOffsiteSlim,
  type CopyState as OffsiteCopyState,
  type CopyStatus as OffsiteCopyStatus,
  type OffsiteMessage,
  type OffsiteNotice,
  type OffsiteTarget,
  type RemoteFile as OffsiteRemoteFile,
  type Secrets as OffsiteSecrets,
  type SlimMetadata as OffsiteSlimMetadata,
} from "./backup/offsite/ports.js";
export {
  WebdavTarget,
  parseMultistatus,
  webdavFolderUrl,
  type WebdavConfig,
  type WebdavOptions,
} from "./backup/offsite/webdav.js";
export {
  PackageOffsite,
  CHUNK_MAX as OFFSITE_CHUNK_MAX,
  PACKAGE_OFFSITE_KEYS,
  type HiddenRemoteBackup,
  type PackageAnswer as OffsitePackageAnswer,
  type PackageOffsiteOptions,
  type PackageRemoteBackup,
  type PackageRemoteState,
} from "./backup/offsite/packages.js";
export type {
  NotFetchable as OffsiteNotFetchable,
  OffsitePackage,
  PackageCopyState,
  PackageCopyStatus,
  PackagePort as OffsitePackagePort,
  PackageVerification,
} from "./backup/offsite/package-target.js";
export { offsiteRoutes, type OffsiteRoutesOptions } from "./backup/offsite/routes.js";
export { texts as offsiteTexts, text as offsiteText } from "./backup/offsite/texts.js";
// restore-key (#202)
export type { RestoreKeyChoice, RestoreKeyOutcome, RestoreKeys } from "./backup/ports.js";
export type { RestoredKey } from "./encryption/encryption.js";
// The app itself asks the person before an AI assistant changes something, with push notifications (#561)
export {
  ALLOWED_MS,
  APPROVAL_MS,
  Approvals,
  DENIED_MS,
  HOLD_MS,
  RELEASE_MINUTES,
  type ApprovalOutcome,
  type ApprovalRequest,
  type ApprovalsOptions,
  type Release,
} from "./approvals/approvals.js";
export { approvalRoutes, type ApprovalRoutesOptions } from "./approvals/routes.js";
export {
  PUSH_DEVICES_MAX,
  WebPush,
  pushDeviceId,
  pushKeyKind,
  type PushDevice,
  type PushMessage,
  type PushResult,
  type PushSendOptions,
  type PushSubscriptionInput,
  type WebPushOptions,
} from "./push/push.js";
export {
  PUSH_WORKER,
  WEB_APP_MANIFEST,
  webAppIcon,
  webAppRoutes,
  type WebAppOptions,
} from "./push/web-app.js";
// versions (#625)
export { DEFAULT_MAX_VERSIONS, Versions, type VersionsOptions } from "./versions/versions.js";
export { memoryVersionsRepo, type VersionsRepo } from "./versions/repo.js";
export { VERSIONS_MIGRATION, sqliteVersionsRepo } from "./versions/sqlite.js";
export { versionsRoutes, type VersionsRoutesOptions } from "./versions/routes.js";
export { describeFields, type DescribedField } from "./versions/rules.js";
export {
  RestoreRefused,
  VersionsError,
  type DeletedItem,
  type StoredVersion,
  type VersionAuthor,
  type VersionItem,
  type VersionKind,
  type VersionPreview,
  type VersionsActor,
  type VersionsList,
} from "./versions/types.js";
