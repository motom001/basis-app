// From Ablago (motom001/dms), shared/src/sprachen/{de,en}/meldungen/start.json (keys "start.*").

/** The languages of the start page. German is the first further language after English. */
export type Locale = "en" | "de";

const en = {
  appFallback: "The app",
  title: "{app} is starting …",
  failedTitle: "{app} could not start",
  lead: "The system is at work. This page reloads by itself and shows {app} as soon as it is ready.",
  failedLead:
    "The start stopped in the step “{step}”. The log of the container says more. The container tries again in a few minutes.",
  running: "Running for {time}",
  seconds: "{count} s",
  minutes: "{count} min",
  progress: "{done} of {total}",
  now: "now",
  done: "done",
  next: "next",
  stepsLabel: "Steps of the start",
  apiStarting: "{app} is starting. Please try again in a few seconds.",
  apiFailed: "{app} could not start. Please look at the start page.",
  "step.prepare": "Prepare",
  "step.database": "Connect to the database",
  "step.migrations": "Update the database",
  "step.services": "Start services",
  "step.data": "Data folder",
  todo: "What you can do",
  help: "Help with this problem",
  checksAgain: "This page checks again every {count} seconds.",
} as const;

export type TextKey = keyof typeof en;

const de: Record<TextKey, string> = {
  appFallback: "Die App",
  title: "{app} startet …",
  failedTitle: "{app} konnte nicht starten",
  lead: "Das System arbeitet. Diese Seite lädt sich selbst neu und zeigt {app}, sobald es bereit ist.",
  failedLead:
    "Der Start ist im Schritt „{step}“ stehen geblieben. Mehr steht im Protokoll des Containers. Der Container versucht es in einigen Minuten erneut.",
  running: "Läuft seit {time}",
  seconds: "{count} s",
  minutes: "{count} min",
  progress: "{done} von {total}",
  now: "gerade",
  done: "erledigt",
  next: "danach",
  stepsLabel: "Schritte des Starts",
  apiStarting: "{app} startet. Bitte in ein paar Sekunden erneut versuchen.",
  apiFailed: "{app} konnte nicht starten. Bitte die Startseite ansehen.",
  "step.prepare": "Vorbereiten",
  "step.database": "Mit der Datenbank verbinden",
  "step.migrations": "Datenbank aktualisieren",
  "step.services": "Dienste starten",
  "step.data": "Datenordner",
  todo: "Was du tun kannst",
  help: "Hilfe zu diesem Problem",
  checksAgain: "Diese Seite prüft alle {count} Sekunden erneut.",
};

/** Both dictionaries; they have the same keys (checked by a test). */
export const texts: { en: Record<TextKey, string>; de: Record<TextKey, string> } = { en, de };

/** A text in the given language (fallback English), with `{name}` placeholders filled in. */
export function text(
  locale: string | null | undefined,
  key: TextKey,
  values: Record<string, string | number> = {},
): string {
  const dictionary = locale === "de" ? texts.de : texts.en;
  return dictionary[key].replace(/\{(\w+)\}/g, (all, name: string) =>
    name in values ? String(values[name]) : all,
  );
}

/** German when the browser asks for German first, otherwise English. */
export function localeOf(request: Request): Locale {
  const first = (request.headers.get("accept-language") ?? "").split(",")[0]?.trim().toLowerCase();
  return first === "de" || first?.startsWith("de-") ? "de" : "en";
}
