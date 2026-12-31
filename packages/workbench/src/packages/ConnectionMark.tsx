/**
 * The mark behind a connection in the lists (ADR 0004 §6a): ✓ its last call worked, ✎ something is still to do,
 * ✕ its last call failed, ⏻ it switched itself off, ⏸ a person disabled it for a while. The reason stands in the tooltip and is read out with the mark.
 */
import { Tag } from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import type { ConnectionState } from "./packages.js";

const TONE = { ok: "good", todo: "warn", failed: "bad", off: "bad", disabled: "muted" } as const;

export function connectionReason(state: ConnectionState, texts: Texts): string {
  const t = texts.t;
  const time = state.at ? new Date(state.at).toLocaleString(texts.language) : "";
  const de = texts.language.startsWith("de");
  switch (state.reason) {
    case "missing":
      return t("workbench.connections.state.missing", {
        fields: (state.missing ?? []).map((f) => (de && f.nameDe ? f.nameDe : f.name)).join(", "),
      });
    case "untested":
      return t("workbench.connections.state.untested");
    case "changed":
      return t("workbench.connections.state.changed", { time });
    case "failed":
      return t("workbench.connections.state.failed-at", { time, error: state.error ?? "" });
    case "off":
      return t("workbench.connections.state.off-at", {
        time,
        host: state.refused?.host ?? "",
        count: state.refused?.count ?? 0,
        status: state.refused?.status ?? 0,
      });
    case "disabled":
      return t("workbench.connections.state.disabled-at", { time, by: state.by ?? "" });
    default:
      return t("workbench.connections.state.ok-at", { time });
  }
}

export function ConnectionMark({
  state,
  texts,
}: {
  readonly state: ConnectionState | undefined;
  readonly texts: Texts;
}) {
  if (!state) return null;
  const reason = connectionReason(state, texts);
  return (
    <Tag tone={TONE[state.kind]} small title={reason}>
      <span aria-hidden="true">
        {{ ok: "✓", todo: "✎", failed: "✕", off: "⏻", disabled: "⏸" }[state.kind]}
      </span>{" "}
      {texts.t(`workbench.connections.state.${state.kind}`)}
      <span className="ba-sr">: {reason}</span>
    </Tag>
  );
}
