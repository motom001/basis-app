import { useState } from "react";
import {
  DELETED_ENTRIES_TEXTS_DE,
  DELETED_ENTRIES_TEXTS_EN,
  DeletedEntries,
  QUESTION_TEXTS_DE,
  QUESTION_TEXTS_EN,
  Questions,
  VERSIONS_TEXTS_DE,
  VERSIONS_TEXTS_EN,
  Versions,
  type VersionEntry,
  type VersionsSource,
} from "@basis-app/ui";
import type { Say } from "../example.js";

export default function PlanVersions({ say }: { readonly say: Say }) {
  // Stands for the server: a heating plan whose temperature was changed twice.
  const demoServer = (): VersionsSource => {
    const at = (day: number, hour: number) => new Date(2026, 10, day, hour, 30).getTime();
    const degrees = [19, 21, 23];
    const change = (from = 0, to = 0) =>
      from === to ? [] : [`${say("Temperatur", "Temperature")}: ${from} °C → ${to} °C`];
    const entry = (number: number, who: string, time: number): VersionEntry => ({
      number,
      name: say("Heizplan", "Heating plan"),
      who,
      startedAt: time,
      endedAt: time,
      changes:
        number === 1
          ? [say("Angelegt", "Created")]
          : change(degrees[number - 2], degrees[number - 1]),
      deleted: null,
      current: true,
    });
    let versions = [
      entry(3, say("Paket Heizung 1.4.0", "Package Heating 1.4.0"), at(12, 9)),
      entry(2, "Noah Beispiel", at(8, 18)),
      entry(1, "Lena Muster", at(2, 7)),
    ];
    const list = async () => ({
      versions: versions.map((version, index) => ({ ...version, current: index === 0 })),
      state: String(versions.length),
    });
    return {
      list,
      compare: async (from, to) => change(degrees[from - 1], degrees[to - 1]),
      preview: async (number) => ({
        changes: change(degrees[versions.length - 1], degrees[number - 1]),
        warnings: [],
        state: String(versions.length),
      }),
      restore: async (number) => {
        degrees.push(degrees[number - 1] ?? 0);
        versions = [entry(versions.length + 1, "Lena Muster", at(20, 10)), ...versions];
        return list();
      },
    };
  };
  const [source] = useState(demoServer);
  const locale = say("de", "en");
  return (
    <>
      <Versions
        source={source}
        onRestored={() => undefined}
        locale={locale}
        texts={say(VERSIONS_TEXTS_DE, VERSIONS_TEXTS_EN)}
      />
      <DeletedEntries
        entries={[
          {
            item: "holiday",
            name: say("Urlaubsplan", "Holiday plan"),
            at: new Date(2026, 9, 30, 8).getTime(),
            who: "Noah Beispiel",
          },
        ]}
        locale={locale}
        texts={say(DELETED_ENTRIES_TEXTS_DE, DELETED_ENTRIES_TEXTS_EN)}
      />
      <Questions texts={say(QUESTION_TEXTS_DE, QUESTION_TEXTS_EN)} />
    </>
  );
}
