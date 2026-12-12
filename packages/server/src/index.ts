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
