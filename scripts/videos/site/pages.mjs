/** The pages of cdn.basis-app.de as HTML: the overview, one page for each video, and one to embed it elsewhere. */
import { escape, LANGUAGES, website } from "../../../packages/tooling/website/index.mjs";
import { compare } from "./versions.mjs";
import { texts } from "./texts.mjs";

export const ADDRESS = "https://cdn.basis-app.de/";
const root = (lang) => (lang === "de" ? "" : "en/");
export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
/** What the search compares: small letters without accents. site.js does the same with what is typed. */
export const plain = (text) => text.toLowerCase().normalize("NFD").replaceAll(/\p{M}/gu, "");

/** Below the root, or a whole address. A new recording keeps its address, so its day tells browsers of it. */
function mediaOf(video, lang, kind) {
  const { date, [kind]: place } = video[lang];
  return place.startsWith("https:") ? place : `videos/${video.app.id}/${place}?${date}`;
}

/**
 * `apps` with their `videos` in the form of feed.mjs; `files` gives the address of each file with its stamp, and
 * `mail` the address for reports in each language. Gives the pages by their path.
 */
export function pages({ apps, files, mail }) {
  const all = apps.flatMap((app) => app.videos.map((video) => ({ ...video, app })));
  /** New is what came with the version the videos were made with. */
  const newest = new Map(
    apps.map((app) => [
      app,
      app.version ??
        app.videos
          .map((v) => v.since)
          .sort(compare)
          .at(-1),
    ]),
  );
  const isNew = (video) => compare(video.since, newest.get(video.app)) === 0;
  const placeOf = (video, lang) => `${root(lang)}${video.app.id}/${video.id}/`;
  const order = (lang) => (a, b) =>
    b[lang].date.localeCompare(a[lang].date) || compare(b.since, a.since);
  const site = website({
    app: { id: "basis-app", name: "basis-app" },
    address: ADDRESS,
    repository: "https://github.com/motom001/basis-app",
    home: { de: "https://basis-app.de/", en: "https://basis-app.de/en/" },
    manual: { de: "https://basis-app.de/handbuch/", en: "https://basis-app.de/en/handbook/" },
    logo: files["logos/basis-app.svg"],
    styles: [files["tokens.css"], files["web.css"], files["site.css"]],
    navigation: (lang) => [{ id: "videos", href: root(lang), text: texts[lang].videos }],
  });

  function makers(lang, path) {
    const t = texts[lang];
    const up = "../".repeat(path.split("/").length - 1) || "./";
    const to = (place) => (place.startsWith("https:") ? place : `${up}${place}`);
    const logo = ({ app }) =>
      `<img src="${to(files[`logos/${app.id}.svg`])}" alt="" width="28" height="28">`;
    const media = (video, kind) => to(mediaOf(video, lang, kind));
    const tall = (video) => (video[lang].height > video[lang].width ? " tall" : "");
    const pack = (video) => (video.package ? `${t.pack} ${escape(video.package[lang])}` : "");
    const card = (video) => {
      const words = video[lang];
      const more = [
        escape(video.app.name),
        video.device === "web" ? "" : t.devices[video.device],
        pack(video),
      ];
      const text = [
        ...[words.title, words.short, words.text, video.app.name, t.areas[video.area]],
        ...[t.devices[video.device], video.package?.[lang] ?? "", ...words.tags],
        ...words.steps.map((step) => step[1]),
      ].join(" ");
      const facts = {
        ...{ app: video.app.id, area: video.area, device: video.device, since: video.since },
        ...{ tags: JSON.stringify(words.tags), seconds: words.seconds, title: words.title },
        text: plain(text),
      };
      const data = Object.entries(facts).map(([k, v]) => ` data-${k}="${escape(v)}"`);
      return `<article class="v-card"${data.join("")}><a href="${to(placeOf(video, lang))}"><span class="v-pic${tall(video)}" style="--c:${video.app.color}"><img src="${media(video, "picture")}" alt="" loading="lazy"><b>${clock(words.seconds)}</b>${isNew(video) ? `<em>${t.fresh}</em>` : ""}</span><div><h3>${escape(words.title)}</h3><p class="v-short">${escape(words.short)}</p><p class="v-by">${more.filter(Boolean).join(" · ")}</p></div></a></article>`;
    };
    return { t, to, logo, media, tall, pack, card };
  }

  const share = (t) =>
    `<dialog id="share" aria-labelledby="share-title"><h2 id="share-title">${t.shareTitle}</h2><label><input type="checkbox" id="from"><span data-text="${t.from}"></span></label><textarea id="what" readonly aria-labelledby="share-title"></textarea><div class="v-end"><button class="ba-site-button ba-site-button--small" type="button" data-copy="embed">${t.embed}</button><button class="ba-site-button ba-site-button--small ba-site-button--primary" type="button" data-copy="link">${t.link}</button><button class="ba-site-button ba-site-button--small" type="button" data-copy="">${t.close}</button></div></dialog><div class="v-said" id="said" role="status" data-copied="${t.copied}" data-pick="${t.pick}" hidden></div>`;

  function library(lang) {
    const path = root(lang);
    const { t, logo, card } = makers(lang, path);
    const videos = all.filter((video) => video[lang]).toSorted(order(lang));
    const used = (name, table) =>
      Object.entries(table).filter(([key]) => videos.some((video) => video[name] === key));
    const tags = [...new Set(videos.flatMap((video) => video[lang].tags))].sort((a, b) =>
      a.localeCompare(b, lang),
    );
    const option = ([value, text]) => `<option value="${escape(value)}">${escape(text)}</option>`;
    const choice = (name, entries, any = true) =>
      `<label>${t[name]}<select id="${name}">${any ? option(["", t.any]) : ""}${entries.map(option).join("")}</select></label>`;
    const button = (app) => {
      const count = videos.filter((video) => !app || video.app === app).length;
      return `<button type="button" data-pick="${app?.id ?? ""}" aria-pressed="${!app}">${app ? logo({ app }) : ""}${escape(app?.name ?? t.all)} <small>${count}</small></button>`;
    };
    const modes = [
      ["has", t.has],
      ["newer", t.newer],
    ];
    const filters = [
      choice("area", used("area", t.areas)),
      choice("device", used("device", t.devices)),
      choice(
        "tag",
        tags.map((tag) => [tag, tag]),
      ),
      choice("sort", Object.entries(t.sorts), false),
      `<label data-app-only>${t.version}<input id="version" inputmode="decimal" placeholder="1.2.0"></label>`,
      `<label data-app-only>${t.mode}<select id="mode">${modes.map(option).join("")}</select></label>`,
    ];
    // The videos come first: apps and topics stand beside them, and only one line with search and filters above.
    const main = `<div class="ba-site-wrap v-wide"><h1 class="v-unseen">${t.title}</h1>
<div class="v-library"><nav class="v-js v-nav" aria-label="${t.videos}" hidden><div><h2>${t.apps}</h2>${[undefined, ...apps].map(button).join("")}</div>
<div class="v-areas"><h2>${t.area}</h2>${[["", t.any], ...used("area", t.areas)].map(([key, text]) => `<button type="button" data-area="${key}" aria-pressed="${!key}">${text} <small></small></button>`).join("")}</div></nav>
<div class="v-js v-bar" hidden><div class="v-find"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5"/></svg><input id="q" type="search" placeholder="${t.search}" aria-label="${t.search}"></div>
<button class="v-filter" id="filter" type="button" aria-expanded="false" aria-controls="filters"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M7 12h10M10 17h4"/></svg>${t.filter}</button></div>
<div class="v-list"><div class="v-tools" id="filters" hidden>${filters.join("")}</div>
<div class="v-found" role="status"><span id="count" data-one="${t.one}" data-many="${t.many}"></span><button class="v-reset" id="reset" type="button" hidden>${t.reset}</button></div><div class="v-grid" id="list">${videos.map(card).join("")}</div><p class="v-none" id="none" hidden>${t.none}</p><p class="v-lead">${t.lead}</p></div></div></div>`;
    return site.page({
      ...{ lang, path, main, title: t.title, description: t.lead, part: t.videos },
      ...{ current: "videos", extra: t.cc, scripts: [files["site.js"]] },
      languages: { de: root("de"), en: root("en") },
    });
  }

  function watch(video, lang) {
    const path = placeOf(video, lang);
    const { t, to, logo, media, tall, pack, card } = makers(lang, path);
    const words = video[lang];
    const { app } = video;
    const title = escape(words.title);
    const near = (other) => (other.app === app) * 2 + (other.area === video.area);
    const next = all
      .filter((other) => other[lang] && !(other.app === app && other.id === video.id))
      .toSorted((a, b) => near(b) - near(a) || order(lang)(a, b))
      .slice(0, 4);
    const report = [t.subject(words.title), t.report(ADDRESS + path)].map(encodeURIComponent);
    const links = {
      github: `https://github.com/${app.repository}/issues/new?title=${report[0]}&body=${report[1]}`,
      mail: `mailto:${mail[lang]}?subject=${report[0]}&body=${report[1]}`,
    };
    const home = app.home[lang];
    const facts = [
      clock(words.seconds),
      `${t.since} ${escape(video.since)}${words.version ? `, ${t.recorded} ${escape(words.version)}` : ""}`,
      ...[t.devices[video.device], pack(video)],
    ];
    const main = `<div class="ba-site-wrap v-wide"><a class="v-back" href="${to(root(lang)) || "./"}">${t.back}</a><div class="v-watch"><div class="v-film">
<div class="v-screen${tall(video)}"><video id="film" controls playsinline preload="none" poster="${media(video, "picture")}" src="${media(video, "file")}" aria-label="${title}"></video></div>
<h1>${title}</h1><div class="v-meta"><a href="${to(root(lang))}?app=${app.id}">${logo(video)}${escape(app.name)}</a>${facts
      .filter(Boolean)
      .map((fact) => `<span>${fact}</span>`)
      .join("")}</div>
<div class="v-do">${video.manual ? `<a class="ba-site-button ba-site-button--primary" href="${escape(video.manual[lang])}">${t.read}</a>` : ""}<button class="ba-site-button v-js" type="button" id="open-share" hidden>${t.share}</button><a class="ba-site-button" href="${media(video, "file")}" download="${app.id}-${video.id}-${lang}.mp4">${t.load}</a></div>
<p class="v-text">${escape(words.text)}</p><div class="v-tags">${words.tags.map((tag) => `<a href="${to(root(lang))}?tag=${encodeURIComponent(tag)}">${escape(tag)}</a>`).join("")}</div></div>
<div class="v-more"><section class="v-box"><h2>${t.licence}</h2><p>${t.free(escape(app.name), escape(home.replace(/^https:\/\/|\/$/gu, "")), escape(home))}</p><p>${t.cc}</p></section>
<section class="v-box"><h2>${t.wrong}</h2><p>${t.wrongText}</p><div class="v-do"><a class="ba-site-button" data-report href="${escape(links.github)}">${t.github}</a><a class="ba-site-button" data-report href="${escape(links.mail)}">${t.mail}</a></div></section></div>
<aside class="v-side"><h2>${t.steps}</h2><ol class="v-steps">${words.steps.map(([at, step]) => `<li><a href="#t=${at}" data-at="${at}"><span>${clock(at)}</span><span>${escape(step)}</span></a></li>`).join("")}</ol>${next.length ? `<h2>${t.next}</h2><div class="v-next">${next.map(card).join("")}</div>` : ""}</aside></div></div>${share(t)}`;
    const other = (l) => (video[l] ? placeOf(video, l) : root(l));
    return site.page({
      ...{ lang, path, main, title: `${words.title} · ${app.name}`, description: words.short },
      ...{ current: "videos", part: t.videos, extra: t.cc, scripts: [files["site.js"]] },
      languages: { de: other("de"), en: other("en") },
      head: `<meta property="og:video" content="${escape(new URL(mediaOf(video, lang, "file"), ADDRESS))}">\n`,
    });
  }

  function embed(video, lang) {
    const path = `${placeOf(video, lang)}embed/`;
    const { media } = makers(lang, path);
    const title = escape(video[lang].title);
    return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title><link rel="canonical" href="${ADDRESS}${placeOf(video, lang)}"><style>html,body{margin:0;height:100%;background:#0b0f15}video{display:block;width:100%;height:100%}</style></head>
<body><video id="film" controls playsinline preload="none" poster="${media(video, "picture")}" src="${media(video, "file")}" aria-label="${title}"></video><script src="${"../".repeat(path.split("/").length - 1)}${files["site.js"]}" defer></script></body></html>
`;
  }

  return new Map(
    LANGUAGES.flatMap((lang) => [
      [root(lang), library(lang)],
      ...all
        .filter((video) => video[lang])
        .flatMap((video) => [
          [placeOf(video, lang), watch(video, lang)],
          [`${placeOf(video, lang)}embed/`, embed(video, lang)],
        ]),
    ]),
  );
}
