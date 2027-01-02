import { useState } from "react";
import { Notice } from "@basis-app/ui";
import { manualHref, safeLink, type HelpInfo, type HelpMode } from "../help.js";
import type { Texts } from "../texts/texts.js";
import { browserFetch } from "./fetch.js";

/**
 * "Support the project": a quiet link, the same in the work area and the Workbench. The app says where it
 * leads; without an address (or with one that is no http(s) link) there is nothing.
 */
export function SupportLink({
  href,
  texts,
}: {
  readonly href: string | undefined;
  readonly texts: Texts;
}) {
  const address = safeLink(href);
  if (!address) return null;
  return (
    <a className="ba-wb-foot__support" href={address} target="_blank" rel="noreferrer">
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
        <path
          d="M8 14s-5.5-3.3-5.5-7.2A3 3 0 0 1 8 5a3 3 0 0 1 5.5 1.8C13.5 10.7 8 14 8 14Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      </svg>{" "}
      {texts.t("workbench.foot.support")}
      <span className="ba-sr"> ({texts.t("workbench.foot.new-tab")})</span>
      <span className="ba-wb-foot__quiet">{texts.t("workbench.foot.voluntary")}</span>
    </a>
  );
}

/**
 * The foot of the navigation: "Support the project" (only when the app has a sponsor URL) and the
 * admin manual. From Ablago (motom001/dms), the foot of web/src/werkbank/Werkbank.tsx.
 */
export function WorkbenchFoot({
  help,
  texts,
}: {
  readonly help: HelpInfo | null | undefined;
  readonly texts: Texts;
}) {
  const manual = manualHref(help, "", texts.language);
  if (!help || (!manual && !help.sponsor)) return null;
  return (
    <div className="ba-wb-foot">
      <SupportLink href={help.sponsor} texts={texts} />
      {manual && (
        <a className="ba-wb-foot__manual" href={manual} target="_blank" rel="noreferrer">
          {texts.t("workbench.foot.manual")} <span aria-hidden="true">↗</span>
          <span className="ba-sr"> ({texts.t("workbench.foot.new-tab")})</span>
        </a>
      )}
    </div>
  );
}

/** The setting "Help online or offline" (full admins only; the server checks it too). */
export function HelpSetting({
  help,
  texts,
  mayChange,
  save,
}: {
  readonly help: HelpInfo | null | undefined;
  readonly texts: Texts;
  readonly mayChange: boolean;
  readonly save: (mode: HelpMode) => Promise<HelpInfo | null>;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string }>();
  if (!help || !help.online || !help.offline) return null;
  const choose = async (mode: HelpMode) => {
    setBusy(true);
    setMessage(undefined);
    try {
      await save(mode);
      setMessage({ tone: "good", text: texts.t("workbench.help.saved") });
    } catch {
      setMessage({ tone: "bad", text: texts.t("workbench.help.failed") });
    } finally {
      setBusy(false);
    }
  };
  return (
    <fieldset className="ba-wb-fieldset" disabled={!mayChange || busy}>
      <legend>{texts.t("workbench.help.title")}</legend>
      {(["online", "offline"] as const).map((mode) => (
        <label key={mode} className="ba-wb-choice">
          <input
            type="radio"
            name="help-mode"
            value={mode}
            checked={help.mode === mode}
            onChange={() => void choose(mode)}
          />
          <span>
            <strong>{texts.t(`workbench.help.${mode}`)}</strong>{" "}
            <span className="ba-wb-quiet">– {texts.t(`workbench.help.${mode}.text`)}</span>
          </span>
        </label>
      ))}
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      {!mayChange && (
        <p className="ba-wb-quiet">{texts.t("workbench.customise.full-admin-only")}</p>
      )}
    </fieldset>
  );
}

/** `PUT <api>/help`. */
export const helpApi =
  (api = "/api/workbench") =>
  async (mode: HelpMode): Promise<HelpInfo | null> => {
    const response = await browserFetch(`${api}/help`, {
      method: "PUT",
      credentials: "same-origin",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ mode }),
    });
    if (!response.ok) throw new Error(`Workbench help: ${String(response.status)}`);
    return (await response.json()) as HelpInfo | null;
  };
