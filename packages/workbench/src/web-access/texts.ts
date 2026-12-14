/** Texts of the setting "Web interface" (#301), English and German. */
export const webAccessEn = {
  "workbench.web-access.title": "Web interface",
  "workbench.web-access.lead":
    "Who can open these pages. AI assistants reach the app through their own address, which stays reachable in both cases.",
  "workbench.web-access.legend": "The web interface opens",
  "workbench.web-access.everywhere": "From everywhere",
  "workbench.web-access.everywhere.hint":
    "From home and from the internet, if the app is reachable there.",
  "workbench.web-access.local": "Only in the local network",
  "workbench.web-access.local.hint":
    "From home, or through a VPN into it. From the internet only the address for AI assistants answers.",
  "workbench.web-access.local.notice":
    "Approving a new AI assistant opens the sign-in in your browser, so it now works from home only. AI assistants already approved keep working from anywhere.",
  "workbench.web-access.from-outside":
    'You are not in the local network right now, so "Only in the local network" cannot be chosen from here: you would lock yourself out.',
  "workbench.web-access.saved": "Saved.",
  "workbench.web-access.failed": "That did not work. Please try again.",
  "workbench.web-access.load-failed": "The setting could not be loaded.",
  "workbench.web-access.fresh": "Please confirm it is you first.",
  "workbench.web-access.fresh-link": "Sign in again",
} as const;

export const webAccessDe: Record<keyof typeof webAccessEn, string> = {
  "workbench.web-access.title": "Weboberfläche",
  "workbench.web-access.lead":
    "Wer diese Seiten öffnen kann. KI-Assistenten erreichen die App über ihre eigene Adresse, die in beiden Fällen erreichbar bleibt.",
  "workbench.web-access.legend": "Die Weboberfläche öffnet sich",
  "workbench.web-access.everywhere": "Von überall",
  "workbench.web-access.everywhere.hint":
    "Von zu Hause und aus dem Internet, wenn die App dort erreichbar ist.",
  "workbench.web-access.local": "Nur im lokalen Netz",
  "workbench.web-access.local.hint":
    "Von zu Hause oder über ein VPN dorthin. Aus dem Internet antwortet nur die Adresse für KI-Assistenten.",
  "workbench.web-access.local.notice":
    "Einen neuen KI-Assistenten zuzulassen öffnet die Anmeldung in deinem Browser, das geht jetzt also nur von zu Hause. Schon zugelassene KI-Assistenten arbeiten von überall weiter.",
  "workbench.web-access.from-outside":
    "Du bist gerade nicht im lokalen Netz, deshalb lässt sich „Nur im lokalen Netz“ von hier nicht wählen: Du würdest dich selbst aussperren.",
  "workbench.web-access.saved": "Gespeichert.",
  "workbench.web-access.failed": "Das hat nicht geklappt. Bitte versuche es noch einmal.",
  "workbench.web-access.load-failed": "Die Einstellung ließ sich nicht laden.",
  "workbench.web-access.fresh": "Bitte bestätige zuerst, dass du es bist.",
  "workbench.web-access.fresh-link": "Neu anmelden",
};
