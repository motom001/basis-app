import { useContext, useState } from "react";
import {
  Button,
  ButtonRow,
  EntryList,
  Facts,
  ListEntry,
  ListHead,
  Notice,
  Section,
  SectionJumps,
  Tag,
  useSections,
} from "@basis-app/ui";
import { WorkbenchContext } from "../web/frame.js";
import { HelpLink, PageHead } from "../web/PageHead.js";
import { RightsSummary } from "./RightsSummary.js";
import type { Texts } from "../texts/texts.js";
import {
  AiAssistantsPage,
  countdown,
  isWriting,
  type AiAssistantsPageProps,
  type AiAssistantsView,
  type ApprovedAiAssistant,
  whenOf,
} from "./AiAssistantsPage.js";

/**
 * Workbench → AI assistants in three columns (#324), tidy like Users: in the middle the connected AI assistants,
 * above them a "?" to the manual and the button "+ AI assistant". The button opens the guide on the right (address,
 * pairing, the steps per AI system) and starts nothing by itself; pairing is opened there. An AI assistant on the
 * right looks like a person: its basics with who is responsible, when it was set up and last used, its rights in
 * short, the way to its calls, and "Disconnect".
 *
 * Both parts share `useAiAssistants`. Entries: `NEW_AI_ASSISTANT` or the id of an approved AI assistant.
 */
export const NEW_AI_ASSISTANT = "new";

/** Nothing chosen, the button, or the address the guide had before: the guide. */
const guide = (entry: string | undefined) =>
  !entry || entry === NEW_AI_ASSISTANT || entry === "help";

export interface AiAssistantListProps {
  readonly view: AiAssistantsView;
  readonly texts: Texts;
  /** The chosen entry; none: the guide. */
  readonly current?: string;
  readonly hrefOf: (entry?: string) => string;
}

export function AiAssistantList({ view, texts, current, hrefOf }: AiAssistantListProps) {
  const t = texts.t;
  const { state, failed, until, left } = view;
  const workbench = useContext(WorkbenchContext);
  const help = workbench?.area === undefined ? undefined : workbench.helpHref(workbench.area);
  const open = until !== null && left > 0;
  const list = state?.assistants ?? [];
  const person = (a: ApprovedAiAssistant) =>
    a.account?.name ?? t("workbench.ai-assistants.unknown-person");
  return (
    <div className="ba-ai-list">
      <ListHead
        title={
          <>
            {t("workbench.ai-assistants.title")}
            {help && (
              <>
                {" "}
                <HelpLink href={help} title={t("workbench.ai-assistants.title")} texts={texts} />
              </>
            )}
          </>
        }
        action={
          <span className="ba-ai-list__action">
            {open && (
              <Tag tone="warn">
                {t("workbench.ai-assistants.pairing.open-tag")} {countdown(left)}
              </Tag>
            )}
            <a
              className="ba-button ba-button--create ba-button--small"
              href={hrefOf(NEW_AI_ASSISTANT)}
              aria-current={guide(current) ? "page" : undefined}
            >
              <span className="ba-button__label">{t("workbench.ai-assistants.new")}</span>
            </a>
          </span>
        }
      />
      {failed && <Notice tone="bad">{t("workbench.ai-assistants.failed")}</Notice>}
      <EntryList label={t("workbench.ai-assistants.title")}>
        {list.map((a) => (
          <ListEntry
            key={a.id}
            title={a.app}
            tag={
              <Tag tone={isWriting(a) ? "warn" : "good"} small>
                {isWriting(a)
                  ? t("workbench.ai-assistants.writes")
                  : t("workbench.ai-assistants.reads")}
              </Tag>
            }
            sub={`${person(a)} · ${
              whenOf(a.lastUsedAt, texts.language) ?? t("workbench.ai-assistants.never")
            }`}
            href={hrefOf(a.id)}
            current={current === a.id}
          />
        ))}
      </EntryList>
      {state && list.length === 0 && (
        <p className="ba-ai__quiet">{t("workbench.ai-assistants.none")}</p>
      )}
    </div>
  );
}

export interface AiAssistantPageProps extends Omit<AiAssistantsPageProps, "view" | "approved"> {
  readonly view: AiAssistantsView;
  /** The chosen entry; none or `NEW_AI_ASSISTANT`: the guide. */
  readonly entry?: string;
  readonly hrefOf: (entry?: string) => string;
  readonly go: (href: string) => void;
  /** Where the rights are read (`GET {rightsApi}`), to show them in short; without it only the link stands there. */
  readonly rightsApi?: string;
  /** Calls with only those of this AI assistant (`callsOfHref`); without it the section has no link. */
  readonly callsHref?: (assistant: ApprovedAiAssistant) => string;
}

export function AiAssistantPage(props: AiAssistantPageProps) {
  const { view, entry, texts } = props;
  const chosen = view.state?.assistants.find((a) => a.id === entry) ?? null;
  if (guide(entry) || !view.state) return <AiAssistantsPage {...props} approved={false} />;
  if (!chosen)
    return (
      <div className="ba-wb-page ba-ai">
        <Notice tone="warn">{texts.t("workbench.ai-assistants.gone")}</Notice>
      </div>
    );
  return <AiAssistantDetail {...props} assistant={chosen} />;
}

