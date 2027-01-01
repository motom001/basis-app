/** Texts of the area where a person answers what their AI assistants want to change (#561), English and German. */
export const approvalsEn = {
  "workbench.area.approvals.name": "Approvals",
  "workbench.area.approvals.when": "allow or deny what an AI assistant wants to change",
  "workbench.area.approvals.also": "Notification|Push|Confirm|Allow|Phone|Release",
  "workbench.approvals.lead":
    "What your AI assistants may change only after asking waits here for your answer. Nothing happens until you allow it, and no assistant can answer for you.",
  "workbench.approvals.waiting": "Waiting for you",
  "workbench.approvals.none": "Nothing is waiting for you.",
  "workbench.approvals.load-failed": "The approvals could not be loaded.",
  "workbench.approvals.failed": "That did not work. Please try again.",
  "workbench.approvals.assistant": "An AI assistant",
  "workbench.approvals.wants": "{app} wants to change something in {system}",
  "workbench.approvals.wants-read": "{app} wants to read something in {system}",
  "workbench.approvals.deletes": "can delete something",
  "workbench.approvals.left": "{minutes} min left",
  "workbench.approvals.input": "What exactly {app} sends",
  "workbench.approvals.allow": "Allow",
  "workbench.approvals.deny": "Deny",
  "workbench.approvals.release": "Allow, and {system} without asking for {minutes} min",
  "workbench.approvals.release.deletes": "Deleting is asked every time.",
  "workbench.approvals.allowed":
    "Allowed. If {app} has stopped waiting, tell it there to go on; your yes is good for 5 minutes.",
  "workbench.approvals.denied": "Denied. Nothing was changed.",
  "workbench.approvals.gone": "This no longer waits for an answer.",
  "workbench.approvals.releases": "Without asking for now",
  "workbench.approvals.release.line": "{app} may change {system} without asking, until {time}.",
  "workbench.approvals.release.end": "End now",
  "workbench.approvals.release.ended": "Ended. From now on you are asked again.",
  "workbench.approvals.push": "Notifications",
  "workbench.approvals.push.lead":
    "Get a notification as soon as something waits for you, also while this page is closed. It names the assistant, the system and the action.",
  "workbench.approvals.push.on": "Switch on for this device",
  "workbench.approvals.push.is-on": "On for this device.",
  "workbench.approvals.push.off": "Switch off for this device",
  "workbench.approvals.push.test": "Send a test",
  "workbench.approvals.push.tested": "Sent to your devices. It should arrive within a few seconds.",
  "workbench.approvals.push.test-failed":
    "Not every device could be reached. The app needs a way to the internet for this.",
  "workbench.approvals.push.denied":
    "This browser does not allow notifications for this page. You can change that in the settings of the browser or the phone.",
  "workbench.approvals.push.home-screen":
    "On the iPhone and iPad, notifications need this page on the Home Screen: in Safari tap Share, then “Add to Home Screen”. Open it from there, sign in and come back to this page.",
  "workbench.approvals.push.insecure":
    "Notifications need the https address of the app. Open this page there.",
  "workbench.approvals.push.no": "This browser has no notifications.",
  "workbench.approvals.push.others": "Other devices",
  "workbench.approvals.push.device": "{browser} on {system}, since {date}",
  "workbench.approvals.push.last-sent": "Last one sent: {time}.",
  "workbench.approvals.push.last-failed": "The last one could not be sent: {time}.",
  "workbench.approvals.push.lost-here":
    "This device no longer gets notifications. Switch them on again.",
  "workbench.approvals.push.lost": "Get no notifications any more",
  "workbench.approvals.push.lost-lead":
    "These devices lost their notifications. Open this page there, and they are switched on again. Remove the ones you no longer use.",
  "workbench.approvals.push.unknown": "unknown",
  "workbench.approvals.push.remove": "Remove",
} as const;

