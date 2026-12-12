export { memoryStore } from "./store/memory.js";
export { sqliteStore, type SqliteStoreOptions } from "./store/sqlite.js";
export {
  type Account,
  type AccountPatch,
  type AccountRepo,
  type NewAccount,
  type Role,
  type Store,
  StoreConflict,
  normalizeEmail,
} from "./store/types.js";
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
