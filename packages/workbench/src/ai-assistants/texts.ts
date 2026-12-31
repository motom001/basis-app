/**
 * Texts of the area "AI assistants" (#280), English and German. Words after the glossary: an AI such as Claude is
 * an "AI assistant" (KI-Assistent), one a person let in is an "approved AI assistant" (zugelassener KI-Assistent),
 * ending that is "Disconnect" (Trennen). `{app}` is the app's name, `{address}` the address to enter.
 */
export const aiAssistantsEn = {
  "workbench.area.ai-assistants.name": "AI assistants",
  "workbench.area.ai-assistants.when":
    "connect Claude or another AI assistant, see which ones may act and disconnect them",
  "workbench.ai-assistants.title": "AI assistants",
  "workbench.ai-assistants.lead":
    "An AI assistant such as Claude works with {app} in the name of the person who approved it. It never gets more than that person may do, and a new one starts by only reading.",
  "workbench.ai-assistants.address": "Address for AI assistants",
  "workbench.ai-assistants.address-lead":
    "This is the one address an AI assistant needs. No key or password is copied: the AI assistant asks you to sign in to {app} and approve it.",
  "workbench.ai-assistants.copy": "Copy",
  "workbench.ai-assistants.copied": "Copied",
  "workbench.ai-assistants.local":
    "This address only works inside your own network. Claude in the browser, the desktop and the phone app connects from the internet: make {app} reachable from outside over https, for example through your reverse proxy, and set its public address. Claude Code on a computer in your network works without.",
  "workbench.ai-assistants.pairing": "New AI assistants",
  "workbench.ai-assistants.pairing.closed":
    "{app} accepts no new AI assistant right now; the ones already approved keep connecting. To connect a new one, allow it here for two minutes, like pairing a new device, and approve it within that time.",
  "workbench.ai-assistants.pairing.start": "Allow a new AI assistant for 2 minutes",
  "workbench.ai-assistants.pairing.open-tag": "Pairing open",
  "workbench.ai-assistants.pairing.open":
    "Approve the new AI assistant now. Pairing closes after the first new approval or when the time is up.",
  "workbench.ai-assistants.pairing.close": "Close now",
  "workbench.ai-assistants.pairing.fresh": "Please confirm it is you first.",
  "workbench.ai-assistants.pairing.fresh-link": "Sign in again",
  "workbench.ai-assistants.pairing.failed": "That did not work. Please try again.",
  "workbench.ai-assistants.connect": "Connect an AI assistant",
  "workbench.ai-assistants.connect-label": "AI assistant to connect",
  "workbench.ai-assistants.for-other":
    "An AI assistant belongs to the person who approves it. For another person: create their account under Users and allow a new AI assistant here. They connect it in their own AI assistant and sign in to {app} with their own account, best in their own browser.",
  "workbench.ai-assistants.tab.claude": "Claude",
  "workbench.ai-assistants.tab.claude-code": "Claude Code",
  "workbench.ai-assistants.tab.other": "Others",
  "workbench.ai-assistants.claude.lead":
    "For Claude in the browser, the desktop app and the phone app. Added once, it is there in all three.",
  "workbench.ai-assistants.claude.1": "Open the connectors in Claude:",
  "workbench.ai-assistants.claude.2": "Choose “Add”, then “Add custom connector”.",
  "workbench.ai-assistants.claude.3":
    "Enter “{app}” as the name and the address above, then confirm with “Continue” or “Add”.",
  "workbench.ai-assistants.claude.4":
    "Choose “Connect”. The sign-in page of {app} opens: sign in with your account and approve Claude.",
  "workbench.ai-assistants.claude.5":
    "In a chat, switch {app} on in the menu of tools (+). Claude then appears below under “Approved AI assistants”.",
  "workbench.ai-assistants.claude.refresh":
    "After a package was installed, updated or removed, {app} tells connected AI assistants. Claude may still keep its list of tools for up to two hours: to refresh it at once, open the connector in Claude's connectors, choose “Refresh tools list” in its menu (⋯), then start a new chat.",
  "workbench.ai-assistants.claude.plans":
    "Custom connectors are in every Claude plan; the free plan allows one. In a Team or Enterprise plan an owner adds the connector for everyone, then each person connects with their own account.",
  "workbench.ai-assistants.claude-code.lead": "For Claude Code in the terminal.",
  "workbench.ai-assistants.claude-code.1": "Add {app} once:",
  "workbench.ai-assistants.claude-code.2":
    "Start Claude Code, type /mcp, choose {name} and sign in. The browser opens the sign-in page of {app}: sign in and approve Claude Code.",
  "workbench.ai-assistants.other.lead":
    "Every AI assistant that connects to an MCP server over HTTP with a sign-in (OAuth) works with {app}. It may call this a connector, an MCP server or an app; ChatGPT offers it in developer mode.",
  "workbench.ai-assistants.other.1": "Add a new MCP server or connector in the AI assistant.",
  "workbench.ai-assistants.other.2":
    "Enter the address above. Choose OAuth as the sign-in if asked; leave client ID and secret empty.",
  "workbench.ai-assistants.other.3":
    "Sign in to {app} when the AI assistant asks you to, and approve it.",
  "workbench.ai-assistants.approved": "Approved AI assistants",
  "workbench.ai-assistants.approved-lead":
    "Every AI assistant that may act in {app} now, for every person. Disconnecting ends it at once; it can be connected again later.",
  "workbench.ai-assistants.rights":
    "What each AI assistant may do with which package is set under Rights.",
  "workbench.ai-assistants.rights-link": "Open Rights",
  "workbench.ai-assistants.none": "No AI assistant is approved yet.",
  "workbench.ai-assistants.loading": "Loading AI assistants …",
  "workbench.ai-assistants.failed": "The AI assistants could not be loaded.",
  "workbench.ai-assistants.of": "by {person}",
  "workbench.ai-assistants.unknown-person": "an account that no longer exists",
  "workbench.ai-assistants.added-used": "approved {added} · last used {used}",
  "workbench.ai-assistants.never": "not yet",
  "workbench.ai-assistants.reads": "reads",
  "workbench.ai-assistants.writes": "may also change",
  "workbench.ai-assistants.disconnect": "Disconnect",
  "workbench.ai-assistants.disconnect-named": "Disconnect {name} of {person}",
  "workbench.ai-assistants.disconnected": "{name} is disconnected.",
  "workbench.ai-assistants.disconnect-failed": "{name} could not be disconnected.",
  "workbench.ai-assistants.new": "+ AI assistant",
  "workbench.ai-assistants.gone": "This AI assistant is no longer connected.",
  "workbench.ai-assistants.basics": "Basics",
  "workbench.ai-assistants.fact.app": "AI assistant",
  "workbench.ai-assistants.fact.host": "Comes from",
  "workbench.ai-assistants.fact.person": "Responsible",
  "workbench.ai-assistants.responsible":
    "It acts for {person}. Only {person} gets its approvals and notifications and can answer them, nobody else, not even an admin.",
  "workbench.ai-assistants.fact.added": "Set up",
  "workbench.ai-assistants.fact.used": "Last used",
  "workbench.ai-assistants.its-rights": "Rights",
  "workbench.ai-assistants.its-rights.reads":
    "It only reads, and never more than {person} may read. What it sees is set by the rights.",
  "workbench.ai-assistants.its-rights.writes":
    "It may change things after confirmation, never more than {person} may. What it sees and does is set by the rights.",
  "workbench.ai-assistants.rights.where": "Package",
  "workbench.ai-assistants.rights.free": "Without asking",
  "workbench.ai-assistants.rights.asked": "After asking",
  "workbench.ai-assistants.rights.part": "{right} ({on} of {of})",
  "workbench.ai-assistants.rights.nothing": "Nothing is allowed yet.",
  "workbench.ai-assistants.rights.without_one": "No access to {count} more package.",
  "workbench.ai-assistants.rights.without_other": "No access to {count} more packages.",
  "workbench.ai-assistants.rights.loading": "Loading its rights …",
  "workbench.ai-assistants.rights.failed": "The rights could not be loaded.",
  "workbench.ai-assistants.rights-edit": "Edit its rights",
  "workbench.ai-assistants.its-calls": "Calls",
  "workbench.ai-assistants.its-calls.lead":
    "Every call of this AI assistant is listed under Calls.",
  "workbench.ai-assistants.its-calls.link": "Show the calls of {name}",
  "workbench.ai-assistants.disconnect-ask":
    "Disconnect {name} of {person}? It can no longer reach anything until someone approves it again.",
  "workbench.ai-assistants.cancel": "Cancel",
  "workbench.ai-assistants.over": "AI assistant",
  "workbench.ai-assistants.fact.status": "May",
  "workbench.ai-assistants.sections": "Sections",
  "workbench.ai-assistants.collapse-all": "Collapse all",
  "workbench.ai-assistants.expand-all": "Expand all",
  "workbench.ai-assistants.its-calls.summary": "Last call: {time}",
  "workbench.ai-assistants.disconnect.summary": "Ends its access at once",
};

