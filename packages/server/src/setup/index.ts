/**
 * The setup of an app as a file (#522): `@basis-app/server/setup`. Apart from the other parts, because only an app with
 * such a file needs `yaml`.
 */
export {
  SetupFile,
  reference,
  type SetupFileError,
  type SetupFileOptions,
  type SetupFileProblem,
  type SetupFileResult,
} from "./file.js";
export {
  ADDRESS_PATTERN,
  EMAIL_PATTERN,
  REFERENCE_PATTERN,
  isReference,
  type FieldPath,
  type SetupSchema,
} from "./schema.js";
export { setupFileTexts, type SetupFileTextKey, type SetupFileWording } from "./texts.js";
