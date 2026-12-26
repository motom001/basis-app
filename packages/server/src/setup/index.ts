/**
 * The setup of an app as a file (#522): `@basis-app/server/setup`. Apart from the other parts, because only an app with
 * such a file needs `yaml`. The setup code comes along, so an app that brings its own accounts loads only this part.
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
} from "../startup/setup-code.js";
export type { ShortState } from "../store/types.js";
