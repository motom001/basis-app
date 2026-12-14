/**
 * A clear note above pages whose figures a browser cannot measure (#170): in the showcase they are
 * made-up sample answers, on a real server the Workbench measures them.
 */
import type { ReactNode } from "react";
import { Notice } from "@basis-app/ui";
import type { Texts } from "@basis-app/workbench";

export function Sample({
  texts,
  what,
  children,
}: {
  readonly texts: Texts;
  readonly what: "health" | "services" | "packages" | "rights" | "backup" | "tools";
  readonly children: ReactNode;
}) {
  return (
    <div className="showcase-sample">
      <Notice tone="warn">
        <strong>{texts.t("showcase.sample.title")}</strong> {texts.t(`showcase.sample.${what}`)}
      </Notice>
      {children}
    </div>
  );
}
