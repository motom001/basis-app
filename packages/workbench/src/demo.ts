/**
 * Made-up data of the demo house, for an app's tests, screenshots and showcase (#166): no real data.
 * The same answers the Workbench's own tests and screenshots use, plus fetchers that answer the
 * routes of the server parts with them.
 */
export { DEMO_AREAS, DEMO_TEXTS, demoAreaList } from "./demo/demo.js";
export {
  DEMO_ACCOUNT,
  DEMO_SESSIONS,
  DEMO_PASSKEYS,
  DEMO_KEYS,
  DEMO_KEY_OPTIONS,
  DEMO_APPS,
  demoAccountFetcher,
} from "./account/demo.js";
export { DEMO_ANCHORS, DEMO_APP_TOURS, DEMO_APP_TIPS, DEMO_PACKAGE } from "./discover/demo.js";
export { DEMO_ERRORS } from "./errors/demo.js";
export { DEMO_HEALTH } from "./health/demo.js";
export {
  DEMO_LOG,
  DEMO_LOG_ANSWER,
  DEMO_LOG_NAMES,
  DEMO_LOG_SETTINGS,
  demoLogFiles,
  demoLogSender,
} from "./log/demo.js";
export {
  DEMO_CATALOGUE_URL,
  DEMO_OWN_CATALOGUE_URL,
  DEMO_INSTALLED,
  DEMO_CATALOGUE_PACKAGES,
  DEMO_CATALOGUES,
  DEMO_UPDATES,
  DEMO_PACKAGES,
  DEMO_HISTORY,
  DEMO_ITEM,
  DEMO_PLAN,
  DEMO_REMOVE_PLAN,
  DEMO_RESULT,
  DEMO_SOURCES,
  demoPackagesFetcher,
  demoSuggestions,
} from "./packages/demo.js";
export { DEMO_DETAILS, DEMO_REPORTS, DEMO_MY_REPORTS, DEMO_NAMES } from "./report/demo.js";
export { DEMO_SERVICES } from "./services/demo.js";
export { DEMO_OPENAPI, DEMO_TOOL_VIEWERS, demoToolAnswer } from "./tools/demo.js";
export { DEMO_CALL_LINES, DEMO_CALLER_NAMES, demoCallsRequestLog } from "./calls/demo.js";
export { demoAiAssistants } from "./ai-assistants/demo.js";
export { DEMO_PAGE_TIMING, demoMeasurement } from "./timing/demo.js";
export {
  DEMO_COMPONENTS_BEFORE,
  DEMO_COMPONENTS,
  DEMO_VERSIONS,
  DEMO_CHECK,
} from "./versions/demo.js";
export { createDemoRights, type DemoRights } from "./rights/demo.js";
export { demoUsersHandler } from "./users/demo.js";
export { demoSignInProtectionHandler } from "./users/protection-demo.js";
// backup page (#200)
export {
  DEMO_BACKUP,
  DEMO_BACKUPS,
  DEMO_BACKUP_PLAN,
  DEMO_TEST_PLAN as DEMO_BACKUP_TEST_PLAN,
  demoBackupFetcher,
  type DemoBackupOptions,
} from "./backup/demo.js";
// backup page: off-site copy (#201) and the key from the emergency sheet (#202)
export {
  DEMO_OFFSITE as DEMO_BACKUP_OFFSITE,
  DEMO_REMOTE as DEMO_BACKUP_REMOTE,
  DEMO_SHEET_KEY as DEMO_BACKUP_SHEET_KEY,
} from "./backup/demo.js";
export { demoAllApiKeys } from "./api-keys/demo.js";
export { demoTrustedPeople, demoTrustedPeopleFetcher } from "./trusted-people/demo.js";
export { demoApprovals, demoWaitingApprovals } from "./approvals/demo.js";
export { demoMaintenance, demoMaintenanceSessions } from "./maintenance/demo.js";
