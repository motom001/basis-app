import { useCallback, useEffect, useId, useState } from "react";
import { ConfirmLink, Notice, SectionTitle } from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import { askFirst } from "../web/ask.js";
import { browserFetch } from "../web/fetch.js";

/**
 * Sign-in protection (#300): whom a second factor is required of, and, when the app has passkeys, whom a passkey
 * is. Reads and switches `GET/PUT {api}` of `accountRoutes` (`/api/account/second-factor/requirement`) and
 * `GET/PUT {passkeysApi}` of `passkeyRoutes` (`/api/passkeys/requirement`). Whoever requires of admins what they
 * have not set up themselves is asked first. A change needs a fresh
 * sign-in and applies to sign-ins from then on: sessions already running only get a notice. A passkey also
 * fulfils the second-factor requirement. Off by default.
 */
export interface Requirement {
  readonly admin: boolean;
  readonly person: boolean;
}

export interface SignInProtectionProps {
  readonly texts: Texts;
  /** Another heading, for example as a part of `SignInProtectionPage`. */
  readonly title?: string;
  /** Default `/api/account/second-factor/requirement`. */
  readonly api?: string;
  /** The passkey requirement; without it the page shows only the second factor. */
  readonly passkeysApi?: string;
  /** Where a fresh sign-in starts; `next` is added. Default `/signin/fresh`. */
  readonly freshHref?: string;
  readonly fetcher?: typeof fetch;
}

type Kind = "factor" | "passkey";
type Said = { tone: "good" | "bad" | "warn"; text: string; fresh?: boolean };

export function SignInProtection({
  texts,
  title,
  api = "/api/account/second-factor/requirement",
  passkeysApi,
  freshHref = "/signin/fresh",
  fetcher = browserFetch,
}: SignInProtectionProps) {
  const t = texts.t;
  const id = useId();
  const [factor, setFactor] = useState<Requirement | null>(null);
  const [passkey, setPasskey] = useState<Requirement | null>(null);
  /** What who asks has set up already; unknown (an older server) asks nothing. */
  const [own, setOwn] = useState<Partial<Record<Kind, boolean>>>({});
  const [address, setAddress] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<Said | null>(null);

  const load = useCallback(async () => {
    try {
      const read = async (url: string) => {
        const r = await fetcher(url, {
          credentials: "same-origin",
          headers: { accept: "application/json" },
        });
        if (r.status === 404) return null;
        if (!r.ok) throw new Error(String(r.status));
        return (await r.json()) as {
          requirement: Requirement;
          address?: string | null;
          own?: boolean;
        };
      };
      const f = await read(api);
      if (!f) throw new Error("404");
      // Without routes for passkeys (404) the app has none: the page shows only the second factor.
      const p = passkeysApi ? await read(passkeysApi) : null;
      setFactor(f.requirement);
      setPasskey(p?.requirement ?? null);
      setAddress(p?.address ?? null);
      setOwn({
        ...(f.own === undefined ? {} : { factor: f.own }),
        ...(p?.own === undefined ? {} : { passkey: p.own }),
      });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api, passkeysApi, fetcher]);
  useEffect(() => {
    void load();
  }, [load]);

  const change = async (kind: Kind, group: keyof Requirement, on: boolean) => {
    const url = kind === "factor" ? api : passkeysApi;
    if (!url) return;
    // Whoever switches this on is an admin: it then holds for them too, at their next sign-in.
    if (on && group === "admin" && own[kind] === false) {
      const question = t(`workbench.protection.${kind}.ask`);
      if (!(await askFirst(question, { yes: t("workbench.protection.ask-yes") }))) return;
    }
    setBusy(`${kind}-${group}`);
    setSaid(null);
    try {
      const r = await fetcher(url, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ [group]: on }),
      });
      const body = (await r.json().catch(() => null)) as {
        requirement?: Requirement;
        code?: string;
        error?: string;
        message?: string;
      } | null;
      if (!r.ok || !body?.requirement) {
        if (body?.code === "not-fresh" || body?.error === "not-fresh") {
          setSaid({ tone: "warn", text: t("workbench.protection.fresh"), fresh: true });
          return;
        }
        setSaid({
          tone: "bad",
          text: body?.message ?? body?.error ?? t("workbench.protection.failed"),
        });
        return;
      }
      if (kind === "factor") setFactor(body.requirement);
      else setPasskey(body.requirement);
      setSaid({ tone: "good", text: t("workbench.protection.saved") });
    } catch {
      setSaid({ tone: "bad", text: t("workbench.protection.failed") });
    } finally {
      setBusy(null);
    }
  };

  const here =
    typeof location === "undefined"
      ? "/"
      : `${location.pathname}${location.search}${location.hash}`;
  const box = (kind: Kind, r: Requirement, group: keyof Requirement) => (
    <label className="ba-users__check">
      <input
        type="checkbox"
        checked={r[group]}
        disabled={busy !== null}
        onChange={(e) => void change(kind, group, e.currentTarget.checked)}
      />{" "}
      {t(`workbench.protection.${kind}.${group}`)}
    </label>
  );

  return (
    <section className="ba-protection" aria-labelledby={`${id}-title`}>
      <SectionTitle id={`${id}-title`}>{title ?? t("workbench.protection.title")}</SectionTitle>
      <p className="ba-users__quiet">
        {t(passkey ? "workbench.protection.lead" : "workbench.protection.lead.app-only")}
      </p>
      {failed && <Notice tone="bad">{t("workbench.protection.load-failed")}</Notice>}
      {factor && (
        <fieldset className="ba-protection__group">
          <legend>
            {t(passkey ? "workbench.protection.factor" : "workbench.protection.factor.app-only")}
          </legend>
          {box("factor", factor, "admin")}
          {box("factor", factor, "person")}
        </fieldset>
      )}
      {passkey && (
        <fieldset className="ba-protection__group">
          <legend>{t("workbench.protection.passkey")}</legend>
          {box("passkey", passkey, "admin")}
          {box("passkey", passkey, "person")}
          <p className="ba-users__quiet">
            {address
              ? t("workbench.protection.passkey.address", { address })
              : t("workbench.protection.passkey.no-address")}
          </p>
        </fieldset>
      )}
      {said && (
        <Notice tone={said.tone}>
          {said.text}
          {said.fresh && (
            <>
              {" "}
              <ConfirmLink
                href={`${freshHref}?next=${encodeURIComponent(here)}`}
                onConfirmed={() => setSaid(null)}
              >
                {t("workbench.protection.fresh-link")}
              </ConfirmLink>
            </>
          )}
        </Notice>
      )}
      <p className="ba-users__quiet">{t("workbench.protection.applies")}</p>
    </section>
  );
}