export const aiAssistantsDe: Record<keyof typeof aiAssistantsEn, string> = {
  "workbench.area.ai-assistants.name": "KI-Assistenten",
  "workbench.area.ai-assistants.when":
    "Claude oder einen anderen KI-Assistenten anbinden, sehen, welche zugreifen dürfen, und sie trennen",
  "workbench.ai-assistants.title": "KI-Assistenten",
  "workbench.ai-assistants.lead":
    "Ein KI-Assistent wie Claude arbeitet mit {app} im Namen des Menschen, der ihn zugelassen hat. Er bekommt nie mehr, als dieser Mensch darf, und ein neuer darf zuerst nur lesen.",
  "workbench.ai-assistants.address": "Adresse für KI-Assistenten",
  "workbench.ai-assistants.address-lead":
    "Das ist die einzige Adresse, die ein KI-Assistent braucht. Kein Schlüssel und kein Passwort wird kopiert: Der KI-Assistent bittet dich, dich bei {app} anzumelden und ihn zuzulassen.",
  "workbench.ai-assistants.copy": "Kopieren",
  "workbench.ai-assistants.copied": "Kopiert",
  "workbench.ai-assistants.local":
    "Diese Adresse funktioniert nur in deinem eigenen Netz. Claude im Browser, in der Desktop- und der Handy-App verbindet sich aus dem Internet: Mach {app} von außen über https erreichbar, zum Beispiel über deinen Reverse Proxy, und trag die öffentliche Adresse ein. Claude Code auf einem Rechner in deinem Netz geht auch ohne.",
  "workbench.ai-assistants.pairing": "Neue KI-Assistenten",
  "workbench.ai-assistants.pairing.closed":
    "{app} nimmt gerade keine neuen KI-Assistenten an; die schon zugelassenen verbinden sich weiter. Für einen neuen erlaubst du es hier für zwei Minuten, wie beim Anlernen eines neuen Geräts, und lässt ihn in dieser Zeit zu.",
  "workbench.ai-assistants.pairing.start": "Neuen KI-Assistenten 2 Minuten lang zulassen",
  "workbench.ai-assistants.pairing.open-tag": "Anlernen offen",
  "workbench.ai-assistants.pairing.open":
    "Lass den neuen KI-Assistenten jetzt zu. Das Anlernen schließt nach der ersten neuen Zulassung oder wenn die Zeit um ist.",
  "workbench.ai-assistants.pairing.close": "Jetzt schließen",
  "workbench.ai-assistants.pairing.fresh": "Bitte bestätige zuerst, dass du es bist.",
  "workbench.ai-assistants.pairing.fresh-link": "Neu anmelden",
  "workbench.ai-assistants.pairing.failed":
    "Das hat nicht geklappt. Bitte versuche es noch einmal.",
  "workbench.ai-assistants.connect": "KI-Assistent anbinden",
  "workbench.ai-assistants.connect-label": "KI-Assistent zum Anbinden",
  "workbench.ai-assistants.for-other":
    "Ein KI-Assistent gehört zu dem Menschen, der ihn zulässt. Für jemand anderen: Leg unter Benutzer ein Benutzerkonto an und lass hier einen neuen KI-Assistenten zu. Die andere Person verbindet ihn in ihrem eigenen KI-Assistenten und meldet sich bei {app} mit ihrem eigenen Konto an, am besten in ihrem eigenen Browser.",
  "workbench.ai-assistants.tab.claude": "Claude",
  "workbench.ai-assistants.tab.claude-code": "Claude Code",
  "workbench.ai-assistants.tab.other": "Andere",
  "workbench.ai-assistants.claude.lead":
    "Für Claude im Browser, in der Desktop-App und in der Handy-App. Einmal hinzugefügt, ist er in allen dreien da.",
  "workbench.ai-assistants.claude.1": "Öffne in Claude die Konnektoren:",
  "workbench.ai-assistants.claude.2":
    "Wähle „Hinzufügen“ und dann „Benutzerdefinierten Konnektor hinzufügen“ (englisch „Add custom connector“).",
  "workbench.ai-assistants.claude.3":
    "Trag „{app}“ als Namen und die Adresse oben ein und bestätige mit „Weiter“ oder „Hinzufügen“.",
  "workbench.ai-assistants.claude.4":
    "Wähle „Verbinden“. Die Anmeldeseite von {app} öffnet sich: Melde dich mit deinem Benutzerkonto an und lass Claude zu.",
  "workbench.ai-assistants.claude.5":
    "Schalte {app} in einem Chat im Werkzeug-Menü (+) ein. Claude steht danach unten unter „Zugelassene KI-Assistenten“.",
  "workbench.ai-assistants.claude.refresh":
    "Wurde ein Paket installiert, aktualisiert oder entfernt, sagt {app} den verbundenen KI-Assistenten Bescheid. Claude hält seine Werkzeugliste trotzdem bis zu zwei Stunden fest: Zum sofortigen Aktualisieren öffne den Konnektor in Claudes Konnektoren, wähle in seinem Menü (⋯) „Refresh tools list“ (Werkzeugliste aktualisieren) und starte einen neuen Chat.",
  "workbench.ai-assistants.claude.plans":
    "Benutzerdefinierte Konnektoren gibt es in jedem Claude-Tarif, im kostenlosen einen. In einem Team- oder Enterprise-Tarif fügt ein Inhaber den Konnektor für alle hinzu, dann verbindet sich jeder mit seinem eigenen Benutzerkonto.",
  "workbench.ai-assistants.claude-code.lead": "Für Claude Code im Terminal.",
  "workbench.ai-assistants.claude-code.1": "Füge {app} einmal hinzu:",
  "workbench.ai-assistants.claude-code.2":
    "Starte Claude Code, tippe /mcp, wähle {name} und melde dich an. Der Browser öffnet die Anmeldeseite von {app}: Melde dich an und lass Claude Code zu.",
  "workbench.ai-assistants.other.lead":
    "Jeder KI-Assistent, der sich über HTTP mit Anmeldung (OAuth) mit einem MCP-Server verbindet, funktioniert mit {app}. Er nennt das vielleicht Konnektor, MCP-Server oder App; ChatGPT bietet es im Entwicklermodus an.",
  "workbench.ai-assistants.other.1":
    "Füge im KI-Assistenten einen neuen MCP-Server oder Konnektor hinzu.",
  "workbench.ai-assistants.other.2":
    "Trag die Adresse oben ein. Wähl als Anmeldung OAuth, wenn gefragt; Client-ID und Secret bleiben leer.",
  "workbench.ai-assistants.other.3":
    "Melde dich bei {app} an, wenn der KI-Assistent dich darum bittet, und lass ihn zu.",
  "workbench.ai-assistants.approved": "Zugelassene KI-Assistenten",
  "workbench.ai-assistants.approved-lead":
    "Jeder KI-Assistent, der jetzt in {app} handeln darf, für alle Menschen. Trennen beendet ihn sofort; er lässt sich später wieder verbinden.",
  "workbench.ai-assistants.rights":
    "Was jeder KI-Assistent mit welchem Paket darf, stellst du unter Berechtigungen ein.",
  "workbench.ai-assistants.rights-link": "Berechtigungen öffnen",
  "workbench.ai-assistants.none": "Noch ist kein KI-Assistent zugelassen.",
  "workbench.ai-assistants.loading": "KI-Assistenten werden geladen …",
  "workbench.ai-assistants.failed": "Die KI-Assistenten ließen sich nicht laden.",
  "workbench.ai-assistants.of": "von {person}",
  "workbench.ai-assistants.unknown-person": "einem Benutzerkonto, das es nicht mehr gibt",
  "workbench.ai-assistants.added-used": "zugelassen {added} · zuletzt genutzt {used}",
  "workbench.ai-assistants.never": "noch nicht",
  "workbench.ai-assistants.reads": "liest",
  "workbench.ai-assistants.writes": "darf auch ändern",
  "workbench.ai-assistants.disconnect": "Trennen",
  "workbench.ai-assistants.disconnect-named": "{name} von {person} trennen",
  "workbench.ai-assistants.disconnected": "{name} ist getrennt.",
  "workbench.ai-assistants.disconnect-failed": "{name} ließ sich nicht trennen.",
  "workbench.ai-assistants.new": "+ KI-Assistent",
  "workbench.ai-assistants.gone": "Dieser KI-Assistent ist nicht mehr verbunden.",
  "workbench.ai-assistants.basics": "Grunddaten",
  "workbench.ai-assistants.fact.app": "KI-Assistent",
  "workbench.ai-assistants.fact.host": "Kommt von",
  "workbench.ai-assistants.fact.person": "Verantwortlich",
  "workbench.ai-assistants.responsible":
    "Er handelt für {person}. Nur {person} bekommt seine Rückfragen und Mitteilungen und kann sie beantworten, sonst niemand, auch kein Admin.",
  "workbench.ai-assistants.fact.added": "Eingerichtet",
  "workbench.ai-assistants.fact.used": "Zuletzt benutzt",
  "workbench.ai-assistants.its-rights": "Rechte",
  "workbench.ai-assistants.its-rights.reads":
    "Er liest nur, und nie mehr, als {person} lesen darf. Was er sieht, legen die Berechtigungen fest.",
  "workbench.ai-assistants.its-rights.writes":
    "Er darf nach Bestätigung etwas ändern, nie mehr, als {person} darf. Was er sieht und tut, legen die Berechtigungen fest.",
  "workbench.ai-assistants.rights.where": "Paket",
  "workbench.ai-assistants.rights.free": "Ohne Rückfrage",
  "workbench.ai-assistants.rights.asked": "Nach Rückfrage",
  "workbench.ai-assistants.rights.part": "{right} ({on} von {of})",
  "workbench.ai-assistants.rights.nothing": "Noch ist nichts erlaubt.",
  "workbench.ai-assistants.rights.without_one": "Kein Zugriff auf {count} weiteres Paket.",
  "workbench.ai-assistants.rights.without_other": "Kein Zugriff auf {count} weitere Pakete.",
  "workbench.ai-assistants.rights.loading": "Lädt seine Berechtigungen …",
  "workbench.ai-assistants.rights.failed": "Die Berechtigungen konnten nicht geladen werden.",
  "workbench.ai-assistants.rights-edit": "Seine Berechtigungen bearbeiten",
  "workbench.ai-assistants.its-calls": "Aufrufe",
  "workbench.ai-assistants.its-calls.lead":
    "Jeder Aufruf dieses KI-Assistenten steht unter „Aufrufe“.",
  "workbench.ai-assistants.its-calls.link": "Aufrufe von {name} zeigen",
  "workbench.ai-assistants.disconnect-ask":
    "{name} von {person} trennen? Er erreicht dann nichts mehr, bis ihn jemand wieder zulässt.",
  "workbench.ai-assistants.cancel": "Abbrechen",
  "workbench.ai-assistants.over": "KI-Assistent",
  "workbench.ai-assistants.fact.status": "Darf",
  "workbench.ai-assistants.sections": "Abschnitte",
  "workbench.ai-assistants.collapse-all": "Alle zuklappen",
  "workbench.ai-assistants.expand-all": "Alle aufklappen",
  "workbench.ai-assistants.its-calls.summary": "Letzter Aufruf: {time}",
  "workbench.ai-assistants.disconnect.summary": "Beendet seinen Zugang sofort",
};
