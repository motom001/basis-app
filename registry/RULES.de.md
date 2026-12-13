# Regeln für Pakete

[English](RULES.md)

Ein Paket wird aufgenommen, wenn `basis-registry check` nichts findet und eine Person der Registry es gelesen hat.

1. **Ordner** `packages/<id>/` mit `manifest.yaml`, `README.md`, `LICENSE`, `CHANGELOG.md` und `tests/`. Der Ordnername ist die ID. Deutsche Texte stehen in `README.de.md` und `CHANGELOG.de.md`, mit denselben Überschriften; die App zeigt sie, wenn ihre Oberfläche deutsch ist, sonst die englischen.
2. **Manifest** nach `schema/manifest.schema.json`: Name und Beschreibung auf Englisch und Deutsch (`de`), Version als drei Zahlen, Autor mit GitHub-Namen, benötigte App-Version, Abhängigkeiten mit Versionsbereichen und ein `icon`: der Name eines der Lucide-Symbole in `site/icons/` von `@basis-app/packages` (die Katalog-Webseite zeigt es; ohne bekanntes Symbol den Anfangsbuchstaben).
3. **Lizenz** eine von MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, MPL-2.0, LGPL/GPL/AGPL-3.0-or-later, CC0-1.0; der Text in `LICENSE` passt dazu und nennt Jahr und Inhaber.
4. **Nur ausgedachte Daten.** Keine echten Namen, Anschriften, E-Mail-Adressen, Telefonnummern, Fotos, Grundrisse, Scans, Geräte-IDs, Tokens oder Schlüssel. Adressen in Inhalten und Beispielen nutzen `example.org`, `example.com`, `example.net` oder `.test`.
5. **Keine fertigen Programmdateien** (`.wasm`, `.exe`, `.so`, …). Code wird in der CI der Registry aus dem Quelltext gebaut (`code/build.sh`); seine Rechte und Adressen stehen im Abschnitt `code` des Manifests und werden vor dem Installieren gezeigt.
6. **Größen:** höchstens 2 MB je Datei und 128 MB je Paket.
7. **Eine veröffentlichte Version ändert sich nie.** Jede Änderung bekommt eine neue Version und eine Zeile in `CHANGELOG.md`. Eine Version ohne Update-Weg von der vorigen kommt in `no_update` der `registry.yaml`.
8. **Signiert** wird nur in der CI, mit dem Schlüssel im Secret `BASIS_REGISTRY_KEY`. Ein neuer Schlüssel wird angekündigt, indem der bisherige ihn signiert (`basis-registry key-change`).
9. **Kategorien** nur aus der Liste in `registry.yaml` (eine oder zwei je Paket).
10. **Rundgänge und Tipps** zeigen nur auf Ankerpunkte, die die App ausgibt (`anchors.yaml`), jeder Text auf Englisch und Deutsch; ein Tipp hat ein oder zwei Sätze und zeigt auf genau einen Anker, einen Rundgang desselben Pakets oder eine Handbuchseite. Höchstens ein Rundgang je Paket startet nach dem Installieren.
