# Wörterbuch

[English](glossary.md) · **Deutsch**

Die Wörter der Familie, eins je Sache, mit ihrer Bedeutung, wie allgemeinverständlich sie sind und wer ihnen begegnet. Oberfläche, Handbücher, Hilfetexte, Issues und Release-Notizen benutzen genau diese Wörter.

Diese Seite entsteht aus [`glossary.yml`](glossary.yml) mit `node scripts/glossary.mjs`; geändert wird die Datei, nicht die Seite. Ein neues Wort kommt mit dem Pull Request, der es in die Oberfläche bringt. Eine App führt ihre eigenen Wörter in ihrem eigenen Wörterbuch (Ablago: `docs/glossar.yml`); wo sie etwas anderes sagt, gilt für diese App die App.

**Verständlich** sagt, wie gut Sam und Lea ([Personas](personas.de.md)) das Wort ohne Hilfe verstehen: _Alltag_ sofort, _erklären_ mit einer Zeile in der Oberfläche, _Fachwort_ nur mit Erklärung oder nur für Entwickler.

Stand: 2026-12-13

## Grundbegriffe

| Wort | Bedeutung | Verständlich | Begegnet | Nicht | Code |
| --- | --- | --- | --- | --- | --- |
| <a id="wort-area"></a>**Bereich** (Area) | Ein Eintrag in der Navigation der Werkbank, etwa Pakete oder Sicherung. Jeder Bereich füllt die mittlere und die rechte Spalte. → [Werkbank](#wort-workbench) | Alltag | Sam, Dana |  | `WorkbenchArea`, `workbench.area.<id>` |
| <a id="wort-settings"></a>**Einstellungen** (Settings) | Die Werte eines Formulars, die bestimmen, wie sich etwas verhält, etwa Adresse und Passwort einer Verbindung oder die Region der App. Einstellungen gehören immer zu etwas; sag, wozu („Einstellungen der Verbindung Garage“). → [Verbindung](#wort-connection), [Geheimnis](#wort-secret) | Alltag | Sam, Lea, Dana | Konfiguration, Config (in der Oberfläche) | `code.settings`, `settings` |
| <a id="wort-log"></a>**Protokoll** (Log) | Die Aufzeichnung, wer wann was getan hat, über die ganze App, Menschen, zugelassene Assistenten und Pakete gleichermaßen. Darin lässt sich nichts ändern. Auch bekannt als: Audit-Log, Logdatei. → [Verlauf](#wort-history) | Alltag | Sam, Dana, Mo | Verlauf (für die ganze App), Logbuch | `Log`, `AuditLog` |
| <a id="wort-history"></a>**Verlauf** (History) | Was mit einer Sache geschah, das Neueste zuerst, etwa die Aufrufe und Änderungen eines Pakets. Die Aufzeichnung über die ganze Werkbank ist das Protokoll. → [Protokoll](#wort-log) | Alltag | Sam, Dana | Historie (in basis-app; Ablago sagt Historie an der Mappe) | `history` |
| <a id="wort-workbench"></a>**Werkbank** (Workbench) | Der Ort, an dem die App betrieben wird, offen für Admins. Hier werden Pakete, Verbindungen, Konten, Berechtigungen, Sicherung und Protokoll gepflegt. → [Bereich](#wort-area) | erklären | Sam, Dana, Mo | Adminbereich, Einstellungen (für die ganze Werkbank) | `@basis-app/workbench` |

## Pakete und Verbindungen

| Wort | Bedeutung | Verständlich | Begegnet | Nicht | Code |
| --- | --- | --- | --- | --- | --- |
| <a id="wort-clear-match"></a>**Eindeutig erkannt** (Clear match) | Ein Fund, der sicher zu einem Paket passt, etwa ein Docker-Container mit bekanntem Image. Sagt, wie sicher die Zuordnung ist, nichts über Sicherheit; ob das Paket installiert ist, steht daneben. Nur in CustosHome. → [Gefunden](#wort-found), [Nur Hinweis](#wort-hint-only) | Alltag | Sam | Sicher (für einen Fund; wird als Sicherheit gelesen) | `confidence` |
| <a id="wort-found"></a>**Gefunden** (Found) | Geräte und Dienste, die die App im Heimnetz gefunden hat, jeweils mit dem passenden Paket. Finden ist nur Lesen; Installieren und Zugang eintragen bleiben bei dir. Auch bekannt als: Erkennung, Netzwerkscan. Nur in CustosHome. → [Paket](#wort-package), [Verbindung](#wort-connection), [Eindeutig erkannt](#wort-clear-match), [Nur Hinweis](#wort-hint-only) | Alltag | Sam | Scan-Ergebnisse, Entdeckt (als Überschrift) | `discovery`, `found` |
| <a id="wort-secret"></a>**Geheimnis** (Secret) | Ein Passwort, Token oder Schlüssel in den Einstellungen einer Verbindung. Es wird beim Speichern versiegelt, nie wieder angezeigt und erreicht nie den Assistenten oder das Protokoll; ein leeres Feld behält das gespeicherte. Auch bekannt als: Passwort, Token, API-Schlüssel, Zugangsdaten. → [Einstellungen](#wort-settings), [Verbindung](#wort-connection) | erklären | Sam, Dana | Credential, Zugangsdaten (für ein einzelnes Feld) | `secret`, `type: secret` |
| <a id="wort-publisher"></a>**Herausgeber** (Publisher) | Wer ein Paket gemacht hat, so wie das Paket es selbst angibt. Nicht geprüft, außer der Katalog steht dafür ein. → [Katalog](#wort-catalogue) | Alltag | Sam, Dana | Autor, Hersteller (für das Paket) | `publisher` |
| <a id="wort-catalogue"></a>**Katalog** (Catalogue) | Die Liste der Pakete, die die App installieren kann, gelesen aus einer Registry über HTTPS. Der offizielle Katalog steht vorn; ein Admin kann weitere Quellen hinzufügen. Auch bekannt als: Registry, App-Store. → [Paket](#wort-package), [Herausgeber](#wort-publisher) | Alltag | Sam, Dana, Mo | Store, Marktplatz | `catalogue`, `registry.yaml` |
| <a id="wort-hint-only"></a>**Nur Hinweis** (Hint only) | Ein Fund, der vielleicht zu einem Paket passt, erkannt nur an einem Port oder am Hersteller der Netzwerkkarte. Vor dem Installieren lohnt ein Blick. Nur in CustosHome. → [Gefunden](#wort-found), [Eindeutig erkannt](#wort-clear-match) | Alltag | Sam | Unsicher, Vielleicht | `confidence` |
| <a id="wort-package"></a>**Paket** (Package) | Was man aus dem Katalog installiert, damit die App etwas Neues kann, etwa Docker, Philips Hue oder eine Wallbox. Es weiß, wie man eine Art von Gerät oder Dienst findet und anspricht; die Verbindungen sagen, welche. Einmal installiert, egal wie viele Geräte es gibt. Auch bekannt als: Integration, Plugin, Add-on, Erweiterung. → [Verbindung](#wort-connection), [Katalog](#wort-catalogue), [Werkzeug](#wort-tool) | erklären | Sam, Assistent, Dana, Mo | System, Integration, Plugin, Add-on, Erweiterung | `InstalledPackage`, `@basis-app/packages` |
| <a id="wort-test"></a>**Testen** (Test) | Ein Knopf an einem Paket oder einer Verbindung, der die Einstellungen im Formular ausprobiert, noch bevor sie gespeichert sind, und sagt, was zurückkam. Ein Test liest nur. → [Verbindung](#wort-connection), [Einstellungen](#wort-settings) | Alltag | Sam, Dana | Trockenlauf, Probelauf (dafür) | `code.test` |
| <a id="wort-connection"></a>**Verbindung** (Connection) | Ein Gerät oder Dienst, mit dem ein Paket spricht, mit eigenem Namen, eigener Adresse und eigenem Zugang, etwa die Wallbox „Garage“. Jedes installierte Paket hat mindestens eine; ein Paket, das mehrere erlaubt, zeigt „+ Verbindung“. Auch bekannt als: Instanz, Gerät, Anbindung. → [Paket](#wort-package), [Einstellungen](#wort-settings), [Geheimnis](#wort-secret), [Testen](#wort-test) | Alltag | Sam, Assistent, Dana | Instanz (in der Oberfläche), System, Konto (für ein Gerät) | `instance`, `PackageInstance`, `code.instances`, `<package>.@<instance>.<tool>` |

## Assistent und Rechte

| Wort | Bedeutung | Verständlich | Begegnet | Nicht | Code |
| --- | --- | --- | --- | --- | --- |
| <a id="wort-assistant"></a>**Assistent** (Assistant) | Eine KI wie Claude, die im Auftrag eines Menschen mit der App arbeitet, als zugelassener Assistent. Auch bekannt als: KI, Agent, Claude. → [Zugelassener Assistent](#wort-connected-app), [Werkzeug](#wort-tool) | Alltag | Sam, Lea, Assistent | Bot, Agent (in der Oberfläche) |  |
| <a id="wort-rights"></a>**Berechtigungen** (Rights) | Wer was mit welchem Paket darf, je zugelassenem Assistenten, Rolle und Person. Zeilen sind die Pakete mit ihren Gruppen und Werkzeugen; eine Stufe an einem Paket gilt für alles darunter. Einzahl „Berechtigung“. Auch bekannt als: Rechte, Zugriff. → [Stufe](#wort-level), [Regel](#wort-rule), [Werkzeug](#wort-tool) | Alltag | Sam, Dana | Rechte (wird mit rechts und links verwechselt), Zugriffskontrolle | `Rights`, `authorize` |
| <a id="wort-read-rule"></a>**Leseregel** (Read rule) | Eine Regel, die entscheidet, welcher zugelassene Assistent welches Paket überhaupt lesen darf, bevor eine Stufe zählt. → [Regel](#wort-rule), [Berechtigungen](#wort-rights) | erklären | Sam, Dana |  | `read rules` |
| <a id="wort-rule"></a>**Regel** (Rule) | Ein Satz aus Bedingungen, der Berechtigungen enger oder weiter macht, etwa „eine App darf die Kamera nur nachts lesen“. Regeln gehören zu einem Paket und können eine seiner Verbindungen nennen. → [Berechtigungen](#wort-rights), [Leseregel](#wort-read-rule) | Alltag | Sam, Dana |  | `@basis-app/rules`, `Rule` |
| <a id="wort-level"></a>**Stufe** (Level) | Wie weit ein Recht reicht, von Keins über Lesen und Schreiben nach Bestätigung bis Schreiben. → [Berechtigungen](#wort-rights) | erklären | Sam, Dana |  | `level` |
| <a id="wort-tool"></a>**Werkzeug** (Tool) | Eine Sache, um die der Assistent die App bitten kann, etwa „Container auflisten“. Werkzeuge kommen mit den Paketen; ihr Name ist paket.werkzeug. Auch bekannt als: Tool, MCP-Tool. → [Paket](#wort-package), [Berechtigungen](#wort-rights), [Stufe](#wort-level) | erklären | Sam, Assistent, Dana | Funktion, Befehl, Aktion (für ein Werkzeug) | `code.tools`, `<package>.<tool>` |
| <a id="wort-connected-app"></a>**Zugelassener Assistent** (Connected app) | Ein Assistent wie Claude, dem ein Mensch erlaubt hat, über MCP in seinem Namen zu handeln. Er bekommt höchstens, was der Mensch darf und beim Zulassen zugestimmt hat. „Trennen“ nimmt die Zulassung zurück. Auch bekannt als: Connector, Konnektor, verbundene App. → [Assistent](#wort-assistant), [Berechtigungen](#wort-rights), [Verbindung](#wort-connection) | Alltag | Sam, Lea, Assistent, Dana | Verbundene App (unklar, was eine App ist), Verbundener Assistent (klingt wie die Verbindung eines Pakets), Client, OAuth-Client | `OAuth client`, `connection (rights column)` |

## Konten

| Wort | Bedeutung | Verständlich | Begegnet | Nicht | Code |
| --- | --- | --- | --- | --- | --- |
| <a id="wort-account"></a>**Benutzerkonto** (Account) | Womit sich ein Mensch anmeldet: Name, Passwort oder Passkey, zweiter Faktor und Rolle. Das Gegenstück zum Systemkonto. In Überschriften, Spalten und Knöpfen steht „Benutzerkonto“; im Satz reicht „Konto“, wenn klar ist, welches gemeint ist („dein Konto“), und der Menüpunkt bleibt kurz „Mein Konto“. Auch bekannt als: Konto, Zugang. → [Systemkonto](#wort-service-account) | Alltag | Sam, Lea, Dana | Profil, Login (für das Konto), Konto (allein als Überschrift) | `Accounts`, `account` |
| <a id="wort-service-account"></a>**Systemkonto** (Service account) | Das Konto, unter dem ein Paket mit Code oder ein verbundenes Programm arbeitet. Niemand kann sich damit anmelden; es ist da, damit das Protokoll zeigt, wer gehandelt hat. Steht in der eingeklappten Gruppe „Systemkonten“. Auch bekannt als: Dienstkonto, Systembenutzer, technischer Benutzer. → [Benutzerkonto](#wort-account), [Paket](#wort-package), [Protokoll](#wort-log) | erklären | Sam, Dana | Dienstkonto, Technischer Benutzer, Bot-Konto | `ServiceAccounts` |

## Betrieb

| Wort | Bedeutung | Verständlich | Begegnet | Nicht | Code |
| --- | --- | --- | --- | --- | --- |
| <a id="wort-recycle-bin"></a>**Papierkorb** (Recycle bin) | Wo Entferntes wartet, bevor es endgültig weg ist, damit es sich zurückholen lässt. → [Sicherung](#wort-backup) | Alltag | Sam, Lea |  | `recycle bin` |
| <a id="wort-backup"></a>**Sicherung** (Backup) | Eine verschlüsselte Kopie aller Daten der App, aus der sich wiederherstellen lässt. „Sicherung außer Haus“ schickt sie an einen zweiten Ort. Auch bekannt als: Backup, Datensicherung. → [Papierkorb](#wort-recycle-bin) | Alltag | Sam, Mo | Backup (in deutschen Texten), Datensicherung (als Name des Bereichs) | `backup` |
| <a id="wort-system-health"></a>**Systemzustand** (System health) | Wie es dem Rechner und der App geht, etwa Last, Speicher und Platte. „System“ meint hier den Rechner, nie ein Paket. | Alltag | Sam, Mo |  | `health` |

## Entscheidungen

Ein Wort, das in Frage stand, bleibt hier mit der Antwort, damit die Frage nicht wieder kommt.

- **2026-12-13:** Package, system, instance, connection and settings name the same few things in different places. "Package" (Paket) is what you install; "System" is no longer a word for it (CustosHome's area "Systeme" becomes "Pakete", the rights matrix says "Paket"). "Connection" (Verbindung) is one device or service of a package; "Instance" stays in code (`instance`) and ADR 0004, not on screens. The package tab "Settings" (Einstellungen) is the settings of its connection and is named after it. "System" only in compounds that mean the computer or the app itself (System health, System accounts).
- **2026-12-13:** "Rechte" can be read as the right-hand side, and "Dienstkonto" and "Systemkonten" named the same thing twice. German screens say "Berechtigungen" (one: "Berechtigung") instead of "Rechte", and "Systemkonto" instead of "Dienstkonto". English stays "Rights" and "Service account".
- **2026-12-13:** "Verbundene App" left open what an app is and where it comes from. German screens say "zugelassener Assistent" for a program like Claude that a person connected over MCP. "App" stays the word for the app itself (Ablago, CustosHome). English stays "Connected app".
- **2026-12-13:** "Verbindung" (to a device) and "verbundener Assistent" sounded like the same thing; "Konto" did not pair with "Systemkonto". An assistant a person lets in is a "zugelassener Assistent" (letting it in is "zulassen", taking it back "trennen"); "Verbindung" stays for devices. Headings, columns and buttons say "Benutzerkonto"; "Mein Konto" and "dein Konto" in sentences stay short. English is unchanged.
