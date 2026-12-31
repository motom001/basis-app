import { useEffect, useId, useState } from "react";
import { Button } from "../parts/Button.js";
import { Disclosure } from "../parts/Disclosure.js";
import { Notice } from "../parts/Notice.js";
import { Tag } from "../parts/Tag.js";
import { ask } from "../question/ask.js";
import type { VersionEntry, VersionsAnswer, VersionsSource } from "./source.js";

/**
 * Versions (after Ablago's Fassungen, #625): who changed an entry, when and what, newest first. Two
 * can be compared, any can be restored; before that it says what will change. Restoring makes a new
 * version, so it can be undone as well.
 */
export interface VersionsTexts {
  readonly list: string;
  readonly now: string;
  readonly deleted: string;
  readonly deletedBy: string;
  readonly noChanges: string;
  readonly compare: string;
  readonly compareOff: string;
  readonly second: string;
  readonly compared: string;
  readonly close: string;
  readonly restore: string;
  readonly restoreTitle: string;
  readonly restoreText: string;
  readonly restoreMind: string;
  readonly restoreSame: string;
  readonly restored: string;
  readonly goOn: string;
  readonly empty: string;
  readonly loading: string;
  readonly failed: string;
}

export const VERSIONS_TEXTS_EN: VersionsTexts = {
  list: "Saved versions",
  now: "Now",
  deleted: "Deleted",
  deletedBy: "Deleted on {time} by {who}.",
  noChanges: "No visible changes",
  compare: "Compare",
  compareOff: "Do not compare",
  second: "Choose a second version to compare with.",
  compared: "From version {from} to version {to}",
  close: "Close",
  restore: "Restore this version",
  restoreTitle: "Restore version {number}?",
  restoreText: "This will change:",
  restoreMind: "Please note:",
  restoreSame: "The entry looks like this already.",
  restored: "Version {number} is restored.",
  goOn: "Restore",
  empty: "There are no saved versions yet. The first comes with the next save.",
  loading: "Loading the saved versions …",
  failed: "The saved versions could not be loaded.",
};

export const VERSIONS_TEXTS_DE: VersionsTexts = {
  list: "Fassungen",
  now: "Jetzt",
  deleted: "Gelöscht",
  deletedBy: "Gelöscht am {time} von {who}.",
  noChanges: "Keine sichtbaren Änderungen",
  compare: "Vergleichen",
  compareOff: "Nicht vergleichen",
  second: "Wähle eine zweite Fassung zum Vergleichen.",
  compared: "Von Fassung {from} zu Fassung {to}",
  close: "Schließen",
  restore: "Diese Fassung wiederherstellen",
  restoreTitle: "Fassung {number} wiederherstellen?",
  restoreText: "Das ändert sich:",
  restoreMind: "Bitte beachten:",
  restoreSame: "Der Eintrag sieht schon so aus.",
  restored: "Fassung {number} ist wiederhergestellt.",
  goOn: "Wiederherstellen",
  empty: "Es gibt noch keine Fassungen. Die erste kommt mit dem nächsten Speichern.",
  loading: "Fassungen werden geladen …",
  failed: "Die Fassungen konnten nicht geladen werden.",
};

export interface VersionsProps {
  /** Stays the same object while the entry does; see `httpVersions`. */
  readonly source: VersionsSource;
  /** Changes with every save of the entry, so the list loads again. */
  readonly saved?: unknown;
  /** Load the entry again: it has changed. */
  readonly onRestored: () => unknown;
  readonly locale?: string;
  readonly texts?: VersionsTexts;
}

const fill = (text: string, values: Readonly<Record<string, string | number>>) =>
  text.replace(/\{(\w+)\}/gu, (all, name: string) => String(values[name] ?? all));

const reason = (error: unknown, otherwise: string) =>
  error instanceof Error && error.message ? error.message : otherwise;

