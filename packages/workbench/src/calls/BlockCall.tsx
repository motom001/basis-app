import { useState } from "react";
import { Button, ButtonRow, Notice, SectionTitle } from "@basis-app/ui";
import { browserFetch } from "../web/fetch.js";
import type { Texts } from "../texts/texts.js";
import type { RightsAnswer } from "../rights/matrix.js";
import { flipRead, mayRead, NEW_APP, QUICK } from "../rights/ReadRulesPage.js";
import type { CallEntry } from "./calls.js";

/**
 * Block from a call (#323): one click writes a read rule so that this AI assistant or API key no longer reads this
 * tool, or the whole connection. The rule goes in where the check reaches it (`flipRead` of the read rules, #320),
 * named so that it is found again under Read rules. People are not covered by read rules; for them the rights in the
 * user administration decide.
 */

/** The app of the read rules a caller is: an AI assistant by its connection, an API key as `key:<id>`. */
export function readRuleAppOf(call: CallEntry): string | null {
  if (!call.who.id) return null;
  if (call.who.kind === "assistant") return call.who.id;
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
  readRulesHref,
  rightsHref,
  freshHref = "/signin/fresh",
  here,
}: {
  readonly call: CallEntry;
  readonly texts: Texts;
  /** Default `/api/rights`; rules are saved under `{rightsApi}/rules/<system>`. */
  readonly rightsApi?: string;
  readonly fetcher?: typeof fetch;
  /** Where the read rules are; linked after a block. */
  readonly readRulesHref?: string;
  /** Where the rights of people are set; linked for a person. */
  readonly rightsHref?: string;
  readonly freshHref?: string;
  /** This page, to come back to after a fresh sign-in. */
  readonly here?: string;
}) {
  const t = texts.t;
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<State>({ kind: "idle" });
  const app = readRuleAppOf(call);
  const name = call.who.name;
  const connection = call.connection ? `${call.package}.@${call.connection}` : null;

  const block = async (target: string) => {
    if (!app) return;
    setBusy(true);
    setState({ kind: "idle" });
    try {
      const r = await fetcher(rightsApi, {
        credentials: "same-origin",
        headers: { accept: "application/json" },
      });
      if (!r.ok) throw new Error(String(r.status));
      const answer = (await r.json()) as RightsAnswer;
      const rules = answer.rules ?? {};
      if (!mayRead(rules, app, target)) {
        setState({ kind: "already", target });
        return;
      }
      const system = target.split(".")[0]!;
      const known = [
        ...answer.columns
          .filter((c) => c.kind === "connection")
          .map((c) => c.key.slice("connection:".length)),
        ...(answer.keys ?? []).map((k) => k.id),
        NEW_APP,
      ];
      const id = `${QUICK}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      const ruleName = t("workbench.calls.block.rule", { target, name }).slice(0, 100);
      const next = flipRead(rules[system] ?? null, app, target, known, { id, name: ruleName });
      const saved = await fetcher(`${rightsApi}/rules/${encodeURIComponent(system)}`, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ rules: next }),
      });
      if (!saved.ok) {
        const body = (await saved.json().catch(() => ({}))) as { code?: string };
        setState(body.code === "not-fresh" ? { kind: "fresh" } : { kind: "failed" });
        return;
      }
      setState({ kind: "done", target });
    } catch {
      setState({ kind: "failed" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="ba-calls-block" className="ba-calls-form">
      <SectionTitle id="ba-calls-block">{t("workbench.calls.block")}</SectionTitle>
      {!app ? (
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
          {readRulesHref && (
            <>
              {" "}
              <a href={readRulesHref}>{t("workbench.calls.block.see")}</a>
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
          <a href={`${freshHref}?next=${encodeURIComponent(here ?? "/")}`}>
            {t("workbench.calls.settings.fresh-link")}
          </a>
        </Notice>
      )}
      {state.kind === "failed" && (
        <Notice tone="bad">{t("workbench.calls.settings.save-failed")}</Notice>
      )}
    </section>
  );
}
