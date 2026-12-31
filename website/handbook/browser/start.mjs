/** The search field of the handbook, a WAI-ARIA combobox: the index loads when somebody goes to the field. */
import { excerpt, find, pieces, wordsOf } from "./search.mjs";

const box = document.querySelector("[data-search]");
const field = box.querySelector("input");
const list = box.querySelector("[role=listbox]");
const status = box.querySelector("[role=status]");
const words = JSON.parse(box.dataset.words);
let index;
let loading;
let current = -1;

function load() {
  loading ??= new Promise((done, failed) => {
    const script = document.createElement("script");
    script.src = box.dataset.search;
    script.addEventListener("load", () => done((index = window.handbookIndex)));
    script.addEventListener("error", () => {
      loading = undefined;
      script.remove();
      failed(new Error("index"));
    });
    document.head.append(script);
  });
  return loading;
}

const options = () => [...list.querySelectorAll("[role=option]")];

function marked(tag, text, found) {
  const element = document.createElement(tag);
  for (const [part, hit] of pieces(text, found)) {
    if (!hit) element.append(part);
    else element.append(Object.assign(document.createElement("mark"), { textContent: part }));
  }
  return element;
}

function close() {
  box.classList.remove("is-open");
  field.setAttribute("aria-expanded", "false");
  field.removeAttribute("aria-activedescendant");
  current = -1;
}

function choose(next) {
  const all = options();
  if (all.length === 0) return;
  all[current]?.setAttribute("aria-selected", "false");
  current = (next + all.length) % all.length;
  all[current].setAttribute("aria-selected", "true");
  all[current].scrollIntoView({ block: "nearest" });
  field.setAttribute("aria-activedescendant", all[current].id);
}

function show() {
  const found = wordsOf(field.value);
  if (found.length === 0) {
    status.textContent = "";
    list.replaceChildren();
    return close();
  }
  if (!index) return;
  const { count, hits } = find(index, field.value);
  current = -1;
  field.removeAttribute("aria-activedescendant");
  status.textContent =
    count === 0
      ? words.none
      : count === 1
        ? words.foundOne
        : words.found.replace("{count}", String(count));
  list.replaceChildren(
    ...hits.map((hit, place) => {
      const link = document.createElement("a");
      link.id = `hit-${place}`;
      link.role = "option";
      link.tabIndex = -1;
      link.setAttribute("aria-selected", "false");
      link.href = hit.page.file + (hit.anchor ? `#${hit.anchor}` : "");
      const over = document.createElement("small");
      over.textContent = hit.anchor ? `${hit.page.part} › ${hit.page.title}` : hit.page.part;
      link.append(
        over,
        marked("strong", hit.heading || hit.page.title, found),
        marked("span", excerpt(hit.text, found), found),
      );
      return link;
    }),
  );
  list.hidden = count === 0;
  box.classList.add("is-open");
  field.setAttribute("aria-expanded", String(count > 0));
}

const start = () =>
  load().then(show, () => {
    box.classList.add("is-open");
    status.textContent = words.failed;
  });

box.hidden = false;
field.addEventListener("focus", start);
field.addEventListener("input", () => (index ? show() : start()));
field.addEventListener("keydown", (event) => {
  if (event.key === "ArrowDown") choose(current + 1);
  else if (event.key === "ArrowUp") choose(current < 0 ? -1 : current - 1);
  else if (event.key === "Enter") (options()[current] ?? options()[0])?.click();
  else if (event.key === "Escape" && box.classList.contains("is-open")) close();
  else return;
  event.preventDefault();
});
// A place on the same page: the list has done its work.
list.addEventListener("click", close);
box.addEventListener("focusout", (event) => {
  if (!box.contains(event.relatedTarget)) close();
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target.closest("input, textarea, select, [contenteditable]")) return;
  event.preventDefault();
  field.focus();
});
