/**
 * Texts of the package manager in English and German. The app's `Texts` port may replace them; `packageTexts()`
 * is the default, with English as the fallback for missing keys.
 */
import type { Texts } from "./ports.js";

export const TEXTS_EN: Record<string, string> = {
  "catalogue.notCatalogue": "This is not a package catalogue (catalogue.json).",
  "catalogue.unknownFormat":
    "This version of the app does not know catalogue format {format}. Please update the app.",
  "catalogue.cannotRead": "The catalogue cannot be read: {reason}",
  "catalogue.olderThanSeen":
    "The catalogue at {url} is older ({created}) than the newest one seen ({seen}). It may have been slipped in, so it was refused.",
  "catalogue.withoutCreated": "the catalogue has no time it was built (created)",
  "catalogue.signatureInvalid": "The signature of the catalogue at {url} is not valid: {reason}",
  "catalogue.signatureMissing": "{file} is missing",
  "catalogue.locked":
    "The catalogue at {url} is locked: its key changed to {fingerprint}. Confirm the new key if you trust it.",
  "catalogue.keyFile": "The key file next to {url} cannot be read: {reason}",
  "catalogue.noKey": "There is no key next to {url}.",
  "source.notFound": "This catalogue source does not exist.",
  "source.notAllowed": "This catalogue source is not switched on.",
  "source.invalidUrl": "Please enter a full address, e.g. https://example.org/catalogue.json.",
  "source.httpsOnly": "Catalogues are fetched over HTTPS only.",
  "source.exists": "This address is already in the list.",
  "source.tooMany": "At most {max} further catalogues.",
  "source.confirmKey": "Please confirm the fingerprint of the catalogue's key.",
  "source.keyDiffers": "The key of the catalogue is not the one you confirmed.",
  "signature.notPem": "no public key in PEM format",
  "signature.notEd25519": "key type {type} instead of Ed25519",
  "signature.tooLarge": "signature file too large",
  "signature.notJson": "signature file is not a JSON object",
  "signature.unknownFormat": "signature format {format} unknown",
  "signature.unknownAlgorithm": "algorithm {algorithm} unknown",
  "signature.notBase64": "signature missing or not Base64",
  "signature.wrongLength": "signature does not have 64 bytes",
  "signature.unknownKey": "signed with an unknown key ({key})",
  "signature.mismatch": "the signature does not match the catalogue",
  "fetch.httpsOnly": "Packages are fetched over HTTPS only: {url}",
  "fetch.failed": "{url} cannot be fetched: {reason}",
  "fetch.tooManyRedirects": "{url}: too many redirects",
  "fetch.redirectNotHttps": "{url} redirects to {target}, which is not HTTPS",
  "fetch.status": "{url}: HTTP {status}",
  "fetch.tooLarge": "{url} is larger than {max} bytes",
  "publisher.appOnlyOfficial":
    "The package names the publisher {publisher}, but only the official catalogue may bring packages of this publisher.",
  "publisher.other":
    "{name} ({id}) is installed from {before}; this package comes from {now}. A package is never replaced by one from another publisher.",
  "publisher.unknown": "an unknown publisher",
  "publisher.addon":
    "{id} extends {main}, so it must have the same publisher ({mainPublisher}), not {publisher}.",
  "publisher.notChecked": "publisher according to the package, not checked",
  "code.listExpected": "{where}: a list of texts is expected.",
  "code.tooLarge": "code: the files under code/ have {mb} MB; at most {max} MB are allowed.",
  "code.notObject": "code must be an object.",
  "code.module": "code.module: the path of a .wasm file under code/.",
  "code.moduleMissing": "code.module: {module} is not in the package.",
  "code.unknownEvent": "code.events: this app has no event {event}.",
  "code.unknownRight": "code.rights: this app has no right {right}.",
  "code.networkTooMany": "code.network: at most {max} addresses.",
  "code.networkAddress":
    "code.network: {address} is not an HTTPS address without credentials, query or fragment.",
  "code.addressSetting": "code.addresses: {setting} is not a valid setting name.",
  "code.nothingToDo": "code: neither events nor actions.",
  "code.point.event": "Reacts to: {event}",
  "code.point.actions": "Offers actions you can start",
  "code.point.network": "Reaches on the internet: {address}",
  "code.point.address": "Reaches the service address you enter in the setting {setting}",
};

