import type { ReactNode } from "react";
import { Facts, Notice, SectionTitle } from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import { size, type BackupAnswer } from "./backup.js";

/**
 * Storage space and location. From Ablago (motom001/dms), path
 * web/src/werkbank/sicherung/Abschnitte.tsx (Speicherplatz, Speicherort): the data today per part,
 * the projection under the retention, the space backups use, the free space, a warning when it gets
 * tight; the folder, whether it lies on the same disk as the data, and the 3-2-1 rule.
 */
export function Storage({
  answer,
  texts,
}: {
  readonly answer: BackupAnswer;
  readonly texts: Texts;
}) {
  const t = texts.t;
  const lang = texts.language;
  const s = answer.storage;
  return (
    <section aria-labelledby="backup-storage">
      <SectionTitle id="backup-storage">{t("workbench.backup.storage.title")}</SectionTitle>
      <Facts
        framed={false}
        rows={[
          {
            label: t("workbench.backup.storage.sources"),
            value: (
              <>
                {size(s.sourcesBytes, lang)}
                {Object.keys(s.sources).length > 1 && (
                  <span className="ba-backup__quiet">
                    {" "}
                    (
                    {Object.entries(s.sources)
                      .map(([name, bytes]) => `${name} ${size(bytes, lang)}`)
                      .join(", ")}
                    )
                  </span>
                )}
              </>
            ),
          },
          {
            label: t("workbench.backup.storage.projection"),
            value: (
              <>
                {t("workbench.backup.storage.projection-value", {
                  count: s.projection.count,
                  size: size(s.projection.bytes, lang),
                })}{" "}
                <span className="ba-backup__quiet">
                  {t("workbench.backup.storage.projection-help")}
                </span>
              </>
            ),
          },
          {
            label: t("workbench.backup.storage.used"),
            value: t("workbench.backup.storage.used-value", {
              count: s.count,
              size: size(s.backupsBytes, lang),
            }),
          },
          {
            label: t("workbench.backup.storage.free"),
            value:
              s.free === null
                ? t("workbench.backup.unknown")
                : s.total === null
                  ? size(s.free, lang)
                  : t("workbench.backup.storage.free-of", {
                      free: size(s.free, lang),
                      total: size(s.total, lang),
                    }),
          },
        ]}
      />
      {s.low && (
        <Notice tone="warn">
          <strong>{t("workbench.backup.storage.low")}</strong>{" "}
          {s.free !== null && s.free < s.minimumBytes
            ? t("workbench.backup.storage.low-minimum")
            : t("workbench.backup.storage.low-two")}
        </Notice>
      )}
    </section>
  );
}

export function Location({
  answer,
  texts,
}: {
  readonly answer: BackupAnswer;
  readonly texts: Texts;
}) {
  const t = texts.t;
  const where = answer.status.location;
  return (
    <section aria-labelledby="backup-location">
      <SectionTitle id="backup-location">{t("workbench.backup.location.title")}</SectionTitle>
      <Facts
        framed={false}
        rows={[
          { label: t("workbench.backup.location.folder"), value: <code>{where.folder}</code> },
          {
            label: t("workbench.backup.location.other-disk"),
            value:
              where.sameDisk === null
                ? t("workbench.backup.unknown")
                : where.sameDisk
                  ? t("workbench.backup.location.same-disk")
                  : t("workbench.backup.yes"),
          },
        ]}
      />
      <p className="ba-backup__quiet">{t("workbench.backup.location.rule")}</p>
    </section>
  );
}

/**
 * The off-site copy: the slot where #201 plugs in. Without it a short note that a package can make
 * one.
 */
export function Offsite({
  texts,
  children,
}: {
  readonly texts: Texts;
  readonly children?: ReactNode;
}) {
  const t = texts.t;
  return (
    <section aria-labelledby="backup-offsite" id="backup-offsite-section">
      <SectionTitle id="backup-offsite">{t("workbench.backup.offsite.title")}</SectionTitle>
      {children ?? <p className="ba-backup__quiet">{t("workbench.backup.offsite.none")}</p>}
    </section>
  );
}
