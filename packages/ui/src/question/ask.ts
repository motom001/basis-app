import type { ReactNode } from "react";

/**
 * Questions before something happens (after Ablago's Rückfrage, #619), instead of the browser's own
 * window: `ask()` waits for yes or no, `tell()` only says something. Both work everywhere, also outside of
 * components; `<Questions />`, once in the app, shows them one after the other.
 *
 *   if (!(await ask({ title: "Delete room?", yes: "Delete", danger: true }))) return;
 *
 * Without `<Questions />` in the page the browser asks, so no answer is ever missing.
 */
export interface Question {
  /** What happens, as a question: "Delete room?" */
  readonly title: string;
  /** What follows from it, in a sentence or two. */
  readonly text?: ReactNode | undefined;
  /** The button that does it, with a verb: "Delete". */
  readonly yes: string;
  /** The safe button; without it "Cancel". */
  readonly no?: string | undefined;
  /** Something is lost: the button that does it is red, and the focus starts on the safe one. */
  readonly danger?: boolean | undefined;
  /** A milder way, such as "Switch off" instead of "Delete". Counts as no; an error leaves the window open. */
  readonly instead?: { readonly label: string; readonly run: () => unknown } | undefined;
  /** Only for the very dangerous: this word has to be typed first. */
  readonly typeToConfirm?: string | undefined;
}

/** A question that also wants to know why, such as before deleting something a log keeps. */
export interface ReasonQuestion extends Question {
  readonly reasons: readonly { readonly id: string; readonly label: string }[];
  /** Chosen at the start; without it the first. */
  readonly reason?: string | undefined;
}

export interface Reason {
  readonly id: string;
  /** What the person added, may be empty. */
  readonly note: string;
}

export interface Notification {
  readonly title: string;
  readonly text?: ReactNode | undefined;
  /** The only button; without it "Got it". */
  readonly ok?: string | undefined;
}

/** Yes, no, or yes with a reason. */
export type Answer = boolean | Reason;

export interface OpenQuestion {
  readonly question: Omit<Partial<ReasonQuestion>, "title" | "yes"> & {
    readonly title: string;
    readonly yes?: string | undefined;
    /** Only says something: a single button. */
    readonly tells?: boolean;
  };
  readonly settle: (answer: Answer) => void;
}

type Show = (open: OpenQuestion) => void;
const windows: Show[] = [];

/** For `<Questions />`: the one that came last shows the questions. Returns how to stop. */
export function showQuestions(show: Show): () => void {
  windows.push(show);
  return () => {
    windows.splice(windows.indexOf(show), 1);
  };
}

const words = ({ title, text }: { readonly title: string; readonly text?: ReactNode }) =>
  typeof text === "string" && text ? `${title}\n\n${text}` : title;

function open(question: OpenQuestion["question"], browser: () => Answer): Promise<Answer> {
  const show = windows.at(-1);
  if (!show) return Promise.resolve(browser());
  return new Promise((settle) => show({ question, settle }));
}

/** The browser cannot ask for a word or a reason: it asks for the word, and takes the first reason. */
function browserAsks(question: Question): boolean {
  if (typeof window === "undefined" || typeof window.confirm !== "function") return true;
  const word = question.typeToConfirm;
  if (!word) return window.confirm(words(question));
  return fits(window.prompt(`${words(question)}\n\n${word}`) ?? "", word);
}

/** Did they type the word? Upper and lower case do not matter. */
export const fits = (typed: string, word: string) =>
  typed.trim().toLocaleLowerCase() === word.trim().toLocaleLowerCase();

/** Asks; true when the person agrees. */
export async function ask(question: Question): Promise<boolean> {
  return (await open(question, () => browserAsks(question))) !== false;
}

/** Asks and wants a reason; null when the person does not agree. */
export async function askReason(question: ReasonQuestion): Promise<Reason | null> {
  const first = { id: question.reason ?? question.reasons[0]?.id ?? "", note: "" };
  const answer = await open(question, () => browserAsks(question) && first);
  return typeof answer === "object" ? answer : null;
}

/** Says something with a single button. */
export async function tell(notification: Notification): Promise<void> {
  await open({ ...notification, yes: notification.ok, tells: true }, () => {
    if (typeof window !== "undefined") window.alert(words(notification));
    return true;
  });
}
