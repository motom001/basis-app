export { memoryStore } from "./store/memory.js";
export { sqliteStore, type SqliteStoreOptions } from "./store/sqlite.js";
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
export { Forbidden, Refused, type RefusalCode } from "./errors.js";
export {
  Accounts,
  type Actor,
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
  Sessions,
  shortenAddress,
  type RequestContext,
  type SessionOptions,
} from "./signin/sessions.js";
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
export { fingerprint as keyFingerprint, keyFromText } from "./backup/format.js";
export { backupRoutes, type BackupRoutesOptions } from "./backup/http.js";
export { checkBackup, listBackups, startBackup } from "./backup/cli.js";
export { texts as backupTexts, text as backupText } from "./backup/texts.js";
export {
  ACCESS_MS as OAUTH_ACCESS_MS,
  MCP_SCOPES,
  OAuthError,
  OAuthServer,
  REFRESH_MS as OAUTH_REFRESH_MS,
  cleanAppName,
  type Connection,
  type ConsentInfo,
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
} from "./http/address.js";
export {
  chain,
  fromNode,
  nodeListener,
  toNode,
  type Handler,
  type NodeOptions,
  type RequestInfo,
} from "./http/node.js";
export { pageRoutes, sessionOf, type PageOptions } from "./pages/routes.js";
export { pickLocale, text, type Locale, type TextKey } from "./pages/texts.js";
