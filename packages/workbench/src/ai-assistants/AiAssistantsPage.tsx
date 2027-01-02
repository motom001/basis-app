import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { ConfirmLink, Button, Notice, SectionTitle, TabPanel, Tabs, Tag } from "@basis-app/ui";
import { PageHead } from "../web/PageHead.js";
import type { Texts } from "../texts/texts.js";
import { browserFetch } from "../web/fetch.js";
import { countsChangedOnChange } from "../web/changed.js";

/**
 * Workbench → AI assistants (#280): connect Claude or another AI assistant without a manual, and see and
 * disconnect every approved one. Reads `GET {api}` and calls `DELETE {api}/<id>` of `assistantsRoutes` from
 * `@basis-app/server`.
 *
 * - On top the one address an AI assistant needs, to copy. When it can only be reached in the home network
 *   (http, localhost, a private address or a local name), a notice says that Claude in the browser and the apps
 *   connects from the internet.
 * - Below a guide per AI system, Claude first (`systems` chooses which and in which order).
 * - Then every approved AI assistant of every person, with "Disconnect"; a link leads to the rights.
 * - Pairing (#299): new AI assistants are accepted only while an admin has opened pairing, like pairing a Zigbee
 *   device. A button opens it for two minutes (`PUT {api}/pairing`), a countdown shows the time left, and it
 *   closes after the first new approval. Hidden when the server accepts every AI assistant (mode `open`).
 */
export type AiSystem = "claude" | "claude-code" | "other";

export interface ApprovedAiAssistant {
  readonly id: string;
  readonly app: string;
  readonly host: string;
  readonly account: { readonly id: string; readonly name: string } | null;
  readonly scopes: readonly string[];
  readonly createdAt: number;
  readonly lastUsedAt: number | null;
}

/** Whether new AI assistants are accepted now (#299); `until` in ms, null when closed. */
export interface AiPairing {
  readonly mode: "window" | "open";
  readonly until: number | null;
}

export interface AiAssistantsAnswer {
  readonly mcp: string;
  readonly assistants: readonly ApprovedAiAssistant[];
  /** Missing from a server before #299: then the page shows no pairing. */
  readonly pairing?: AiPairing;
}

export interface AiAssistantsPageProps {
  readonly texts: Texts;
  /** The app's name, as the guide tells to enter it. */
  readonly app: string;
  /** Default `/api/assistants`. */
  readonly api?: string;
  /** Where a fresh sign-in starts; `next` is added. Default `/signin/fresh`. */
  readonly freshHref?: string;
  /** The clock of the countdown; tests and screenshots set it. */
  readonly now?: () => number;
  /** The guides, in this order; default Claude, Claude Code, other AI assistants. */
  readonly systems?: readonly AiSystem[];
  /** Link to the rights matrix; without it the hint has no link. */
  readonly rightsHref?: string;
  readonly help?: string;
  readonly narrow?: boolean;
  readonly fetcher?: typeof fetch;
  /** The shared state of `useAiAssistants` (#324); without it the page loads on its own. */
  readonly view?: AiAssistantsView;
  /** False: only address, pairing and guides, without the list of approved ones (it stands in the middle). */
  readonly approved?: boolean;
}

const CLAUDE_CONNECTORS = "https://claude.ai/customize/connectors";
const WRITE_SCOPE = "mcp:write";

/** May it change something (after confirmation), or only read? */
export const isWriting = (a: ApprovedAiAssistant) => a.scopes.includes(WRITE_SCOPE);

/** True when the address can only be reached inside the home network. */
export function onlyLocal(address: string): boolean {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return true;
  }
  if (url.protocol !== "https:") return true;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/gu, "");
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  if (!host.includes(":") && !host.includes(".")) return true;
  if (/\.(local|lan|home|internal|intranet|arpa)$/u.test(host)) return true;
  const v4 = /^(\d+)\.(\d+)\.\d+\.\d+$/u.exec(host);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    return (
      a === 10 ||
      a === 127 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  return host === "::1" || /^f[cd]/u.test(host) || host.startsWith("fe80:");
}

/** Name for `claude mcp add`: the app's name in small letters, digits and dashes. */
export function serverName(app: string): string {
  const parts = app
    .toLowerCase()
    .normalize("NFKD")
    .split(/[^a-z0-9]/u)
    .filter((part) => part !== "");
  return parts.length > 0 ? parts.join("-") : "app";
}

