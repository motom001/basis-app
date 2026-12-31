import { useEffect, useState } from "react";
import { Notice } from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import { browserFetch } from "../web/fetch.js";
import { type RightCount, type RightsAnswer, summaryOf } from "../rights/matrix.js";

/**
 * The rights of one AI assistant in short, on its page: a line for each package in which something is allowed, split
 * into what it does without asking and what it asks about first. A number says when only some of the tools
 * are allowed. It reads the table of rights (ADR 0006) and changes nothing.
 */
export function RightsSummary({
  assistant,
  texts,
  api = "/api/rights",
  fetcher = browserFetch,
}: {
  /** The id of the AI assistant. */
  readonly assistant: string;
  readonly texts: Texts;
  /** Default `/api/rights`. */
  readonly api?: string;
  readonly fetcher?: typeof fetch;
}) {
  const t = texts.t;
  const [answer, setAnswer] = useState<RightsAnswer | "failed" | null>(null);
  useEffect(() => {
    let gone = false;
    const load = async (): Promise<RightsAnswer | "failed"> => {
      try {
        const response = await fetcher(api, {
          credentials: "same-origin",
          headers: { accept: "application/json" },
        });
        if (!response.ok) return "failed";
        const body = (await response.json()) as RightsAnswer;
        return body.table?.cells[`connection:${assistant}`] ? body : "failed";
      } catch {
        return "failed";
      }
    };
    void load().then((a) => {
      if (!gone) setAnswer(a);
    });
    return () => {
      gone = true;
    };
  }, [api, assistant, fetcher]);

  if (answer === null)
    return <p className="ba-ai__quiet">{t("workbench.ai-assistants.rights.loading")}</p>;
  if (answer === "failed")
    return <Notice tone="bad">{t("workbench.ai-assistants.rights.failed")}</Notice>;
  const { packages, without } = summaryOf(answer, `connection:${assistant}`);
  if (packages.length === 0) return <p>{t("workbench.ai-assistants.rights.nothing")}</p>;
  const list = (counts: readonly RightCount[]) =>
    counts
      .map(({ right, on, of }) => {
        const name = t(`workbench.rights.right.${right}`);
        return on === of ? name : t("workbench.ai-assistants.rights.part", { right: name, on, of });
      })
      .join(", ") || "–";
  return (
    <>
      <table className="ba-ai__rights">
        <thead>
          <tr>
            <th scope="col">{t("workbench.ai-assistants.rights.where")}</th>
            <th scope="col">{t("workbench.ai-assistants.rights.free")}</th>
            <th scope="col">{t("workbench.ai-assistants.rights.asked")}</th>
          </tr>
        </thead>
        <tbody>
          {packages.map(({ row, free, asked }) => (
            <tr key={row.name}>
              <th scope="row">{texts.language.startsWith("de") ? row.title.de : row.title.en}</th>
              <td>{list(free)}</td>
              <td>{list(asked)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {without > 0 && (
        <p className="ba-ai__quiet">
          {t("workbench.ai-assistants.rights.without", { count: without })}
        </p>
      )}
    </>
  );
}
