/**
 * Texts of the developer mode timing (#76), English and German. From Ablago (motom001/dms),
 * language file oberflaeche ("messpanel").
 */
export const timingEn = {
  "workbench.timing.title": "Timing",
  "workbench.timing.until-shown": "{ms} until shown",
  "workbench.timing.requests_one": "1 request",
  "workbench.timing.requests_other": "{count} requests",
  "workbench.timing.queries_one": "1 store query",
  "workbench.timing.queries_other": "{count} store queries",
  "workbench.timing.none": "No request to the server on this page yet.",
  "workbench.timing.sum": "All requests together:",
  "workbench.timing.store_one": "1 store query {ms}",
  "workbench.timing.store_other": "{count} store queries {ms}",
  "workbench.timing.part.waitBrowser": "Wait (browser)",
  "workbench.timing.part.line": "Line",
  "workbench.timing.part.waitServer": "Wait (server)",
  "workbench.timing.part.rights": "Rights",
  "workbench.timing.part.store": "Store",
  "workbench.timing.part.processing": "Processing",
  "workbench.timing.part.json": "JSON",
  "workbench.timing.part.transfer": "Transfer",
  "workbench.timing.part.parse": "Parse",
  "workbench.timing.part.paint": "Paint",
  "workbench.timing.explain.waitBrowser":
    "The request waited in the browser, e.g. because six requests to the server already ran.",
  "workbench.timing.explain.line":
    "Way there and back without the time in the server (an estimate; includes waiting before the server takes the request).",
  "workbench.timing.explain.waitServer":
    "From the arrival of the request until its handler starts.",
  "workbench.timing.explain.rights": "Checking rights, without the store queries in it.",
  "workbench.timing.explain.store": "Count and time of the store queries.",
  "workbench.timing.explain.processing": "The rest of the time in the server.",
  "workbench.timing.explain.json": "Turning the answer into text on the server.",
  "workbench.timing.explain.transfer": "Sending the answer to the browser.",
  "workbench.timing.explain.parse": "Reading the answer in the browser.",
  "workbench.timing.explain.paint": "Until the browser has drawn the result.",
  "workbench.timing.note":
    "Wait (browser), line, transfer and paint come from the browser; the rest from the server (Server-Timing).",
  "workbench.timing.copy": "Copy for support",
  "workbench.timing.copied": "Copied.",
  "workbench.timing.copy-failed": "Could not copy.",
  "workbench.timing.switch": "Developer mode: show where the time went",
  "workbench.timing.switch-text":
    "A panel at the bottom right shows for every page how long the browser, the line, the server and the store took. Only for your account; off, it costs nothing.",
  "workbench.timing.switch-failed": "Could not switch. Try again.",
} as const;

export const timingDe: Record<keyof typeof timingEn, string> = {
  "workbench.timing.title": "Zeitmessung",
  "workbench.timing.until-shown": "{ms} bis zur Anzeige",
  "workbench.timing.requests_one": "1 Anfrage",
  "workbench.timing.requests_other": "{count} Anfragen",
  "workbench.timing.queries_one": "1 Speicherzugriff",
  "workbench.timing.queries_other": "{count} Speicherzugriffe",
  "workbench.timing.none": "Auf dieser Seite noch keine Anfrage an den Server.",
  "workbench.timing.sum": "Alle Anfragen zusammen:",
  "workbench.timing.store_one": "1 Speicherzugriff {ms}",
  "workbench.timing.store_other": "{count} Speicherzugriffe {ms}",
  "workbench.timing.part.waitBrowser": "Warten (Browser)",
  "workbench.timing.part.line": "Leitung",
  "workbench.timing.part.waitServer": "Warten (Server)",
  "workbench.timing.part.rights": "Berechtigungen",
  "workbench.timing.part.store": "Speicher",
  "workbench.timing.part.processing": "Aufbereitung",
  "workbench.timing.part.json": "JSON",
  "workbench.timing.part.transfer": "Übertragung",
  "workbench.timing.part.parse": "Auswerten",
  "workbench.timing.part.paint": "Darstellung",
  "workbench.timing.explain.waitBrowser":
    "Die Anfrage wartete im Browser, z. B. weil schon sechs Anfragen an den Server liefen.",
  "workbench.timing.explain.line":
    "Hin- und Rückweg ohne die Zeit im Server (Näherung; enthält auch das Warten, bevor der Server die Anfrage annimmt).",
  "workbench.timing.explain.waitServer":
    "Vom Eingang der Anfrage bis zum Start ihrer Verarbeitung.",
  "workbench.timing.explain.rights": "Berechtigungen auswerten, ohne die Speicherzugriffe darin.",
  "workbench.timing.explain.store": "Anzahl und Dauer der Speicherzugriffe.",
  "workbench.timing.explain.processing": "Die übrige Zeit im Server.",
  "workbench.timing.explain.json": "Die Antwort im Server in Text umwandeln.",
  "workbench.timing.explain.transfer": "Die Antwort an den Browser senden.",
  "workbench.timing.explain.parse": "Die Antwort im Browser lesen.",
  "workbench.timing.explain.paint": "Bis der Browser das Ergebnis gezeichnet hat.",
  "workbench.timing.note":
    "Warten (Browser), Leitung, Übertragung und Darstellung misst der Browser, den Rest der Server (Server-Timing).",
  "workbench.timing.copy": "Für den Support kopieren",
  "workbench.timing.copied": "Kopiert.",
  "workbench.timing.copy-failed": "Kopieren ging nicht.",
  "workbench.timing.switch": "Entwicklermodus: zeigen, wo die Zeit bleibt",
  "workbench.timing.switch-text":
    "Ein Feld unten rechts zeigt für jede Seite, wie lange Browser, Leitung, Server und Speicher gebraucht haben. Nur für dein Konto; ausgeschaltet kostet es nichts.",
  "workbench.timing.switch-failed": "Umschalten ging nicht. Versuche es noch einmal.",
};
