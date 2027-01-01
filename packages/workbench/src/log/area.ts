/** The area "Logging": how the log is kept and where it is sent. Browser and server share it. */
import type { AreaDefinition } from "../areas.js";

export const LOGGING = "logging";

/**
 * For the app's list of areas. Whoever manages it can send the log of the whole app to another
 * machine, so it is sensitive.
 */
export const LOGGING_AREA: AreaDefinition = {
  path: LOGGING,
  icon: "scroll-text",
  group: "settings",
  sensitive: true,
};