/** Seconds as `m:ss`. */
export function countdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60))}:${String(s % 60).padStart(2, "0")}`;
}

/** Date and time of `ms` for people, or null. */
export const whenOf = (ms: number | null, language: string) =>
  ms === null
    ? null
    : new Date(ms).toLocaleString(language, { dateStyle: "medium", timeStyle: "short" });

export interface UseAiAssistantsOptions {
  readonly texts: Texts;
  /** Default `/api/assistants`. */
  readonly api?: string;
  readonly fetcher?: typeof fetch;
  readonly now?: () => number;
  /** False: loads nothing (the page got a view from outside). */
  readonly enabled?: boolean;
}

/**
 * The approved AI assistants and pairing (#280, #299), once for the list in the middle and the page on the right
 * (#324): `AiAssistantList` and `AiAssistantPage` share it.
 */
export function useAiAssistants({
  texts,
  api = "/api/assistants",
  fetcher = browserFetch,
  now = Date.now,
  enabled = true,
}: UseAiAssistantsOptions) {
  const t = texts.t;
  const [state, setState] = useState<AiAssistantsAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const [said, setSaid] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // Disconnecting one changes the count beside "AI assistants".
  const [countChanged] = useState(countsChangedOnChange);
  const load = useCallback(async () => {
    try {
      const response = await fetcher(api, {
        credentials: "same-origin",
        headers: { accept: "application/json" },
      });
      if (!response.ok) throw new Error(String(response.status));
      const next = (await response.json()) as AiAssistantsAnswer;
      setState(next);
      countChanged(next.assistants.length);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api, fetcher, countChanged]);
  useEffect(() => {
    if (enabled) void load();
  }, [load, enabled]);

  // While pairing is open: the countdown ticks each second, and the page asks every few seconds, because the
  // window closes on the server as soon as a new AI assistant was approved.
  const until = state?.pairing?.mode === "window" ? (state.pairing.until ?? null) : null;
  const [tick, setTick] = useState(now);
  useEffect(() => {
    if (until === null || !enabled) return undefined;
    setTick(now());
    let n = 0;
    const timer = setInterval(() => {
      const at = now();
      setTick(at);
      n += 1;
      if (at >= until || n % 3 === 0) void load();
    }, 1000);
    return () => clearInterval(timer);
  }, [until, now, load, enabled]);
  const left = until === null ? 0 : (until - tick) / 1000;
  const [pairingSaid, setPairingSaid] = useState<"fresh" | "failed" | null>(null);
  const pair = async (open: boolean) => {
    setBusy("pairing");
    setPairingSaid(null);
    try {
      const response = await fetcher(`${api}/pairing`, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ open }),
      });
      if (response.status === 403) {
        const body = (await response.json().catch(() => null)) as { code?: string } | null;
        if (body?.code === "not-fresh") {
          setPairingSaid("fresh");
          return;
        }
      }
      if (!response.ok) throw new Error(String(response.status));
      const pairing = (await response.json()) as AiPairing;
      setState((s) => (s ? { ...s, pairing } : s));
    } catch {
      setPairingSaid("failed");
    } finally {
      setBusy(null);
    }
  };
  const disconnect = async (a: ApprovedAiAssistant) => {
    setBusy(a.id);
    setSaid(null);
    try {
      const response = await fetcher(`${api}/${encodeURIComponent(a.id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!response.ok && response.status !== 404) throw new Error(String(response.status));
      setSaid({ tone: "good", text: t("workbench.ai-assistants.disconnected", { name: a.app }) });
      await load();
    } catch {
      setSaid({
        tone: "bad",
        text: t("workbench.ai-assistants.disconnect-failed", { name: a.app }),
      });
    } finally {
      setBusy(null);
    }
  };

  return {
    api,
    state,
    failed,
    said,
    busy,
    until,
    left,
    pairingSaid,
    load,
    pair,
    /** The person confirmed it is them: the hint to do so goes. */
    confirmed: () => setPairingSaid(null),
    disconnect,
  };
}

export type AiAssistantsView = ReturnType<typeof useAiAssistants>;

