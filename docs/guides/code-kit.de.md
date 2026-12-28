# Der Baukasten für Pakete mit Code

[English](code-kit.md) · **Deutsch**

Ein Paket mit Code braucht jedes Mal dieselbe Grundlage: JSON lesen und schreiben, Text zusammensetzen, ins Protokoll schreiben, das Ergebnis setzen, eine Antwort lesen. Der Baukasten bringt sie einmal mit, als wenige C-Quellen in `@basis-app/packages` (Ordner `kit/`). Sie werden in das Modul des Pakets hineinübersetzt. Zur Laufzeit wird also nichts installiert oder nachgeladen, und jedes Modul bleibt in sich geschlossen. Er geht mit C und C++, mit den Namen von ABI 1 (`basis`) und mit denen von Ablago (`dms`).

Er ist ein Baukasten, kein Framework: Nimm die Teile, die du brauchst. Was ein Modul nicht benutzt, landet auch nicht darin.

## Anfangen

Kopiere [`kit/example`](../../packages/packages/kit/example/) (`main.c` und `build.sh`) in den Ordner `code/` deines Pakets, nenne das Modul im Manifest (`code.module: code/package.wasm`) und baue:

```sh
basis-registry build --out built packages/<id>
```

`basis-registry build` sagt `code/build.sh` in `BASIS_KIT`, wo der Baukasten liegt. Die Bauzeile braucht nur zwei Dinge mehr als bisher, den Ordner für die Kopfdatei und die Quellen:

```sh
"$WASI_SDK/bin/clang" --target=wasm32-wasip1 -O2 -mexec-model=reactor \
  -Wl,--import-memory -Wl,--strip-all -I "$BASIS_KIT" \
  -o code/package.wasm code/main.c "$BASIS_KIT"/*.c
```

In C++ nennst du den Baukasten zuletzt, als C: `clang++ … code/main.cpp -x c "$BASIS_KIT"/*.c`. Lass `-std=c++17` weg: Es würde auch für die C-Quellen des Baukastens gelten und den Bau abbrechen, und für C++ ist es ohnehin die Voreinstellung. Für die Namen von Ablago kommt `-DKIT_DMS` in dieselbe Zeile. `--allow-undefined` ist nicht nötig.

Baust du ohne `basis-registry build`, zum Beispiel für Tests im Ordner des Pakets, setzt du `BASIS_KIT` selbst auf `node_modules/@basis-app/packages/kit` (als absoluten Pfad). Im gemeinsamen Registry-Workflow braucht der Baukasten `tools: "0.15.0"` oder neuer.

## Was drin ist

[`kit.h`](../../packages/packages/kit/kit.h) beschreibt jede Funktion; hier der Überblick.

| Teil     | Funktionen                                                                                                                          | Gut zu wissen                                                                                                                                                                                                                                                                                       |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Einstieg | `KIT_EVENT`, `KIT_ACTION`                                                                                                           | Die Exporte der ABI, samt Platz für die Eingabe. Gib 0 oder `kit_fail(…)` zurück.                                                                                                                                                                                                                   |
| App      | `basis_api`, `basis_net` … (alle aus [ABI 1](../../packages/packages/ABI.md))                                                       | Die Aufrufe, wie sie sind. Mit `KIT_DMS` sind die Importnamen deutsch; die Schlüssel im JSON (`methode`, `pfad`) schreibst du selbst.                                                                                                                                                               |
| Antwort  | `kit_answer`, `kit_answer_json`                                                                                                     | Die Antwort des letzten Aufrufs, als Bytes oder als JSON gelesen.                                                                                                                                                                                                                                   |
| Ergebnis | `kit_result`, `kit_result_failed`, `kit_log`, `kit_fail`                                                                            | `kit_fail` schreibt einen Fehler ins Protokoll und gibt einen Code zurück, der nie 0 ist. `kit_result_failed` sagt dem Assistenten, warum das Werkzeug seine Aufgabe nicht erledigen konnte, und gibt 0 zurück; für Ablago gibt es das nicht. Fremden Text nur über `"%s"` übergeben.               |
| JSON     | `kit_json_read`, `kit_json_get`, `kit_json_first`, `kit_json_text`, `kit_text_of`, `kit_number_of`, `kit_bool_of`, `kit_add_json` … | Ein fehlender Wert ist `NULL`, und jede Funktion nimmt ihn an. So lassen sich Zugriffe verketten, mit einem Ersatzwert am Ende. `kit_text_of(j, "name", "")` liest einen Schlüssel in einem Schritt. Schleifen nehmen Listen und Objekte; prüfe `kit_json_kind_of`, wo es nur eine Liste sein darf. |
| Text     | `kit_text_new`, `kit_add`, `kit_addf`, `kit_add_quoted`, `kit_end_cut`                                                              | Wächst bis zur Grenze, die du nennst, und setzt dann `cut`. Prüfe `cut`, bevor du selbst gebautes JSON benutzt. `kit_end_cut` schließt einen gekürzten Text mit einer Zeile wie „… (gekürzt)“ ab.                                                                                                   |

```c
KIT_ACTION(json, len) {
  kit_json *call = kit_json_read(json, len);
  const kit_json *input = kit_json_get(call, "input");
  const char *name = kit_text_of(input, "name", "");
  if (!*name) return kit_fail(1, "no name");

  kit_text answer = kit_text_new(KIT_RESULT_MAX);
  kit_add(&answer, "{\"text\":");
  kit_add_quoted(&answer, name);
  kit_add(&answer, "}");
  if (answer.cut) return kit_fail(2, "the answer is too long");
  kit_result(answer.data);
  return 0;
}
```

- **Fremdes JSON:** Der Leser ist streng, lehnt mehr als 64 Ebenen ab und gibt bei allem Kaputten `NULL`. Ein Nullzeichen in einem Text wird zu `U+FFFD`, damit ein Text nie zu früh endet. Zahlen werden genau so wieder geschrieben, wie sie gelesen wurden; lange Ids verlieren also keine Stelle.
- **Speicher:** Jeder Aufruf läuft in einem frischen Worker, sein Speicher endet mit ihm. Mit `kit_json_free`, `kit_text_free` und `free` gibst du nur dort frei, wo ein Aufruf viele oder große Antworten liest.
- **Pfade und Adressen:** Der Baukasten prüft nicht, was du in einen Pfad schreibst. Prüfe fremde Ids selbst, bevor sie Teil davon werden.

## Ein Paket umstellen

Stelle ein Paket um, wenn du es ohnehin änderst; alle auf einmal ist nicht nötig. Nimm seine eigene `json.c` oder `json.h`, die Importzeilen und den Export des Puffers heraus und lass seine Tests vorher und nachher laufen: Sie müssen dasselbe sagen.

Eine neue Fassung des Baukastens baut veröffentlichte Pakete nicht neu. Ein Paket bekommt sie mit seiner eigenen nächsten Version, auch bei einer Sicherheitskorrektur.

## Tests

Die Tests des Baukastens laufen im echten Paket-Läufer: `test-modules/build.sh` baut die Testmodule, `src/runner/kit.test.ts` lässt sie laufen, in der CI im Workflow „Runner modules“. Wie das bei dir geht, steht in [ABI.md](../../packages/packages/ABI.md#test-modules).

Mit Absicht fehlt eine Hilfe für `net`-Anfragen mit JSON-Antwort, weil die Pakete das unterschiedlich machen. Brauchen mehrere dieselbe, kann sie später dazukommen.
