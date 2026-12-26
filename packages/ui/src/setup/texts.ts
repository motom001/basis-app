/** The words of the setup. An app replaces single ones: `{ ...SETUP_TEXTS_DE, summaryLead: "…" }`. */
export interface SetupTexts {
  readonly progress: (nr: number, of: number) => string;
  readonly stepBar: (nr: number, of: number, name: string) => string;
  readonly goTo: (name: string) => string;
  readonly why: (name: string) => string;
  readonly help: string;
  readonly helpNewTab: string;
  readonly next: string;
  readonly back: string;
  readonly checking: string;
  readonly problems: string;
  readonly backToRun: string;
  readonly applyAndRetry: string;
  // setup file
  readonly loadFile: string;
  readonly fileErrors: string;
  readonly fileLine: (line: number, field: string) => string;
  readonly close: string;
  // language
  readonly language: string;
  readonly languageLead: string;
  // setup code
  readonly code: string;
  readonly codeLead: string;
  readonly codeInLog: string;
  readonly codeInFile: (file: string) => string;
  readonly codeAfter: string;
  readonly codeAsk: string;
  readonly codeAskLead: string;
  readonly codeUse: string;
  readonly codeThanks: string;
  // new or from a backup
  readonly start: string;
  readonly startLead: string;
  readonly startNew: string;
  readonly startNewLead: string;
  readonly startBackup: string;
  readonly startBackupLead: string;
  // account
  readonly account: string;
  readonly accountLead: string;
  readonly accountLater: string;
  readonly name: string;
  readonly email: string;
  readonly emailHint: string;
  readonly password: string;
  readonly passwordHint: (min: number) => string;
  readonly repeat: string;
  readonly passwordShort: (min: number) => string;
  readonly passwordDiffers: string;
  readonly fits: string;
  // summary
  readonly summary: string;
  readonly summaryLead: string;
  readonly notLooked: (steps: string) => string;
  readonly change: string;
  readonly setUp: string;
  readonly onlyWhenAllFit: string;
  // run
  readonly running: string;
  readonly runningLead: string;
  readonly failed: string;
  readonly failedLead: string;
  readonly restWaits: string;
  readonly tryAgain: string;
  readonly state: Readonly<Record<"waiting" | "running" | "done" | "skipped" | "failed", string>>;
}

export const SETUP_TEXTS_EN: SetupTexts = {
  progress: (nr, of) => `Setup · step ${nr} of ${of}`,
  stepBar: (nr, of, name) => `Step ${nr} of ${of}: ${name}`,
  goTo: (name) => `Go to “${name}”`,
  why: (name) => `Why “${name}” cannot be opened`,
  help: "Help",
  helpNewTab: "Help for this step (opens in a new tab)",
  next: "Continue",
  back: "Back",
  checking: "Checking …",
  problems: "Please take another look:",
  backToRun: "Back to the setup",
  applyAndRetry: "Apply and try again",
  loadFile: "Load a setup file",
  fileErrors: "The file cannot be loaded. Nothing has changed.",
  fileLine: (line, field) => `Line ${line}, ${field}`,
  close: "Close",
  language: "Language",
  languageLead: "Which language do you want to use? Others can choose their own later.",
  code: "Setup code",
  codeLead: "So that nobody else in the network sets up this app, it asks for a code first.",
  codeInLog: "It stands in the log of the container,",
  codeInFile: (file) => `and in the file ${file} in the data folder.`,
  codeAfter: "After the setup the code is worthless.",
  codeAsk: "Please enter the setup code now",
  codeAskLead:
    "The first minutes after the start, in which it goes without a code, are over. What you entered stays.",
  codeUse: "Use code",
  codeThanks: "The code is right. Now click “Continue” once more.",
  start: "Set up new or restore?",
  startLead: "The app is still empty.",
  startNew: "Set up new",
  startNewLead: "Answer a few questions, check the summary, then set it up.",
  startBackup: "Restore from a backup",
  startBackupLead: "A new device and an old backup: everything is back as it was.",
  account: "Your account",
  accountLead: "You sign in with this account. It may administer the app.",
  accountLater:
    "The account is only created with “Set up now” at the end. Until then you can change everything.",
  name: "Name",
  email: "E-mail address",
  emailHint: "you sign in with it",
  password: "Password",
  passwordHint: (min) => `at least ${min} characters`,
  repeat: "Repeat password",
  passwordShort: (min) => `The password needs at least ${min} characters.`,
  passwordDiffers: "The two passwords differ.",
  fits: "fits",
  summary: "Summary",
  summaryLead:
    "This will be set up. Nothing has been created yet: change what does not fit, then set it up with one click.",
  notLooked: (steps) => `Not looked at yet: ${steps}. Please go through these steps first.`,
  change: "Change",
  setUp: "Set up now",
  onlyWhenAllFit: "It can only be set up once all parts fit.",
  running: "Setting up …",
  runningLead: "This usually takes a few seconds. Please keep the page open.",
  failed: "Something did not work",
  failedLead: "What is done stays. Change the answer or try again; nothing is made twice.",
  restWaits: "The steps below wait until this one has worked.",
  tryAgain: "Try again",
  state: {
    waiting: "waiting",
    running: "running",
    done: "done",
    skipped: "not chosen",
    failed: "failed",
  },
};