export function AiAssistantsPage({
  texts,
  app,
  api = "/api/assistants",
  systems = ["claude", "claude-code", "other"],
  rightsHref,
  help,
  narrow = false,
  fetcher = browserFetch,
  freshHref = "/signin/fresh",
  now = Date.now,
  view,
  approved = true,
}: AiAssistantsPageProps) {
  const t = texts.t;
  const lang = texts.language;
  const id = useId();
  const [system, setSystem] = useState<AiSystem>(systems[0] ?? "claude");
  const [copied, setCopied] = useState<string | null>(null);
  const own = useAiAssistants({ api, fetcher, now, texts, enabled: !view });
  const ai = view ?? own;
  const { state, failed, said, busy, until, left, pairingSaid, pair, confirmed, disconnect } = ai;
  const here =
    typeof location === "undefined"
      ? "/"
      : `${location.pathname}${location.search}${location.hash}`;

  const address = state?.mcp ?? "";
  const name = serverName(app);
  const command = `claude mcp add --transport http ${name} ${address}`;

  const copy = async (what: string) => {
    try {
      await navigator.clipboard.writeText(what);
      setCopied(what);
    } catch {
      setCopied(null);
    }
  };
  const copyable = (what: string, label: string) => (
    <div className="ba-ai__copy">
      <code>{what}</code>
      <Button
        small
        aria-label={`${t("workbench.ai-assistants.copy")}: ${label}`}
        onClick={() => void copy(what)}
      >
        {copied === what ? t("workbench.ai-assistants.copied") : t("workbench.ai-assistants.copy")}
      </Button>
    </div>
  );

  const person = (a: ApprovedAiAssistant) =>
    a.account?.name ?? t("workbench.ai-assistants.unknown-person");

  const guides: Record<AiSystem, () => ReactNode> = {
    claude: () => (
      <>
        <p>{t("workbench.ai-assistants.claude.lead")}</p>
        <ol className="ba-ai__steps">
          <li>
            {t("workbench.ai-assistants.claude.1")}{" "}
            <a href={CLAUDE_CONNECTORS} target="_blank" rel="noreferrer noopener">
              claude.ai/customize/connectors
            </a>
          </li>
          <li>{t("workbench.ai-assistants.claude.2")}</li>
          <li>{t("workbench.ai-assistants.claude.3", { app })}</li>
          <li>{t("workbench.ai-assistants.claude.4", { app })}</li>
          <li>{t("workbench.ai-assistants.claude.5", { app })}</li>
        </ol>
        <Notice tone="info">{t("workbench.ai-assistants.claude.refresh", { app })}</Notice>
        <p className="ba-ai__quiet">{t("workbench.ai-assistants.claude.plans")}</p>
      </>
    ),
    "claude-code": () => (
      <>
        <p>{t("workbench.ai-assistants.claude-code.lead")}</p>
        <ol className="ba-ai__steps">
          <li>
            {t("workbench.ai-assistants.claude-code.1", { app })}
            {address && copyable(command, t("workbench.ai-assistants.tab.claude-code"))}
          </li>
          <li>{t("workbench.ai-assistants.claude-code.2", { app, name })}</li>
        </ol>
      </>
    ),
    other: () => (
      <>
        <p>{t("workbench.ai-assistants.other.lead", { app })}</p>
        <ol className="ba-ai__steps">
          <li>{t("workbench.ai-assistants.other.1")}</li>
          <li>{t("workbench.ai-assistants.other.2")}</li>
          <li>{t("workbench.ai-assistants.other.3", { app })}</li>
        </ol>
      </>
    ),
  };

  return (
    <div className="ba-wb-page ba-ai">
      <PageHead
        title={t("workbench.ai-assistants.title")}
        {...(help ? { help } : {})}
        narrow={narrow}
        texts={texts}
      >
        <p>{t("workbench.ai-assistants.lead", { app })}</p>
      </PageHead>
      {failed && <Notice tone="bad">{t("workbench.ai-assistants.failed")}</Notice>}
      {!state && !failed && <p className="ba-ai__quiet">{t("workbench.ai-assistants.loading")}</p>}

      <section aria-labelledby={`${id}-address`}>
        <SectionTitle id={`${id}-address`}>{t("workbench.ai-assistants.address")}</SectionTitle>
        <p>{t("workbench.ai-assistants.address-lead", { app })}</p>
        {address && copyable(address, t("workbench.ai-assistants.address"))}
        {address && onlyLocal(address) && (
          <Notice tone="warn">{t("workbench.ai-assistants.local", { app })}</Notice>
        )}
      </section>

      {state?.pairing?.mode === "window" && (
        <section aria-labelledby={`${id}-pairing`} className="ba-ai__pairing">
          <SectionTitle id={`${id}-pairing`}>{t("workbench.ai-assistants.pairing")}</SectionTitle>
          {until !== null && left > 0 ? (
            <>
              <p>
                <Tag tone="warn">{t("workbench.ai-assistants.pairing.open-tag")}</Tag>{" "}
                <span className="ba-ai__countdown" role="timer" aria-live="off">
                  {countdown(left)}
                </span>
              </p>
              <p>{t("workbench.ai-assistants.pairing.open", { app })}</p>
              <Button busy={busy === "pairing"} onClick={() => void pair(false)}>
                {t("workbench.ai-assistants.pairing.close")}
              </Button>
            </>
          ) : (
            <>
              <p>{t("workbench.ai-assistants.pairing.closed", { app })}</p>
              <Button kind="primary" busy={busy === "pairing"} onClick={() => void pair(true)}>
                {t("workbench.ai-assistants.pairing.start")}
              </Button>
            </>
          )}
          {pairingSaid === "fresh" && (
            <Notice tone="warn">
              {t("workbench.ai-assistants.pairing.fresh")}{" "}
              <ConfirmLink
                href={`${freshHref}?next=${encodeURIComponent(here)}`}
                onConfirmed={confirmed}
              >
                {t("workbench.ai-assistants.pairing.fresh-link")}
              </ConfirmLink>
            </Notice>
          )}
          {pairingSaid === "failed" && (
            <Notice tone="bad">{t("workbench.ai-assistants.pairing.failed")}</Notice>
          )}
        </section>
      )}

      <section aria-labelledby={`${id}-connect`}>
        <SectionTitle id={`${id}-connect`}>{t("workbench.ai-assistants.connect")}</SectionTitle>
        <p>{t("workbench.ai-assistants.for-other", { app })}</p>
        {systems.length > 1 && (
          <Tabs
            id={`${id}-systems`}
            value={system}
            onChange={setSystem}
            label={t("workbench.ai-assistants.connect-label")}
            choices={systems.map((s) => ({
              value: s,
              label: t(`workbench.ai-assistants.tab.${s}`),
            }))}
          />
        )}
        <TabPanel id={`${id}-systems`} value={system}>
          {guides[system]()}
        </TabPanel>
      </section>

      {approved && (
        <section aria-labelledby={`${id}-approved`}>
          <SectionTitle id={`${id}-approved`}>{t("workbench.ai-assistants.approved")}</SectionTitle>
          <p>{t("workbench.ai-assistants.approved-lead", { app })}</p>
          {said && <Notice tone={said.tone}>{said.text}</Notice>}
          {state && state.assistants.length === 0 && (
            <p className="ba-ai__quiet">{t("workbench.ai-assistants.none")}</p>
          )}
          {state && state.assistants.length > 0 && (
            <ul className="ba-ai__list">
              {state.assistants.map((a) => (
                <li key={a.id}>
                  <div>
                    <strong>{a.app}</strong>{" "}
                    {a.host && <span className="ba-ai__quiet">{a.host}</span>}{" "}
                    <Tag tone={a.scopes.includes(WRITE_SCOPE) ? "warn" : "good"} small>
                      {a.scopes.includes(WRITE_SCOPE)
                        ? t("workbench.ai-assistants.writes")
                        : t("workbench.ai-assistants.reads")}
                    </Tag>
                    <div className="ba-ai__quiet">
                      {t("workbench.ai-assistants.of", { person: person(a) })}
                      {" · "}
                      {t("workbench.ai-assistants.added-used", {
                        added: whenOf(a.createdAt, lang) ?? "–",
                        used: whenOf(a.lastUsedAt, lang) ?? t("workbench.ai-assistants.never"),
                      })}
                    </div>
                  </div>
                  <Button
                    small
                    kind="danger"
                    busy={busy === a.id}
                    aria-label={t("workbench.ai-assistants.disconnect-named", {
                      name: a.app,
                      person: person(a),
                    })}
                    onClick={() => void disconnect(a)}
                  >
                    {t("workbench.ai-assistants.disconnect")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <p className="ba-ai__quiet">
            {t("workbench.ai-assistants.rights")}{" "}
            {rightsHref && <a href={rightsHref}>{t("workbench.ai-assistants.rights-link")}</a>}
          </p>
        </section>
      )}
    </div>
  );
}