type Key = "basics" | "rights" | "calls" | "disconnect";
const KEYS: readonly Key[] = ["basics", "rights", "calls", "disconnect"];

/** One AI assistant like a person on Users: facts in the head, jumps, sections that fold (#324). */
function AiAssistantDetail({
  view,
  texts,
  assistant: a,
  rightsHref,
  rightsApi,
  fetcher,
  callsHref,
  hrefOf,
  go,
  narrow = false,
}: AiAssistantPageProps & { readonly assistant: ApprovedAiAssistant }) {
  const t = texts.t;
  const lang = texts.language;
  const [asking, setAsking] = useState(false);
  const sections = useSections(KEYS);
  const person = a.account?.name ?? t("workbench.ai-assistants.unknown-person");
  const writing = isWriting(a);
  const names: Record<Key, string> = {
    basics: t("workbench.ai-assistants.basics"),
    rights: t("workbench.ai-assistants.its-rights"),
    calls: t("workbench.ai-assistants.its-calls"),
    disconnect: t("workbench.ai-assistants.disconnect"),
  };
  const added = whenOf(a.createdAt, lang) ?? "–";
  const used = whenOf(a.lastUsedAt, lang) ?? t("workbench.ai-assistants.never");
  return (
    <div className="ba-wb-page ba-ai ba-users-page">
      <PageHead
        title={a.app}
        over={t("workbench.ai-assistants.over")}
        narrow={narrow}
        texts={texts}
      >
        <dl className="ba-users__facts">
          <div>
            <dt>{t("workbench.ai-assistants.fact.status")}</dt>
            <dd>
              <Tag tone={writing ? "warn" : "good"} small>
                {writing ? t("workbench.ai-assistants.writes") : t("workbench.ai-assistants.reads")}
              </Tag>
            </dd>
          </div>
          <div>
            <dt>{t("workbench.ai-assistants.fact.person")}</dt>
            <dd>{person}</dd>
          </div>
          <div>
            <dt>{t("workbench.ai-assistants.fact.added")}</dt>
            <dd>{added}</dd>
          </div>
          <div>
            <dt>{t("workbench.ai-assistants.fact.used")}</dt>
            <dd>{used}</dd>
          </div>
        </dl>
      </PageHead>
      <SectionJumps
        state={sections}
        names={names}
        label={t("workbench.ai-assistants.sections")}
        texts={{
          collapseAll: t("workbench.ai-assistants.collapse-all"),
          expandAll: t("workbench.ai-assistants.expand-all"),
        }}
      />
      {view.said && <Notice tone={view.said.tone}>{view.said.text}</Notice>}

      <Section id="basics" state={sections} title={names.basics} summary={`${person} · ${a.host}`}>
        <Facts
          rows={[
            { label: t("workbench.ai-assistants.fact.app"), value: a.app },
            { label: t("workbench.ai-assistants.fact.host"), value: a.host },
            { label: t("workbench.ai-assistants.fact.person"), value: person },
            { label: t("workbench.ai-assistants.fact.added"), value: added },
            { label: t("workbench.ai-assistants.fact.used"), value: used },
          ]}
        />
        {a.account && <p>{t("workbench.ai-assistants.responsible", { person })}</p>}
      </Section>

      <Section
        id="rights"
        state={sections}
        title={names.rights}
        summary={writing ? t("workbench.ai-assistants.writes") : t("workbench.ai-assistants.reads")}
      >
        <p>
          {t(
            writing
              ? "workbench.ai-assistants.its-rights.writes"
              : "workbench.ai-assistants.its-rights.reads",
            { person },
          )}
        </p>
        {rightsApi !== undefined && (
          <RightsSummary
            key={a.id}
            assistant={a.id}
            texts={texts}
            api={rightsApi}
            {...(fetcher !== undefined && { fetcher })}
          />
        )}
        {rightsHref && (
          <p>
            <a href={rightsHref}>{t("workbench.ai-assistants.rights-edit")}</a>
          </p>
        )}
      </Section>

      <Section
        id="calls"
        state={sections}
        title={names.calls}
        summary={t("workbench.ai-assistants.its-calls.summary", { time: used })}
      >
        <p className="ba-ai__quiet">{t("workbench.ai-assistants.its-calls.lead")}</p>
        {callsHref && (
          <p>
            <a href={callsHref(a)}>
              {t("workbench.ai-assistants.its-calls.link", { name: a.app })}
            </a>
          </p>
        )}
      </Section>

      <Section
        id="disconnect"
        state={sections}
        title={names.disconnect}
        summary={t("workbench.ai-assistants.disconnect.summary")}
      >
        {asking ? (
          <Notice tone="warn">
            {t("workbench.ai-assistants.disconnect-ask", { name: a.app, person })}
            <ButtonRow>
              <Button
                small
                kind="danger"
                busy={view.busy === a.id}
                onClick={() =>
                  void view.disconnect(a).then(() => {
                    go(hrefOf());
                  })
                }
              >
                {t("workbench.ai-assistants.disconnect")}
              </Button>
              <Button small onClick={() => setAsking(false)}>
                {t("workbench.ai-assistants.cancel")}
              </Button>
            </ButtonRow>
          </Notice>
        ) : (
          <Button kind="danger" onClick={() => setAsking(true)}>
            {t("workbench.ai-assistants.disconnect")}
          </Button>
        )}
      </Section>
    </div>
  );
}
