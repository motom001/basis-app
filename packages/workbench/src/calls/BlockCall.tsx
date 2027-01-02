import { useState } from "react";
import { ConfirmLink, Button, ButtonRow, Notice, SectionTitle } from "@basis-app/ui";
import { browserFetch } from "../web/fetch.js";
import type { Texts } from "../texts/texts.js";
import { RIGHTS, type TableChange } from "../rights/matrix.js";
import type { CallEntry } from "./calls.js";

/**
 * Block from a call (#323): one click takes every right on this tool, or on the whole connection, away from this AI
 * assistant or API key, in the table of rights (ADR 0006). There it shows, and can be taken back. For people the
 * rights in the user administration decide.
 */

/** The column of the caller in the table of rights: an AI assistant by its connection, an API key by its id. */
export function rightsColumnOf(call: CallEntry): string | null {
  if (!call.who.id) return null;
  if (call.who.kind === "assistant") return `connection:${call.who.id}`;
  if (call.who.kind === "key") return `key:${call.who.id}`;
  return null;
}

type State =
  | { kind: "idle" }
  | { kind: "done"; target: string }
  | { kind: "already"; target: string }
  | { kind: "fresh" }
  | { kind: "failed" };

export function BlockCall({
  call,
  texts,
  rightsApi = "/api/rights",
  fetcher = browserFetch,
  rightsHref,
  freshHref = "/signin/fresh",
  here,
}: {
  readonly call: CallEntry;
  readonly texts: Texts;
  /** Default `/api/rights`. */
  readonly rightsApi?: string;
  readonly fetcher?: typeof fetch;
  /** Where the rights are; linked after a block, and for a person. */
  readonly rightsHref?: string;
  readonly freshHref?: string;
  /** This page, to come back to after a fresh sign-in. */
  readonly here?: string;
}) {
  const t = texts.t;
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<State>({ kind: "idle" });
  const column = rightsColumnOf(call);
  const name = call.who.name;
  const connection = call.connection ? `${call.package}.@${call.connection}` : null;

  const block = async (target: string) => {
    if (!column) return;
    setBusy(true);
    setState({ kind: "idle" });
    try {
      const saved = await fetcher(rightsApi, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ change: { column, row: target, rights: RIGHTS, grant: "no" } }),
      });
      if (!saved.ok) {
        const body = (await saved.json().catch(() => ({}))) as { code?: string };
        setState(body.code === "not-fresh" ? { kind: "fresh" } : { kind: "failed" });
        return;
      }
      const { change } = (await saved.json()) as { change: TableChange | null };
      setState({ kind: change?.tools ? "done" : "already", target });
    } catch {
      setState({ kind: "failed" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="ba-calls-block" className="ba-calls-form">
      <SectionTitle id="ba-calls-block">{t("workbench.calls.block")}</SectionTitle>
      {!column ? (
        <p className="ba-calls__quiet">
          {t(
            call.who.kind === "person"
              ? "workbench.calls.block.person"
              : "workbench.calls.block.other",
          )}
          {rightsHref && call.who.kind === "person" && (
            <>
              {" "}
              <a href={rightsHref}>{t("workbench.calls.rights")}</a>
            </>
          )}
        </p>
      ) : (
        <>
          <p className="ba-calls__quiet">{t("workbench.calls.block.lead", { name })}</p>
          <ButtonRow>
            <Button small kind="danger" busy={busy} onClick={() => void block(call.tool)}>
              {t("workbench.calls.block.tool")}
            </Button>
            {connection && (
              <Button small kind="danger" busy={busy} onClick={() => void block(connection)}>
                {t("workbench.calls.block.connection", { connection: `@${call.connection}` })}
              </Button>
            )}
          </ButtonRow>
        </>
      )}
      {state.kind === "done" && (
        <Notice tone="good">
          {t("workbench.calls.block.done", { target: state.target, name })}
          {rightsHref && (
            <>
              {" "}
              <a href={rightsHref}>{t("workbench.calls.block.see")}</a>
            </>
          )}
        </Notice>
      )}
      {state.kind === "already" && (
        <Notice tone="info">
          {t("workbench.calls.block.already", { target: state.target, name })}
        </Notice>
      )}
      {state.kind === "fresh" && (
        <Notice tone="warn">
          {t("workbench.calls.block.fresh")}{" "}
          <ConfirmLink
            href={`${freshHref}?next=${encodeURIComponent(here ?? "/")}`}
            onConfirmed={() => setState({ kind: "idle" })}
          >
            {t("workbench.calls.settings.fresh-link")}
          </ConfirmLink>
        </Notice>
      )}
      {state.kind === "failed" && (
        <Notice tone="bad">{t("workbench.calls.settings.save-failed")}</Notice>
      )}
    </section>
  );
}
