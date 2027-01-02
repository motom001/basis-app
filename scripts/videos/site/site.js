"use strict";
// Search and filters of the overview, and the steps and the sharing of a video. Without it every page still works.
{
  const $ = (id) => document.getElementById(id);
  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  for (const part of document.querySelectorAll(".v-js")) part.hidden = false;

  const list = $("list");
  if (list) {
    const plain = (s) => s.toLowerCase().normalize("NFD").replaceAll(/\p{M}/gu, "");
    const compare = (a, b) => {
      const [x, y] = [a, b].map((v) => v.split(".").map((n) => Number.parseInt(n, 10) || 0));
      return x[0] - y[0] || (x[1] || 0) - (y[1] || 0) || (x[2] || 0) - (y[2] || 0);
    };
    const cards = [...list.children];
    const choices = ["area", "device", "tag"];
    const fields = [...choices, "version", "q"];
    const sorts = {
      title: (a, b) => a.dataset.title.localeCompare(b.dataset.title),
      short: (a, b) => a.dataset.seconds - b.dataset.seconds,
    };
    let app = "";
    const show = () => {
      const words = plain($("q").value).split(/\s+/u);
      const version = app && /^\d+\.\d+/u.test($("version").value) ? $("version").value : "";
      const fits = ({ dataset: d }) =>
        (!app || d.app === app) &&
        (!$("area").value || d.area === $("area").value) &&
        (!$("device").value || d.device === $("device").value) &&
        (!$("tag").value || JSON.parse(d.tags).includes($("tag").value)) &&
        (!version || compare(d.since, version) <= 0 === ($("mode").value === "has")) &&
        words.every((word) => d.text.includes(word));
      const sort = sorts[$("sort").value];
      list.append(...(sort ? cards.toSorted(sort) : cards));
      for (const card of cards) card.hidden = !fits(card);
      const count = cards.filter((card) => !card.hidden).length;
      const filtered = app !== "" || fields.some((id) => $(id).value.trim() !== "");
      const { one, many } = $("count").dataset;
      const text = count === 1 ? one : many.replace("{n}", count);
      $("count").textContent = filtered ? text : "";
      $("none").hidden = count > 0;
      $("reset").hidden = !filtered;
      for (const field of document.querySelectorAll("[data-app-only]")) field.hidden = !app;
      for (const button of document.querySelectorAll("[data-pick]"))
        button.setAttribute("aria-pressed", button.dataset.pick === app);
      for (const button of document.querySelectorAll("[data-area][aria-pressed]")) {
        const { area } = button.dataset;
        const some = cards.filter(
          ({ dataset: d }) => (!app || d.app === app) && (!area || d.area === area),
        );
        button.setAttribute("aria-pressed", area === $("area").value);
        button.lastElementChild.textContent = some.length;
        button.hidden = !some.length;
      }
      // The address holds app and keyword, so that the way back leads to the same list.
      const query = new URLSearchParams();
      if (app) query.set("app", app);
      if ($("tag").value) query.set("tag", $("tag").value);
      const search = query.size ? `?${query}` : location.pathname;
      history.replaceState(null, "", search);
    };
    for (const button of document.querySelectorAll("[data-pick]"))
      button.addEventListener("click", () => {
        app = button.dataset.pick;
        $("version").value = "";
        // A topic the app has nothing about would leave the page empty.
        const has = ({ dataset: d }) => d.app === app && d.area === $("area").value;
        if (app && !cards.some(has)) $("area").value = "";
        show();
      });
    for (const button of document.querySelectorAll("[data-area][aria-pressed]"))
      button.addEventListener("click", () => {
        $("area").value = button.dataset.area;
        show();
      });
    const unfold = (open) => {
      $("filters").hidden = !open;
      $("filter").setAttribute("aria-expanded", open);
    };
    $("filter").addEventListener("click", () => unfold($("filters").hidden));
    $("reset").addEventListener("click", () => {
      app = "";
      for (const id of fields) $(id).value = "";
      show();
      $("q").focus();
    });
    for (const id of [...fields, "sort", "mode"]) $(id).addEventListener("input", show);
    const query = new URLSearchParams(location.search);
    if (cards.some((card) => card.dataset.app === query.get("app"))) app = query.get("app");
    if (query.has("tag")) $("tag").value = query.get("tag");
    // Nothing chosen after an unknown keyword would be an empty field.
    if ($("tag").selectedIndex < 0) $("tag").value = "";
    if ($("tag").value) unfold(true);
    show();
  }

  const film = $("film");
  if (film) {
    const steps = [...document.querySelectorAll("[data-at]")];
    const go = (at) => {
      const jump = () => {
        film.currentTime = at;
      };
      if (film.readyState) jump();
      else film.addEventListener("loadedmetadata", jump, { once: true });
    };
    const moment = /^#t=(\d+(?:\.\d+)?)$/u.exec(location.hash);
    if (moment) go(Number(moment[1]));
    for (const step of steps)
      step.addEventListener("click", (event) => {
        event.preventDefault();
        go(Number(step.dataset.at));
        film.play().catch(() => {});
        film.scrollIntoView({ block: "nearest" });
      });
    film.addEventListener("timeupdate", () => {
      const now = steps.filter((step) => step.dataset.at <= film.currentTime + 0.1).at(-1);
      for (const step of steps)
        if (step === now) step.setAttribute("aria-current", "step");
        else step.removeAttribute("aria-current");
    });
    for (const link of document.querySelectorAll("[data-report]")) {
      const { href } = link;
      link.addEventListener("click", () => {
        link.href = href.replace("0%3A00", encodeURIComponent(clock(film.currentTime)));
      });
    }

    const share = $("share");
    if (share) {
      const said = $("said");
      const fill = (embed) => {
        const at = $("from").checked ? `#t=${Math.floor(film.currentTime)}` : "";
        const page = document.querySelector("link[rel=canonical]").href;
        const title = film
          .getAttribute("aria-label")
          .replaceAll("&", "&amp;")
          .replaceAll('"', "&quot;");
        $("what").value = embed
          ? `<iframe src="${page}embed/${at}" width="800" height="450" allowfullscreen title="${title}"></iframe>`
          : page + at;
      };
      $("open-share").addEventListener("click", () => {
        const text = $("from").nextElementSibling;
        text.textContent = text.dataset.text.replace("{t}", clock(film.currentTime));
        $("from").checked = film.currentTime >= 1;
        fill();
        share.showModal();
      });
      $("from").addEventListener("change", () => fill());
      for (const button of share.querySelectorAll("[data-copy]"))
        button.addEventListener("click", async () => {
          if (!button.dataset.copy) return share.close();
          fill(button.dataset.copy === "embed");
          $("what").select();
          let done = "pick";
          try {
            await navigator.clipboard.writeText($("what").value);
            done = "copied";
            share.close();
          } catch {
            // The text is marked and can be copied by hand.
          }
          said.textContent = said.dataset[done];
          said.hidden = false;
          setTimeout(() => {
            said.hidden = true;
          }, 2500);
        });
    }
  }
}
