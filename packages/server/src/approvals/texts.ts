/** Texts of the push notification and of refusals (#561), English and German. */
const en = {
  push: (app: string | null) => `${app ?? "An AI assistant"} asks: allow this?`,
  test: "Notifications work",
  testBody: "This is how you are asked before an AI assistant or a program does something.",
  signIn: "Please sign in.",
  forbidden: "Only you yourself can answer this.",
  gone: "This no longer waits for an answer.",
  invalid: "The request does not fit.",
  tooMany: "There are too many devices already. Remove one first.",
};

const de: typeof en = {
  push: (app) => `${app ?? "Ein KI-Assistent"} fragt: zulassen?`,
  test: "Mitteilungen funktionieren",
  testBody: "So wirst du gefragt, bevor ein KI-Assistent oder ein Programm etwas tut.",
  signIn: "Bitte melde dich an.",
  forbidden: "Das kannst nur du selbst beantworten.",
  gone: "Darauf wartet keine Antwort mehr.",
  invalid: "Die Anfrage passt nicht.",
  tooMany: "Es sind schon zu viele Geräte. Entferne zuerst eins.",
};

export const approvalText = (lang: "en" | "de") => (lang === "de" ? de : en);
