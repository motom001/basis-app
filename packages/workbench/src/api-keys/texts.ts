/**
 * Texts of the area "API keys" (#319), English and German. Words after the glossary: an API key (API-Schlüssel) lets
 * a script or a program use the REST API in the name of the person who made it; revoking (widerrufen) ends it.
 */
export const apiKeysEn = {
  "workbench.area.api-keys.name": "API keys",
  "workbench.area.api-keys.when":
    "see which scripts and programs can reach the home, and end a key",
  "workbench.api-keys.title": "API keys",
  "workbench.api-keys.over": "API key",
  "workbench.api-keys.lead":
    "Every API key of the REST API, whoever made it: whose it is, what it may do, when it was last used and when it ends. Each person makes their own keys under My account; here you see them all and can revoke one.",
  "workbench.api-keys.own": "Make your own keys under My account",
  "workbench.api-keys.failed": "The API keys could not be loaded.",
  "workbench.api-keys.loading": "Loading …",
  "workbench.api-keys.none": "Nobody has made an API key yet.",
  "workbench.api-keys.none-found": "No key fits the search.",
  "workbench.api-keys.not-found": "This key is not there (any more).",
  "workbench.api-keys.search": "Search keys",
  "workbench.api-keys.expired": "Ended",
  "workbench.api-keys.gone": "Account removed",
  "workbench.api-keys.owner": "Belongs to",
  "workbench.api-keys.may": "May",
  "workbench.api-keys.prefix": "Starts with",
  "workbench.api-keys.created": "Made",
  "workbench.api-keys.used": "Last used",
  "workbench.api-keys.never": "Never",
  "workbench.api-keys.ends": "Ends",
  "workbench.api-keys.no-end": "No end",
  "workbench.api-keys.revoke": "Revoke",
  "workbench.api-keys.revoke-lead":
    "Ends the key at once: every script that uses it is refused from now on. Its owner can make a new one.",
  "workbench.api-keys.revoke-now": "Revoke “{name}” now",
  "workbench.api-keys.keep": "Keep it",
  "workbench.api-keys.revoked": "The key is revoked.",
  "workbench.api-keys.revoke-failed": "The key could not be revoked. Please try again.",
  "workbench.api-keys.fresh": "Please confirm it is you first.",
  "workbench.api-keys.fresh-link": "Sign in again",
} as const;

export const apiKeysDe: Record<keyof typeof apiKeysEn, string> = {
  "workbench.area.api-keys.name": "API-Schlüssel",
  "workbench.area.api-keys.when":
    "sehen, welche Skripte und Programme ins Zuhause dürfen, und einen Schlüssel beenden",
  "workbench.api-keys.title": "API-Schlüssel",
  "workbench.api-keys.over": "API-Schlüssel",
  "workbench.api-keys.lead":
    "Jeder API-Schlüssel der REST-API, egal wer ihn angelegt hat: wem er gehört, was er darf, wann er zuletzt benutzt wurde und wann er endet. Jede Person legt ihre eigenen Schlüssel unter Mein Konto an; hier siehst du alle und kannst einen widerrufen.",
  "workbench.api-keys.own": "Eigene Schlüssel unter Mein Konto anlegen",
  "workbench.api-keys.failed": "Die API-Schlüssel ließen sich nicht laden.",
  "workbench.api-keys.loading": "Wird geladen …",
  "workbench.api-keys.none": "Noch hat niemand einen API-Schlüssel angelegt.",
  "workbench.api-keys.none-found": "Kein Schlüssel passt zur Suche.",
  "workbench.api-keys.not-found": "Diesen Schlüssel gibt es (nicht mehr).",
  "workbench.api-keys.search": "Schlüssel durchsuchen",
  "workbench.api-keys.expired": "Abgelaufen",
  "workbench.api-keys.gone": "Konto entfernt",
  "workbench.api-keys.owner": "Gehört",
  "workbench.api-keys.may": "Darf",
  "workbench.api-keys.prefix": "Beginnt mit",
  "workbench.api-keys.created": "Angelegt",
  "workbench.api-keys.used": "Zuletzt benutzt",
  "workbench.api-keys.never": "Nie",
  "workbench.api-keys.ends": "Endet",
  "workbench.api-keys.no-end": "Kein Ende",
  "workbench.api-keys.revoke": "Widerrufen",
  "workbench.api-keys.revoke-lead":
    "Beendet den Schlüssel sofort: Jedes Skript, das ihn benutzt, wird ab jetzt abgewiesen. Wem er gehört, kann einen neuen anlegen.",
  "workbench.api-keys.revoke-now": "„{name}“ jetzt widerrufen",
  "workbench.api-keys.keep": "Behalten",
  "workbench.api-keys.revoked": "Der Schlüssel ist widerrufen.",
  "workbench.api-keys.revoke-failed":
    "Der Schlüssel ließ sich nicht widerrufen. Bitte versuche es noch einmal.",
  "workbench.api-keys.fresh": "Bitte bestätige zuerst, dass du es bist.",
  "workbench.api-keys.fresh-link": "Neu anmelden",
};
