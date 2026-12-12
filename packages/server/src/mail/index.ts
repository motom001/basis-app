export { checkPublicUrl, isLocalhost } from "./address.js";
export {
  defaultDiscovery,
  discoverMailServer,
  fromAutoconfig,
  DISCOVERY_MAX_RESPONSE,
  DISCOVERY_TIMEOUT_MS,
  type DiscoveredServer,
  type Discovery,
  type DiscoveryDeps,
  type DiscoverySource,
} from "./discovery.js";
export { MailError, type Problem } from "./mail-error.js";
export {
  cleanSettings,
  explainMailError,
  letter,
  MAIL_SECURITY,
  MAIL_SETTINGS_KEYS,
  MailService,
  sendToAdmins,
  type Mailer,
  type MailMessage,
  type MailProbe,
  type MailServiceOptions,
  type MailSettings,
  type MailSettingsView,
  type Recipient,
} from "./mail.js";
export {
  memorySettings,
  type Actor,
  type Clock,
  type EventLog,
  type MailAttachment,
  type MailOAuth,
  type MailTransport,
  type OutgoingMail,
  type Secrets,
  type Settings,
  type TransportConfig,
} from "./ports.js";
export {
  domainOf,
  isEmail,
  MAIL_PROVIDERS,
  OAUTH_SENDING_SERVERS,
  providerForAddress,
  providerForMx,
  providerForServer,
  senderName,
  senderSuggestion,
  type MailHint,
  type MailProvider,
  type MailProviderId,
  type MailSecurity,
  type OAuthMailProvider,
} from "./providers.js";
export { mailRoutes, type MailRoutesOptions } from "./routes.js";
export { localeOf, text, texts, type Locale, type TextKey } from "./texts.js";
