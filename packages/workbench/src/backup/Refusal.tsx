import { useState } from "react";
import { ConfirmLink, Notice } from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import { BackupRequestError } from "./api.js";

/**
 * A refusal of the server under a form. A step that needs a fresh sign-in (403
 * `error.freshSignIn`: saving the off-site target, checking a key, restoring) leads to the sign-in
 * and back, like the account page does; anything else stands as the server's sentence.
 */
export function Refusal({
  error,
  texts,
  fresh,
}: {
  readonly error: Error | null;
  readonly texts: Texts;
  /** The address of the fresh sign-in, coming back here. */
  readonly fresh: () => string;
}) {
  const [confirmed, setConfirmed] = useState<Error | null>(null);
  if (!error || error === confirmed) return null;
  if (error instanceof BackupRequestError && error.notFresh)
    return (
      <Notice tone="warn">
        {texts.t("workbench.backup.fresh")}{" "}
        <ConfirmLink href={fresh()} onConfirmed={() => setConfirmed(error)}>
          {texts.t("workbench.backup.fresh-link")}
        </ConfirmLink>
      </Notice>
    );
  return <Notice tone="bad">{error.message}</Notice>;
}

/** Any thrown value as an `Error`. */
export const asError = (e: unknown): Error => (e instanceof Error ? e : new Error(String(e)));