export const SETUP_TEXTS_DE: SetupTexts = {
  progress: (nr, of) => `Einrichtung · Schritt ${nr} von ${of}`,
  stepBar: (nr, of, name) => `Schritt ${nr} von ${of}: ${name}`,
  goTo: (name) => `Zu „${name}“`,
  why: (name) => `Warum sich „${name}“ nicht öffnen lässt`,
  help: "Hilfe",
  helpNewTab: "Hilfe zu diesem Schritt (öffnet in neuem Tab)",
  next: "Weiter",
  back: "Zurück",
  checking: "Prüfe …",
  problems: "Bitte noch ansehen:",
  backToRun: "Zurück zum Einrichten",
  applyAndRetry: "Übernehmen und erneut versuchen",
  loadFile: "Einrichtungsdatei laden",
  fileErrors: "Die Datei lässt sich nicht laden. Geändert hat sich nichts.",
  fileLine: (line, field) => `Zeile ${line}, ${field}`,
  close: "Schließen",
  language: "Sprache",
  languageLead: "Welche Sprache möchtest du nutzen? Andere wählen ihre später selbst.",
  code: "Einrichtungscode",
  codeLead: "Damit niemand sonst im Netz diese App einrichtet, fragt sie zuerst nach einem Code.",
  codeInLog: "Er steht im Protokoll des Containers",
  codeInFile: (file) => `und in der Datei ${file} im Datenordner.`,
  codeAfter: "Nach der Einrichtung ist der Code wertlos.",
  codeAsk: "Bitte jetzt den Einrichtungscode eingeben",
  codeAskLead:
    "Die ersten Minuten nach dem Start, in denen es ohne Code geht, sind vorbei. Deine Eingaben bleiben erhalten.",
  codeUse: "Code übernehmen",
  codeThanks: "Der Code stimmt. Klick jetzt noch einmal auf „Weiter“.",
  start: "Neu einrichten oder wiederherstellen?",
  startLead: "Die App ist noch leer.",
  startNew: "Neu einrichten",
  startNewLead:
    "Beantworte ein paar Fragen, sieh dir die Zusammenfassung an und richte sie dann ein.",
  startBackup: "Aus einer Sicherung wiederherstellen",
  startBackupLead: "Neues Gerät, alte Sicherung: Alles ist wieder so, wie es war.",
  account: "Dein Konto",
  accountLead: "Mit diesem Konto meldest du dich an. Es darf die App verwalten.",
  accountLater:
    "Angelegt wird das Konto erst mit „Jetzt einrichten“ am Ende. Bis dahin kannst du alles ändern.",
  name: "Name",
  email: "E-Mail-Adresse",
  emailHint: "damit meldest du dich an",
  password: "Passwort",
  passwordHint: (min) => `mindestens ${min} Zeichen`,
  repeat: "Passwort wiederholen",
  passwordShort: (min) => `Das Passwort braucht mindestens ${min} Zeichen.`,
  passwordDiffers: "Die beiden Passwörter sind verschieden.",
  fits: "passt",
  summary: "Zusammenfassung",
  summaryLead:
    "Das wird eingerichtet. Noch ist nichts angelegt: Ändere, was nicht passt, und richte es dann mit einem Klick ein.",
  notLooked: (steps) => `Noch nicht angesehen: ${steps}. Bitte erst diese Schritte durchgehen.`,
  change: "Ändern",
  setUp: "Jetzt einrichten",
  onlyWhenAllFit: "Erst wenn alle Teile passen, lässt es sich einrichten.",
  running: "Wird eingerichtet …",
  runningLead: "Das dauert meist nur einige Sekunden. Bitte die Seite offen lassen.",
  failed: "Etwas hat nicht geklappt",
  failedLead:
    "Was schon erledigt ist, bleibt erhalten. Ändere die Angabe oder versuch es erneut; doppelt angelegt wird nichts.",
  restWaits: "Die Schritte darunter warten, bis dieser geklappt hat.",
  tryAgain: "Erneut versuchen",
  state: {
    waiting: "wartet",
    running: "läuft",
    done: "erledigt",
    skipped: "nicht gewählt",
    failed: "Fehler",
  },
};