export const approvalsDe: Record<keyof typeof approvalsEn, string> = {
  "workbench.area.approvals.name": "Rückfragen",
  "workbench.area.approvals.when": "zulassen oder ablehnen, was ein KI-Assistent ändern möchte",
  "workbench.area.approvals.also": "Mitteilung|Push|Bestätigen|Zulassen|Handy|Freigabe",
  "workbench.approvals.lead":
    "Was deine KI-Assistenten nur mit Rückfrage ändern dürfen, wartet hier auf deine Antwort. Es passiert nichts, bis du es zulässt, und kein Assistent kann für dich antworten.",
  "workbench.approvals.waiting": "Wartet auf dich",
  "workbench.approvals.none": "Gerade wartet nichts auf dich.",
  "workbench.approvals.load-failed": "Die Rückfragen ließen sich nicht laden.",
  "workbench.approvals.failed": "Das hat nicht geklappt. Bitte versuche es noch einmal.",
  "workbench.approvals.assistant": "Ein KI-Assistent",
  "workbench.approvals.wants": "{app} möchte etwas ändern: {system}",
  "workbench.approvals.wants-read": "{app} möchte etwas lesen: {system}",
  "workbench.approvals.deletes": "kann etwas löschen",
  "workbench.approvals.left": "noch {minutes} Min.",
  "workbench.approvals.input": "Was {app} genau schickt",
  "workbench.approvals.allow": "Zulassen",
  "workbench.approvals.deny": "Ablehnen",
  "workbench.approvals.release": "Zulassen und {system} {minutes} Min. ohne Rückfrage",
  "workbench.approvals.release.deletes": "Vor dem Löschen wirst du trotzdem jedes Mal gefragt.",
  "workbench.approvals.allowed":
    "Zugelassen. Wartet {app} nicht mehr, sag dort kurz, dass es weitergehen kann; dein Ja gilt 5 Minuten.",
  "workbench.approvals.denied": "Abgelehnt. Es wurde nichts geändert.",
  "workbench.approvals.gone": "Darauf wartet keine Antwort mehr.",
  "workbench.approvals.releases": "Gerade ohne Rückfrage",
  "workbench.approvals.release.line": "{app} darf bis {time} ohne Rückfrage ändern: {system}.",
  "workbench.approvals.release.end": "Jetzt beenden",
  "workbench.approvals.release.ended": "Beendet. Ab jetzt wirst du wieder gefragt.",
  "workbench.approvals.push": "Mitteilungen",
  "workbench.approvals.push.lead":
    "Du bekommst eine Mitteilung, sobald etwas auf dich wartet, auch wenn diese Seite zu ist. Darin stehen der Assistent, das System und die Aktion.",
  "workbench.approvals.push.on": "Auf diesem Gerät einschalten",
  "workbench.approvals.push.is-on": "Auf diesem Gerät eingeschaltet.",
  "workbench.approvals.push.off": "Auf diesem Gerät ausschalten",
  "workbench.approvals.push.test": "Test schicken",
  "workbench.approvals.push.tested":
    "An deine Geräte geschickt. Die Mitteilung sollte in wenigen Sekunden da sein.",
  "workbench.approvals.push.test-failed":
    "Nicht jedes Gerät war erreichbar. Die App braucht dafür einen Weg ins Internet.",
  "workbench.approvals.push.denied":
    "Dieser Browser lässt für diese Seite keine Mitteilungen zu. Das änderst du in den Einstellungen des Browsers oder des Handys.",
  "workbench.approvals.push.home-screen":
    "Auf iPhone und iPad gibt es Mitteilungen nur, wenn diese Seite auf dem Home-Bildschirm liegt: Tippe in Safari auf „Teilen“ und dann auf „Zum Home-Bildschirm“. Öffne sie von dort, melde dich an und komm auf diese Seite zurück.",
  "workbench.approvals.push.insecure":
    "Mitteilungen brauchen die https-Adresse der App. Öffne diese Seite dort.",
  "workbench.approvals.push.no": "Dieser Browser kann keine Mitteilungen zeigen.",
  "workbench.approvals.push.others": "Andere Geräte",
  "workbench.approvals.push.device": "{browser} auf {system}, seit {date}",
  "workbench.approvals.push.last-sent": "Zuletzt verschickt: {time}.",
  "workbench.approvals.push.last-failed": "Die letzte ließ sich nicht verschicken: {time}.",
  "workbench.approvals.push.lost-here":
    "Dieses Gerät bekommt keine Mitteilungen mehr. Schalte sie wieder ein.",
  "workbench.approvals.push.lost": "Bekommen keine Mitteilungen mehr",
  "workbench.approvals.push.lost-lead":
    "Diese Geräte haben ihre Mitteilungen verloren. Öffne diese Seite dort, dann sind sie wieder eingeschaltet. Entferne die, die du nicht mehr benutzt.",
  "workbench.approvals.push.unknown": "unbekannt",
  "workbench.approvals.push.remove": "Entfernen",
};
