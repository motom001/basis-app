/**
 * What the pictures for shared links say: one entry for each app and each website of the family.
 *   id        name of the file: pictures/<id>-<language>.png, published as basis-app.de/social/<id>-<language>.png
 *   name      one for both languages, or { de, en }
 *   text      one short sentence, at most two lines in the picture
 *   address   where people find it, as they type it
 *   logo      an SVG on a tile with a dark colour, the same as in the repository of the app
 * After a change: node website/social/draw.mjs, and whoever looks after the repository uploads the new
 * picture on GitHub.
 */
export const LANGUAGES = ["en", "de"];

export const pictures = [
  {
    id: "basis-app",
    name: "basis-app",
    text: {
      de: "Das gemeinsame Fundament für Apps, die zu Hause laufen",
      en: "The shared base for apps that run at home",
    },
    address: "basis-app.de",
    logo: "../logo.svg",
  },
  {
    id: "ablago",
    name: "Ablago",
    text: {
      de: "Dokumentenablage für zu Hause und kleine Betriebe",
      en: "Document filing for homes and small businesses",
    },
    address: "ablago.app",
    logo: "logos/ablago.svg",
  },
  {
    id: "domuspagina",
    name: "DomusPagina",
    text: {
      de: "Ein Container für alle kleinen Seiten eines Haushalts",
      en: "One container for all the small pages of a home",
    },
    address: "motom001.github.io/domuspagina",
    logo: "logos/domuspagina.svg",
  },
  {
    id: "domusarca",
    name: "DomusArca",
    text: {
      de: "Ein Haushaltsbuch, das auf dem eigenen Gerät läuft",
      en: "A household budget that runs on your own device",
    },
    address: "motom001.github.io/domusarca",
    logo: "logos/domusarca.svg",
  },
  {
    id: "domusvigil",
    name: "DomusVigil",
    text: {
      de: "Sieht nach, ob die Technik zu Hause läuft",
      en: "Checks that the technology at home is running",
    },
    address: "motom001.github.io/domusvigil",
    logo: "logos/domusvigil.svg",
  },
  {
    id: "custoshome",
    name: "CustosHome",
    text: {
      de: "Ein gesicherter Zugang für KI-Assistenten",
      en: "One secured gateway for AI assistants",
    },
    address: "web.custoshome.de",
    logo: "logos/custoshome.svg",
  },
  {
    id: "domusvox",
    name: "DomusVox",
    text: {
      de: "Der digitale Zwilling deines Zuhauses",
      en: "The digital twin of your home",
    },
    address: "domusvox.de",
    logo: "logos/domusvox.svg",
  },
  {
    id: "homeassistant-apps",
    name: { de: "Apps für Home Assistant", en: "Apps for Home Assistant" },
    text: {
      de: "Eine Adresse für alle Apps der Familie",
      en: "One address for all apps of the family",
    },
    address: "homeassistant.basis-app.de",
    logo: "../logo.svg",
  },
  {
    id: "basis-app-apt",
    name: { de: "Debian-Pakete", en: "Debian packages" },
    text: {
      de: "Eine Adresse für alle Apps der Familie",
      en: "One address for all apps of the family",
    },
    address: "apt.basis-app.de",
    logo: "../logo.svg",
  },
  {
    id: "basis-app-licenses",
    name: { de: "Lizenzen", en: "Licences" },
    text: {
      de: "Quelltexte und Lizenzen der freien Software in unseren Apps",
      en: "Sources and licences of the free software in our apps",
    },
    address: "licenses.basis-app.de",
    logo: "../logo.svg",
  },
];
