import { ask } from "@basis-app/ui";

/** The button that does it, named after what happens ("Delete"), red when something is lost. */
export interface AskButton {
  readonly yes: string;
  readonly danger?: boolean;
}

/** Asks before something happens. An app may pass its own; the pages ask in the app's window (`<Questions />`). */
export type AskFirst = (question: string, button: AskButton) => boolean | Promise<boolean>;

/** The question itself is the title of the window, what follows from it stands below. */
export const askFirst = (question: string, { yes, danger }: AskButton): Promise<boolean> => {
  const [, title = question, text] = /^(.*?\?)\s+(.+)$/su.exec(question) ?? [];
  return ask({ title, text, yes, danger });
};
