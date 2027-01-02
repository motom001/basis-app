import { useMemo, useState } from "react";
import {
  ConfirmLink,
  Button,
  ButtonRow,
  EntryList,
  Facts,
  ListEntry,
  ListHead,
  Notice,
  SearchField,
  SectionTitle,
  Tag,
} from "@basis-app/ui";
import { PageHead } from "../web/PageHead.js";
import type { Texts } from "../texts/texts.js";
import { type AdminApiKey, type ApiKeysView, expired, filterKeys, levelOf } from "./apiKeys.js";

/**
 * Workbench → API keys (#319), in three columns like Users: every key of the REST API in the middle, newest use
 * first, with its owner and what it may do; on the right one key with when it was made, last used and ends, and
 * "Revoke". Keys are made by each person under "My account"; here an admin sees them all and can end one.
 */

const date = (ms: number | null, language: string) =>
  ms === null
    ? null
    : new Date(ms).toLocaleString(language, { dateStyle: "medium", timeStyle: "short" });

export interface ApiKeyListProps {
  readonly view: ApiKeysView;
  readonly texts: Texts;
  readonly current?: string;
  readonly hrefOf: (entry?: string) => string;
  readonly now?: () => number;
}

export function ApiKeyList({ view, texts, current, hrefOf, now = Date.now }: ApiKeyListProps) {
  const t = texts.t;
  const [search, setSearch] = useState("");
  const shown = useMemo(
    () =>
      filterKeys(view.keys ?? [], view.owners, search).sort(
        (a, b) => (b.lastUsedAt ?? b.createdAt) - (a.lastUsedAt ?? a.createdAt),
      ),
    [view.keys, view.owners, search],
  );
  const owner = (k: AdminApiKey) => view.owners[k.accountId]?.name ?? t("workbench.api-keys.gone");
  return (
    <div className="ba-keys-list">
      <ListHead title={t("workbench.api-keys.title")} />
      {view.failed && <Notice tone="bad">{t("workbench.api-keys.failed")}</Notice>}
      {!view.keys && !view.failed && (
        <p className="ba-keys__quiet">{t("workbench.api-keys.loading")}</p>
      )}
      {view.keys && view.keys.length === 0 && (
        <p className="ba-keys__quiet">{t("workbench.api-keys.none")}</p>
      )}
      {view.keys && view.keys.length > 0 && (
        <>
          <SearchField
            label={t("workbench.api-keys.search")}
            clearText={t("workbench.search.clear")}
            value={search}
            onChange={setSearch}
          />
          <EntryList label={t("workbench.api-keys.title")}>
            {shown.map((k) => (
              <ListEntry
                key={k.id}
                title={k.name}
                tag={
                  expired(k, now()) ? (
                    <Tag tone="muted" small>
                      {t("workbench.api-keys.expired")}
                    </Tag>
                  ) : undefined
                }
                sub={[owner(k), levelOf(k, view.options)].join(" · ")}
                current={k.id === current}
                href={hrefOf(k.id)}
              />
            ))}
          </EntryList>
          {shown.length === 0 && (
            <p className="ba-keys__quiet">{t("workbench.api-keys.none-found")}</p>
          )}
        </>
      )}
    </div>
  );
}

export interface ApiKeyPageProps {
  readonly view: ApiKeysView;
  readonly texts: Texts;
  readonly entry?: string;
  readonly narrow?: boolean;
  /** Where a person makes their own keys ("My account"). */
  readonly accountHref?: string;
  /** Where a fresh sign-in starts; `next` is added. */
  readonly freshHref?: string;
  /** This page, to come back to after a fresh sign-in. */
  readonly here?: string;
  readonly now?: () => number;
}

export function ApiKeyPage({
  view,
  texts,
  entry,
  narrow = false,
  accountHref,
  freshHref = "/signin/fresh",
  here,
  now = Date.now,
}: ApiKeyPageProps) {
  const t = texts.t;
  const [sure, setSure] = useState(false);
  const key = entry ? view.keys?.find((k) => k.id === entry) : undefined;
  const said = view.said && (
    <>
      {view.said === "done" && <Notice tone="good">{t("workbench.api-keys.revoked")}</Notice>}
      {view.said === "failed" && (
        <Notice tone="bad">{t("workbench.api-keys.revoke-failed")}</Notice>
      )}
      {view.said === "fresh" && (
        <Notice tone="warn">
          {t("workbench.api-keys.fresh")}{" "}
          <ConfirmLink
            href={`${freshHref}?next=${encodeURIComponent(here ?? "/")}`}
            onConfirmed={view.clear}
          >
            {t("workbench.api-keys.fresh-link")}
          </ConfirmLink>
        </Notice>
      )}
    </>
  );
  if (!key)
    return (
      <div className="ba-keys-page">
        <PageHead title={t("workbench.api-keys.title")} texts={texts} narrow={narrow}>
          {t("workbench.api-keys.lead")}
        </PageHead>
        {said}
        {entry && view.keys && view.said !== "done" && (
          <Notice tone="warn">{t("workbench.api-keys.not-found")}</Notice>
        )}
        {accountHref && (
          <p>
            <a href={accountHref}>{t("workbench.api-keys.own")}</a>
          </p>
        )}
      </div>
    );
  const ended = expired(key, now());
  return (
    <div className="ba-keys-page">
      <PageHead title={key.name} over={t("workbench.api-keys.over")} texts={texts} narrow={narrow}>
        {ended && (
          <Tag tone="muted" small>
            {t("workbench.api-keys.expired")}
          </Tag>
        )}
      </PageHead>
      {said}
      <Facts
        rows={[
          {
            label: t("workbench.api-keys.owner"),
            value: view.owners[key.accountId]?.name ?? t("workbench.api-keys.gone"),
          },
          { label: t("workbench.api-keys.may"), value: levelOf(key, view.options) },
          { label: t("workbench.api-keys.prefix"), value: <code>{`${key.prefix}…`}</code> },
          { label: t("workbench.api-keys.created"), value: date(key.createdAt, texts.language) },
          {
            label: t("workbench.api-keys.used"),
            value: date(key.lastUsedAt, texts.language) ?? t("workbench.api-keys.never"),
          },
          {
            label: t("workbench.api-keys.ends"),
            value: date(key.expiresAt, texts.language) ?? t("workbench.api-keys.no-end"),
          },
        ]}
      />
      <section aria-labelledby="ba-keys-revoke" className="ba-keys-section">
        <SectionTitle id="ba-keys-revoke">{t("workbench.api-keys.revoke")}</SectionTitle>
        <p className="ba-keys__quiet">{t("workbench.api-keys.revoke-lead")}</p>
        <ButtonRow>
          {sure ? (
            <>
              <Button
                small
                kind="danger"
                busy={view.busy}
                onClick={() => void view.revoke(key.id).then(() => setSure(false))}
              >
                {t("workbench.api-keys.revoke-now", { name: key.name })}
              </Button>
              <Button small onClick={() => setSure(false)}>
                {t("workbench.api-keys.keep")}
              </Button>
            </>
          ) : (
            <Button small kind="danger" onClick={() => setSure(true)}>
              {t("workbench.api-keys.revoke")}
            </Button>
          )}
        </ButtonRow>
      </section>
    </div>
  );
}
