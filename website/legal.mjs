/**
 * Legal notice (Impressum) and privacy policy of the website (#599), after those of ablago.app. The German
 * text is the binding one. The operator's address is the only personal data in this repository, published
 * on purpose: German law asks for it, and the operator agreed.
 */

/** Mail to any address of basis-app.de reaches the operator. SECURITY.md names the one for security too. */
const MAIL = {
  contact: "kontakt@basis-app.de",
  contactEn: "contact@basis-app.de",
  security: "security@basis-app.de",
  privacy: "datenschutz@basis-app.de",
  privacyEn: "privacy@basis-app.de",
};

const address = (country) => `Thomas Meißner<br>Pirnaer Str. 52<br>01809 Heidenau<br>${country}`;
const mail = (to) => `<a href="mailto:${to}">${to}</a>`;
const report = "https://github.com/motom001/basis-app/security/advisories/new";
const statement = (lang) =>
  `https://docs.github.com/${lang}/site-policy/privacy-policies/github-general-privacy-statement`;

export const legal = {
  notice: {
    file: { de: "impressum.html", en: "legal-notice.html" },
    body: {
      de: `
<p>Angaben nach § 5 Digitale-Dienste-Gesetz (DDG)</p>
<address>${address("Deutschland")}</address>
<h2>Kontakt</h2>
<p>E-Mail: ${mail(MAIL.contact)}</p>
<p>Sicherheitslücken bitte an ${mail(MAIL.security)} oder über <a href="${report}">GitHub</a> melden.</p>
<h2>Verantwortlich für den Inhalt</h2>
<p>Thomas Meißner, Anschrift wie oben (§ 18 Abs. 2 Medienstaatsvertrag).</p>
<h2>Über dieses Angebot</h2>
<p>basis-app ist ein privat betriebenes, nicht kommerzielles Open-Source-Projekt. Die Seite verkauft nichts und zeigt keine Werbung.</p>
<p>Dieses Impressum gilt auch für die Seiten unter basis-app.de, die hierher verweisen, zum Beispiel homeassistant.basis-app.de.</p>
<p>Diese Seite verweist auf andere Seiten, vor allem auf GitHub. Für deren Inhalte sind die jeweiligen Betreiber verantwortlich.</p>`,
      en: `
<p>Information according to § 5 of the German Digital Services Act (Digitale-Dienste-Gesetz, DDG)</p>
<address>${address("Germany")}</address>
<h2>Contact</h2>
<p>Email: ${mail(MAIL.contactEn)}</p>
<p>Please report security vulnerabilities to ${mail(MAIL.security)} or via <a href="${report}">GitHub</a>.</p>
<h2>Responsible for the content</h2>
<p>Thomas Meißner, address as above (§ 18(2) of the German Interstate Media Treaty, Medienstaatsvertrag).</p>
<h2>About this site</h2>
<p>basis-app is a private, non-commercial open-source project. This site sells nothing and shows no advertising.</p>
<p>This legal notice also applies to the sites under basis-app.de that link here, for example homeassistant.basis-app.de.</p>
<p>This site links to other sites, above all to GitHub. Their operators are responsible for their content.</p>
<p class="quiet">If the two versions differ, the German one applies.</p>`,
    },
  },
  privacy: {
    file: { de: "datenschutz.html", en: "privacy.html" },
    body: {
      de: `
<p>Kurz gesagt: Diese Seite setzt <strong>keine Cookies</strong>, nutzt <strong>kein Tracking und keine Statistik</strong> und lädt <strong>nichts von anderen Anbietern</strong>. Das gilt auch für die Seiten unter basis-app.de, die hierher verweisen, zum Beispiel homeassistant.basis-app.de.</p>
<h2>Verantwortlich</h2>
<address>${address("Deutschland")}<br>E-Mail: ${mail(MAIL.privacy)}</address>
<h2>Wo diese Seite liegt</h2>
<p>Die Seite wird über <strong>GitHub Pages</strong> bereitgestellt (GitHub, Inc., 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, USA). Beim Aufruf verarbeitet GitHub technisch notwendige Daten, vor allem deine IP-Adresse, Datum und Uhrzeit, die aufgerufene Adresse und Angaben zum Browser, um die Seite auszuliefern und vor Missbrauch zu schützen. Wir selbst bekommen diese Daten nicht zu sehen und werten nichts aus.</p>
<p>Rechtsgrundlage ist unser berechtigtes Interesse, die Seite sicher und zuverlässig bereitzustellen (Art. 6 Abs. 1 lit. f DSGVO). GitHub kann Daten in den USA verarbeiten. Einzelheiten, auch zu den Garantien für die Übermittlung, stehen in der <a href="${statement("de")}">Datenschutzerklärung von GitHub</a>.</p>
<h2>Die Vorführung</h2>
<p>Die Vorführung liegt auf derselben Seite; dafür gilt dasselbe wie oben. Was du dort eingibst oder änderst, merkt sich nur dein Browser auf deinem Gerät. Es wird nicht an uns übertragen. „Neu beginnen“ in der Vorführung löscht es, und du kannst es jederzeit in deinem Browser löschen.</p>
<p>Suchst du in der Vorführung unter „Versionen“ nach neueren Versionen, fragt dein Browser bei GitHub, npm und endoflife.date nach. Dabei erfahren diese Dienste deine IP-Adresse und Angaben zum Browser. Ohne deinen Klick geschieht das nicht.</p>
<h2>Wenn du uns schreibst</h2>
<p>Schreibst du uns eine E-Mail oder einen Brief, verwenden wir deine Nachricht und deine Adresse nur, um dir zu antworten (Art. 6 Abs. 1 lit. b und f DSGVO). Die Postfächer liegen bei der netcup GmbH in Deutschland, die sie in unserem Auftrag betreibt. Nachrichten löschen wir, wenn sie erledigt sind und keine Aufbewahrungspflicht besteht. Was du auf GitHub schreibst, ist öffentlich.</p>
<h2>Deine Rechte</h2>
<p>Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch (Art. 15–21 DSGVO). Schreib dafür an ${mail(MAIL.privacy)}. Du kannst dich auch bei einer Datenschutz-Aufsichtsbehörde beschweren, zum Beispiel bei der Sächsischen Datenschutz- und Transparenzbeauftragten.</p>
<p class="quiet">Stand: Dezember 2026</p>`,
      en: `
<p>In short: this site sets <strong>no cookies</strong>, uses <strong>no tracking and no analytics</strong> and loads <strong>nothing from third parties</strong>. This also applies to the sites under basis-app.de that link here, for example homeassistant.basis-app.de.</p>
<h2>Controller</h2>
<address>${address("Germany")}<br>Email: ${mail(MAIL.privacyEn)}</address>
<h2>Where this site is hosted</h2>
<p>The site is served by <strong>GitHub Pages</strong> (GitHub, Inc., 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, USA). When you open it, GitHub processes technically necessary data, above all your IP address, date and time, the address requested and details about your browser, in order to deliver the site and protect it against abuse. We do not see this data and analyse nothing.</p>
<p>The legal basis is our legitimate interest in providing the site securely and reliably (Art. 6(1)(f) GDPR). GitHub may process data in the USA. Details, including the safeguards for the transfer, are in the <a href="${statement("en")}">GitHub General Privacy Statement</a>.</p>
<h2>The showcase</h2>
<p>The showcase is part of this site; the same applies as above. Whatever you enter or change there is remembered only by your browser on your device. It is not sent to us. “Start again” in the showcase deletes it, and you can delete it in your browser at any time.</p>
<p>If you look for newer versions under “Versions” in the showcase, your browser asks GitHub, npm and endoflife.date. These services then learn your IP address and details about your browser. This does not happen without your click.</p>
<h2>If you write to us</h2>
<p>If you write us an email or a letter, we use your message and your address only to reply to you (Art. 6(1)(b) and (f) GDPR). The mailboxes are hosted by netcup GmbH in Germany, which runs them on our behalf. We delete messages once they are dealt with and no retention obligation applies. What you write on GitHub is public.</p>
<h2>Your rights</h2>
<p>You have the right of access, rectification, erasure, restriction of processing, data portability and objection (Art. 15–21 GDPR). To exercise them, write to ${mail(MAIL.privacyEn)}. You may also lodge a complaint with a data protection supervisory authority, for example the Saxon Data Protection and Transparency Commissioner (Sächsische Datenschutz- und Transparenzbeauftragte).</p>
<p class="quiet">As of December 2026. If the two versions differ, the German one applies.</p>`,
    },
  },
};
