# API-Schlüssel

[English](api-keys.md) · **Deutsch**

Andere Programme – ein Scanner, ein Skript, eine Hausautomatisierung – greifen mit einem **API-Schlüssel** auf die App zu. Jede Person erzeugt ihre Schlüssel selbst unter **Mein Konto**, höchstens 50 je Person. Über einen Schlüssel arbeitet jede Person mit ihren **Alltagsrechten**, nie mit Verwaltungsrechten – auch wer die App verwaltet. Lege für ein Programm am besten eine eigene Person an (z. B. „Scanner“), melde dich als diese an und erzeuge den Schlüssel dort.

- **Name** – wofür der Schlüssel ist, z. B. „Scanner Arbeitszimmer“.
- **Berechtigung** (Berechtigungsstufe) – eine von dreien:
  - _nur lesen_ – liest alles, was die Person lesen darf, ändert nichts.
  - _lesen und schreiben_ – liest und ändert alles, was die Person darf.
  - _nur ein Werkzeug_ – nutzt **nur** ein Werkzeug, das die App dafür anbietet (etwa die Zähler für eine Anzeige an der Wand). Alles andere bekommt `403`. Gedacht für Hausautomatisierung, Wand-Tablets und Anzeigen: Geht der Schlüssel verloren, erfährt jemand höchstens, was dieses Werkzeug zeigt. Welche Werkzeuge es hier gibt, legt die App fest.
- **Ablaufdatum** – optional. Ist es vorbei, gilt der Schlüssel nicht mehr.

Der Schlüssel ist **nur einmal vollständig sichtbar**, direkt nach dem Erzeugen; danach zeigt die App nur noch seinen Anfang. Gespeichert wird nur ein Prüfwert (SHA-256). Wer einen Schlüssel verliert, erzeugt einen neuen und löscht den alten.

## Frische Anmeldung und Hinweis

Einen Schlüssel anzulegen, der liest oder schreibt – und einem solchen Schlüssel ein späteres Ablaufdatum zu geben oder es zu entfernen –, braucht eine **frische Anmeldung**: Liegt deine Anmeldung zu lange zurück, fragt die App noch einmal nach dem Passwort. Die Person bekommt dann einen **Hinweis** (meist eine E-Mail), dass es einen neuen Zugang zu ihrem Konto gibt. Ein Schlüssel „nur ein Werkzeug“ für ein Werkzeug, das nur liest, braucht beides nicht. Einen Schlüssel umzubenennen oder sein Ablaufdatum vorzuziehen braucht nie eine frische Anmeldung.

## Berechtigungen und Ende

Ein Schlüssel hat höchstens die Berechtigungen seiner Person, beschnitten auf seine Berechtigungsstufe. Wird die Person gesperrt, gelten ihre Schlüssel sofort nicht mehr und werden gelöscht; wird das Konto gelöscht, gehen seine Schlüssel mit. Schlüssel haben nie Verwaltungsrechte, und ein Schlüssel kann keine Schlüssel anlegen, ändern oder löschen.

Die Liste zeigt zu jedem Schlüssel seine Berechtigungsstufe, sein Ablaufdatum und wann er **zuletzt benutzt** wurde (höchstens einmal je Minute aktualisiert). Administratoren sehen die Schlüssel aller und können jeden davon löschen.

## Erster Aufruf

```sh
curl -H "Authorization: Bearer bas_key_…" https://app.example.org/api/…
```

Ein unbekannter, abgelaufener oder gelöschter Schlüssel oder einer, dessen Person gesperrt ist, bekommt `401` mit einem Satz, warum.