export function Versions({
  source,
  saved,
  onRestored,
  locale,
  texts = VERSIONS_TEXTS_EN,
}: VersionsProps) {
  const [answer, setAnswer] = useState<VersionsAnswer | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [picked, setPicked] = useState<readonly number[]>([]);
  const [changes, setChanges] = useState<readonly string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const { failed } = texts;

  useEffect(() => {
    let current = true;
    source.list().then(
      (next) => {
        if (!current) return;
        setAnswer(next);
        setProblem(null);
      },
      (error: unknown) => {
        if (current) setProblem(reason(error, failed));
      },
    );
    return () => {
      current = false;
    };
  }, [source, saved, failed]);

  const [from, to] = [...picked].sort((a, b) => a - b);
  useEffect(() => {
    setChanges(null);
    if (from === undefined || to === undefined) return;
    let current = true;
    source.compare(from, to).then(
      (next) => {
        if (current) setChanges(next);
      },
      (error: unknown) => {
        if (current) setProblem(reason(error, failed));
      },
    );
    return () => {
      current = false;
    };
  }, [source, from, to, failed]);

  const pick = (number: number) => {
    setPicked((now) =>
      now.includes(number) ? now.filter((n) => n !== number) : [...now.slice(-1), number],
    );
  };

  const restore = async (number: number) => {
    setProblem(null);
    setDone(null);
    setBusy(true);
    try {
      const preview = await source.preview(number);
      if (preview.changes.length === 0) {
        setDone(texts.restoreSame);
        return;
      }
      const title = fill(texts.restoreTitle, { number });
      const text = (
        <>
          <p>{texts.restoreText}</p>
          <Sentences lines={preview.changes} />
          {preview.warnings.length > 0 && (
            <>
              <p>{texts.restoreMind}</p>
              <Sentences lines={preview.warnings} />
            </>
          )}
        </>
      );
      if (!(await ask({ title, text, yes: texts.goOn }))) return;
      let next = await source.restore(number, { state: preview.state, confirmed: false });
      if ("question" in next) {
        if (!(await ask({ title, text: next.question, yes: texts.goOn }))) return;
        next = await source.restore(number, { state: preview.state, confirmed: true });
        if ("question" in next) throw new Error(next.question);
      }
      setAnswer(next);
      setPicked([]);
      setOpen(null);
      setDone(fill(texts.restored, { number }));
      await onRestored();
    } catch (error) {
      setProblem(reason(error, failed));
      // Somebody else may have saved: show what is there now.
      source.list().then(setAnswer, () => undefined);
    } finally {
      setBusy(false);
    }
  };

  const versions = answer?.versions ?? [];
  const mayRestore = versions[0]?.deleted === null;
  return (
    <div className="ba-versions">
      {problem && <Notice tone="bad">{problem}</Notice>}
      {done && <Notice tone="good">{done}</Notice>}
      {picked.length === 1 && <Notice>{texts.second}</Notice>}
      {from !== undefined && to !== undefined && changes && (
        <div className="ba-versions__compared" role="status">
          <strong>{fill(texts.compared, { from, to })}</strong>
          <Sentences lines={changes.length ? changes : [texts.noChanges]} />
          <Button
            small
            onClick={() => {
              setPicked([]);
            }}
          >
            {texts.close}
          </Button>
        </div>
      )}
      {!answer && !problem && <p className="ba-versions__quiet">{texts.loading}</p>}
      {answer && versions.length === 0 && <p className="ba-versions__quiet">{texts.empty}</p>}
      {versions.length > 0 && (
        <ol className="ba-versions__list" aria-label={texts.list}>
          {versions.map((version) => (
            <Row
              key={version.number}
              version={version}
              open={open === version.number}
              onToggle={() => {
                setOpen(open === version.number ? null : version.number);
              }}
              picked={picked.includes(version.number)}
              onPick={
                versions.length > 1
                  ? () => {
                      pick(version.number);
                    }
                  : undefined
              }
              onRestore={
                mayRestore && !version.current
                  ? () => {
                      void restore(version.number);
                    }
                  : undefined
              }
              busy={busy}
              locale={locale}
              texts={texts}
            />
          ))}
        </ol>
      )}
    </div>
  );
}

function Row({
  version,
  open,
  onToggle,
  picked,
  onPick,
  onRestore,
  busy,
  locale,
  texts,
}: {
  readonly version: VersionEntry;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly picked: boolean;
  readonly onPick: (() => void) | undefined;
  readonly onRestore: (() => void) | undefined;
  readonly busy: boolean;
  readonly locale: string | undefined;
  readonly texts: VersionsTexts;
}) {
  const id = useId();
  const { changes, deleted } = version;
  const time = (at: number) =>
    new Date(at).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
  const short = changes.slice(0, 2).join(" · ") + (changes.length > 2 ? " …" : "");
  return (
    <li>
      <Disclosure shape="row" open={open} onToggle={onToggle} controls={id}>
        <span className="ba-versions__row">
          <span className="ba-versions__time">{time(version.endedAt)}</span>
          <span>{version.who}</span>
          {!open && <span className="ba-versions__short">{short || texts.noChanges}</span>}
          {version.current && (
            <Tag small tone="info">
              {texts.now}
            </Tag>
          )}
          {deleted && (
            <Tag small tone="bad">
              {texts.deleted}
            </Tag>
          )}
          {picked && !open && <Tag small>{texts.compare}</Tag>}
        </span>
      </Disclosure>
      <div id={id} hidden={!open} className="ba-versions__more">
        <Sentences lines={changes.length ? changes : [texts.noChanges]} />
        {deleted && (
          <p className="ba-versions__quiet">
            {fill(texts.deletedBy, { time: time(deleted.at), who: deleted.who })}
          </p>
        )}
        {(onPick ?? onRestore) && (
          <div className="ba-versions__actions">
            {onPick && (
              <Button small onClick={onPick}>
                {picked ? texts.compareOff : texts.compare}
              </Button>
            )}
            {onRestore && (
              <Button small disabled={busy} onClick={onRestore}>
                {texts.restore}
              </Button>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

const Sentences = ({ lines }: { readonly lines: readonly string[] }) => (
  <ul className="ba-versions__changes">
    {lines.map((line, index) => (
      // The same sentence may stand there twice.
      <li key={`${String(index)} ${line}`}>{line}</li>
    ))}
  </ul>
);
