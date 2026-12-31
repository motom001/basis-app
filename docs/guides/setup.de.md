# Der erste Start einer App

[English](setup.md) · **Deutsch**

Wer eine App zum ersten Mal startet, beantwortet ein paar Fragen, sieht alles noch einmal in einer Zusammenfassung und drückt erst dann „Jetzt einrichten“. Bis dahin gibt es noch nichts, also muss auch niemand einen Fehler rückgängig machen. **So startet jede App der Familie** ([Regeln](../../AGENTS.de.md#was-jede-app-hat)): kein vorab angelegtes Konto, kein Passwort im Protokoll, kein Einrichtungscode. Wer die frische App zuerst öffnet, richtet sie ein.

## Der fertige Assistent

Eine App aus `npm create @basis-app` hat ihn schon: Sprache, dein Konto, Zusammenfassung, und man ist angemeldet. Dafür braucht es zwei Teile:

```tsx
// Server: als Erstes in der Kette, noch vor der Anmeldung
const setup = new FirstSetup({ store, accounts, passwords });
chain(firstSetupRoutes({ setup, sessions, page: "/setup", home: "/" }), …);

// Browser, unter /setup: braucht weder Router noch Konto
import { FirstSetup } from "@basis-app/ui";
import "@basis-app/ui/setup.css";

<FirstSetup
  brand="Meine App"
  storageKey="my-app:setup"
  onDone={(language) => languageApi().choose(language)}
/>;
```

Was der Server dahinter tut: [Server-Anleitung, Abschnitt 12](server.de.md#12-der-erste-start).

![Der fertige Assistent](images/first-setup-de.png)

**Eine App, die es schon gibt** und noch ein Passwort ins Protokoll schreibt, stellst du so um:

1. Stell `firstSetupRoutes` an den Anfang der `chain` des Servers und nimm heraus, was das erste Konto angelegt hat (`firstAccount`, `ADMIN_EMAIL`, die Zeile im Protokoll).
2. Zeige `FirstSetup`, wenn die Adresse `/setup` ist, und zwar bevor die Seite fragt, wer angemeldet ist ([Vorlage](../../packages/create/template/src/main.tsx)).
3. Berichtige README, Compose-Datei und Handbuch: „Adresse öffnen und einrichten“ statt „schau ins Protokoll“.

Installationen, die schon laufen, merken nichts davon: Sie haben ein Konto, also bleibt der Assistent geschlossen.

## Eigene Fragen

Muss die App mehr wissen, setz einen eigenen Assistenten zusammen. `@basis-app/ui` bringt den Ablauf, die Seite und die Schritte mit, die jede App braucht; deine eigenen kommen dazu.

![Die Zusammenfassung in der Vorführung](images/setup-summary-de.png)

Zum Durchklicken: [Vorführung](../../examples/showcase/README.md), Bausteine, „Einrichtung öffnen“. Der Code steht in `examples/showcase/src/app/Setup.tsx`.

## Die Schritte

| Schritt         | Baustein       | Hinweise                                                                                                                        |
| --------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Sprache         | `LanguageStep` | jede Sprache in ihrem eigenen Namen; stell die Seite um, wenn `onNext` kommt                                                    |
| Start           | `StartStep`    | neu einrichten oder eine Sicherung in die leere App zurückholen; weglassen, wenn deine App keine Sicherung hat                  |
| Dein Konto      | `AccountStep`  | prüft Länge und Wiederholung schon beim Tippen und markiert nur das Feld, das nicht passt; `children` für eigene weitere Felder |
| Eigene          | `SetupForm`    | mit `SetupField` für Text und `SetupChoice` für eins von wenigen                                                                |
| Zusammenfassung | `SetupForm`    | ein `SetupSummaryPart` je Schritt; „Ändern“ öffnet den Schritt, „Weiter“ führt direkt zurück                                    |

Das Konto geht an `POST /api/setup`, wie beim fertigen Assistenten. Möchte eine App trotzdem nach einem Einrichtungscode fragen, gibt es `SetupCodeStep` und `SetupCodeAsk` ([Server-Anleitung](server.de.md#mit-einrichtungscode)); die Familie kommt ohne aus.

## Wie es sich verhält

- **Vor „Jetzt einrichten“ entsteht nichts.** Die Schritte sammeln nur. Was jemand noch nicht angesehen hat (zum Beispiel nach dem Laden einer Datei), nennt die Zusammenfassung (`flow.notVisited()`).
- **Eine Antwort, die einen anderen Schritt ändert.** Passt eine Auswahl nach einer Änderung nicht mehr, verwirf sie und ruf `flow.reopen(step)` auf: Der Schritt gilt als nicht angesehen, und die Zusammenfassung wartet auf ihn. Beim Ändern nach einem Fehler führt „Weiter“ zuerst durch diesen Schritt, erst dann geht das Einrichten weiter.
- **Nur eine andere Antwort hilft.** Kann „Erneut versuchen“ nicht helfen, etwa weil ein Einverständnis fehlt, gib `SetupRun` ein `onlyChange` mit, das für diese Stufe die Worte des Knopfs liefert: „Ansehen und bestätigen“ steht dann allein, ohne „Erneut versuchen“.
- **Stufen.** „Jetzt einrichten“ führt `stages` nacheinander aus. Klappt eine nicht, bleibt alles Erledigte: „Erneut versuchen“ macht dort weiter, „Ändern“ öffnet den Schritt, von dem sie abhängt. Jede Stufe prüft selbst, ob ihre Arbeit schon getan ist, also wird nichts doppelt angelegt.
- **Fortschritt.** Eine lange Stufe bekommt `report` und ruft es auf, sobald sie weiter ist: `report({ text: "Paket 5 von 27: Basis wird installiert", value: 4, max: 27 })`. `SetupRun` zeigt den Text und einen Balken unter der Stufe. Gemeldet wird, was wirklich geschehen ist, nie eine Schätzung; ohne `value` zeigt der Balken nur, dass etwas geschieht.
- **`chosen(answers)`** einer Stufe liefert false, wenn es für sie nichts zu tun gibt. Dann erscheint sie gar nicht erst, statt zu verschwinden, wenn der Lauf bei ihr ankommt.
- **`commits`** nennt die erste Stufe, die etwas anlegt. Klappt eine Stufe bis dahin nicht, führt „Ändern“ zurück zum Sammeln; danach öffnet sich nur der eine Schritt, und dann geht es weiter.
- **Ein Neuladen verliert nichts** außer Geheimem: Antworten liegen im `sessionStorage`, Passwörter (`flow.setSecrets`) nie. Braucht eine Stufe nach dem Neuladen ein Passwort, sagt sie das in ihrem Fehler, und „Ändern“ führt zum Konto.
- **`keep`** nimmt aus den Antworten heraus, was nicht im Browser liegen darf; **`revive`** bringt Antworten einer älteren Version in die heutige Form oder verwirft sie.
- **Gesperrte Schritte sagen, warum.** Gib `locked` in der Schrittleiste einen Satz; ein Klick auf den Schritt zeigt ihn. Ohne ihn ist der Schritt nur blass.
- **Nichts springt.** Die Karte hängt oben an der Seite, und der Platz für die Bildlaufleiste bleibt immer frei. Eine Antwort, die weitere Fragen öffnet, fügt also nur unten etwas an. Jeder Schritt beginnt oben.
- **Die Knöpfe bleiben, wo sie sind.** „Zurück“ und „Weiter“ stehen im Fuß der Karte; er bleibt unten am Fenster, solange ein Schritt länger ist. Eigene Schritte ohne `SetupForm` nehmen `StepActions` (Zurück zuerst, der Weg weiter zuletzt), das füllt denselben Fuß. Ein Absendeknopf dort braucht `form={id}` seines Formulars.
- Der Fokus geht auf die Überschrift jedes neuen Schritts, Ergebnisse werden angesagt, und auf dem Handy zeigt nur der aktuelle Schritt seinen Namen.

## Im Code

```tsx
import {
  AccountStep,
  SETUP_SUMMARY,
  SetupFlow,
  SetupForm,
  SetupFrame,
  SetupRun,
  SetupSummaryPart,
  useSetup,
} from "@basis-app/ui";
import "@basis-app/ui/setup.css";

type Step = "account" | "mail";
type Stage = "create" | "mail";

const flow = new SetupFlow<Answers, Step, Stage, { password: string }>({
  empty: () => ({ account: { name: "", email: "" }, mail: "" }),
  noSecrets: () => ({ password: "" }),
  steps: () => ["account", "mail"],
  stages: [
    { id: "create", steps: ["account"], run: createAccount },
    {
      id: "mail",
      steps: ["mail"],
      chosen: (answers) => answers.mail !== "",
      run: saveMail,
    },
  ],
  interruptedText: () => "Cut off because the page was reloaded. Please try again.",
  storage: window.sessionStorage,
  storageKey: "my-app:setup",
});

function Setup() {
  const { answers, view, visited, run, changing } = useSetup(flow);
  const at = changing ?? view;
  if (run && !changing)
    return (
      <SetupFrame {...frame} title="Setting up …">
        <SetupRun
          run={run}
          label={(stage) => STAGE_NAMES[stage]}
          onRetry={() => void flow.run()}
          onChange={(stage) => (flow.stepOf(stage) ? () => flow.changeStage(stage) : null)}
        />
      </SetupFrame>
    );
  if (at === "account")
    return (
      <SetupFrame {...frame} title="Your account">
        <AccountStep
          value={answers.account}
          password={flow.secrets.password}
          onType={(account) => flow.answer((a) => ({ ...a, account }))}
          onNext={(password) => {
            flow.setSecrets({ password });
            flow.next("account");
          }}
        />
      </SetupFrame>
    );
  // … your own steps, and the summary at SETUP_SUMMARY
}
```

Die Texte der Bausteine gibt es als `SETUP_TEXTS_EN` und `SETUP_TEXTS_DE`; ohne `texts` sind sie englisch. Übernimm einen Satz Texte und ändere einzelne Zeilen, um deine App oder deinen Ordner zu nennen.

![Eine Stufe, die nicht geklappt hat](images/setup-failed-de.png)

![Der Schritt Konto im dunklen Design](images/setup-dark.png)

![Die Auswahl auf dem Handy](images/setup-phone.png)

## Eine Einrichtungsdatei

`SetupFileButton` gibt deiner App die gewählte Datei; schick sie an den Server, der sie liest, dann füllt `flow.load(answers, visited)` die Schritte (`visited` sind die, die die Datei beantwortet). Fehler vom Server kommen mit Zeile und Feld in `SetupFileErrors`. Passwörter gehören nicht in die Datei.
