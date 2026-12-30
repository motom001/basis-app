/**
 * @basis-app/packages/registry: tools for a package registry (check, build the catalogue, sign, bundle).
 * They run in the registry's CI, not in the app; the command line is `basis-registry` (`cli.ts`).
 */
export {
  checkPackage,
  foreignAddresses,
  exampleDomain,
  REQUIRED,
  FORBIDDEN,
  FILE_MAX,
  PACKAGE_MAX,
  EXAMPLE_DOMAINS,
  type CheckOptions,
  type CheckResult,
} from "./check.js";
export {
  buildCatalogue,
  catalogueBytes,
  archiveName,
  packageArchive,
  defaultContentNames,
  CATALOGUE_TEXT_MAX,
  type BuildOptions,
  type BuildResult,
  type CatalogueFile,
} from "./build.js";
export { buildBundle, BundleBuildError, type BundleBuildOptions } from "./bundle-build.js";
export { keyInfo, signatureFor, keyChangeFor } from "./sign.js";
export { folderFiles, type FolderFile } from "./files.js";
export {
  main,
  readConfig,
  KEY_VARIABLE,
  type RegistryConfig,
  type Category,
  type Io,
} from "./cli.js";
export {
  readAnchors,
  anchorKnown,
  checkTours,
  checkTips,
  checkLanguage,
  checkRegion,
  builtInKindChecks,
  type Anchor,
} from "./kinds.js";
export {
  buildCode,
  builtFiles,
  codeKit,
  codePackages,
  unpublished,
  wasiSdk,
  wasiSdkScript,
  BUILD_SCRIPT,
  DATA_FOLDER,
  type CodeBuildOptions,
  type CodeBuildResult,
} from "./build-code.js";
export { buildWebsite, siteAssets, type WebsiteFrame, type WebsiteOptions } from "./website.js";
export { markdown, escapeHtml, safeHref } from "./markdown.js";