export const TEXTS_DE: Record<string, string> = {
  "catalogue.notCatalogue": "Das ist kein Paketkatalog (catalogue.json).",
  "catalogue.unknownFormat":
    "Katalogformat {format} kennt diese Version der App nicht. Bitte die App aktualisieren.",
  "catalogue.cannotRead": "Der Katalog lässt sich nicht lesen: {reason}",
  "catalogue.olderThanSeen":
    "Der Katalog unter {url} ist älter ({created}) als der neueste bisher gesehene ({seen}). Er könnte untergeschoben sein und wurde abgelehnt.",
  "catalogue.withoutCreated": "der Katalog hat keinen Zeitpunkt (created)",
  "catalogue.signatureInvalid": "Die Signatur des Katalogs unter {url} ist ungültig: {reason}",
  "catalogue.signatureMissing": "{file} fehlt",
  "catalogue.locked":
    "Der Katalog unter {url} ist gesperrt: Sein Schlüssel hat sich zu {fingerprint} geändert. Bestätige den neuen Schlüssel, wenn du ihm vertraust.",
  "catalogue.keyFile": "Die Schlüsseldatei neben {url} lässt sich nicht lesen: {reason}",
  "catalogue.noKey": "Neben {url} liegt kein Schlüssel.",
  "source.notFound": "Diese Katalogquelle gibt es nicht.",
  "source.notAllowed": "Diese Katalogquelle ist nicht eingeschaltet.",
  "source.invalidUrl":
    "Bitte eine vollständige Adresse eingeben, z. B. https://example.org/catalogue.json.",
  "source.httpsOnly": "Kataloge gehen nur über HTTPS.",
  "source.exists": "Diese Adresse ist schon in der Liste.",
  "source.tooMany": "Höchstens {max} weitere Kataloge.",
  "source.confirmKey": "Bitte bestätige den Fingerabdruck des Katalogschlüssels.",
  "source.keyDiffers": "Der Schlüssel des Katalogs ist nicht der, den du bestätigt hast.",
  "signature.notPem": "kein öffentlicher Schlüssel im PEM-Format",
  "signature.notEd25519": "Schlüsselart {type} statt Ed25519",
  "signature.tooLarge": "Signaturdatei zu groß",
  "signature.notJson": "Signaturdatei ist kein JSON-Objekt",
  "signature.unknownFormat": "Signaturformat {format} unbekannt",
  "signature.unknownAlgorithm": "Verfahren {algorithm} unbekannt",
  "signature.notBase64": "Signatur fehlt oder ist kein Base64",
  "signature.wrongLength": "Signatur hat nicht 64 Bytes",
  "signature.unknownKey": "mit einem unbekannten Schlüssel signiert ({key})",
  "signature.mismatch": "die Signatur passt nicht zum Katalog",
  "fetch.httpsOnly": "Pakete gibt es nur über HTTPS: {url}",
  "fetch.failed": "{url} lässt sich nicht abrufen: {reason}",
  "fetch.tooManyRedirects": "{url}: zu viele Weiterleitungen",
  "fetch.redirectNotHttps": "{url} leitet auf {target} weiter, das ist kein HTTPS",
  "fetch.status": "{url}: HTTP {status}",
  "fetch.tooLarge": "{url} ist größer als {max} Bytes",
  "publisher.appOnlyOfficial":
    "Das Paket nennt den Herausgeber {publisher}, aber Pakete dieses Herausgebers kommen nur aus dem offiziellen Katalog.",
  "publisher.other":
    "{name} ({id}) ist von {before} installiert; dieses Paket kommt von {now}. Ein Paket wird nie durch eines eines anderen Herausgebers ersetzt.",
  "publisher.unknown": "einem unbekannten Herausgeber",
  "publisher.addon":
    "{id} ergänzt {main} und muss deshalb denselben Herausgeber haben ({mainPublisher}), nicht {publisher}.",
  "publisher.notChecked": "Herausgeber laut Paket, nicht geprüft",
  "code.listExpected": "{where}: Liste von Texten erwartet.",
  "code.tooLarge": "code: Die Dateien unter code/ haben {mb} MB, erlaubt sind höchstens {max} MB.",
  "code.notObject": "code muss ein Objekt sein.",
  "code.module": "code.module: Pfad einer .wasm-Datei unter code/.",
  "code.moduleMissing": "code.module: {module} fehlt im Paket.",
  "code.unknownEvent": "code.events: Diese App kennt kein Ereignis {event}.",
  "code.unknownRight": "code.rights: Diese App kennt kein Recht {right}.",
  "code.networkTooMany": "code.network: höchstens {max} Adressen.",
  "code.networkAddress":
    "code.network: {address} ist keine HTTPS-Adresse ohne Zugangsdaten, Query und Fragment.",
  "code.addressSetting": "code.addresses: {setting} ist kein gültiger Name einer Einstellung.",
  "code.nothingToDo": "code: weder Ereignisse noch Aktionen.",
  "code.point.event": "Reagiert auf: {event}",
  "code.point.actions": "Bietet Aktionen an, die du startest",
  "code.point.network": "Erreicht im Internet: {address}",
  "code.point.address":
    "Erreicht die Dienst-Adresse, die du in der Einstellung {setting} einträgst",
};

const DICTIONARIES: Record<string, Record<string, string>> = { en: TEXTS_EN, de: TEXTS_DE };

/** `t()` over the package's dictionaries: the language, then English, then German, then the key. */
export function packageTexts(language = "en"): Texts {
  const lang = language.split("-")[0] ?? "en";
  return (key, values = {}) => {
    const s = DICTIONARIES[lang]?.[key] ?? TEXTS_EN[key] ?? TEXTS_DE[key] ?? key;
    return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));
  };
}
