import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { Button, Notice, SectionTitle, TabPanel, Tabs, Tag } from "@basis-app/ui";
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

export interface AiAssistantsAnswer {
  readonly mcp: string;
  readonly assistants: readonly ApprovedAiAssistant[];
}

export interface AiAssistantsPageProps {
  readonly texts: Texts;
  /** The app's name, as the guide tells to enter it. */
  readonly app: string;
  /** Default `/api/assistants`. */
  readonly api?: string;
  /** The guides, in this order; default Claude, Claude Code, other AI assistants. */
  readonly systems?: readonly AiSystem[];
  /** Link to the rights matrix; without it the hint has no link. */
  readonly rightsHref?: string;
  readonly help?: string;
  readonly narrow?: boolean;
  readonly fetcher?: typeof fetch;
}

const CLAUDE_CONNECTORS = "https://claude.ai/customize/connectors";
const WRITE_SCOPE = "mcp:write";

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

const when = (ms: number | null, language: string) =>
  ms === null
    ? null
    : new Date(ms).toLocaleString(language, { dateStyle: "medium", timeStyle: "short" });

export function AiAssistantsPage({
  texts,
  app,
  api = "/api/assistants",
  systems = ["claude", "claude-code", "other"],
  rightsHref,
  help,
  narrow = false,
  fetcher = browserFetch,
}: AiAssistantsPageProps) {
  const t = texts.t;
  const lang = texts.language;
  const id = useId();
  const [state, setState] = useState<AiAssistantsAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const [system, setSystem] = useState<AiSystem>(systems[0] ?? "claude");
  const [copied, setCopied] = useState<string | null>(null);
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
    void load();
  }, [load]);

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

      <section aria-labelledby={`${id}-connect`}>
        <SectionTitle id={`${id}-connect`}>{t("workbench.ai-assistants.connect")}</SectionTitle>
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
                      added: when(a.createdAt, lang) ?? "–",
                      used: when(a.lastUsedAt, lang) ?? t("workbench.ai-assistants.never"),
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
    </div>
  );
}
