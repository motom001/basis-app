# Systemkonten

[English](service-accounts.md) · **Deutsch**

Jedes Paket mit Code und jedes verbundene Programm, das selbst handelt, arbeitet unter einem eigenen **Systemkonto**. Es ist sichtbar, damit klar ist, wer im Protokoll steht – benutzen kann es niemand.

- **Je Paket eins:** Mit der Installation eines Pakets mit Code entsteht sein Systemkonto. Es darf nur, was du bei der Installation des Pakets bestätigt hast; ein Update setzt die Berechtigungen genau auf das, was du für die neue Fassung bestätigt hast. Wird das Paket entfernt, geht sein Konto mit; was es getan hat, bleibt im Protokoll.
- **Für Menschen nicht benutzbar:** kein Passwort, keine Anmeldung, keine Sitzung, kein zweiter Faktor, kein API-Schlüssel. Ein Systemkonto ist nie Administrator und lässt sich auch nicht dazu machen. Es steht nicht bei den Menschen und zählt nicht als Benutzer.
- **Systemkonten** stehen unter **Werkbank → Benutzer** getrennt von den Menschen, als eingeklappte Gruppe. Ihre Kopfzeile nennt Anzahl und Zusammensetzung, z. B. **Systemkonten (3)** · 2 Pakete · 1 Programm, und zeigt Auffälliges auch eingeklappt: **… angehalten** und **… mit weitreichenden Berechtigungen** (das Paket darf alles ändern oder alles lesen und dazu ins Netz – prüfe beim Paket, ob du das so willst).
- Jedes Konto zeigt sein Paket, seine Berechtigungen und wann es **zuletzt aktiv** war.

## KI-Assistenten

Jeder KI-Assistent, den ein Mensch zugelassen hat (zum Beispiel Claude), ist ebenfalls ein eigenes Konto, von der Art **KI-Assistent**. **Werkbank → Benutzer** listet sie in einer zweiten eingeklappten Gruppe, **KI-Assistenten (2)**, deren Kopf zeigt, wie viele **auch ändern dürfen**. Jeder Eintrag nennt den Menschen, für den er handelt, und wann er zuletzt benutzt wurde; rechts erscheint er wie ein Mensch: Art, der Mensch (ein Link zu ihm), woher er kommt, wann er eingerichtet und zuletzt benutzt wurde, was er darf, ein Link zu seinen Berechtigungen und **Trennen**. Ein KI-Assistent meldet sich nie selbst an: Er handelt für seinen Menschen, mit höchstens dessen Berechtigungen.

Für Entwickler: `useUsers` liest auch `GET /api/assistants` von `assistantsRoutes`; wo der Betrachter das nicht lesen darf, bleibt die Gruppe weg. `ServiceAccountDetail` öffnet auch einen KI-Assistenten (`assistantEntry(id)`, `isSystemEntry` ist für ihn wahr); `hrefOf`, `rightsHref`, `assistantHref` und `onRemoved` geben ihm seine Links.

## Anhalten

**Anhalten** legt ein Paket still, ohne es zu entfernen: Sein Code läuft nicht, und sein Konto kann nichts tun. Daten und Einstellungen bleiben. **Fortsetzen** gibt ihm genau die bei der Installation bestätigten Berechtigungen zurück; weil es Berechtigungen zurückgibt, bestätigst du vorher dein Passwort, wenn deine Anmeldung schon etwas her ist.

## Protokoll

Alles, was ein Paket tut, steht im Protokoll unter seinem Systemkonto, mit dem Paket. **Im Protokoll zeigen** an einem Konto listet nur, was es getan hat. Anlegen, Ändern der Berechtigungen, Anhalten, Fortsetzen und Entfernen eines Systemkontos stehen ebenfalls im Protokoll, mit dem, der es getan hat.

## Für Entwickler

`ServiceAccounts` (`@basis-app/server`) hält die Konten im Store (`store.serviceAccounts`, SQLite-Tabelle `service_accounts`). Der Installationsschritt der Paketverwaltung ruft `createForPackage(packageId, rights, { name })`, nachdem der Administrator die Berechtigungen bestätigt hat, und `removeForPackage(packageId)`, wenn das Paket geht. `actorFor(packageId)` gibt den `Actor` (`via: "service"`, das Konto als `actor`, die Paket-Id als `viaId`), unter dem jeder Aufruf des Pakets läuft; `authorize(actor, right)` erlaubt nur bestätigte Berechtigungen und nie, solange es angehalten ist. `Rights` gibt einem Systemkonto von sich aus nichts. Für den Läufer von `@basis-app/packages` gib `serviceAccounts.forRunner(api)` als dessen Port `accounts` mit, wobei `api(actor, request)` die eigenen Routen der App als dieser Actor ausführt. Gib `onPause(packageId)` mit, um den Code des Pakets anzuhalten. Die Routen (`serviceAccountRoutes`) antworten unter `/api/service-accounts`.
