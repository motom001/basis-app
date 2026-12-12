# Papierkorb

[English](recycle-bin.md) · **Deutsch**

Was jemand löscht, kommt in den Papierkorb – samt dem, was dazugehört. Nach der eingestellten Aufbewahrung löscht die App es endgültig. Welche Dinge es gibt (Ablago: Mappen und Dokumente), bestimmt die App; der Papierkorb geht mit allen gleich um.

- Jeder sieht in seinem **Papierkorb** nur, was **er selbst** gelöscht hat, und kann es wiederherstellen oder endgültig löschen.
- Unter **Werkbank → Papierkorb** sieht ein Administrator alles, mit „gelöscht von“: oben **Papierkorb leeren** und eine Zeile, wie lange Gelöschtes bleibt, darunter Suche, Filter und die gelöschten Einträge.
- **Suchen, filtern, mehrere auf einmal:** Das Suchfeld findet Titel; filtern lässt sich nach _Art_, _gelöscht von_ und wann gelöscht. Mit den Haken vor den Einträgen gelten **Wiederherstellen (n)** und **Endgültig löschen (n)** für alle gewählten – eins nach dem anderen; was nicht ging, bleibt ausgewählt und steht mit Grund darüber.

## Aufbewahrung

Unter **Werkbank → Daten sichern → Einstellungen** stellst du im Abschnitt **Papierkorb** ein, wie viele Tage Gelöschtes bleibt (Standard: 30, höchstens 3650). Die App räumt stündlich auf. Ein neuer Wert gilt auch für das, was schon im Papierkorb liegt.

**0 Tage schaltet den Papierkorb aus:** Löschen ist dann sofort endgültig. Was gerade im Papierkorb liegt, wird beim Speichern endgültig gelöscht – die Werkbank fragt vorher nach.

Jeder kann unter Mein Konto einstellen, dass sein Papierkorb **beim Abmelden geleert** wird.

## Was im Papierkorb gilt

- Was im Papierkorb liegt, erscheint nirgends sonst: nicht in Listen, Zählern, Suche, Auswahlen oder der API.
- Es blockiert keine **eindeutigen Werte**: Ein neuer Eintrag darf dieselbe Rechnungsnummer bekommen.
- **Wiederherstellen** bringt zurück, was dazugehört. Ist ein eindeutiger Wert inzwischen vergeben, entscheidet die App, was geschieht (Ablago: Der Eintrag landet unter _Zu erledigen_).
- **Zusammen Gelöschtes** – mehrere auf einmal gewählt oder ein Eintrag mit dem, was zu ihm gehört – kommt gemeinsam zurück und wird gemeinsam endgültig gelöscht.
- Jeder Schritt – in den Papierkorb, wiederhergestellt, endgültig gelöscht (von Hand, geleert, beim Abmelden, ausgeschaltet oder nach Ablauf) – steht im Protokoll, ohne Titel und Inhalte.
- Wird das Konto einer Person entfernt, wird gelöscht, was sie im Papierkorb hat.

## Für Entwickler

Die App gibt `RecycleBin` (`@basis-app/server`) ihre Arten mit: `{ kind, moveToBin(ids), restore(ids), purge(ids), related?(id), describe?(ids) }`. Der Papierkorb hält nur Einträge (wer was wann gelöscht hat und den Vorgang); die Art versteckt, holt zurück und löscht ihre Dinge. Die App ruft `delete(items, actor)` statt zu löschen, `onSignOut(accountId)` beim Abmelden, `onAccountRemoved(accountId)` vor dem Entfernen eines Kontos und einmal `start()` für das stündliche Aufräumen. Die Routen (`recycleBinRoutes`) antworten unter `/api/recycle-bin`.
