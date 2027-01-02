/**
 * Ablago records its videos itself and keeps them on a web space of its own. Its page carries their list, which this
 * brings into the form of the others; the videos are shown from there.
 */
const AREAS = { "First steps": "start", Workbench: "manage", "My account": "manage" };
const LIST = /<script id="daten" type="application\/json">(.*?)<\/script>/su;

const areaOf = ({ id, bereich }) =>
  (id.startsWith("paket-") && "packages") ||
  (id.endsWith("-verbinden") && "connect") ||
  (AREAS[bereich] ?? "use");

const listOf = (html) => {
  const found = LIST.exec(html)?.[1];
  if (!found) throw new Error("The page of Ablago carries no list of its videos any more");
  return JSON.parse(found);
};

/** `pages` holds the German and the English page, `date` the day they were made. */
export function fromAblago({ pages, address, date }) {
  const english = new Map(listOf(pages.en).map((video) => [video.id, video]));
  const words = (video) => {
    const file = new URL(`${video.pfad}${video.id}`, address);
    return {
      ...{ title: video.titel, short: video.kurz, text: video.text, tags: video.stichwoerter },
      ...{ steps: video.schritte, seconds: video.dauer, width: 1920, height: 1080, date },
      ...{ file: `${file}.mp4`, picture: `${file}.jpg` },
    };
  };
  return listOf(pages.de).map((video) => {
    const other = english.get(video.id);
    return {
      ...{ id: video.id, area: areaOf(other ?? video), device: "web", since: video.seit },
      manual: { de: video.handbuch, en: (other ?? video).handbuch },
      de: words(video),
      ...(other ? { en: words(other) } : {}),
    };
  });
}
