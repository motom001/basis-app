# Passkeys

[English](passkeys.md) · **Deutsch**

Mit einem **Passkey** (WebAuthn) meldet sich jemand ohne Passwort an: Handy, Rechner oder Sicherheitsschlüssel fragen nach Fingerabdruck, Gesicht oder PIN. Jeder Passkey gilt nur für die Adresse der App, unter der er angelegt wurde – eine nachgemachte Anmeldeseite kann ihn nicht benutzen (Schutz gegen Phishing). Jede Person legt ihre Passkeys selbst unter **Mein Konto → Passkeys** (`/account/passkeys`) an, benennt und entfernt sie; mehrere je Person sind möglich. Das kommt aus Ablago; `@basis-app/server` enthält Logik, Routen und Seiten.

Ein Passkey taugt für drei Wege:

- **Eigener Weg:** **Mit Passkey anmelden** auf der Anmeldeseite, ohne E-Mail-Adresse und Passwort. Ein Passkey verlangt immer die Bestätigung am Gerät (PIN oder Biometrie) und zählt deshalb als Anmeldung mit allen Faktoren.
- **Zweiter Faktor:** Wer die Zwei-Faktor-Anmeldung eingerichtet hat, kann nach dem Passwort statt des Codes den Passkey nehmen. Code und Wiederherstellungscodes gelten weiter.
- **Frische Anmeldung:** vor heiklen Handlungen statt Passwort und Code.
- **Zwei-Faktor-Pflicht:** Ein Passkey für die öffentliche Adresse erfüllt sie ebenfalls.

## Nur über HTTPS

Passkeys gehen nur, wenn die App über **HTTPS** mit einem Namen erreichbar ist (z. B. `https://app.example.org`, nicht über eine IP-Adresse); zum Ausprobieren auch auf `http://localhost`. Die App nimmt dafür ihre feste öffentliche Adresse; ist keine eingetragen, die Adresse, unter der die Seite gerade aufgerufen wurde. Mit fester Adresse bekommen Anfragen über eine andere Adresse (IP-Adresse, zweiter Name) statt einer Herausforderung „Bitte melde dich über https://… an“.

**Adresse geändert?** Bekommt die App einen anderen Namen, passen vorhandene Passkeys nicht mehr – das ist so gewollt, denn genau das schützt vor gefälschten Seiten. Alle melden sich dann mit Passwort an; unter **Mein Konto → Passkeys** steht an jedem alten Passkey, für welche Adresse er galt, und man fügt einen neuen hinzu.

## Vorschreiben

Auf der Seite zum Anmeldeschutz schreibt ein Admin Passkeys je Rolle vor, wie die Zwei-Faktor-Anmeldung: **Für alle vorschreiben, die verwalten dürfen** und **Für alle anderen vorschreiben** (freiwillig, Pflicht für Admins, Pflicht für alle). Die Pflicht greift **bei der nächsten Anmeldung**: Wer dann noch keinen Passkey hat, fügt erst einen hinzu und kommt danach weiter; wer gerade angemeldet ist, arbeitet weiter und sieht einen Hinweis. Mit Pflicht gehört der Passkey beim Anmelden mit Passwort als **zweiter Schritt** dazu (mit Code-App geht auch der Code), und den letzten Passkey kann niemand selbst entfernen.

**Nur mit fester HTTPS-Adresse:** Einschalten geht erst, wenn die App eine öffentliche Adresse mit `https://` hat. Die App entscheidet über die Pflicht immer nach dieser Adresse, nie nach der, über die jemand die Seite gerade aufruft – sonst käme man über die IP-Adresse oder einen zweiten Namen ohne Passkey hinein. Wird die Adresse entfernt, während die Pflicht an ist, gilt sie **weiter**: Betroffene kommen nur noch auf die Seite, die sagt, was fehlt. Wer sich um den Anmeldeschutz kümmert, kann die Pflicht für Admins dort jederzeit ausschalten.

!!! warning "Ohne Code-App kein Rückfall"
Ohne Pflicht bleibt das Passwort allein ein Rückfall, wenn das Gerät fehlt. Mit Pflicht und ohne Code-App braucht jemand, der seinen einzigen Passkey verliert, einen Admin. Empfiehl darum einen zweiten Passkey (z. B. Sicherheitsschlüssel) oder zusätzlich die Zwei-Faktor-Anmeldung mit Wiederherstellungscodes.

## Gerät verloren, Protokoll, Speicher

- **Gerät verloren:** Mit Passwort anmelden und den Passkey unter **Mein Konto → Passkeys** entfernen. Geht das nicht, **setzt ein Admin** die Passkeys der Person zurück (alle; eine heikle Handlung mit frischer Anmeldung), und der [Notfallzugang](../../packages/server/src/rescue/rescue.ts) entfernt sie mit der Zwei-Faktor-Anmeldung zusammen.
- **Anmeldeschutz:** Fehlversuche mit Passkey zählen wie falsche Passwörter für die Sperren je Konto und je Adresse. Jede Herausforderung gilt fünf Minuten und nur einmal. Für die Anmeldung ohne E-Mail-Adresse gibt die App je Adresse (bei IPv6 je /64-Netz) höchstens 20 in fünf Minuten aus; wer flutet, bekommt nur selbst „zu viele Anfragen“.
- **Kopierte Passkeys:** Meldet ein Passkey einen Zählerstand, der nicht steigt, lehnt die App ab und schreibt `passkey.counter` ins Protokoll. Hinzufügen, Umbenennen, Entfernen und jede Anmeldung stehen dort mit Konto und Name des Passkeys – nie Schlüssel oder Kennungen.
- **Speicher:** Die App speichert je Passkey nur den **öffentlichen Schlüssel**, Name, Zähler und Zeitpunkte. Das ist nichts Geheimes: Wer die Datenbank liest, kann sich damit nicht anmelden. Die Passkeys sind Teil der Sicherung und kommen beim Wiederherstellen mit – unter derselben Adresse gelten sie weiter.
