export { checkPublicUrl, isLocalhost } from "./address.js";
export {
  defaultDiscovery,
  discoverMailServer,
  fromAutoconfig,
  type DiscoveredServer,
  type Discovery,
  type DiscoveryDeps,
} from "./discovery.js";
export { MailError } from "./mail-error.js";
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
  MAIL_PROVIDERS,
  OAUTH_SENDING_SERVERS,
  providerForAddress,
  providerForMx,
  providerForServer,
  senderName,
  senderSuggestion,
  type MailProvider,
  type MailSecurity,
  type OAuthMailProvider,
} from "./providers.js";
export { mailRoutes, type MailRoutesOptions } from "./routes.js";
export { text, texts } from "./texts.js";
